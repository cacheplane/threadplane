"""Mount a dedicated interactive answer route in an existing AG-UI server.

To use it, copy this file and edit_forking_agent.py from the same folder.
"""

import asyncio
import logging
import shutil

from ag_ui.core import EventType
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from edit_forking_agent import EditForkingAgent
from fastapi import FastAPI
from langchain_core.language_models.chat_models import BaseChatModel
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, MessagesState, StateGraph
from threadplane.middleware.langgraph import answer_ui_node

logger = logging.getLogger(__name__)

# Chat shows this text to the reader.
FAILED = "This answer could not be completed. Please try again."


class AnswerAgent(EditForkingAgent):
    """Tells the reader the same sentence whatever failed. The bridge sends the
    exception's own text, which can hold a path, a URL or a provider's reply. It
    logs that exception, so nothing is lost for whoever runs the server."""

    async def run(self, *args, **kwargs):
        async for event in super().run(*args, **kwargs):
            if event.type == EventType.RUN_ERROR:
                event = event.model_copy(update={"message": FAILED, "raw_event": None})
            yield event


def mount_answers(
    app: FastAPI,
    *,
    model: BaseChatModel,
    instructions: str,
    checkpointer: BaseCheckpointSaver,
    compiler: str = "answer-ui",
    path: str = "/answers",
) -> None:
    """The host authenticates requests and checks thread access before this route."""
    command = shutil.which(compiler)
    if command is None:
        raise RuntimeError(f"Compiler command not found: {compiler}")

    async def compile_message(text: str) -> None:
        process = await asyncio.create_subprocess_exec(
            command, "check-message", "-", stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
        )
        try:
            _, errors = await asyncio.wait_for(
                process.communicate(text.encode()), timeout=10
            )
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()
        if process.returncode:
            # The reason names a line and what is wrong there. A syntax error can
            # quote a token of the answer. The answer itself is not logged.
            reason = " ".join(errors.decode(errors="replace").split())[:200]
            logger.warning("Refused an answer of %d characters: %s", len(text), reason)
            raise ValueError("The compiler refused the answer")

    builder = StateGraph(MessagesState)
    builder.add_node("answer", answer_ui_node(
        model, instructions, compile_message=compile_message
    ))
    builder.add_edge(START, "answer")
    builder.add_edge("answer", END)
    agent = AnswerAgent(
        name="answers",
        graph=builder.compile(checkpointer=checkpointer),
        # Keep model inputs and duplicate LangGraph trace events off this stream.
        emit_raw_events=False,
    )
    add_langgraph_fastapi_endpoint(app, agent, path=path)
