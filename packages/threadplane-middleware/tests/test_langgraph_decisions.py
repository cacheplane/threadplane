from __future__ import annotations

import asyncio
import contextvars
import gc
import inspect
import json
import math
import re
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any, TypedDict

import pytest
from langchain_core.decisions import (
    BaseDecisionModel,
    Choice,
    ChoiceAnswer,
    ClassifierResponse,
    Noul,
    NoulAnswer,
    Score,
    ScoreAnswer,
)
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.graph import END, START, StateGraph

from threadplane.middleware.langgraph import (
    adecide,
    compile_questions,
    conversation_state,
    decide,
    decisions_reducer,
    decisions_reducer_keeping,
)
from threadplane.middleware.langgraph.decisions import _js_json, read_answers

_FIXTURES = Path(__file__).parents[3] / "fixtures" / "decisions"


def _cases(name: str) -> list[dict]:
    return json.loads((_FIXTURES / name).read_text(encoding="utf-8"))["cases"]


def _params(name: str):
    return [pytest.param(case, id=case["name"]) for case in _cases(name)]


_NON_FINITE = {"NaN": math.nan, "Infinity": math.inf, "-Infinity": -math.inf}


def _revive(value: Any) -> Any:
    """JSON has no spelling for NaN or the infinities, so the fixture writes them as strings."""
    if isinstance(value, str) and value in _NON_FINITE:
        return _NON_FINITE[value]
    if isinstance(value, list):
        return [_revive(v) for v in value]
    if isinstance(value, dict):
        return {k: _revive(v) for k, v in value.items()}
    return value


_INVALID_ANSWERS = json.loads((_FIXTURES / "questions.json").read_text(encoding="utf-8"))[
    "invalidAnswers"
]["cases"]


def _js_length(value: Any) -> int:
    """``JSON.stringify(value).length``: compact JSON in UTF-16 code units."""
    return len(_js_json(value).encode("utf-16-le", "surrogatepass")) // 2


# ---------------------------------------------------------------------------
# compile_questions / read_answers
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("case", _params("questions.json"))
def test_compile_questions_fixture(case):
    compiled = compile_questions(case["neutral"])
    assert {qid: q.model_dump(exclude_none=True) for qid, q in compiled.items()} == case[
        "compiled"
    ]
    kinds = {"noul": Noul, "choice": Choice, "score": Score}
    for qid, question in compiled.items():
        assert isinstance(question, kinds[case["compiled"][qid]["type"]])


def test_compile_questions_keeps_order():
    case = next(c for c in _cases("questions.json") if c["name"] == "several questions keep their order")
    assert list(compile_questions(case["neutral"])) == ["b", "a"]


@pytest.mark.parametrize(
    "case", [p for p in _params("questions.json") if "providerAnswers" in p.values[0]]
)
def test_read_answers_fixture(case):
    assert read_answers(case["neutral"], case["providerAnswers"]) == case["answers"]


_QUESTIONS = {
    "kind": {"type": "choice", "ask": "q", "options": {"a": "A", "b": "B"}},
    "urgent": {"type": "yesNo", "ask": "q"},
}


def test_read_answers_order_and_extras():
    out = read_answers(
        _QUESTIONS,
        {
            "extra": {"type": "noul", "noul": 1},
            "urgent": {"type": "noul", "noul": 0.5},
            "kind": {"type": "choice", "choice": "a", "probabilities": {"a": 1, "b": 0}},
        },
    )
    assert list(out) == ["kind", "urgent"]
    assert out["kind"] == {"type": "choice", "choice": "a", "probabilities": {"a": 1, "b": 0}}


def test_read_answers_missing_id():
    with pytest.raises(ValueError, match='"kind"'):
        read_answers(_QUESTIONS, {"urgent": {"type": "noul", "noul": 1}})


def test_read_answers_wrong_type():
    with pytest.raises(ValueError, match='"kind"'):
        read_answers(
            _QUESTIONS,
            {"kind": {"type": "noul", "noul": 1}, "urgent": {"type": "noul", "noul": 1}},
        )


def test_read_answers_undeclared_choice():
    with pytest.raises(ValueError, match='"kind".*zzz'):
        read_answers(
            _QUESTIONS,
            {
                "kind": {"type": "choice", "choice": "zzz", "probabilities": {}},
                "urgent": {"type": "noul", "noul": 1},
            },
        )


def test_read_answers_omits_absent_or_none_confidence():
    questions = {"s": {"type": "score", "ask": "q", "levels": ["a", "b"]}}
    for raw in (
        {"type": "score", "score": 0.5, "probabilities": {"a": 0.5, "b": 0.5}},
        {"type": "score", "score": 0.5, "probabilities": {"a": 0.5, "b": 0.5}, "confidence": None},
    ):
        assert "confidence" not in read_answers(questions, {"s": raw})["s"]


@pytest.mark.parametrize(
    ("questions", "raw", "message"),
    [
        (_QUESTIONS, {"type": "choice", "choice": "a"}, "no probabilities"),
        ({"u": {"type": "yesNo", "ask": "q"}}, {"type": "noul", "noul": "0.5"}, "numeric noul"),
        ({"u": {"type": "yesNo", "ask": "q"}}, {"type": "noul", "noul": True}, "numeric noul"),
        ({"u": {"type": "yesNo", "ask": "q"}}, {"type": "noul"}, "numeric noul"),
        (
            {"s": {"type": "score", "ask": "q", "levels": ["a", "b"]}},
            {"type": "score", "score": None, "probabilities": {}},
            "numeric score",
        ),
    ],
)
def test_read_answers_rejects_malformed(questions, raw, message):
    qid = next(iter(questions))
    answers = {qid: raw, "urgent": {"type": "noul", "noul": 1}}
    with pytest.raises(ValueError, match=message):
        read_answers(questions, answers)


def test_questions_fixture_has_every_case():
    assert len(_cases("questions.json")) >= 5
    assert len([c for c in _cases("questions.json") if "providerAnswers" in c]) >= 4
    assert len(_INVALID_ANSWERS) >= 7


@pytest.mark.parametrize("case", [pytest.param(c, id=c["name"]) for c in _INVALID_ANSWERS])
def test_read_answers_rejects_invalid_fixture_answers(case):
    with pytest.raises(ValueError) as raised:
        read_answers(case["neutral"], _revive(case["providerAnswers"]))
    assert case["error"] in str(raised.value)


