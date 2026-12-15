"""Example-owned repair for a misplaced message on approval resume.

agent-framework-ag-ui 1.8.2 resumes an approved tool call through the normal
``Agent.run()`` path, so the approval decision is still a ``user`` message
when the bridge injects its shared-state context "before the last user
message". The framework then swaps the decision for the tool result in
place, and the model request becomes

    assistant(tool_calls) -> user(state context) -> tool(result)

Chat Completions requires every tool result to follow its assistant
``tool_calls`` message directly, so that request is invalid. This middleware
runs at the model boundary and moves such a stranded text-only user message
back to where the bridge puts it on every other turn: directly before the
user message that opened the turn. Nothing else is reordered or dropped.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Sequence
from typing import Any

from agent_framework import ChatContext, ChatMiddleware


def _role(message: Any) -> str:
    role = getattr(message, "role", None)
    return str(getattr(role, "value", role))


def _types(message: Any) -> list[str]:
    return [str(getattr(content, "type", "")) for content in getattr(message, "contents", None) or []]


def _calls(message: Any) -> bool:
    return _role(message) == "assistant" and "function_call" in _types(message)


def _result(message: Any) -> bool:
    return _role(message) == "tool" and "function_result" in _types(message)


def _user_text(message: Any) -> bool:
    types = _types(message)
    return _role(message) == "user" and bool(types) and all(kind == "text" for kind in types)


def restore_tool_adjacency(messages: Sequence[Any]) -> list[Any]:
    """Return ``messages`` with stranded user text moved out of tool exchanges.

    A message is stranded when it is text-only user content that sits after an
    assistant ``function_call`` message (and any of its results) and before
    another tool result. The input sequence is never mutated.
    """
    out: list[Any] = []
    # Index in ``out`` of the user message that opened the current turn, and
    # whether an assistant tool-call exchange is open after it.
    turn_start: int | None = None
    in_exchange = False
    index = 0
    while index < len(messages):
        message = messages[index]
        if in_exchange and _user_text(message):
            run_end = index
            while run_end < len(messages) and _user_text(messages[run_end]):
                run_end += 1
            if run_end < len(messages) and _result(messages[run_end]):
                stranded = list(messages[index:run_end])
                target = turn_start if turn_start is not None else _first_non_system(out)
                out[target:target] = stranded
                if turn_start is not None:
                    turn_start += len(stranded)
                index = run_end
                continue
        if _calls(message):
            in_exchange = True
        elif _result(message):
            pass
        else:
            in_exchange = False
            if _role(message) == "user":
                turn_start = len(out)
        out.append(message)
        index += 1
    return out


def _first_non_system(messages: Sequence[Any]) -> int:
    for position, message in enumerate(messages):
        if _role(message) not in ("system", "developer"):
            return position
    return len(messages)


class ToolAdjacencyMiddleware(ChatMiddleware):
    """Keep tool results adjacent to their calls in every model request."""

    async def process(self, context: ChatContext, call_next: Callable[[], Awaitable[None]]) -> None:
        repaired = restore_tool_adjacency(context.messages)
        if any(a is not b for a, b in zip(repaired, context.messages)):
            context.messages = repaired
        await call_next()
