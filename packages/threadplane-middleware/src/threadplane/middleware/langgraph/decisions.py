"""Model decisions inside a LangGraph run.

A Python port of ``libs/middleware/src/langgraph/decisions`` in the
``@threadplane/middleware`` package. A Python graph and a JavaScript graph send
the decision model the same input and write the same plain records, so the
shared fixtures in ``fixtures/decisions`` drive both test suites.
"""
from __future__ import annotations

import asyncio
import contextvars
import copy
import json
import math
import re
import threading
import time
import uuid
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Literal

from langchain_core.decisions import Choice, Noul, Score

# ---------------------------------------------------------------------------
# The decisions channel
# ---------------------------------------------------------------------------

_DEFAULT_KEEP = 50


def _is_record(entry: Any) -> bool:
    return isinstance(entry, Mapping) and isinstance(entry.get("id"), str)


def _reduce(current: Any, update: Any, keep: int) -> list[dict]:
    merged: list[dict] = (
        [r for r in current if _is_record(r)] if isinstance(current, (list, tuple)) else []
    )
    if update is None:
        incoming: list[Any] = []
    elif isinstance(update, Mapping):
        incoming = [update]
    elif isinstance(update, (list, tuple)):
        incoming = list(update)
    else:
        incoming = []
    for record in incoming:
        if not _is_record(record):
            continue
        record_id = record["id"]
        for at, existing in enumerate(merged):
            if existing["id"] == record_id:
                merged[at] = record
                break
        else:
            merged.append(record)
    if keep <= 0:
        return []
    return merged[len(merged) - keep :] if len(merged) > keep else merged


def decisions_reducer(
    current: list[dict] | None, update: list[dict] | dict | None
) -> list[dict]:
    """Reducer for the ``decisions`` state key.

    Records append; a record whose ``id`` already exists replaces it in place;
    only the newest 50 survive. A single record is a one-element list and
    ``None`` changes nothing. Entries that are not dicts with a string ``id``,
    in the update or in the current list, are skipped rather than raised on.
    Neither input is mutated. Use it in a graph's
    state::

        decisions: Annotated[list[dict], decisions_reducer]
    """
    return _reduce(current, update, _DEFAULT_KEEP)


def decisions_reducer_keeping(
    keep: int,
) -> Callable[[list[dict] | None, list[dict] | dict | None], list[dict]]:
    """``decisions_reducer`` with another cap. ``keep <= 0`` keeps nothing."""

    def reducer(
        current: list[dict] | None, update: list[dict] | dict | None
    ) -> list[dict]:
        return _reduce(current, update, keep)

    return reducer


# ---------------------------------------------------------------------------
# JavaScript-compatible JSON, for measuring the conversation cap
# ---------------------------------------------------------------------------

_SHORT_ESCAPES = {
    '"': '\\"',
    "\\": "\\\\",
    "\b": "\\b",
    "\f": "\\f",
    "\n": "\\n",
    "\r": "\\r",
    "\t": "\\t",
}


def _js_number(value: float | int) -> str:
    """ECMAScript ``Number::toString`` for a Python number."""
    if isinstance(value, int) and abs(value) < 2**53:
        return str(value)
    number = float(value)
    if math.isnan(number) or math.isinf(number):
        return "null"
    if number == 0:
        return "0"
    sign = "-" if number < 0 else ""
    # repr gives the shortest round-trip digits, as ECMAScript requires.
    _, digit_tuple, exponent = Decimal(repr(abs(number))).as_tuple()
    digits = "".join(str(d) for d in digit_tuple).rstrip("0") or "0"
    trailing = len(digit_tuple) - len(digits)
    k = len(digits)
    n = k + int(exponent) + trailing
    if k <= n <= 21:
        text = digits + "0" * (n - k)
    elif 0 < n <= 21:
        text = f"{digits[:n]}.{digits[n:]}"
    elif -6 < n <= 0:
        text = "0." + "0" * (-n) + digits
    else:
        e = n - 1
        mantissa = digits if k == 1 else f"{digits[0]}.{digits[1:]}"
        text = f"{mantissa}e{'+' if e >= 0 else '-'}{abs(e)}"
    return sign + text


_SURROGATE = re.compile("[\ud800-\udfff]")