def test_read_answers_omits_a_non_finite_confidence():
    questions = {"s": {"type": "score", "ask": "q", "levels": ["a", "b"]}}
    for confidence in (math.nan, math.inf):
        raw = {"type": "score", "score": 0.5, "probabilities": {"0": 0.5, "1": 0.5}, "confidence": confidence}
        assert "confidence" not in read_answers(questions, {"s": raw})["s"]


def test_decide_records_a_failure_for_a_non_finite_answer():
    response = {**_GOOD, "answers": {**_GOOD["answers"], "urgent": {"type": "noul", "noul": math.nan}}}
    for result in _both(_DEF, input=1, model=FakeModel(response)):
        _assert_failed(result, "error")
        assert "finite" in str(result["error"])


def test_read_answers_accepts_pydantic_answers():
    out = read_answers(
        {**_QUESTIONS, "depth": {"type": "score", "ask": "q", "levels": ["lo", "hi"]}},
        {
            "kind": ChoiceAnswer(type="choice", choice="b", probabilities={"a": 0.1, "b": 0.9}, confidence=0.8),
            "urgent": NoulAnswer(type="noul", noul=0.4),
            "depth": ScoreAnswer(
                type="score",
                score=0.7,
                legend={0: "lo", 1: "hi"},
                probabilities={0: 0.3, 1: 0.7},
                confidence=0.6,
            ),
        },
    )
    assert out == {
        "kind": {"type": "choice", "choice": "b", "probabilities": {"a": 0.1, "b": 0.9}, "confidence": 0.8},
        "urgent": {"type": "yesNo", "probability": 0.4},
        # Python's ScoreAnswer keys levels by int; records hold JSON object keys.
        "depth": {"type": "score", "score": 0.7, "probabilities": {"0": 0.3, "1": 0.7}, "confidence": 0.6},
    }


# ---------------------------------------------------------------------------
# conversation_state
# ---------------------------------------------------------------------------


def _to_instance(message: dict) -> Any:
    content = message.get("content")
    kind = message.get("type")
    if kind == "human":
        return HumanMessage(content=content)
    if kind == "ai":
        return AIMessage(content=content, tool_calls=message.get("tool_calls") or [])
    if kind == "tool":
        return ToolMessage(content=content, tool_call_id="call")
    if kind == "system":
        return SystemMessage(content=content)
    return message


def _options(case: dict) -> dict:
    options = case["options"]
    out = {}
    if "last" in options:
        out["last"] = options["last"]
    if "maxChars" in options:
        out["max_chars"] = options["maxChars"]
    return out


@pytest.mark.parametrize("case", _params("conversation-state.json"))
def test_conversation_state_from_dicts(case):
    assert conversation_state(case["messages"], **_options(case)) == case["expected"]


@pytest.mark.parametrize("case", _params("conversation-state.json"))
def test_conversation_state_from_langchain_messages(case):
    messages = [_to_instance(m) for m in case["messages"]]
    assert conversation_state(messages, **_options(case)) == case["expected"]


def test_conversation_state_output_fits_the_cap():
    for case in _cases("conversation-state.json"):
        max_chars = case["options"].get("maxChars", 16000)
        out = conversation_state(case["messages"], **_options(case))
        assert _js_length(out) <= max_chars
        compact = json.dumps(out, separators=(",", ":"), ensure_ascii=False)
        assert len(compact.encode("utf-16-le")) // 2 <= max_chars


_MIXED = [
    {"type": "human", "content": "héllo 😀 wörld 😀 😀"},
    {
        "type": "ai",
        "content": "sure 😀",
        "tool_calls": [{"name": "lookup", "args": {"q": 'a "quoted" \\ value 😀'}}],
    },
    {"type": "tool", "content": "result\nwith newline 😀😀😀"},
]


def test_conversation_state_fits_every_cap_for_a_mixed_conversation():
    full = _js_length(conversation_state(_MIXED))
    for max_chars in range(2, full + 1):
        out = conversation_state(_MIXED, max_chars=max_chars)
        assert _js_length(out) <= max_chars
        for message in out:
            # No cut splits a surrogate pair: every content encodes as strict UTF-16.
            message["content"].encode("utf-16-le")
            assert not re.search("[\ud800-\udbff]…$", message["content"])


@pytest.mark.parametrize(
    ("messages", "max_chars", "expected"),
    [
        # Expected values printed by the JavaScript conversationState for the same input.
        ([{"type": "human", "content": "ab😀cd"}], 33, [{"role": "user", "content": "ab…"}]),
        ([{"type": "human", "content": "ab😀cd"}], 34, [{"role": "user", "content": "ab…"}]),
        ([{"type": "human", "content": "ab😀cd"}], 35, [{"role": "user", "content": "ab😀…"}]),
        ([{"type": "human", "content": "ab😀cd"}], 36, [{"role": "user", "content": "ab😀cd"}]),
        (_MIXED, 54, [{"role": "tool", "content": "result\nwith newline 😀…"}]),
        (_MIXED, 56, [{"role": "tool", "content": "result\nwith newline 😀😀…"}]),
    ],
)
def test_conversation_state_cut_backs_off_a_split_pair_as_javascript_does(messages, max_chars, expected):
    # Backing off keeps the search monotone: without it the cut before a pair's
    # second half (an escaped lone surrogate, six units) does not fit, and the
    # search settles on a shorter cut than JavaScript's.
    assert conversation_state(messages, max_chars=max_chars) == expected


def test_conversation_state_measures_utf16_code_units():
    # 😀 is two code units, so this content is 4 units long.
    out = conversation_state([{"type": "human", "content": "😀😀"}], max_chars=33)
    # 30 units of framing leaves 3: one emoji (2) and the ellipsis (1).
    assert out == [{"role": "user", "content": "😀…"}]


def test_conversation_state_last_zero_and_tiny_caps():
    assert conversation_state([{"type": "human", "content": "x"}], last=0) == []
    assert conversation_state([{"type": "human", "content": "x"}], max_chars=1) == []
    assert conversation_state([], max_chars=0) == []


