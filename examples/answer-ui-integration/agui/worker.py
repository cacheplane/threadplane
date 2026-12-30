"""Local AG-UI receiver using the Python example's installed bridge."""

import asyncio
import hashlib
import hmac
import json
import os
import re
import socket
import sys
from collections import defaultdict
from contextlib import AsyncExitStack
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

import httpx
import uvicorn
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from fastapi import FastAPI, Request
from fastapi.responses import Response
from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage
from langchain_core.outputs import ChatGenerationChunk
from langchain_core.tracers.base import BaseTracer
from langgraph.channels import UntrackedValue
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, MessagesState, StateGraph
from pydantic import PrivateAttr
from threadplane.middleware.answer_ui.receiver import (
    VerifiedControls,
    receive_controls,
    worker_controls,
)

from proof_controls import SLIDER, BrokerClient, committed_prefix, provider_digest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ag-ui/python"))
from src.streaming.edit_forking_agent import EditForkingAgent


class State(MessagesState):
    gen_ui_mode: str


class UnsafeState(State):
    unsafe_input: Annotated[dict, UntrackedValue(dict)]


@dataclass
class Turn:
    thread: str
    prompt: str
    mode: str
    controls: VerifiedControls | None = None
    unsafe_value: int | None = None
    active: bool = True


current = ContextVar[Turn | None]("turn", default=None)


def fingerprint(value):
    return hashlib.sha256(str(value).encode()).hexdigest()


def is_append(messages, stored):
    """Forks and edited or synthetic histories must not redeem append tickets."""
    if len(messages) != len(stored) + 1 or messages[-1]["role"] != "user":
        return False
    if any(
        m.get("subagentRunId") is not None or m.get("subagent_run_id") is not None for m in messages
    ):
        return False
    for incoming, saved in zip(messages, stored):
        role = {"human": "user", "ai": "assistant"}.get(saved.type)
        if not role or (
            incoming.get("id"),
            incoming.get("role"),
            incoming.get("content"),
        ) != (saved.id, role, saved.content):
            return False
    return bool(messages[-1].get("id")) and all(m.id != messages[-1]["id"] for m in stored)


class Evidence(BaseCallbackHandler):
    """Record only digests of possible eight-digit synthetic markers."""

    run_inline = True
    raise_error = True

    def __init__(self):
        self.surfaces = defaultdict(set)

    def inspect(self, surface, data):
        candidates = re.findall(r"(?=(\d{8}))", repr(data))
        self.surfaces[surface].update(map(fingerprint, candidates))

    def on_chain_start(self, serialized, inputs, **kwargs):
        self.inspect("callbacks", (serialized, inputs, kwargs))

    def on_chat_model_start(self, serialized, messages, **kwargs):
        self.inspect("model callbacks", (serialized, messages, kwargs))

    def on_chain_end(self, outputs, **kwargs):
        self.inspect(
            "result" if not kwargs.get("parent_run_id") else "callbacks",
            (outputs, kwargs),
        )

    def on_chain_error(self, error, **kwargs):
        self.inspect("errors", (error, kwargs))


class LocalTrace(BaseTracer):
    run_inline = True
    raise_error = True

    def __init__(self, evidence):
        super().__init__()
        self.evidence = evidence

    def _persist_run(self, run):
        self.evidence.inspect("trace", run.dict())


class ScriptedModel(BaseChatModel):
    """The synthetic provider sees real text. Callbacks see only public history."""

    _broker = PrivateAttr()

    def __init__(self, broker):
        super().__init__()
        self._broker = broker

    @property
    def _llm_type(self):
        return "scripted"

    def _generate(self, *args, **kwargs):
        raise RuntimeError("expected streaming model call")

    async def _astream(self, messages, **kwargs):
        turn = current.get()
        if not turn.active or messages[-1].id != turn.prompt:
            raise RuntimeError("expired model scope")
        digest = provider_digest(messages, turn.controls)
        if turn.unsafe_value is not None:
            digest = fingerprint(turn.unsafe_value)
        report = {
            "thread": turn.thread,
            "turn": turn.prompt,
            "mode": turn.mode,
            "digest": digest,
        }
        text = "Applied." if digest else "Plain."
        if not digest and messages[-1].content == "Show slider":
            text = SLIDER
        try:
            response = await self._broker.post("/observed", json=report)
            if response.status_code != 204:
                raise RuntimeError("missing provider observation")
        except httpx.HTTPError:
            # The optional observer and the store can be unavailable together.
            pass
        if not turn.active:
            raise RuntimeError("expired model scope")
        for part in (text[:2], text[2:]):
            yield ChatGenerationChunk(message=AIMessageChunk(content=part))