def _js_string(text: str) -> str:
    if not _SURROGATE.search(text):
        # Without surrogate code points json.dumps spells a string exactly as
        # JSON.stringify does, at C speed.
        return json.dumps(text, ensure_ascii=False)
    out = ['"']
    i = 0
    length = len(text)
    while i < length:
        ch = text[i]
        code = ord(ch)
        if ch in _SHORT_ESCAPES:
            out.append(_SHORT_ESCAPES[ch])
        elif code < 0x20:
            out.append(f"\\u{code:04x}")
        elif 0xD800 <= code <= 0xDBFF and i + 1 < length and 0xDC00 <= ord(text[i + 1]) <= 0xDFFF:
            out.append(ch + text[i + 1])  # a pair held as two code points
            i += 1
        elif 0xD800 <= code <= 0xDFFF:
            out.append(f"\\u{code:04x}")  # a lone surrogate, escaped as JS does
        else:
            out.append(ch)
        i += 1
    out.append('"')
    return "".join(out)


def _js_key(key: Any) -> str:
    if isinstance(key, str):
        return key
    if isinstance(key, bool):
        return "true" if key else "false"
    if key is None:
        return "null"
    if isinstance(key, (int, float)):
        return _js_number(key)
    return str(key)


_CIRCULAR = "[Circular]"


def _js_json(value: Any, _ancestors: frozenset[int] = frozenset()) -> str:
    """Compact JSON text, character for character what ``JSON.stringify`` gives.

    For values whose JSON spelling agrees in both languages this equals
    ``json.dumps(value, separators=(",", ":"), ensure_ascii=False)``. It differs
    where Python's spelling differs: integral floats (``1.0`` is ``1``), small
    floats (``1e-05`` is ``0.00001``), NaN and infinities (``null``) and lone
    surrogates (escaped as ``\\udXXX``).

    It never raises. A value JSON has no spelling for (a datetime, a set, any
    other object) is where Python can differ from JavaScript, which has a JSON
    form for every value: a Pydantic model is spelled as its ``model_dump()``,
    and anything else as the JSON string ``str(value)``. A reference back to an
    enclosing dict or list is spelled ``"[Circular]"``, as in JavaScript.
    """
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, str):
        return _js_string(value)
    if isinstance(value, (int, float)):
        return _js_number(value)
    if isinstance(value, (Mapping, list, tuple)):
        if id(value) in _ancestors:
            return _js_string(_CIRCULAR)
        inner = _ancestors | {id(value)}
        if isinstance(value, Mapping):
            return "{" + ",".join(
                f"{_js_string(_js_key(k))}:{_js_json(v, inner)}" for k, v in value.items()
            ) + "}"
        return "[" + ",".join(_js_json(v, inner) for v in value) + "]"
    dump = getattr(value, "model_dump", None)
    if callable(dump):
        try:
            return _js_json(dump(), _ancestors)
        except Exception:
            pass
    return _js_string(str(value))


def _utf16_length(text: str) -> int:
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


# ---------------------------------------------------------------------------
# conversation_state
# ---------------------------------------------------------------------------

_DEFAULT_LAST = 8
_DEFAULT_MAX_CHARS = 16000

_ROLES = {
    "human": "user",
    "user": "user",
    "ai": "assistant",
    "assistant": "assistant",
    "tool": "tool",
}

# Python's message chunks report their class name as ``type``; JavaScript's
# ``getType()`` gives the plain kind for chunks too.
_CHUNK_KINDS = {
    "HumanMessageChunk": "human",
    "AIMessageChunk": "ai",
    "ToolMessageChunk": "tool",
    "SystemMessageChunk": "system",
}

_MISSING = object()


def _get(source: Any, key: str, default: Any = None) -> Any:
    if isinstance(source, Mapping):
        return source.get(key, default)
    return getattr(source, key, default)


def _kind_of(message: Any) -> str | None:
    for key in ("type", "role"):
        kind = _get(message, key)
        if isinstance(kind, str):
            if isinstance(message, Mapping):
                return kind  # a plain dict is read as given, as in JavaScript
            return _CHUNK_KINDS.get(kind, kind)
    return None


def _placeholder(kind: str) -> str:
    return f"[{kind[:-4] if kind.endswith('_url') else kind}]"