def test_conversation_state_blocks_and_placeholders():
    out = conversation_state(
        [
            {
                "type": "human",
                "content": [
                    "plain",
                    {"type": "text", "text": "t"},
                    {"type": "text", "text": 5},
                    {"type": "image_url"},
                    {"type": "file_url_x"},
                    {"type": "input_audio"},
                    {"type": 3},
                    {"no": "type"},
                    5,
                    None,
                    ["nested"],
                ],
            }
        ]
    )
    assert out == [
        {
            "role": "user",
            "content": "plain t  [image] [file_url_x] [input_audio] [unknown] [unknown] [unknown] [unknown] [unknown]",
        }
    ]


def test_conversation_state_tool_calls_from_any_role():
    out = conversation_state(
        [
            {"role": "user", "content": "q", "toolCalls": [{"name": "n", "args": {"a": 1}}]},
            {"type": "tool", "content": "r", "tool_calls": [{"name": None}, {"args": [1]}]},
            {"type": "ai", "content": "x", "tool_calls": []},
        ]
    )
    assert out == [
        {"role": "user", "content": "q", "toolCalls": [{"name": "n", "args": {"a": 1}}]},
        {"role": "tool", "content": "r", "toolCalls": [{"name": ""}, {"name": "", "args": [1]}]},
        {"role": "assistant", "content": "x"},
    ]


def test_conversation_state_reads_message_chunks():
    from langchain_core.messages import (
        AIMessageChunk,
        HumanMessageChunk,
        SystemMessageChunk,
        ToolMessageChunk,
    )

    out = conversation_state(
        [
            SystemMessageChunk(content="sys"),
            HumanMessageChunk(content="hi"),
            AIMessageChunk(content="yo"),
            ToolMessageChunk(content="done", tool_call_id="c"),
        ]
    )
    assert out == [
        {"role": "user", "content": "hi"},
        {"role": "assistant", "content": "yo"},
        {"role": "tool", "content": "done"},
    ]
    # A plain dict is read as given, as JavaScript does: a chunk class name is no kind.
    assert conversation_state([{"type": "AIMessageChunk", "content": "x"}]) == []


def test_conversation_state_never_raises_on_unserialisable_args():
    from pydantic import BaseModel

    class Point(BaseModel):
        x: int

    when = datetime(2026, 12, 20, 12, 0)
    args = {"when": when, "tags": {"a"}, "point": Point(x=1), 3: "int key"}
    messages = [{"type": "ai", "content": "", "tool_calls": [{"name": "n", "args": args}]}]
    out = conversation_state(messages)
    assert out[0]["toolCalls"][0]["args"] is args  # the args themselves are untouched
    assert _js_json(args) == (
        '{"when":"2026-12-20 12:00:00","tags":"{\'a\'}","point":{"x":1},"3":"int key"}'
    )
    assert conversation_state(messages, max_chars=40) == [{"role": "assistant", "content": ""}]


def test_conversation_state_never_raises_on_cyclic_args():
    cyclic: dict[str, Any] = {"x": 1}
    cyclic["self"] = cyclic
    shared = {"k": 1}
    # Each expected spelling is what the JavaScript measurement gives.
    assert _js_json(cyclic) == '{"x":1,"self":"[Circular]"}'
    assert _js_json({"l": [cyclic]}) == '{"l":[{"x":1,"self":"[Circular]"}]}'
    assert _js_json({"a": shared, "b": [shared]}) == '{"a":{"k":1},"b":[{"k":1}]}'
    looped: list[Any] = [1]
    looped.append(looped)
    assert _js_json(looped) == '[1,"[Circular]"]'
    messages = [{"type": "ai", "content": "", "tool_calls": [{"name": "n", "args": cyclic}]}]
    out = conversation_state(messages)
    assert out[0]["toolCalls"][0]["args"] is cyclic
    assert conversation_state(messages, max_chars=40) == [{"role": "assistant", "content": ""}]


def test_conversation_state_is_fast_on_a_1000000_character_tool_result():
    big = "x" * 1_000_000
    started = time.perf_counter()
    out = conversation_state([{"type": "human", "content": "q"}, {"type": "tool", "content": big}])
    elapsed = time.perf_counter() - started
    # The same output as for the first 16,001 characters, which alone cannot fit.
    assert out == conversation_state([{"type": "tool", "content": big[:16_001]}])
    assert len(out[0]["content"]) == 15_970
    # Measured on a laptop: about 310 ms before content was trimmed, 2 ms after.
    assert elapsed < 0.25


def test_conversation_state_fixture_is_read():
    assert len(_cases("conversation-state.json")) >= 13


def test_conversation_state_drops_non_message_values():
    out = conversation_state(["text", 3, None, ["list"], {"type": "chat", "content": "c"}])
    assert out == []


def test_js_json_matches_json_dumps_for_ordinary_values():
    value = [
        {"role": "user", "content": 'a "q" \\ / é 😀 \u0001\u001f\u007f\b\f\n\r\t'},
        {"args": {"n": 3, "f": 1.5, "neg": -2, "t": True, "nil": None, "list": [1, "x"]}},
    ]
    assert _js_json(value) == json.dumps(value, separators=(",", ":"), ensure_ascii=False)


@pytest.mark.parametrize(
    ("value", "javascript"),
    [
        # Each expected string is what Node's JSON.stringify printed for the same value.
        (1.0, "1"),
        (1e-5, "0.00001"),
        (1e-7, "1e-7"),
        (1.23e-7, "1.23e-7"),
        (0.000001, "0.000001"),
        (1e16, "10000000000000000"),
        (1e21, "1e+21"),
        (1.5e300, "1.5e+300"),
        (123456789012345680000.0, "123456789012345680000"),
        (-0.0, "0"),
        (float("nan"), "null"),
        (float("inf"), "null"),
        ("\ud800x", '"\\ud800x"'),
        ("x\udc00", '"x\\udc00"'),
        ({1: "a"}, '{"1":"a"}'),
    ],
)
def test_js_json_spells_values_as_javascript_does(value, javascript):
    assert _js_json(value) == javascript


def test_conversation_state_measures_args_as_javascript_does():
    # json.dumps spells 1.0 with three characters; JSON.stringify with one.
    messages = [{"type": "ai", "content": "", "tool_calls": [{"name": "n", "args": {"x": 1.0}}]}]
    expected = [{"role": "assistant", "content": "", "toolCalls": [{"name": "n", "args": {"x": 1.0}}]}]
    size = len('[{"role":"assistant","content":"","toolCalls":[{"name":"n","args":{"x":1}}]}]')
    assert conversation_state(messages, max_chars=size) == expected
    assert conversation_state(messages, max_chars=size - 1) == [{"role": "assistant", "content": ""}]


