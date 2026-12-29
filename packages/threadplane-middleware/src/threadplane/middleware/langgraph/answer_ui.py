"""Experimental final node for a dedicated interactive answer route."""

from collections.abc import Awaitable, Callable
from inspect import isawaitable

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage, ChatMessage, HumanMessage, SystemMessage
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


def _checked_instructions(text: object) -> str:
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Missing interactive answer instructions")
    return text


def _question_text(message: BaseMessage) -> str:
    """Like message.text, without joining an entire multipart upload for its suffix."""
    remaining = 8192
    if isinstance(message.content, str):
        return message.content[-remaining:]
    pieces = []
    for part in reversed(message.content):
        if isinstance(part, dict):
            part = part.get("text") if part.get("type") == "text" else None
        if isinstance(part, str) and part:
            pieces.append(part[-remaining:])
            remaining -= len(part)
            if remaining <= 0:
                break
    return "".join(reversed(pieces))


def _recent_questions(messages: list[BaseMessage]) -> list[str]:
    questions = []
    for message in reversed(messages):
        if isinstance(message, HumanMessage) or (
            isinstance(message, ChatMessage) and message.role == "user"
        ):
            # Keep non-text turns so an older question cannot become current.
            questions.append(_question_text(message))
            if len(questions) == 3:
                break
    questions.reverse()
    return questions


def answer_ui_node(
    model: BaseChatModel,
    instructions: str | Callable[[list[str]], str],
    *,
    compile_message: Callable[[str], Awaitable[None] | None] | None = None,
):
    """Use an unbound model. Only the original assistant message enters history.

    Pass static instructions or a synchronous resolver receiving up to three
    recent user turns in chronological order, each limited to its last 8,192
    Unicode code points of text. A turn without text contributes an empty string.

    The node rejects an answer that has tool calls, has no text, was truncated,
    or has no message ID. It returns the model's original message, so the
    streamed ID is preserved.
    """
    if isinstance(instructions, str) or not callable(instructions):
        _checked_instructions(instructions)

    async def answer(state: MessagesState, config: RunnableConfig):
        prompt = (
            instructions if isinstance(instructions, str)
            else _checked_instructions(instructions(_recent_questions(state["messages"])))
        )
        result = await model.ainvoke(
            [SystemMessage(content=prompt), *state["messages"]], config=config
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