def _flatten(content: Any) -> str:
    if isinstance(content, str):
        return content
    if not isinstance(content, (list, tuple)):
        return ""
    parts: list[str] = []
    for block in content:
        if isinstance(block, str):
            parts.append(block)
        elif not isinstance(block, Mapping):
            parts.append("[unknown]")
        elif block.get("type") == "text":
            text = block.get("text")
            parts.append(text if isinstance(text, str) else "")
        else:
            kind = block.get("type")
            parts.append(_placeholder(kind) if isinstance(kind, str) else "[unknown]")
    return " ".join(parts)


def _js_to_string(value: Any) -> str:
    """``String(value ?? '')`` for the values a tool-call name can hold."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return "NaN" if isinstance(value, float) and math.isnan(value) else _js_number(value)
    return str(value)


def _tool_call(call: Any) -> dict:
    out: dict[str, Any] = {"name": _js_to_string(_get(call, "name"))}
    args = _get(call, "args", _MISSING) if call is not None else _MISSING
    if args is not _MISSING:
        out["args"] = args
    return out


def _to_message(raw: Any) -> dict | None:
    if raw is None or isinstance(raw, (str, int, float, bool)):
        return None
    kind = _kind_of(raw)
    role = _ROLES.get(kind) if kind is not None else None
    if role is None:
        return None
    content = _flatten(_get(raw, "content"))
    calls = _get(raw, "tool_calls")
    if calls is None:
        calls = _get(raw, "toolCalls")
    tool_calls = [_tool_call(c) for c in calls] if isinstance(calls, (list, tuple)) else []
    message: dict[str, Any] = {"role": role, "content": content}
    if tool_calls:
        message["toolCalls"] = tool_calls
    return message


def _fits(messages: list[dict], max_chars: int) -> bool:
    return _utf16_length(_js_json(messages)) <= max_chars


def _trimmed(message: dict, max_chars: int) -> dict:
    """``message`` with its content shortened to ``max_chars + 1`` UTF-16 code
    units when longer. Such a message can never fit whole, and a cut of it is at
    most that long, so the output is unchanged; the cost of measuring a very
    large tool result no longer grows with its size."""
    content = message["content"]
    limit = max(0, int(max_chars) + 1) if math.isfinite(max_chars) else None
    if limit is None or len(content) <= limit // 2:
        return message  # at most ``limit`` code units, since one code point is one or two
    units = content.encode("utf-16-le", "surrogatepass")
    if len(units) <= 2 * limit:
        return message
    return {**message, "content": units[: 2 * limit].decode("utf-16-le", "surrogatepass")}


def _cut(content: str, length: int) -> str:
    """``content`` cut to ``length`` UTF-16 code units, backing off a split
    surrogate pair, plus ``…``."""
    units = content.encode("utf-16-le", "surrogatepass")
    end = length
    if end > 0:
        code = int.from_bytes(units[2 * end - 2 : 2 * end], "little")
        if 0xD800 <= code <= 0xDBFF:
            end -= 1
    return units[: 2 * end].decode("utf-16-le", "surrogatepass") + "…"


def _fit_one(message: dict, max_chars: int) -> dict | None:
    if _fits([message], max_chars):
        return message

    def attempt(n: int) -> dict:
        return {**message, "content": _cut(message["content"], n)}

    if not _fits([attempt(0)], max_chars):
        return None
    low, high = 0, _utf16_length(message["content"])
    while low < high:
        mid = (low + high + 1) // 2
        if _fits([attempt(mid)], max_chars):
            low = mid
        else:
            high = mid - 1
    return attempt(low)


def conversation_state(
    messages: Sequence[Any], *, last: int = _DEFAULT_LAST, max_chars: int = _DEFAULT_MAX_CHARS
) -> list[dict]:
    """Turn chat messages into one canonical plain-JSON form.

    Accepts LangChain message objects and plain dicts (with ``type`` or
    ``role``). Human, assistant and tool messages become
    ``{"role", "content", "toolCalls"?}``; system and unrecognised messages are
    dropped; non-text content blocks become placeholders such as ``[image]``.
    The newest ``last`` are kept, and the compact JSON never exceeds
    ``max_chars`` UTF-16 code units, measured as JavaScript's
    ``JSON.stringify(...).length``: the oldest whole message goes first, then
    the last message is cut and ended with ``…``, then its tool calls are
    dropped. The result is identical to the JavaScript ``conversationState``.
    """
    if last <= 0:
        return []
    converted = (_to_message(m) for m in messages)
    kept = [_trimmed(m, max_chars) for m in [m for m in converted if m is not None][-last:]]
    # The window's JSON is "[" + the messages' JSON joined by "," + "]", so it
    # is measured from each message's length rather than serialized again.
    lengths = [_utf16_length(_js_json(m)) for m in kept]
    total = sum(lengths) + len(lengths) + 1
    while len(kept) > 1 and total > max_chars:
        kept.pop(0)
        total -= lengths.pop(0) + 1
    if not kept or total <= max_chars:
        return kept
    only = kept[0]
    fitted = _fit_one(only, max_chars)
    if fitted is None:
        fitted = _fit_one({"role": only["role"], "content": only["content"]}, max_chars)
    return [fitted] if fitted is not None and _fits([fitted], max_chars) else []


# ---------------------------------------------------------------------------
# Questions and answers
# ---------------------------------------------------------------------------


def compile_questions(questions: Mapping[str, dict]) -> dict[str, Any]:
    """Compile neutral questions to ``langchain_core.decisions`` question
    instances (``Noul``, ``Choice``, ``Score``), in the questions' order.

    A yes/no question gets ``criteria`` only when both ``yes`` and ``no`` are
    given. ``None`` counts as not given, as in ``define_decision``.
    """
    compiled: dict[str, Any] = {}
    for qid, question in questions.items():
        kind = question["type"]
        if kind == "yesNo":
            if question.get("yes") is not None and question.get("no") is not None:
                compiled[qid] = Noul(
                    instructions=question["ask"],
                    criteria={"true": question["yes"], "false": question["no"]},
                )
            else:
                compiled[qid] = Noul(instructions=question["ask"])
        elif kind == "choice":
            compiled[qid] = Choice(
                instructions=question["ask"], criteria=dict(question["options"])
            )
        else:
            compiled[qid] = Score(
                instructions=question["ask"], criteria=list(question["levels"])
            )
    return compiled


def _fail(qid: str, why: str) -> ValueError:
    return ValueError(f'Decision answer for question "{qid}" {why}')


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_finite_number(value: Any) -> bool:
    return _is_number(value) and math.isfinite(value)


def _plain_answer(raw: Any) -> Mapping[str, Any] | None:
    if isinstance(raw, Mapping):
        return raw
    dump = getattr(raw, "model_dump", None)
    if callable(dump):
        dumped = dump()
        return dumped if isinstance(dumped, Mapping) else None
    return None


def _probabilities_of(qid: str, raw: Mapping[str, Any]) -> dict[str, Any]:
    probabilities = raw.get("probabilities")
    if not isinstance(probabilities, Mapping):
        raise _fail(qid, "has no probabilities")
    # Python's ScoreAnswer keys levels by int; records hold JSON object keys.
    keyed = {_js_key(k): v for k, v in probabilities.items()}
    for key, value in keyed.items():
        if not _is_finite_number(value):
            raise _fail(qid, f'has a probability for "{key}" that is not a finite number')
    return keyed


def _with_confidence(answer: dict, raw: Mapping[str, Any]) -> dict:
    """A confidence that is not a finite number is treated as absent."""
    confidence = raw.get("confidence")
    if _is_finite_number(confidence):
        answer["confidence"] = confidence
    return answer


def read_answers(questions: Mapping[str, dict], answers: Any) -> dict[str, dict]:
    """Map a decision model's answers back to neutral answer dicts.

    Answers may be Pydantic objects or dicts. The result follows the order of
    ``questions``; answers for undeclared ids are ignored. Raises ``ValueError``
    when an id is missing, an answer has the wrong type, a choice is not a
    declared option, or a required value (a probability, an option or level
    probability, or a score) is absent or not a finite number.
    """
    if not isinstance(answers, Mapping):
        raise TypeError("Decision response has no answers mapping")
    result: dict[str, dict] = {}
    for qid, question in questions.items():
        raw = _plain_answer(answers.get(qid))
        if raw is None:
            raise _fail(qid, "is missing")
        kind = question["type"]
        got = raw.get("type")
        if kind == "yesNo":
            if got != "noul":
                raise _fail(qid, f'has type "{got}", expected "noul"')
            if not _is_finite_number(raw.get("noul")):
                raise _fail(qid, "has no finite numeric noul")
            result[qid] = {"type": "yesNo", "probability": raw["noul"]}
        elif kind == "choice":
            if got != "choice":
                raise _fail(qid, f'has type "{got}", expected "choice"')
            picked = raw.get("choice")
            if not isinstance(picked, str) or picked not in question["options"]:
                raise _fail(qid, f'chose "{picked}", which is not a declared option')
            result[qid] = _with_confidence(
                {
                    "type": "choice",
                    "choice": picked,
                    "probabilities": _probabilities_of(qid, raw),
                },
                raw,
            )
        else:
            if got != "score":
                raise _fail(qid, f'has type "{got}", expected "score"')
            if not _is_finite_number(raw.get("score")):
                raise _fail(qid, "has no finite numeric score")
            # Score probabilities are keyed by the zero-based level positions as
            # strings ("0" is the lowest level).
            result[qid] = _with_confidence(
                {
                    "type": "score",
                    "score": raw["score"],
                    "probabilities": _probabilities_of(qid, raw),
                },
                raw,
            )
    return result


# ---------------------------------------------------------------------------
# decide / adecide
# ---------------------------------------------------------------------------

_DEFAULT_TIMEOUT_MS = 2000
_MAX_TIMER_MS = 2**31 - 1
_STATUSES = frozenset({"acted", "suggested", "abstained", "failed"})


class _TimedOut(Exception):
    """Raised internally when the timeout this module imposed expired."""


def _timeout_seconds(timeout_ms: float | None) -> float | None:
    """The timeout in seconds, or ``None`` for none. Raises on zero or less."""
    if timeout_ms is None:
        return None
    if not math.isfinite(timeout_ms) or timeout_ms > _MAX_TIMER_MS:
        return None
    if timeout_ms <= 0:
        raise ValueError(f"decide: timeout_ms must be positive, got {timeout_ms}")
    return timeout_ms / 1000


def _timeout_error(timeout_ms: float) -> TimeoutError:
    return TimeoutError(f"Decision model did not answer within {timeout_ms} ms")


def _model_of(model: Any) -> Any:
    if isinstance(model, type):
        return model()  # a class is a factory, though it has an ``invoke``
    if hasattr(model, "invoke") or hasattr(model, "ainvoke"):
        return model
    if callable(model):
        return model()
    return model


def _request(definition: Mapping[str, Any], input: Any) -> dict:
    return {"state": input, "questions": compile_questions(definition["questions"])}


def _evaluate(definition: Mapping[str, Any], response: Any) -> tuple[dict, dict]:
    answers = read_answers(definition["questions"], _get(response, "answers"))
    resolve = definition.get("resolve")
    resolved = resolve(answers) if resolve is not None else {"status": "acted"}
    if not isinstance(resolved, Mapping) or resolved.get("status") not in _STATUSES:
        raise TypeError(
            f'Decision "{definition.get("name")}" resolve returned {resolved!r}, '
            "which is not an outcome"
        )
    return answers, dict(resolved)


def _input_tokens_of(usage: Any) -> int | float | None:
    if usage is None or isinstance(usage, (str, int, float, bool)):
        return None
    for key in ("input_tokens", "inputTokens"):
        value = _get(usage, key)
        if _is_number(value) and math.isfinite(value):
            return value
    return None


def _string_field(response: Any, *keys: str) -> str | None:
    if response is None:
        return None
    for key in keys:
        value = _get(response, key)
        if isinstance(value, str):
            return value
    return None


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _latency_ms(started: float) -> int:
    return max(0, int((time.perf_counter() - started) * 1000 + 0.5))


def _record(
    definition: Mapping[str, Any],
    response: Any,
    answers: dict | None,
    outcome: dict,
    latency_ms: int,
    correlate: Mapping[str, str] | None,
    include_questions: bool,
) -> dict:
    model = _string_field(response, "model")
    request_id = _string_field(response, "requestId", "request_id")
    input_tokens = None
    if response is not None:
        # LangChain JS reports usage as ``usage_metadata``; prefer ``usage``.
        input_tokens = _input_tokens_of(_get(response, "usage"))
        if input_tokens is None:
            input_tokens = _input_tokens_of(_get(response, "usage_metadata"))
    correlate = correlate or {}
    record: dict[str, Any] = {"id": str(uuid.uuid4())}
    if definition.get("name") is not None:  # JavaScript's undefined name drops out of JSON
        record["name"] = definition["name"]
    if definition.get("version") is not None:
        record["version"] = definition["version"]
    record["site"] = "run"
    record["answers"] = answers if answers is not None else {}
    record["outcome"] = outcome
    if model is not None:
        record["model"] = model
    if request_id is not None:
        record["requestId"] = request_id
    record["latencyMs"] = latency_ms
    if input_tokens is not None:
        record["inputTokens"] = input_tokens
    record["at"] = _now()
    if correlate.get("messageId") is not None:
        record["messageId"] = correlate["messageId"]
    if correlate.get("toolCallId") is not None:
        record["toolCallId"] = correlate["toolCallId"]
    if include_questions:
        record["questions"] = copy.deepcopy(dict(definition["questions"]))
    return record


def _invoke_within(model: Any, request: dict, config: Any, timeout: float | None) -> Any:
    """Call ``model.invoke`` and wait at most ``timeout`` seconds.

    With a timeout the call runs in a daemon thread carrying the caller's
    ``contextvars`` context, so LangChain callbacks and tracing still nest. A
    thread that outlives the timeout is abandoned: it runs to completion in the
    background and whatever it returns or raises is discarded silently.
    """
    if timeout is None:
        return model.invoke(request, config=config)
    context = contextvars.copy_context()
    outcome: dict[str, Any] = {}
    done = threading.Event()

    def run() -> None:
        try:
            outcome["value"] = context.run(model.invoke, request, config=config)
        except BaseException as error:  # handed to the caller, or dropped once abandoned
            outcome["error"] = error
        finally:
            done.set()

    threading.Thread(target=run, name="threadplane-decide", daemon=True).start()
    if not done.wait(timeout):
        raise _TimedOut
    if "error" in outcome:
        raise outcome["error"]
    return outcome["value"]


def _caller_cancelling() -> bool:
    """Whether the current task is being cancelled by whoever awaits it."""
    task = asyncio.current_task()
    return task is not None and task.cancelling() > 0


def _discard(call: asyncio.Future) -> None:
    """Retrieve an abandoned call's exception so asyncio does not report it."""
    if not call.cancelled():
        call.exception()


