"""One correction of an interactive block that does not compile or run.

The engine that reads the blocks is a Node program, `answer-ui`. It says
what is wrong, writes the model request and puts the answer back in place.
This module finds it, runs it and keeps time. Every failure means the same
thing: the answer stays as the model wrote it.
"""

import asyncio
import json
import logging
import os
import shutil
import subprocess
from collections.abc import Awaitable, Callable
from pathlib import Path

from langchain_core.messages import AIMessage

from src.generative_ui import marked_answer_ui

logger = logging.getLogger(__name__)

# The person is looking at the answer meanwhile, and cannot send another
# message until the run ends.
CORRECTION_SECONDS = 20.0
# A model can copy the former tag from an old reply in the thread.
_LANGUAGES = ("answer-ui-v1", "threadplane-ui-v1")

# Answers (instructions, input) with the corrected program.
Ask = Callable[[str, str], Awaitable[str]]


def engine_command() -> list[str] | None:
    """How to run `answer-ui` here, or None where that is not possible.

    ``ANSWER_UI_CLI`` names the `cli.js` of a built
    `@threadplane/answer-ui` package. Without it a checkout of this
    repository runs the engine's source. A deployment of this directory alone
    has neither, and may have no Node.
    """
    node = shutil.which("node")
    if node is None:
        return None
    if configured := os.environ.get("ANSWER_UI_CLI"):
        cli = Path(configured).resolve()
        return [node, str(cli)] if cli.is_file() else None
    here = Path(__file__).resolve().parents
    if len(here) < 5:
        return None
    cli = here[4] / "libs/answer-ui/package/cli.ts"
    loader = here[4] / "node_modules/tsx/dist/loader.mjs"
    if not (cli.is_file() and loader.is_file()):
        return None
    return [node, "--import", loader.as_uri(), str(cli)]


def _engine(command: list[str], payload: dict) -> dict:
    # The text is a model's. The program that reads it gets no secrets.
    done = subprocess.run(
        [*command, "correct-message", "-"],
        input=json.dumps(payload).encode(),
        capture_output=True,
        check=True,
        # Nothing waits for it after that; this ends the process too.
        timeout=CORRECTION_SECONDS,
        # The source needs the engine's own tsconfig.json, found from here.
        cwd=Path(command[-1]).parent,
        env={"PATH": os.environ.get("PATH", "")},
    )
    return json.loads(done.stdout)


async def _corrected(text: str, ask: Ask) -> str | None:
    # A thread, because looking for files and starting a process both block.
    command = await asyncio.to_thread(engine_command)
    if command is None:
        logger.debug("No answer-ui here: interactive blocks are not checked")
        return None
    request = (await asyncio.to_thread(_engine, command, {"message": text}))["request"]
    if request is None:
        return None
    reply = await ask(request["instructions"], request["input"])
    fixed = (await asyncio.to_thread(_engine, command, {"message": text, "reply": reply}))["message"]
    logger.info("Interactive block %s", "corrected" if fixed else "could not be corrected")
    return fixed


async def correct_answer_ui_message(message: object, ask: Ask) -> AIMessage | None:
    """The message with its first broken block corrected, or None to keep it.

    Only an answer this graph marked as interactive is read. The copy has the
    same id, marker and metadata; nothing but the program inside that block's
    fence differs. ``ask`` is called at most once. A cancelled run is
    cancelled here too.
    """
    if (
        not isinstance(message, AIMessage)
        or message.tool_calls
        or not marked_answer_ui(message)
    ):
        return None
    content = message.content
    # The Responses API returns a list: reasoning, then the text.
    parts = [content] if isinstance(content, str) else list(content)
    texts = [part if isinstance(part, str) else part.get("text") for part in parts]
    holding = [i for i, text in enumerate(texts) if isinstance(text, str) and any(tag in text for tag in _LANGUAGES)]
    if len(holding) != 1:
        return None
    at = holding[0]
    try:
        async with asyncio.timeout(CORRECTION_SECONDS):
            fixed = await _corrected(texts[at], ask)
    except Exception as error:  # noqa: BLE001 — the answer the person has is better than none
        logger.warning("Interactive block left as it was: %s", type(error).__name__)
        return None
    if not isinstance(fixed, str):
        return None
    if isinstance(content, str):
        return message.model_copy(update={"content": fixed})
    parts[at] = fixed if isinstance(parts[at], str) else {**parts[at], "text": fixed}
    return message.model_copy(update={"content": parts})
