"""Model decisions: authoring and policy.

A runtime-neutral port of the TypeScript authoring surface in
``libs/core/src/decisions``. Questions and definitions are plain dicts with the
same keys as the TypeScript objects. Nothing here calls a model.
"""
from __future__ import annotations

import builtins
import math
import re
from typing import Any, Callable, Mapping, Sequence

# Tolerance for the ``lead`` comparison, so that ``0.7 - 0.5 >= 0.2`` holds
# despite binary floating point. The chosen option is accepted when
# ``p - highest_other >= lead - 1e-9``, at every ``lead`` value, including the
# default 0. Same rule and value as the TypeScript ``policy.ts``.
_LEAD_TOLERANCE = 1e-9


def yes_no(ask: str, *, yes: str | None = None, no: str | None = None) -> dict:
    """A yes/no question. Criteria give both ``yes`` and ``no``, or neither."""
    question: dict[str, Any] = {"type": "yesNo", "ask": ask}
    if yes is not None:
        question["yes"] = yes
    if no is not None:
        question["no"] = no
    return question


def choice(ask: str, options: Mapping[str, str]) -> dict:
    """A question with one answer from ``options`` (id to description)."""
    return {"type": "choice", "ask": ask, "options": dict(options)}


def score(ask: str, levels: Sequence[str]) -> dict:
    """A question answered on an ordered scale of ``levels``."""
    return {"type": "score", "ask": ask, "levels": list(levels)}


# Ids that are canonical non-negative integers ("0", "12"). JavaScript objects
# put such keys first in ascending order, whatever order they were written in,
# so with them the two languages would send questions and options to the model,
# and order ``selected``, differently.
_WHOLE_NUMBER = re.compile(r"(0|[1-9][0-9]*)")


def _is_whole_number(key: str) -> bool:
    return _WHOLE_NUMBER.fullmatch(key) is not None


def _invalid(message: str) -> ValueError:
    return ValueError(f"define_decision: {message}")


def _validate_question(qid: str, question: Mapping[str, Any]) -> None:
    kind = question.get("type")
    if kind == "yesNo":
        if (question.get("yes") is None) != (question.get("no") is None):
            raise _invalid(f'question "{qid}" must give both yes and no, or neither')
    elif kind == "choice":
        options = question.get("options") or {}
        count = len(options)
        if count < 1 or count > 255:
            raise _invalid(f'question "{qid}" needs 1 to 255 options, got {count}')
        for option_id in options:
            if isinstance(option_id, str) and _is_whole_number(option_id):
                raise _invalid(
                    f'question "{qid}" option id "{option_id}" is a whole number; '
                    "ids must not be whole numbers"
                )
    elif kind == "score":
        count = len(question.get("levels") or [])
        if count < 2 or count > 10:
            raise _invalid(f'question "{qid}" needs 2 to 10 levels, got {count}')
    else:
        raise _invalid(
            f'question "{qid}" has unknown type "{kind}"; expected yesNo, choice or score'
        )


def define_decision(
    *,
    name: str,
    questions: Mapping[str, dict],
    version: str | None = None,
    resolve: Callable[[dict], dict] | None = None,
) -> dict:
    """Declare a decision: a name, closed questions and an optional ``resolve``.

    Raises ``ValueError`` when the definition is invalid.
    """
    if not isinstance(name, str) or name == "":
        raise _invalid("name must be a non-empty string")
    if len(questions) == 0:
        raise _invalid("a decision needs at least one question")
    for qid, question in questions.items():
        if qid == "" or "." in qid:
            raise _invalid(f'question id "{qid}" must be non-empty and contain no dot')
        if _is_whole_number(qid):
            raise _invalid(f'question id "{qid}" is a whole number; ids must not be whole numbers')
        _validate_question(qid, question)
    definition: dict[str, Any] = {"name": name, "questions": dict(questions)}
    if version is not None:
        definition["version"] = version
    if resolve is not None:
        definition["resolve"] = resolve
    return definition


def _is_probability(value: Any) -> bool:
    """A probability the policy helpers act on: a finite int or float, not a
    bool. Anything else (NaN, an infinity, a string, ``None``) is treated as
    absent, the same as the TypeScript port."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def pick_one(
    answer: Mapping[str, Any], *, min: float = 0.7, lead: float = 0.0
) -> str | None:
    """The chosen option of a choice answer, or ``None`` when nothing fits.

    Picks the chosen option when its probability is at least ``min`` and it
    leads the highest other option by at least ``lead``. A missing probability,
    or one that is not a finite number, is never picked, and another option's
    such probability is ignored.
    """
    chosen = answer["choice"]
    probabilities = answer["probabilities"]
    probability = probabilities.get(chosen)
    if not _is_probability(probability):
        return None
    if not probability >= min:
        return None
    others = [
        other for key, other in probabilities.items() if key != chosen and _is_probability(other)
    ]
    if others and probability - max(others) < lead - _LEAD_TOLERANCE:
        return None
    return chosen


def pick_many(
    answers: Mapping[str, Mapping[str, Any]],
    *,
    keep: float = 0.5,
    max: int | None = None,
) -> list[str]:
    """Ids of yes/no answers with probability at least ``keep``.

    Most probable first and in declared order among ties, capped at ``max``
    when given (``None`` means no maximum). Choice and score answers are
    ignored; a probability that is not a finite number is never kept.
    """
    kept = [
        (key, answer["probability"])
        for key, answer in answers.items()
        if answer.get("type") == "yesNo"
        and _is_probability(answer.get("probability"))
        and answer["probability"] >= keep
    ]
    kept.sort(key=lambda entry: entry[1], reverse=True)  # stable; NaN already dropped
    ids = [key for key, _ in kept]
    if max is None:
        return ids
    return ids[: builtins.max(0, max)]


def band(probability: float, *, act: float = 0.7, suggest: float = 0.3) -> str:
    """``"acted"`` at or above ``act``, ``"suggested"`` at or above ``suggest``,
    else ``"abstained"``. Anything that is not a finite number (NaN, an
    infinity, a string, a bool) abstains."""
    if not _is_probability(probability):
        return "abstained"
    if probability >= act:
        return "acted"
    if probability >= suggest:
        return "suggested"
    return "abstained"