def _abandon(call: asyncio.Future) -> None:
    """Cancel a model call and stop waiting for it.

    A call that catches its cancellation and keeps working runs on in the
    background; whatever it returns or raises is discarded silently.
    """
    call.cancel()
    call.add_done_callback(_discard)


async def _ainvoke_within(model: Any, request: dict, config: Any, timeout: float | None) -> Any:
    """Await ``model.ainvoke``, at most ``timeout`` seconds.

    With a timeout the call runs as its own task, in a copy of the caller's
    ``contextvars`` context, and is raced against the deadline. At the deadline
    the call is cancelled and abandoned, so a model that catches cancellation
    and keeps working cannot hold the caller past the timeout. Cancelling the
    caller cancels the call too.
    """
    if timeout is None:
        return await model.ainvoke(request, config=config)
    call = asyncio.ensure_future(model.ainvoke(request, config=config))
    try:
        finished, _ = await asyncio.wait({call}, timeout=timeout)
    except asyncio.CancelledError:
        _abandon(call)
        raise
    if not finished:
        _abandon(call)
        raise _TimedOut
    return call.result()


def _failed(
    error: BaseException, on_error: str, timeout_ms: float | None
) -> tuple[dict, BaseException]:
    """The failed outcome for ``error`` and the error to report on the result
    (a ``TimeoutError`` for a timeout), or re-raise it when ``on_error`` is
    throw."""
    timed_out = isinstance(error, _TimedOut)
    if on_error == "throw":
        if timed_out:
            raise _timeout_error(timeout_ms) from None  # type: ignore[arg-type]
        raise error
    cause = _timeout_error(timeout_ms) if timed_out else error  # type: ignore[arg-type]
    return {"status": "failed", "reason": "timeout" if timed_out else "error"}, cause


