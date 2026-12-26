"""Experimental final node for a dedicated interactive answer route."""

from collections.abc import Awaitable, Callable
from inspect import isawaitable

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import SystemMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import MessagesState

# Where providers report why generation stopped, and the values that mean the answer was
# cut short or withheld. Values are compared without regard to case. A spelling outside
# these lists is not detected.
_REASON_KEYS = ("finish_reason", "stop_reason", "done_reason", "finishReason", "stopReason")
_TRUNCATED = (
    "length",
    "max_tokens",
    "max_output_tokens",
    "model_context_window_exceeded",
    "content_filter",
    "content_filtered",
    "guardrail_intervened",
    "safety",
    "recitation",
    "refusal",
)


def answer_ui_node(
    model: BaseChatModel,
    instructions: str,
    *,
    compile_message: Callable[[str], Awaitable[None] | None] | None = None,
):
    """Use an unbound model. Only the original assistant message enters history.

    The node rejects an answer that has tool calls, has no text, was truncated,
    or has no message ID. It returns the model's original message, so the
    streamed ID is preserved.
    """
    if not instructions.strip():
        raise ValueError("Missing interactive answer instructions")

    async def answer(state: MessagesState, config: RunnableConfig):
        result = await model.ainvoke(
            [SystemMessage(content=instructions), *state["messages"]], config=config
        )
        metadata = result.response_metadata or {}
        # Providers report truncation under different keys, so every key is read. A normal
        # or empty value under one never hides a truncating value under another.
        truncated = any(
            reason.lower() in _TRUNCATED
            for reason in (metadata.get(key) for key in _REASON_KEYS)
            if isinstance(reason, str)
        )
        if (
            result.tool_calls
            or result.invalid_tool_calls
            or not result.text.strip()
            or truncated
            or metadata.get("status") == "incomplete"
            or metadata.get("incomplete_details") is not None
        ):
            raise ValueError("Expected a complete interactive answer without tool calls")
        # The client matches the final message to the tokens it streamed by this ID. An
        # ``lc_`` ID that is not an ``lc_run-`` ID is one LangChain generated for a
        # message built without an ID, so it was never streamed and counts as missing.
        message_id = result.id
        if (
            not isinstance(message_id, str)
            or not message_id.strip()
            or (message_id.startswith("lc_") and not message_id.startswith("lc_run-"))
        ):
            raise ValueError("Expected an interactive answer that keeps its message id")
        if compile_message is not None:
            # The validator may be sync or async, as in the TypeScript twin.
            outcome = compile_message(result.text)
            if isawaitable(outcome):
                await outcome
        return {"messages": [result]}

    return answer


# The former name. Use ``answer_ui_node``.
intelligent_ui_answer = answer_ui_node
