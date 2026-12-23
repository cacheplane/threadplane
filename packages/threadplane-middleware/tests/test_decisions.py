from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from threadplane.middleware.decisions import (
    band,
    choice,
    define_decision,
    pick_many,
    pick_one,
    score,
    yes_no,
)

_FIXTURE = json.loads(
    (Path(__file__).parents[3] / "fixtures" / "decisions" / "policy.json").read_text(
        encoding="utf-8"
    )
)


_NON_FINITE = {"NaN": math.nan, "Infinity": math.inf, "-Infinity": -math.inf}


def _revive(value):
    """The fixture is plain JSON, so NaN and the infinities are strings."""
    if isinstance(value, str) and value in _NON_FINITE:
        return _NON_FINITE[value]
    if isinstance(value, list):
        return [_revive(v) for v in value]
    if isinstance(value, dict):
        return {k: _revive(v) for k, v in value.items()}
    return value


def _cases(key: str):
    return [
        pytest.param(_revive(case), id=case["name"]) for case in _FIXTURE[key]
    ]


def test_policy_fixture_has_every_case():
    assert len(_FIXTURE["pickOne"]) >= 16
    assert len(_FIXTURE["pickMany"]) >= 13
    assert len(_FIXTURE["band"]) >= 12


@pytest.mark.parametrize("case", _cases("pickOne"))
def test_pick_one_fixture(case):
    assert pick_one(case["input"], **case["options"]) == case["expected"]


@pytest.mark.parametrize("case", _cases("pickMany"))
def test_pick_many_fixture(case):
    assert pick_many(case["input"], **case["options"]) == case["expected"]


@pytest.mark.parametrize("case", _cases("band"))
def test_band_fixture(case):
    assert band(case["input"], **case["options"]) == case["expected"]


def test_pick_many_negative_max_is_empty():
    answers = {"a": {"type": "yesNo", "probability": 0.9}}
    assert pick_many(answers, max=-1) == []


def test_pick_one_default_lead_uses_tolerance():
    answer = {"choice": "a", "probabilities": {"a": 0.7, "b": 0.7 + 5e-10}}
    assert pick_one(answer) == "a"
    answer = {"choice": "a", "probabilities": {"a": 0.7, "b": 0.7 + 1e-6}}
    assert pick_one(answer) is None


_Q = yes_no("x")


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"name": "", "questions": {"a": _Q}}, "name"),
        ({"name": "d", "questions": {}}, "at least one question"),
        ({"name": "d", "questions": {"": _Q}}, "question id"),
        ({"name": "d", "questions": {"a.b": _Q}}, "question id"),
        ({"name": "d", "questions": {"a": choice("x", {})}}, "1 to 255 options"),
        ({"name": "d", "questions": {"a": score("x", ["only"])}}, "2 to 10 levels"),
        ({"name": "d", "questions": {"a": score("x", ["l"] * 11)}}, "2 to 10 levels"),
        ({"name": "d", "questions": {"a": yes_no("x", yes="y")}}, "yes and no"),
        ({"name": "d", "questions": {"a": yes_no("x", no="n")}}, "yes and no"),
    ],
)
def test_define_decision_rejects(kwargs, message):
    with pytest.raises(ValueError, match=message):
        define_decision(**kwargs)


_DEFINITIONS = json.loads(
    (Path(__file__).parents[3] / "fixtures" / "decisions" / "questions.json").read_text(
        encoding="utf-8"
    )
)["invalidDefinitions"]


def test_definition_fixture_has_every_case():
    assert len(_DEFINITIONS["cases"]) >= 5
    assert len(_DEFINITIONS["accepted"]) >= 1


@pytest.mark.parametrize(
    "case", [pytest.param(c, id=c["name"]) for c in _DEFINITIONS["cases"]]
)
def test_define_decision_rejects_fixture_definitions(case):
    with pytest.raises(ValueError) as raised:
        define_decision(name="d", questions=case["questions"])
    assert case["error"] in str(raised.value)


@pytest.mark.parametrize(
    "case", [pytest.param(c, id=c["name"]) for c in _DEFINITIONS["accepted"]]
)
def test_define_decision_accepts_fixture_definitions(case):
    define_decision(name="d", questions=case["questions"])


def test_choice_option_limits():
    def options(n):
        return {f"o{i}": "x" for i in range(n)}

    define_decision(name="d", questions={"a": choice("x", options(255))})
    with pytest.raises(ValueError, match="1 to 255 options"):
        define_decision(name="d", questions={"a": choice("x", options(256))})


def test_builders_and_definition_shape():
    assert yes_no("q") == {"type": "yesNo", "ask": "q"}
    assert yes_no("q", yes="y", no="n") == {
        "type": "yesNo",
        "ask": "q",
        "yes": "y",
        "no": "n",
    }
    assert choice("q", {"b": "B", "a": "A"}) == {
        "type": "choice",
        "ask": "q",
        "options": {"b": "B", "a": "A"},
    }
    assert list(choice("q", {"b": "B", "a": "A"})["options"]) == ["b", "a"]
    assert score("q", ["lo", "hi"]) == {"type": "score", "ask": "q", "levels": ["lo", "hi"]}

    def resolve(answers):
        return {}

    bare = define_decision(name="route", questions={"u": _Q})
    assert bare == {"name": "route", "questions": {"u": _Q}}
    full = define_decision(name="route", questions={"u": _Q}, version="1", resolve=resolve)
    assert full["version"] == "1" and full["resolve"] is resolve


def test_pick_many_skips_yes_no_without_numeric_probability():
    answers = {
        "missing": {"type": "yesNo"},
        "none": {"type": "yesNo", "probability": None},
        "text": {"type": "yesNo", "probability": "0.9"},
        "ok": {"type": "yesNo", "probability": 0.6},
    }
    assert pick_many(answers) == ["ok"]


def test_bool_is_not_a_probability():
    assert pick_many({"a": {"type": "yesNo", "probability": True}}, keep=0) == []
    assert pick_one({"choice": "a", "probabilities": {"a": True, "b": 0.0}}, min=0) is None
    assert pick_one({"choice": "a", "probabilities": {"a": 0.9, "b": True}}, lead=0.5) == "a"
    assert band(True) == "abstained"
    assert band(False, suggest=0) == "abstained"