# ---------------------------------------------------------------------------
# decisions_reducer
# ---------------------------------------------------------------------------


def _rec(rid: str, **extra: Any) -> dict:
    return {
        "id": rid,
        "name": "route",
        "site": "run",
        "answers": {},
        "outcome": {"status": "acted"},
        "at": "2026-12-20T00:00:00.000Z",
        **extra,
    }


def test_reducer_appends_replaces_and_keeps_newest_50():
    many = [_rec(f"d{i}") for i in range(60)]
    assert [r["id"] for r in decisions_reducer([], many)] == [r["id"] for r in many[10:]]
    assert [r["name"] for r in decisions_reducer([_rec("a"), _rec("b")], [_rec("a", name="n2")])] == [
        "n2",
        "route",
    ]
    assert decisions_reducer([_rec("a")], None) == [_rec("a")]
    assert decisions_reducer(None, _rec("a")) == [_rec("a")]


def test_reducer_keeps_position_of_replaced_record():
    out = decisions_reducer([_rec("a"), _rec("b"), _rec("c")], _rec("b", name="x"))
    assert [r["id"] for r in out] == ["a", "b", "c"]
    assert out[1]["name"] == "x"


def test_reducer_duplicate_ids_in_one_update_resolve_to_last():
    out = decisions_reducer([], [_rec("a"), _rec("a", name="last")])
    assert len(out) == 1
    assert out[0]["name"] == "last"


def test_reducer_none_update_is_no_change_and_keeps_working():
    after_none = decisions_reducer([_rec("a")], None)
    assert after_none == [_rec("a")]
    assert [r["id"] for r in decisions_reducer(after_none, _rec("b"))] == ["a", "b"]
    assert decisions_reducer([], None) == []


def test_reducer_skips_entries_without_a_string_id():
    junk = [None, "x", 3, [], {"id": 7}, {"name": "no id"}]
    assert [r["id"] for r in decisions_reducer([], [_rec("a"), *junk, _rec("b")])] == ["a", "b"]
    assert [r["id"] for r in decisions_reducer([_rec("a"), *junk], _rec("b"))] == ["a", "b"]
    assert [r["id"] for r in decisions_reducer([None], _rec("a"))] == ["a"]
    assert decisions_reducer([], "not a record") == []


def test_reducer_keeping_custom_cap_without_mutating_input():
    current = [_rec("a"), _rec("b")]
    update = [_rec("c")]
    assert [r["id"] for r in decisions_reducer_keeping(2)(current, update)] == ["b", "c"]
    assert [r["id"] for r in current] == ["a", "b"]
    assert [r["id"] for r in update] == ["c"]
    assert decisions_reducer_keeping(0)(current, update) == []
    assert decisions_reducer_keeping(-1)(current, update) == []


def test_reducer_in_a_state_graph():
    class State(TypedDict):
        decisions: Annotated[list[dict], decisions_reducer]

    graph = StateGraph(State)
    graph.add_node("first", lambda state: {"decisions": [_rec("a")]})
    graph.add_node("second", lambda state: {"decisions": [_rec("b"), _rec("a", name="again")]})
    graph.add_edge(START, "first")
    graph.add_edge("first", "second")
    graph.add_edge("second", END)
    final = graph.compile().invoke({"decisions": []})
    assert final == {"decisions": [_rec("a", name="again"), _rec("b")]}


# ---------------------------------------------------------------------------
# decide / adecide
# ---------------------------------------------------------------------------

_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_AT = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")

_DEF = {
    "name": "route",
    "version": "3",
    "questions": {
        "topic": {"type": "choice", "ask": "Topic?", "options": {"billing": "Money", "bug": "Broken"}},
        "urgent": {"type": "yesNo", "ask": "Urgent?"},
    },
}

_GOOD = {
    "model": "jev-1.16.0",
    "requestId": "req_1",
    "answers": {
        "topic": {"type": "choice", "choice": "bug", "probabilities": {"billing": 0.1, "bug": 0.9}},
        "urgent": {"type": "noul", "noul": 0.8},
    },
}


class FakeModel:
    """A decision model returning ``response``, recording every call."""

    def __init__(self, response: Any = None, *, error: BaseException | None = None, delay: float = 0):
        self.response = response
        self.error = error
        self.delay = delay
        self.calls: list[tuple[Any, Any]] = []
        self.finished = threading.Event()

    def invoke(self, request, config=None):
        self.calls.append((request, config))
        try:
            if self.delay:
                time.sleep(self.delay)
            if self.error is not None:
                raise self.error
            return self.response
        finally:
            self.finished.set()

    async def ainvoke(self, request, config=None):
        self.calls.append((request, config))
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.error is not None:
            raise self.error
        return self.response


def _both(definition, **kwargs) -> list[dict]:
    """Run ``decide`` and ``adecide`` with the same arguments."""
    return [decide(definition, **kwargs), asyncio.run(adecide(definition, **kwargs))]


def _assert_failed(result: dict, reason: str) -> None:
    assert result["outcome"] == {"status": "failed", "reason": reason}
    assert result["answers"] is None
    record = result["record"]
    assert record["answers"] == {}
    assert record["outcome"] == {"status": "failed", "reason": reason}
    assert _UUID.match(record["id"])
    assert record["site"] == "run"
    assert isinstance(record["latencyMs"], int) and record["latencyMs"] >= 0


def test_records_fixture_is_read():
    assert len(_cases("records.json")) >= 4


@pytest.mark.parametrize("case", _params("records.json"))
def test_decide_builds_the_fixture_record(case):
    for result in _both(case["definition"], input=case["input"], model=FakeModel(case["modelResponse"])):
        record = dict(result["record"])
        rid, at, latency = record.pop("id"), record.pop("at"), record.pop("latencyMs")
        assert record == case["expectedRecord"]
        assert _UUID.match(rid) and str(uuid.UUID(rid)) == rid
        assert _AT.match(at)
        datetime.fromisoformat(at.replace("Z", "+00:00"))
        assert isinstance(latency, int) and not isinstance(latency, bool) and latency >= 0
        assert result["outcome"] == {"status": "acted"}
        assert result["answers"] == case["expectedRecord"]["answers"]