class Probe:
    def __init__(self, broker, token, *, unsafe=False, in_process=False):
        self.broker = broker
        self.authorization = f"Bearer {token}"
        self.unsafe = unsafe
        self.in_process = in_process
        self.evidence = Evidence()
        self.model = ScriptedModel(broker)
        self.saver = MemorySaver()
        self.locks = defaultdict(asyncio.Lock)
        self.app = FastAPI()
        builder = StateGraph(UnsafeState if unsafe else State)
        builder.add_node("writer", self.writer)
        builder.set_entry_point("writer")
        builder.add_edge("writer", END)
        self.graph = builder.compile(checkpointer=self.saver)
        self.graph.stream_channels = ["messages", "gen_ui_mode"]
        agent = EditForkingAgent(
            name="probe",
            graph=self.graph,
            emit_raw_events=False,
            config={"callbacks": [self.evidence, LocalTrace(self.evidence)]},
        )
        add_langgraph_fastapi_endpoint(self.app, agent, path="/agent")
        self.app.get("/_audit/{thread}")(self.audit)
        self.app.get("/_head/{thread}")(self.head)

    def checkpoint(self, thread):
        # Read the committed values only. A cancelled task can have pending
        # writes that the next graph input will discard.
        row = self.saver.get_tuple({"configurable": {"thread_id": thread}})
        if row is None:
            return "root", []
        return str(row.checkpoint["id"]), row.checkpoint["channel_values"].get("messages", [])

    async def head(self, thread: str):
        async with self.locks[thread]:
            branch, history = self.checkpoint(thread)
            answer = history[-1] if history else None
            if not isinstance(answer, AIMessage) or not isinstance(answer.content, str):
                return {"branch": branch, "id": None, "revision": None}
            return {
                "branch": branch,
                "id": answer.id,
                "revision": fingerprint(answer.content),
            }

    async def audit(self, thread: str, digest: str):
        config = {"configurable": {"thread_id": thread}}
        rows = list(self.saver.list(config))
        starts = writes = 0
        inspect = self.evidence.inspect
        for row in rows:
            inspect("checkpoint", row)
            inspect("writes", row.pending_writes)
            writes += len(row.pending_writes)
            channels = row.checkpoint["channel_values"]
            if "__start__" in channels:
                starts += 1
                inspect("__start__", channels["__start__"])
        # Scan raw backing stores too, including blobs unreachable from HEAD.
        for table in (
            "storage",
            "writes",
            "blobs",
            "transcripts",
            "transcript_entries",
        ):
            inspect(table, getattr(self.saver, table))
        for blob in self.saver.blobs.values():
            if blob[0] != "empty":
                inspect("blobs", self.saver.serde.loads_typed(blob))
        inspect("snapshot", await self.graph.aget_state(config))
        async for snapshot in self.graph.aget_state_history(config):
            inspect("history", snapshot)
        leaks = sorted(name for name, seen in self.evidence.surfaces.items() if digest in seen)
        return {
            "checkpoints": len(rows),
            "starts": starts,
            "writes": writes,
            "leaks": leaks,
        }

    async def writer(self, state, config):
        self.evidence.inspect("writer", (state, config))
        turn = current.get()
        human = state["messages"][-1]
        if (
            not turn.active
            or not isinstance(human, HumanMessage)
            or (config["configurable"]["thread_id"], human.id) != (turn.thread, turn.prompt)
        ):
            raise RuntimeError("wrong execution scope")
        if self.unsafe:
            turn.mode = state["gen_ui_mode"]
            turn.unsafe_value = state.get("unsafe_input", {}).get("value")
        elif state["gen_ui_mode"] != turn.mode:
            raise RuntimeError("stale mode")
        answer = await self.model.ainvoke(state["messages"], config=config)
        return {"messages": [answer]}

    async def admit(self, body, stack):
        props = body.get("forwardedProps") or {}
        prompt = body["messages"][-1]
        mode = "answer-ui" if props.pop("tp_mode", None) == "answer-ui" else "markdown"
        turn = Turn(body["threadId"], prompt["id"], mode)
        if self.unsafe:
            # Isolate the original untracked-input leak on the throwaway graph.
            props["unsafe_input"] = props.pop("threadplane_answer_ui", {})
            return turn
        branch, history = self.checkpoint(turn.thread)
        prefix = committed_prefix(turn.thread, turn.prompt, branch, history)
        if self.in_process:
            turn.controls = stack.enter_context(
                receive_controls(
                    body,
                    transport="agui",
                    mode=mode,
                    enabled=True,
                    prefix=prefix,
                )
            )
        elif not body.get("resume") and is_append(body["messages"], history):
            # This process is private to the authenticated upstream proxy.
            turn.controls = await stack.enter_async_context(
                worker_controls(
                    props.get("tp_ref"),
                    store=BrokerClient(self.broker),
                    mode=mode,
                    enabled=True,
                    prefix=prefix,
                )
            )
        # This graph accepts only messages and the approved preference.
        body["state"] = {}
        body["forwardedProps"] = {"gen_ui_mode": mode}
        body.pop("forwarded_props", None)
        return turn

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope, receive)
        if not hmac.compare_digest(request.headers.get("authorization", ""), self.authorization):
            return await Response(status_code=401)(scope, receive, send)
        if scope["path"] != "/agent" or scope["method"] != "POST":
            return await self.app(scope, receive, send)
        body = await request.json()
        # Re-check the head under the same lock held until the stream closes.
        async with self.locks[body["threadId"]], AsyncExitStack() as stack:
            turn = await self.admit(body, stack)
            await self.stream(body, scope, receive, send, turn)

    async def stream(self, body, scope, receive, send, turn):
        self.evidence.inspect("bridge", body)
        data = json.dumps(body).encode()
        scope = dict(
            scope,
            headers=[
                (k, v)
                for k, v in scope["headers"]
                if k not in (b"content-length", b"authorization")
            ],
        )

        async def sanitized_receive():
            nonlocal data
            if data is None:
                return await receive()  # Preserve disconnect delivery while streaming.
            payload, data = data, None
            return {"type": "http.request", "body": payload}

        async def checked_send(message):
            self.evidence.inspect("events", message)
            await send(message)

        # Await the full ASGI response, including the entire SSE iterator.
        token = current.set(turn)
        try:
            await self.app(scope, sanitized_receive, checked_send)
        finally:
            turn.active = False
            turn.controls = None
            turn.unsafe_value = None
            current.reset(token)


async def serve():
    broker_url = os.environ["TP_BROKER"]
    token = os.environ["TP_TOKEN"]
    if not token or not re.fullmatch(r"http://127\.0\.0\.1:\d{1,5}", broker_url):
        raise ValueError("a loopback broker and token are required")
    async with httpx.AsyncClient(
        base_url=broker_url,
        trust_env=False,
        follow_redirects=False,
        timeout=2,
        headers={"authorization": f"Bearer {token}"},
    ) as broker:
        app = Probe(broker, token)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            config = uvicorn.Config(app, access_log=False, log_level="error")
            server = uvicorn.Server(config)
            task = asyncio.create_task(server.serve(sockets=[sock]))
            while not server.started:
                if task.done():
                    return await task
                await asyncio.sleep(0.01)
            print(
                json.dumps({"url": f"http://127.0.0.1:{sock.getsockname()[1]}"}),
                flush=True,
            )
            await task
