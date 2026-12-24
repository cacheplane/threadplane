"""The cockpit example graphs with a scripted model in place of OpenAI.

Everything else is the example's own code: the graph, its nodes, its
checkpointer and its prompts. `langgraph.json` serves the two LangGraph graphs
from here; `ag_ui_server.py` serves the AG-UI ones.
"""

import importlib.util
import json
import sys
from pathlib import Path
from unittest.mock import patch

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk
from langchain_core.outputs import ChatGeneration, ChatGenerationChunk, ChatResult
from langchain_core.runnables import RunnableLambda

REPO = next(p for p in Path(__file__).resolve().parents if (p / "nx.json").exists())

# What the scripted model says. The posts' figures show these strings, and
# each post's `scenario.spec.ts` checks them against the committed captures.
REPLIES = {
    "streaming": [
        "Start at ", "Powell’s Books ", "on Saturday, ",
        "then walk ", "the waterfront ", "on Sunday.",
    ],
    "interrupts": ["I’ve drafted ", "the refund. ", "It needs ", "your approval."],
}
REFUND = {
    "customer_id": "cus_a8x2k",
    "amount": 47.5,
    "reason": "Charged twice for the same order.",
}


class Scripted(BaseChatModel):
    """Streams a fixed reply, or returns the fixed refund draft when extracting."""

    chunks: list[str]
    extracting: bool = False

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def with_structured_output(self, schema, **kwargs):
        model = self.model_copy(update={"extracting": True})
        return model | RunnableLambda(lambda m: schema.model_validate_json(m.content))

    def _parts(self) -> list[str]:
        return [json.dumps(REFUND)] if self.extracting else self.chunks

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        text = "".join(self._parts())
        return ChatResult(generations=[ChatGeneration(message=AIMessage(content=text))])

    def _stream(self, messages, stop=None, run_manager=None, **kwargs):
        for part in self._parts():
            yield ChatGenerationChunk(message=AIMessageChunk(content=part))


def load(adapter: str, topic: str):
    """Import `cockpit/<adapter>/<topic>/python/src/graph.py` with the scripted model."""
    path = REPO / "cockpit" / adapter / topic / "python/src/graph.py"
    name = f"capture_{adapter.replace('-', '_')}_{topic}"
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module

    def scripted(**kwargs):
        return Scripted(chunks=REPLIES[topic], tags=kwargs.get("tags"))

    with patch("langchain_openai.ChatOpenAI", side_effect=scripted):
        spec.loader.exec_module(module)
    return module.graph