def test_decide_passes_input_as_state_compiled_questions_and_config_whole():
    model = FakeModel(_GOOD)
    state = [{"role": "user", "content": "hi"}]
    config = {"run_name": "decide", "tags": ["t"]}
    _both(_DEF, input=state, model=model, config=config)
    assert len(model.calls) == 2
    for request, passed in model.calls:
        assert request["state"] is state
        assert {k: q.model_dump(exclude_none=True) for k, q in request["questions"].items()} == {
            "topic": {"type": "choice", "instructions": "Topic?", "criteria": {"billing": "Money", "bug": "Broken"}},
            "urgent": {"type": "noul", "instructions": "Urgent?"},
        }
        assert passed is config


def test_decide_never_stores_the_input():
    for result in _both(
        _DEF,
        input=[{"role": "user", "content": "SECRET-INPUT"}],
        model=FakeModel(_GOOD),
        include_questions=True,
    ):
        assert "SECRET-INPUT" not in json.dumps(result["record"])


def test_decide_records_correlation_and_version():
    for result in _both(
        _DEF, input=1, model=FakeModel(_GOOD), correlate={"messageId": "m1", "toolCallId": "t1"}
    ):
        record = result["record"]
        assert (record["version"], record["messageId"], record["toolCallId"]) == ("3", "m1", "t1")


def test_decide_accepts_a_model_factory():
    model = FakeModel(_GOOD)
    for result in _both(_DEF, input=1, model=lambda: model):
        assert result["outcome"] == {"status": "acted"}
    assert len(model.calls) == 2


def test_decide_reads_input_tokens_only_from_finite_numbers():
    def tokens(usage):
        return decide(_DEF, input=1, model=FakeModel({**_GOOD, "usage": usage}))["record"].get("inputTokens")

    assert tokens({"inputTokens": 12}) == 12
    assert tokens({"input_tokens": 7}) == 7
    assert tokens({"input_tokens": "many"}) is None
    assert tokens({"input_tokens": float("inf")}) is None
    assert tokens({"input_tokens": True}) is None
    assert tokens(42) is None


def test_decide_reads_input_tokens_from_usage_metadata():
    # The twin of the JavaScript test: a model reporting LangChain JS's
    # `usage_metadata` field records the same inputTokens in both languages.
    response = {**_GOOD, "usage_metadata": {"input_tokens": 120, "output_tokens": 0}}
    record = decide(_DEF, input=1, model=FakeModel(response))["record"]
    assert record["inputTokens"] == 120
    both = {**response, "usage": {"input_tokens": 5}}
    assert decide(_DEF, input=1, model=FakeModel(both))["record"]["inputTokens"] == 5


def test_decide_reads_request_id_in_either_spelling():
    response = {**_GOOD}
    del response["requestId"]
    response["request_id"] = "req_py"
    assert decide(_DEF, input=1, model=FakeModel(response))["record"]["requestId"] == "req_py"


def test_decide_runs_resolve_and_records_its_outcome():
    seen = []

    def resolve(answers):
        seen.append(answers)
        return {"status": "suggested", "selected": [answers["topic"]["choice"]]}

    for result in _both({**_DEF, "resolve": resolve}, input=1, model=FakeModel(_GOOD)):
        assert result["outcome"] == {"status": "suggested", "selected": ["bug"]}
        assert result["record"]["outcome"] == {"status": "suggested", "selected": ["bug"]}
        assert result["answers"]["topic"]["choice"] == "bug"
    assert seen[0] == {
        "topic": {"type": "choice", "choice": "bug", "probabilities": {"billing": 0.1, "bug": 0.9}},
        "urgent": {"type": "yesNo", "probability": 0.8},
    }


def test_decide_fails_open_on_a_model_error():
    for result in _both(_DEF, input=1, model=FakeModel(error=RuntimeError("boom"))):
        _assert_failed(result, "error")
        assert result["record"]["name"] == "route" and result["record"]["version"] == "3"
        assert "model" not in result["record"]


def test_decide_fails_open_when_the_factory_raises():
    def factory():
        raise RuntimeError("missing API key")

    for result in _both(_DEF, input=1, model=factory):
        _assert_failed(result, "error")


def test_decide_fails_open_on_missing_answer_and_undeclared_option():
    missing = {**_GOOD, "answers": {"urgent": _GOOD["answers"]["urgent"]}}
    for result in _both(_DEF, input=1, model=FakeModel(missing)):
        _assert_failed(result, "error")
        assert result["record"]["model"] == "jev-1.16.0"
        assert result["record"]["requestId"] == "req_1"
    undeclared = {
        **_GOOD,
        "answers": {
            **_GOOD["answers"],
            "topic": {"type": "choice", "choice": "refund", "probabilities": {"refund": 1}},
        },
    }
    for result in _both(_DEF, input=1, model=FakeModel(undeclared)):
        _assert_failed(result, "error")
    for result in _both(_DEF, input=1, model=FakeModel({"model": "m"})):
        _assert_failed(result, "error")


# Backs the README sentence "On a failed record, `model` and `requestId` are
# best-effort: they can be absent when the model library rejects the answer
# before returning it." When the response does reach read_answers, they stay.
def test_best_effort_model_fields_kept_when_a_returned_response_is_then_rejected():
    response = {
        "model": "jev-1.16.0",
        "request_id": "req_kept",
        "usage": {"input_tokens": 9},
        "answers": {
            **_GOOD["answers"],
            "topic": {"type": "choice", "choice": "refund", "probabilities": {"refund": 1}},
        },
    }
    for result in _both(_DEF, input=1, model=FakeModel(response)):
        _assert_failed(result, "error")
        record = result["record"]
        assert (record["model"], record["requestId"], record["inputTokens"]) == ("jev-1.16.0", "req_kept", 9)


def test_decide_fails_open_when_resolve_raises_or_returns_a_non_outcome():
    def raising(answers):
        raise RuntimeError("policy bug")

    for result in _both({**_DEF, "resolve": raising}, input=1, model=FakeModel(_GOOD)):
        _assert_failed(result, "error")
    for bad in (None, "acted", {"status": "done"}, {}, ["acted"]):
        for result in _both({**_DEF, "resolve": lambda answers, bad=bad: bad}, input=1, model=FakeModel(_GOOD)):
            _assert_failed(result, "error")


