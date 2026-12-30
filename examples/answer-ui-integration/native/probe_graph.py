"""Synthetic local graph. Only the opaque reference may cross the queue."""

import asyncio
import re
from contextvars import ContextVar
from typing import Annotated

import httpx
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.channels import UntrackedValue
from langgraph.graph import END, START, MessagesState, StateGraph
from threadplane.middleware.answer_ui.receiver import worker_controls

from proof_controls import SLIDER, BrokerClient, committed_prefix, provider_digest

worker_parent = ContextVar("worker_parent", default=None)


class State(MessagesState, total=False):
    # UntrackedValue alone cannot protect the initial input checkpoint.
    tp_ref: Annotated[str, UntrackedValue(str)]


def build_graph(broker: str, token: str):
    if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", broker):
        raise ValueError("The probe broker must use IPv4 loopback.")

    async def invoke_writer(state: State, config: RunnableConfig):
        thread = str(config["configurable"]["thread_id"])
        messages = state["messages"]
        current = messages[-1]
        if not isinstance(current, HumanMessage) or not current.id:
            raise ValueError("Expected an identified user message.")
        identity = {"thread": thread, "turn": current.id}
        parent = worker_parent.get()
        prefix = committed_prefix(thread, current.id, *parent) if parent else None
        async with httpx.AsyncClient(
            base_url=broker,
            headers={"Authorization": f"Bearer {token}"},
            trust_env=False,
            follow_redirects=False,
            timeout=2,
        ) as client:
            async with worker_controls(
                state.get("tp_ref"),
                store=BrokerClient(client),
                prefix=prefix,
                mode="answer-ui",
                enabled=True,
            ) as controls:
                digest = provider_digest(messages, controls)
            text = SLIDER if current.content == "Show slider" else "Plain."
            answer = AIMessage(content="Applied." if digest else text)
            try:
                await client.post("/observed", json={**identity, "digest": digest})
            except httpx.HTTPError:
                # The same test broker may be down. The observer is optional.
                pass
        return answer

    async def generate(state: State, config: RunnableConfig):
        answer = await invoke_writer(state, config)
        # The private writer call has returned before either failure is induced.
        prompt = state["messages"][-1].content
        if prompt == "Fail after writer":
            raise RuntimeError("Synthetic writer failure")
        if prompt == "Pause after writer":
            await asyncio.sleep(5)
        return {"messages": [answer]}

    builder = StateGraph(State, output_schema=MessagesState)
    builder.add_node("generate", generate)
    builder.add_edge(START, "generate")
    builder.add_edge("generate", END)
    graph = builder.compile()
    # The opaque reference is still an implementation detail. The default
    # values stream includes it even though it is untracked in later saves.
    graph.stream_channels = ["messages"]
    return graph
