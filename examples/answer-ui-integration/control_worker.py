"""Disposable graph worker. Only synthetic test jobs enter this process."""

import asyncio
import hashlib
import json
import re
import subprocess
import sys
import time
from dataclasses import replace
from pathlib import Path

from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.tracers.base import BaseTracer
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph
from pydantic import BaseModel
from threadplane.middleware.answer_ui.receiver import (
    Binding, Control, Message, Source, SqliteControlStore, VerifiedPrefix, dequeue_controls, revision,
)
from threadplane.middleware.langgraph import create_answer_ui, create_control_agent


class Plan(BaseModel):
    task: str


def replay(previous, claim):
    result = subprocess.run(
        ["node", "dist/libs/answer-ui/cli.js", "replay-controls", "-"],
        input=json.dumps({"previous": previous, "claim": claim}),
        stdout=subprocess.PIPE, encoding="utf-8", check=True, timeout=10,
    )
    return json.loads(result.stdout)


ui = create_answer_ui()
respond = create_control_agent(ui=ui, planner=ui.extend_plan(Plan), replay=replay)
markdown = Path(__file__).with_name("control-worker.md").read_text().rstrip()


def history(branch):
    binding = Binding("reader", "local", "python", "copies", branch, "next")
    return VerifiedPrefix(
        binding,
        (Message("first", "user", "Show copies"), Message("answer", "assistant", markdown)),
        (branch,),
        (Source(replace(binding, turn="first"), "answer", revision(markdown), {0: (
            Control("Samples", "number"), Control("Pack", "choice", ("Single", "Pair")),
            Control("Proof", "toggle"),
        )}),),
    )


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


class Audit(BaseTracer):
    run_inline = True
    raise_error = True

    def __init__(self, probes, ref):
        super().__init__()
        self.probes = set(probes)
        self.ref = ref
        self.traces = 0
        self.leaks = set()

    def markers(self, text):
        keys = map(digest, re.findall(r"(?=(\d{8}))", text))
        return [key for key in keys if key in self.probes]

    def inspect(self, surface, value):
        text = repr(value)
        if (
            self.ref in text or re.search(r"tp_ref|threadplane_answer_ui|untrusted_controls", text)
            or self.markers(text)
        ):
            self.leaks.add(surface)

    def _persist_run(self, run):
        self.traces += 1
        self.inspect("trace", run.model_dump())


async def run(job, path, key, probes):
    action, packet, transport = job["action"], job["packet"], job["transport"]
    prefix = history("other" if action == "sibling" else "head")
    binding = prefix.binding
    store = SqliteControlStore(
        path, key=bytes.fromhex(key), worker="python", deployment="local",
        clock=lambda: 60_000 if action == "expired" else 0,
    )
    carrier = packet["input" if transport == "native" else "forwardedProps"]
    audit = Audit(probes, carrier["tp_ref"])
    consumer = asyncio.current_task()
    calls = []
    context = {
        "threadId": binding.thread, "branchId": binding.branch, "turnId": binding.turn,
        "invocationId": "test", "expiresAt": int(time.time() * 1000) + 60_000,
    }

    def provider(messages):
        last = messages[-1].content
        if isinstance(last, str):
            audit.inspect("ordinary provider", messages)
            calls.append(None)
            return None
        _, part = last
        evidence = json.loads(part["text"])["untrusted_controls"]
        count, pack, proof = (c["value"] for c in evidence["controls"])
        (output,) = evidence["outputs"]
        data = [count, pack, proof, output["value"]]
        # The same scanner used on public records must see both private markers exactly once.
        assert audit.markers(repr([m.content for m in messages])) == [
            digest(str(count)), digest(output["value"]),
        ]
        calls.append(digest(json.dumps(data, separators=(",", ":"))))
        return str(count)

    async def plan(messages, schema):
        audit.inspect("schema", schema)
        value = provider(messages)
        if action == "cancel":
            # Disconnect the stream consumer while its provider is still pending.
            consumer.cancel()
            await asyncio.Event().wait()
        if action == "expire-plan":
            context["expiresAt"] = 0
        return {
            "task": value if action == "expire-plan" else "count",
            "answerUi": None,
            "benefit": {"action": "direct", "change": None, "observe": None} if value else None,
        }

    async def write(messages, task, diagnostics):
        audit.inspect("writer plan and diagnostics", (task, diagnostics))
        assert (task is None if action == "expire-plan" else task.task == "count")
        return AIMessage(content="Applied." if provider(messages) else "Plain.")

    async def answer(state):
        reply = await respond(
            messages=state["messages"], controls=controls, context=context, plan=plan, write=write,
        )
        return {"messages": [reply]}

    saver = MemorySaver()
    config = {"configurable": {"thread_id": binding.thread}, "callbacks": [audit]}
    builder = StateGraph(MessagesState)
    builder.add_node("answer", answer)
    builder.add_edge(START, "answer")
    builder.add_edge("answer", END)
    graph = builder.compile(checkpointer=saver)
    events = 0
    try:
        async with dequeue_controls(
            packet, store=store, transport=transport, prefix=prefix, enabled=True, mode="answer-ui",
        ) as controls:
            audit.inspect("dequeued packet", packet)
            last = packet.get("input", packet)["messages"][-1]
            first, previous = prefix.messages
            messages = [
                HumanMessage(id=first.id, content=first.content),
                AIMessage(id=previous.id, content=previous.content),
                HumanMessage(id=last["id"], content=last["content"]),
            ]
            async for event in graph.astream({"messages": messages}, config, stream_mode="values"):
                audit.inspect("stream", event)
                events += 1
            audit.inspect("state", await graph.aget_state(config))
        assert action != "cancel"
    except asyncio.CancelledError as error:
        assert action == "cancel"
        audit.inspect("cancellation", error)

    if controls:
        assert controls.provider_messages(messages) is messages
    rows = list(saver.list(config))
    assert events and audit.traces and rows and saver.writes
    audit.inspect("checkpoints and pending writes", rows)
    audit.inspect("raw storage", (saver.storage, saver.writes, saver.blobs))
    assert not audit.leaks, audit.leaks
    return calls


async def main():
    setup = json.load(sys.stdin)
    jobs = setup.pop("jobs")
    print(json.dumps([await asyncio.wait_for(run(job, **setup), 20) for job in jobs]))


if __name__ == "__main__":
    asyncio.run(main())