def test_decide_result_error_is_absent_on_success():
    for result in _both(_DEF, input=1, model=FakeModel(_GOOD)):
        assert "error" not in result


def test_decide_result_error_holds_what_the_model_raised():
    boom = RuntimeError("boom")
    for result in _both(_DEF, input=1, model=FakeModel(error=boom)):
        assert result["error"] is boom


def test_decide_result_error_holds_what_the_factory_raised():
    missing = RuntimeError("missing API key")

    def factory():
        raise missing

    for result in _both(_DEF, input=1, model=factory):
        assert result["error"] is missing


def test_decide_result_error_holds_what_resolve_raised_and_why_an_answer_was_rejected():
    bug = RuntimeError("policy bug")

    def raising(answers):
        raise bug

    for result in _both({**_DEF, "resolve": raising}, input=1, model=FakeModel(_GOOD)):
        assert result["error"] is bug
    for result in _both(_DEF, input=1, model=FakeModel({"answers": {}})):
        assert isinstance(result["error"], ValueError)
        assert '"topic"' in str(result["error"])


def test_decide_result_error_holds_the_timeout_error():
    results = [
        decide(_DEF, input=1, model=FakeModel(_GOOD, delay=0.5), timeout_ms=20),
        asyncio.run(adecide(_DEF, input=1, model=FakeModel(_GOOD, delay=5), timeout_ms=20)),
    ]
    for result in results:
        _assert_failed(result, "timeout")
        assert isinstance(result["error"], TimeoutError)
        assert "20 ms" in str(result["error"])


def test_decide_result_error_is_never_written_to_the_record():
    for result in _both(_DEF, input=1, model=FakeModel(error=RuntimeError("SECRET-ERROR"))):
        assert sorted(result["record"]) == sorted(
            ["answers", "at", "id", "latencyMs", "name", "outcome", "site", "version"]
        )
        assert "SECRET-ERROR" not in json.dumps(result["record"])


def test_decide_times_out_sync():
    model = FakeModel(_GOOD, delay=0.5)
    started = time.perf_counter()
    result = decide(_DEF, input=1, model=model, timeout_ms=20)
    assert time.perf_counter() - started < 0.4
    _assert_failed(result, "timeout")
    assert result["record"]["latencyMs"] >= 15


def test_decide_times_out_async():
    result = asyncio.run(adecide(_DEF, input=1, model=FakeModel(_GOOD, delay=5), timeout_ms=20))
    _assert_failed(result, "timeout")


def test_decide_default_timeout_is_2000_ms(monkeypatch):
    # Scale the timeout down a thousandfold, so the default is 2 ms here, and
    # record what decide asked for: an omitted timeout_ms must be 2000 and must
    # time a slow model out.
    from threadplane.middleware.langgraph import decisions as module

    asked = []
    real = module._timeout_seconds

    def scaled(timeout_ms):
        asked.append(timeout_ms)
        seconds = real(timeout_ms)
        return None if seconds is None else seconds / 1000

    monkeypatch.setattr(module, "_timeout_seconds", scaled)
    _assert_failed(decide(_DEF, input=1, model=FakeModel(_GOOD, delay=0.5)), "timeout")
    _assert_failed(asyncio.run(adecide(_DEF, input=1, model=FakeModel(_GOOD, delay=5))), "timeout")
    assert asked == [2000, 2000]
    for fn in (decide, adecide):
        assert inspect.signature(fn).parameters["on_error"].default == "fallback"


def test_decide_model_timeout_error_is_an_error_not_a_timeout():
    for result in _both(_DEF, input=1, model=FakeModel(error=TimeoutError("socket"))):
        _assert_failed(result, "error")


def test_decide_on_error_throw():
    boom = RuntimeError("boom")
    with pytest.raises(RuntimeError) as raised:
        decide(_DEF, input=1, model=FakeModel(error=boom), on_error="throw")
    assert raised.value is boom
    with pytest.raises(RuntimeError) as raised:
        asyncio.run(adecide(_DEF, input=1, model=FakeModel(error=boom), on_error="throw"))
    assert raised.value is boom

    with pytest.raises(ValueError, match='"topic"'):
        decide(_DEF, input=1, model=FakeModel({**_GOOD, "answers": {}}), on_error="throw")
    with pytest.raises(ValueError, match='"topic"'):
        asyncio.run(adecide(_DEF, input=1, model=FakeModel({**_GOOD, "answers": {}}), on_error="throw"))

    with pytest.raises(TimeoutError, match="20 ms"):
        decide(_DEF, input=1, model=FakeModel(_GOOD, delay=0.5), timeout_ms=20, on_error="throw")
    with pytest.raises(TimeoutError, match="20 ms"):
        asyncio.run(adecide(_DEF, input=1, model=FakeModel(_GOOD, delay=5), timeout_ms=20, on_error="throw"))


def test_decide_sets_no_timeout_for_none_non_finite_or_oversized():
    for timeout_ms in (None, float("inf"), float("-inf"), float("nan"), 2**31):
        caller = threading.get_ident()
        seen = []

        class Model:
            def invoke(self, request, config=None):
                seen.append(threading.get_ident())
                return _GOOD

            async def ainvoke(self, request, config=None):
                await asyncio.sleep(0.03)
                return _GOOD

        assert decide(_DEF, input=1, model=Model(), timeout_ms=timeout_ms)["outcome"] == {"status": "acted"}
        assert seen == [caller]  # called directly, with no worker thread or timer
        result = asyncio.run(adecide(_DEF, input=1, model=Model(), timeout_ms=timeout_ms))
        assert result["outcome"] == {"status": "acted"}


def test_decide_rejects_zero_or_negative_timeout_in_both_modes():
    model = FakeModel(_GOOD)
    for on_error in ("fallback", "throw"):
        for timeout_ms in (0, -5):
            with pytest.raises(ValueError, match="timeout_ms"):
                decide(_DEF, input=1, model=model, timeout_ms=timeout_ms, on_error=on_error)
            with pytest.raises(ValueError, match="timeout_ms"):
                asyncio.run(adecide(_DEF, input=1, model=model, timeout_ms=timeout_ms, on_error=on_error))
    assert model.calls == []


