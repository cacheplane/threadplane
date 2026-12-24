"""Mount a dedicated interactive answer route in an existing AG-UI server."""

import asyncio

from ag_ui_langgraph import LangGraphAgent, add_langgraph_fastapi_endpoint
from fastapi import FastAPI
from langchain_core.language_models.chat_models import BaseChatModel
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, MessagesState, StateGraph
from threadplane.middleware.langgraph import intelligent_ui_answer


def mount_answers(
    app: FastAPI,
    *,
    model: BaseChatModel,
    instructions: str,
    checkpointer: BaseCheckpointSaver,
    compiler: str = "threadplane-ui",
    path: str = "/answers",
) -> None:
    """The host authenticates requests and checks thread access before this route."""
    async def compile_message(text: str) -> None:
        process = await asyncio.create_subprocess_exec(
            compiler, "check-message", "-", stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            await asyncio.wait_for(process.communicate(text.encode()), timeout=10)
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()
        if process.returncode:
            raise ValueError("Unable to compile interactive message")

    builder = StateGraph(MessagesState)
    builder.add_node("answer", intelligent_ui_answer(
        model, instructions, compile_message=compile_message
    ))
    builder.add_edge(START, "answer")
    builder.add_edge("answer", END)
    agent = LangGraphAgent(
        name="answers",
        graph=builder.compile(checkpointer=checkpointer),
        # Keep model inputs and duplicate LangGraph trace events off this stream.
        emit_raw_events=False,
    )
    add_langgraph_fastapi_endpoint(app, agent, path=path)