def _result(record: dict, answers: dict | None, outcome: dict, error: BaseException | None) -> dict:
    result = {"record": record, "answers": answers, "outcome": outcome}
    if error is not None:
        result["error"] = error
    return result


def decide(
    definition: Mapping[str, Any],
    *,
    input: Any,
    model: Any,
    config: Any = None,
    timeout_ms: float | None = _DEFAULT_TIMEOUT_MS,
    on_error: Literal["fallback", "throw"] = "fallback",
    correlate: Mapping[str, str] | None = None,
    include_questions: bool = False,
) -> dict:
    """Ask a decision model the definition's questions about ``input``.

    Compiles the questions, calls ``model.invoke({"state": input, "questions":
    ...}, config=config)``, runs the definition's ``resolve`` over the neutral
    answers and returns ``{"record", "answers", "outcome"}`` (plus ``"error"``
    when it failed open). It writes nothing
    itself: return ``{"decisions": [record]}`` from the node. The record never
    holds the input.

    ``model`` is a decision model or a zero-argument callable returning one,
    called inside the fail-open guard. Pass the node's ``config`` so the model's
    run nests under the node in traces.

    With ``on_error="fallback"`` (the default) a model error, a timeout, a
    missing or malformed answer, or a failing ``resolve`` returns
    ``outcome={"status": "failed", "reason": "error" | "timeout"}``,
    ``answers=None`` and a record whose ``answers`` is ``{}``, and the
    result's ``"error"`` holds the swallowed exception (a ``TimeoutError`` for
    a timeout); it is absent on success and never written to the record. With
    ``on_error="throw"`` the exception propagates (a timeout as
    ``TimeoutError``).

    ``timeout_ms`` (default 2000) bounds the call; ``None``, a non-finite value
    or one above 2**31-1 sets none, and zero or a negative value raises
    ``ValueError`` before the model is called. To enforce it, ``model.invoke``
    runs in a worker thread with the caller's context. A call that outlives the
    timeout is abandoned, not stopped: the thread finishes in the background and
    its result or exception is discarded.
    """
    timeout = _timeout_seconds(timeout_ms)
    response: Any = None
    latency: int | None = None
    failure: BaseException | None = None
    started = time.perf_counter()
    try:
        resolved_model = _model_of(model)
        response = _invoke_within(
            resolved_model, _request(definition, input), config, timeout
        )
        latency = _latency_ms(started)
        answers, outcome = _evaluate(definition, response)
    except Exception as error:
        if latency is None:
            latency = _latency_ms(started)
        answers = None
        outcome, failure = _failed(error, on_error, timeout_ms)
    record = _record(
        definition, response, answers, outcome, latency, correlate, include_questions
    )
    return _result(record, answers, outcome, failure)