def test_adecide_propagates_caller_cancellation_in_both_modes():
    async def scenario(on_error):
        model = FakeModel(_GOOD, delay=5)
        task = asyncio.create_task(adecide(_DEF, input=1, model=model, on_error=on_error, timeout_ms=None))
        await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

        task = asyncio.create_task(adecide(_DEF, input=1, model=model, on_error=on_error, timeout_ms=1000))
        await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    for on_error in ("fallback", "throw"):
        asyncio.run(scenario(on_error))


class ConvertingModel:
    """Turns its cancellation into another exception, as an HTTP client may."""

    def __init__(self):
        self.calls = 0

    async def ainvoke(self, request, config=None):
        self.calls += 1
        try:
            await asyncio.sleep(5)
        except asyncio.CancelledError:
            raise RuntimeError("connection closed") from None
        return _GOOD


class SwallowingModel:
    """Ignores its cancellation and answers anyway."""

    async def ainvoke(self, request, config=None):
        try:
            await asyncio.sleep(5)
        except asyncio.CancelledError:
            pass
        return _GOOD


async def _cancel_soon(coro):
    task = asyncio.create_task(coro)
    await asyncio.sleep(0.01)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        return "cancelled", task.cancelled()
    return "returned", task.result()


@pytest.mark.parametrize("on_error", ["fallback", "throw"])
@pytest.mark.parametrize("timeout_ms", [None, 1000])
@pytest.mark.parametrize("model_class", [ConvertingModel, SwallowingModel])
def test_adecide_caller_cancel_wins_over_the_models_reaction(on_error, timeout_ms, model_class):
    outcome = asyncio.run(
        _cancel_soon(adecide(_DEF, input=1, model=model_class(), on_error=on_error, timeout_ms=timeout_ms))
    )
    assert outcome == ("cancelled", True)


def test_adecide_timeout_is_a_timeout_whatever_the_model_raises():
    result = asyncio.run(adecide(_DEF, input=1, model=ConvertingModel(), timeout_ms=20))
    _assert_failed(result, "timeout")
    with pytest.raises(TimeoutError, match="20 ms"):
        asyncio.run(adecide(_DEF, input=1, model=ConvertingModel(), timeout_ms=20, on_error="throw"))


def test_adecide_timeout_is_a_timeout_when_the_model_swallows_it_and_answers():
    # The twin of JavaScript, where a model that ignores the aborted signal and
    # answers late is recorded as a timeout, as sync decide records it.
    result = asyncio.run(adecide(_DEF, input=1, model=SwallowingModel(), timeout_ms=20))
    _assert_failed(result, "timeout")
    assert isinstance(result["error"], TimeoutError)
    with pytest.raises(TimeoutError, match="20 ms"):
        asyncio.run(adecide(_DEF, input=1, model=SwallowingModel(), timeout_ms=20, on_error="throw"))


class ResistingModel:
    """Catches its cancellation and keeps working, as retry or cleanup code may."""

    def __init__(self, extra: float):
        self.extra = extra
        self.cancelled = False
        self.finished = False

    async def ainvoke(self, request, config=None):
        try:
            await asyncio.sleep(5)
        except asyncio.CancelledError:
            self.cancelled = True
            await asyncio.sleep(self.extra)
        self.finished = True
        return _GOOD


@pytest.mark.parametrize("on_error", ["fallback", "throw"])
def test_adecide_returns_at_the_deadline_when_the_model_resists_cancellation(on_error):
    # The deadline bounds adecide itself, not only the label on its result: a
    # model that keeps working after being cancelled is left behind, as the
    # worker thread is in sync decide and the pending promise is in JavaScript.
    model = ResistingModel(extra=1.0)

    async def scenario():
        started = time.perf_counter()
        try:
            result = await adecide(_DEF, input=1, model=model, timeout_ms=20, on_error=on_error)
        except TimeoutError as error:
            result = error
        elapsed = time.perf_counter() - started
        await asyncio.sleep(0)  # let the abandoned call see its cancellation
        return result, elapsed, model.cancelled, model.finished

    result, elapsed, cancelled, finished = asyncio.run(scenario())
    assert elapsed < 0.5, elapsed
    assert cancelled is True
    assert finished is False
    if on_error == "throw":
        assert isinstance(result, TimeoutError)
    else:
        _assert_failed(result, "timeout")
        assert isinstance(result["error"], TimeoutError)


def test_adecide_discards_what_an_abandoned_model_call_does_later():
    class LateFailure:
        async def ainvoke(self, request, config=None):
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                await asyncio.sleep(0.05)
                raise RuntimeError("late failure") from None

    async def scenario():
        reported: list[dict] = []
        asyncio.get_running_loop().set_exception_handler(
            lambda _loop, context: reported.append(context)
        )
        result = await adecide(_DEF, input=1, model=LateFailure(), timeout_ms=20)
        await asyncio.sleep(0.15)  # the abandoned call fails in the background
        gc.collect()
        await asyncio.sleep(0)
        return result, reported

    result, reported = asyncio.run(scenario())
    _assert_failed(result, "timeout")
    assert reported == []


@pytest.mark.parametrize("timeout_ms", [None, 1000])
def test_adecide_cancels_the_model_call_when_the_caller_is_cancelled(timeout_ms):
    seen: list[str] = []

    class Recording:
        async def ainvoke(self, request, config=None):
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                seen.append("cancelled")
                raise
            return _GOOD

    async def scenario():
        outcome = await _cancel_soon(adecide(_DEF, input=1, model=Recording(), timeout_ms=timeout_ms))
        await asyncio.sleep(0)
        return outcome

    assert asyncio.run(scenario()) == ("cancelled", True)
    assert seen == ["cancelled"]


def test_adecide_runs_the_model_in_the_callers_context():
    marker: contextvars.ContextVar[str] = contextvars.ContextVar("marker", default="unset")
    seen: list[str] = []

    class Reading:
        async def ainvoke(self, request, config=None):
            seen.append(marker.get())
            return _GOOD

    async def scenario():
        marker.set("from the caller")
        return await adecide(_DEF, input=1, model=Reading(), timeout_ms=1000)

    assert asyncio.run(scenario())["record"]["outcome"]["status"] != "failed"
    assert seen == ["from the caller"]


@pytest.mark.parametrize("on_error", ["fallback", "throw"])
def test_adecide_already_cancelled_caller_raises_without_calling_the_model(on_error):
    model = FakeModel(_GOOD)

    async def scenario():
        asyncio.current_task().cancel()
        await adecide(_DEF, input=1, model=model, on_error=on_error)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(scenario())
    assert model.calls == []


