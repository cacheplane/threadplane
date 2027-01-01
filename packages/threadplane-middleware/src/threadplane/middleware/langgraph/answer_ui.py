"""Experimental final node for a dedicated interactive answer route."""

from collections.abc import Awaitable, Callable
from inspect import isawaitable

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage, ChatMessage, HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import MessagesState

from threadplane.middleware.answer_ui import AnswerUi, PreparedAnswerUi, create_answer_ui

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


def answer_ui_messages(
    *, messages: list[BaseMessage], prepared: PreparedAnswerUi, system: str | None = None,
) -> list[BaseMessage]:
    """Build input for a single model call. Keep tools and multipart history intact."""
    return _with_system(messages, _checked_instructions(prepared.instructions), system)


def _with_system(
    messages: list[BaseMessage], instructions: str, system: str | None = None,
) -> list[BaseMessage]:
    if messages and isinstance(messages[0], SystemMessage):
        first = messages[0]
        extra = "\n\n".join(filter(None, [system if system != first.text else None, instructions]))
        content = ("\n\n".join(filter(None, [first.content, extra]))
                   if isinstance(first.content, str)
                   else [*first.content, {"type": "text", "text": extra}])
        return [first.model_copy(update={"content": content}), *messages[1:]]
    return [SystemMessage(content="\n\n".join(filter(None, [system, instructions]))), *messages]


def answer_ui_node(
    model: BaseChatModel,
    instructions: str | Callable[[list[str]], str] | None = None,
    *,
    ui: AnswerUi | None = None,
    system: str | None = None,
    selection: Callable[[MessagesState, RunnableConfig], object] | None = None,
    context: Callable[[MessagesState, RunnableConfig], dict | None] | None = None,
    tool_selections: Callable[[MessagesState, RunnableConfig], list] | None = None,
    on_prepare: Callable | None = None,
    compile_message: Callable[[str], Awaitable[None] | None] | None = None,
):
    """Use an unbound model. Only the original assistant message enters history.

    Omit instructions for core only or supply a configured UI with optional
    private turn callbacks. Also accepts static instructions or a synchronous resolver receiving up to three
    recent user turns in chronological order, each limited to its last 8,192
    Unicode code points of text. A turn without text contributes an empty string.

    The node rejects an answer that has tool calls, has no text, was truncated,
    or has no message ID. It returns the model's original message, so the
    streamed ID is preserved.
    """
    if instructions is None:
        ui = ui or create_answer_ui()
    elif any(option is not None for option in (ui, system, selection, context, tool_selections, on_prepare)):
        raise ValueError("Choose static instructions, a resolver or configured Answer UI")
    elif not callable(instructions):
        _checked_instructions(instructions)

    async def answer(state: MessagesState, config: RunnableConfig):
        if ui is not None:
            prepared = ui.prepare(
                context=context(state, config) if context else None,
                selection=selection(state, config) if selection else None,
                tool_selections=tool_selections(state, config) if tool_selections else (),
            )
            if on_prepare is not None:
                on_prepare(prepared.diagnostics)
            inputs = answer_ui_messages(messages=state["messages"], system=system, prepared=prepared)
        else:
            prompt = (instructions if isinstance(instructions, str)
                      else _checked_instructions(instructions(_recent_questions(state["messages"]))))
            inputs = [SystemMessage(content=prompt), *state["messages"]]
        result = await model.ainvoke(inputs, config=config)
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
