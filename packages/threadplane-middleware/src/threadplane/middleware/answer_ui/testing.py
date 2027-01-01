"""Replay reviewed test answers through the installed Answer UI sandbox."""

import json
import subprocess
from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Self

_Setting = str | int | float | bool


def record_answer_ui(
    questions: Iterable[str], ask: Callable[[str], str]
) -> list[dict[str, str]]:
    """Use an explicit test adapter. Keep only the question and assistant text."""
    turns = []
    for question in questions:
        if not isinstance(question, str) or not question.strip():
            raise TypeError("Expected question text")
        answer = ask(question)
        if not isinstance(answer, str):
            raise TypeError("Expected assistant text")
        turns.append({"question": question, "answer": answer})
    return turns


class AnswerUiTrajectory:
    """Build local checks for all turns in order. Only run() launches the CLI."""

    def __init__(self, turns: Sequence[Mapping[str, str]], cli: str) -> None:
        self._turns = turns
        self._cli = cli
        self._rows: list[dict] = []

    def _next(self, question: str, first: bool) -> Self:
        i = len(self._rows)
        if (
            first != (i == 0)
            or not question.strip()
            or i >= len(self._turns)
            or self._turns[i].get("question") != question
            or not isinstance(self._turns[i].get("answer"), str)
        ):
            raise AssertionError(f"Unexpected question at turn {i + 1}")
        self._rows.append({"answer": self._turns[i]["answer"], "checks": []})
        return self

    def _check(self, **check) -> Self:
        if not self._rows:
            raise AssertionError("Call ask before making assertions")
        self._rows[-1]["checks"].append(check)
        return self

    def ask(self, question: str) -> Self:
        return self._next(question, True)

    def follow_up(self, question: str) -> Self:
        return self._next(question, False)

    def to_render(self, tag: str) -> Self:
        return self._check(render=tag)

    def to_say(self, text: str) -> Self:
        return self._check(plain=text)

    def expect_metric(self, label: str, value: str | int | float) -> Self:
        return self._check(metric=label, text=value)

    def expect_duration(self, label: str, seconds: int) -> Self:
        """Accept an equivalent elapsed time for a whole number of seconds."""
        return self._check(duration=label, seconds=seconds)

    def expect_control_value(self, label: str, value: _Setting) -> Self:
        return self._check(controlValue=label, value=value)

    def expect_control_range_preserved(self, label: str) -> Self:
        """Check the previous numeric stops or choice options before any new edit."""
        return self._check(range=label)

    def expect_new_control_default(
        self, label: str, value: _Setting | Sequence[_Setting]
    ) -> Self:
        allowed = (
            list(value)
            if isinstance(value, Sequence) and not isinstance(value, str)
            else [value]
        )
        return self._check(newControl=label, allowed=allowed)

    def with_control(self, label: str) -> Self:
        return self._check(control=label)

    def change_to(self, value: _Setting) -> Self:
        return self._check(change=value)

    def expect_output_to_change(self) -> Self:
        return self._check(changed=True)

    def expect_control_state_preserved(self, labels: Sequence[str] | None = None) -> Self:
        """Check edited fields or name visible fields, including untouched siblings."""
        if isinstance(labels, str):
            raise TypeError("Expected a list of control labels")
        return self._check(preserved=True if labels is None else list(labels))

    def run(self) -> dict[str, int]:
        if not self._rows or len(self._rows) != len(self._turns):
            raise AssertionError("Incomplete Answer UI trajectory")
        try:
            result = subprocess.run(
                [self._cli, "test-trajectory", "-"],
                input=json.dumps(self._rows, allow_nan=False),
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=30,
            )
        except (OSError, subprocess.TimeoutExpired):
            raise RuntimeError(
                "Cannot run the local answer-ui CLI. Check the installation and timeout."
            ) from None
        if result.returncode:
            detail = next(
                (s for s in result.stderr.splitlines() if s.startswith("Answer UI turn ")),
                "Invalid Answer UI trajectory or incompatible CLI",
            )
            raise AssertionError(detail)
        report = json.loads(result.stdout)
        if (report.get("turns") != len(self._rows)
                or type(report.get("edits")) is not int or report["edits"] < 0):
            raise AssertionError("Invalid Answer UI report")
        return {"turns": report["turns"], "edits": report["edits"]}


def expect_answer_ui(
    turns: Sequence[Mapping[str, str]], *, cli: str = "answer-ui"
) -> AnswerUiTrajectory:
    """The command must be installed locally. No agent is invoked during replay."""
    return AnswerUiTrajectory(turns, cli)