class _Forever:
    """A model that cancels its caller as it starts, then never answers."""

    async def ainvoke(self, request, config=None):
        await asyncio.Event().wait()


class _CancelsInInvoke:
    def ainvoke(self, request, config=None):
        asyncio.current_task().cancel()  # synchronously, before any await
        return asyncio.Event().wait()


@pytest.mark.parametrize("on_error", ["fallback", "throw"])
def test_adecide_factory_or_invoke_cancelling_the_caller_raises(on_error):
    def factory():
        asyncio.current_task().cancel()
        return _Forever()

    for model in (factory, _CancelsInInvoke()):
        with pytest.raises(asyncio.CancelledError):
            asyncio.run(asyncio.wait_for(adecide(_DEF, input=1, model=model, on_error=on_error, timeout_ms=None), 5))


def test_adecide_treats_the_models_own_cancellation_as_an_error():
    result = asyncio.run(adecide(_DEF, input=1, model=FakeModel(error=asyncio.CancelledError())))
    _assert_failed(result, "error")


def test_decide_abandoned_thread_late_error_is_silent(capsys):
    hooked = []
    previous = threading.excepthook
    threading.excepthook = lambda args: hooked.append(args)
    try:
        model = FakeModel(error=RuntimeError("late"), delay=0.1)
        _assert_failed(decide(_DEF, input=1, model=model, timeout_ms=10), "timeout")
        assert model.finished.wait(2)
        time.sleep(0.02)
    finally:
        threading.excepthook = previous
    assert hooked == []
    assert capsys.readouterr().err == ""


def test_decide_worker_thread_carries_the_callers_context():
    var: contextvars.ContextVar[str] = contextvars.ContextVar("decide_test", default="unset")
    seen = []

    class Model:
        def invoke(self, request, config=None):
            seen.append((var.get(), threading.get_ident()))
            return _GOOD

    var.set("caller")
    decide(_DEF, input=1, model=Model(), timeout_ms=1000)
    assert seen[0][0] == "caller"
    assert seen[0][1] != threading.get_ident()


def test_decide_includes_questions_only_when_asked():
    without = decide(_DEF, input=1, model=FakeModel(_GOOD))
    assert "questions" not in without["record"]
    recorded = decide(_DEF, input=1, model=FakeModel(_GOOD), include_questions=True)["record"]["questions"]
    assert recorded == _DEF["questions"]
    assert recorded is not _DEF["questions"]
    assert recorded["topic"] is not _DEF["questions"]["topic"]
    assert recorded["topic"]["options"] is not _DEF["questions"]["topic"]["options"]

    scored = {"name": "s", "questions": {"d": {"type": "score", "ask": "q", "levels": ["a", "b"]}}}
    response = {"answers": {"d": {"type": "score", "score": 0.5, "probabilities": {"a": 0.5, "b": 0.5}}}}
    levels = decide(scored, input=1, model=FakeModel(response), include_questions=True)["record"]["questions"]["d"]["levels"]
    assert levels == ["a", "b"]
    assert levels is not scored["questions"]["d"]["levels"]


def test_decide_omits_a_missing_name_and_treats_none_criteria_as_absent():
    definition = {"questions": {"u": {"type": "yesNo", "ask": "q", "yes": None, "no": None}}}
    model = FakeModel({"answers": {"u": {"type": "noul", "noul": 1}}})
    for result in _both(definition, input=1, model=model):
        assert "name" not in result["record"]
        assert result["outcome"] == {"status": "acted"}
    assert model.calls[0][0]["questions"]["u"].model_dump(exclude_none=True) == {
        "type": "noul",
        "instructions": "q",
    }


def test_decide_accepts_a_model_class_as_factory():
    class Model:
        def invoke(self, request, config=None):
            return _GOOD

        async def ainvoke(self, request, config=None):
            return _GOOD

    for result in _both(_DEF, input=1, model=Model):
        assert result["outcome"] == {"status": "acted"}


def test_decide_omits_optional_keys_not_given():
    for result in _both(
        {"name": "n", "questions": {"u": {"type": "yesNo", "ask": "q"}}},
        input=1,
        model=FakeModel({"answers": {"u": {"type": "noul", "noul": 1}}}),
    ):
        assert sorted(result["record"]) == sorted(
            ["answers", "at", "id", "latencyMs", "name", "outcome", "site"]
        )


def test_record_keys_are_camel_case():
    result = decide(
        _DEF,
        input=1,
        model=FakeModel({**_GOOD, "usage": {"input_tokens": 3}}),
        correlate={"messageId": "m", "toolCallId": "t"},
        include_questions=True,
    )
    assert list(result["record"]) == [
        "id",
        "name",
        "version",
        "site",
        "answers",
        "outcome",
        "model",
        "requestId",
        "latencyMs",
        "inputTokens",
        "at",
        "messageId",
        "toolCallId",
        "questions",
    ]


class _ClassifierStub(BaseDecisionModel):
    """A real LangChain decision model that answers from a fixed body."""

    model: str = "jev-1.16.0"

    @property
    def _provider(self) -> str:
        return "stub"

    def _classify(self, state, questions):
        assert all(isinstance(q, (Noul, Choice)) for q in questions.values())
        return ClassifierResponse.model_validate(
            {
                "model": self.model,
                "request_id": "req_stub",
                "usage": {"input_tokens": 42, "output_tokens": 0},
                "answers": {
                    "topic": {
                        "type": "choice",
                        "choice": "billing",
                        "probabilities": {"billing": 0.9, "bug": 0.1},
                        "confidence": 0.8,
                    },
                    "urgent": {"type": "noul", "noul": 0.3},
                },
            }
        )


def test_decide_with_a_langchain_decision_model():
    for result in _both(_DEF, input=conversation_state([HumanMessage("refund me")]), model=_ClassifierStub()):
        record = result["record"]
        assert record["answers"] == {
            "topic": {"type": "choice", "choice": "billing", "probabilities": {"billing": 0.9, "bug": 0.1}, "confidence": 0.8},
            "urgent": {"type": "yesNo", "probability": 0.3},
        }
        assert (record["model"], record["requestId"], record["inputTokens"]) == ("jev-1.16.0", "req_stub", 42)
        json.dumps(record)  # plain data
