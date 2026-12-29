"""Streaming callback handler that sidebands a parent LLM's growing
tool_call.arguments as A2UI-partial custom events.

Hooks into LangChain's `on_llm_new_token` callback. Both providers
can send the tool name and ID only on the first chunk for an index.

  - Anthropic and OpenAI: `chunk.message.tool_call_chunks` carries the
    classic `[{name, id, args, index}, ...]` deltas.
  - Responses API (gpt-5 family): `chunk.message.content` carries a
    list of content blocks; tool-call deltas appear as
    `{type: 'function_call', name?: str, call_id?: str, arguments: str,
    index: int}`. The first block for each call carries `name` and
    `call_id`; subsequent blocks for the same `index` carry only the
    `arguments` delta.

The handler covers both shapes. For each delta belonging to our target
tool name, it concatenates arguments per `tool_call_id` and writes an
`a2ui-partial` event into LangGraph's custom stream via the writer
returned by `langgraph.config.get_stream_writer()`. The writer's
payload reaches the frontend under `stream_mode='custom'` as a
`{type: 'custom', data: ...}` SSE event; the partial-args bridge
consumes it.

LangGraph's `custom` stream mode is decoupled from langchain_core's
`adispatch_custom_event` — they're different layers. `adispatch_custom_event`
emits callback events visible only via `stream_mode='events'`; the
LangGraph writer is the canonical way to surface custom data on the
SDK's `custom` channel.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from langchain_core.callbacks import AsyncCallbackHandler
from langchain_core.outputs import ChatGenerationChunk, GenerationChunk
from langgraph.config import get_stream_writer


class A2uiPartialHandler(AsyncCallbackHandler):
    """Track per-tool_call_id cumulative arguments; write a2ui-partial
    custom events to the LangGraph stream when the cumulative string
    grows."""

    def __init__(self, tool_name: str = "render_a2ui_surface") -> None:
        super().__init__()
        self._tool_name = tool_name
        # tool_call_id -> cumulative args string
        self._buffers: dict[str, str] = {}
        # Subsequent argument deltas can carry only this index.
        self._index_to_call_id: dict[int, str] = {}

    async def on_llm_new_token(
        self,
        token: str,
        *,
        chunk: ChatGenerationChunk | GenerationChunk | None = None,
        run_id: UUID | None = None,
        parent_run_id: UUID | None = None,
        tags: list[str] | None = None,
        **kwargs: Any,
    ) -> None:
        if chunk is None:
            return
        message = getattr(chunk, "message", None)
        if message is None:
            return

        # OpenAI Responses can mirror the same deltas in both fields.
        # Prefer LangChain's tool chunks and read raw blocks only as fallback.
        if chunks := getattr(message, "tool_call_chunks", None):
            for tc in chunks:
                self._handle_chunk(tc.get("index"), tc.get("name"), tc.get("id"), tc.get("args"))
            return

        content = getattr(message, "content", None)
        if isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "function_call":
                    self._handle_chunk(
                        block.get("index"), block.get("name"), block.get("call_id"), block.get("arguments"),
                    )

    def _handle_chunk(
        self, index: int | None, name: str | None, call_id: str | None, delta: str | None,
    ) -> None:
        if name:
            if name != self._tool_name or not call_id:
                if index is not None:
                    self._index_to_call_id.pop(index, None)
                return
            if index is not None:
                self._index_to_call_id[index] = call_id
            self._buffers.setdefault(call_id, "")
        elif not call_id and index is not None:
            call_id = self._index_to_call_id.get(index)
        if call_id and call_id in self._buffers and delta:
            self._dispatch_delta(call_id, delta)

    def _dispatch_delta(self, call_id: str, delta: str) -> None:
        updated = self._buffers[call_id] + delta
        self._buffers[call_id] = updated
        # `get_stream_writer()` is contextvar-scoped to the currently
        # executing LangGraph node. Even though this handler runs deep
        # inside the LLM's callback chain, the contextvar is inherited
        # so the writer reaches the parent node's `custom` stream.
        try:
            writer = get_stream_writer()
        except RuntimeError:
            # No stream writer in this context — handler is being invoked
            # outside a LangGraph stream run (e.g. in unit tests). Silently
            # skip; tests can mock get_stream_writer to assert behavior.
            return
        writer({
            "name": "a2ui-partial",
            "data": {"tool_call_id": call_id, "args_so_far": updated},
        })