async def adecide(
    definition: Mapping[str, Any],
    *,
    input: Any,
    model: Any,
    config: Any = None,
    timeout_ms: float | None = _DEFAULT_TIMEOUT_MS,
    on_error: Literal["fallback", "throw"] = "fallback",
    correlate: Mapping[str, str] | None = None,
    include_questions: bool = False,
) -> dict:
    """The async ``decide``: calls ``model.ainvoke`` and returns no later than
    the timeout.

    Behaves exactly like ``decide``. Cancelling the calling task always
    propagates ``asyncio.CancelledError``, in both ``on_error`` modes, and
    produces no record: a task already being cancelled raises before the model
    is called, and a cancellation during the call wins over whatever the model
    raises or returns in response. A ``CancelledError`` the model raises while
    the caller is not cancelling counts as a model error. At the timeout the
    model call is cancelled and left behind: a model that catches that
    cancellation and keeps working, or answers anyway, does not delay the
    result and is still recorded as a timeout. A task whose earlier
    cancellation was caught without ``uncancel()`` still counts as being
    cancelled, so ``adecide`` raises ``CancelledError`` in it.
    """
    if _caller_cancelling():
        raise asyncio.CancelledError()
    timeout = _timeout_seconds(timeout_ms)
    response: Any = None
    latency: int | None = None
    failure: BaseException | None = None
    started = time.perf_counter()
    try:
        try:
            resolved_model = _model_of(model)
            response = await _ainvoke_within(
                resolved_model, _request(definition, input), config, timeout
            )
        except asyncio.CancelledError as cancelled:
            if _caller_cancelling():
                raise
            raise RuntimeError("Decision model call was cancelled") from cancelled
        except Exception as error:
            if _caller_cancelling():
                raise asyncio.CancelledError() from error
            raise
        if _caller_cancelling():
            raise asyncio.CancelledError()
        latency = _latency_ms(started)
        answers, outcome = _evaluate(definition, response)
    except Exception as error:
        if latency is None:
            latency = _latency_ms(started)
        answers = None
        outcome, failure = _failed(error, on_error, timeout_ms)
    record = _record(
        definition, response, answers, outcome, latency, correlate, include_questions
    )
    return _result(record, answers, outcome, failure)


__all__ = [
    "adecide",
    "compile_questions",
    "conversation_state",
    "decide",
    "decisions_reducer",
    "decisions_reducer_keeping",
    "read_answers",
]
