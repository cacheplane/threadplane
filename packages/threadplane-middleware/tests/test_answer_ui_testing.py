import json
import subprocess
from pathlib import Path

import pytest

from threadplane.middleware.answer_ui.testing import expect_answer_ui, record_answer_ui


def test_shared_trajectory(monkeypatch):
    path = Path(__file__).parents[3] / "fixtures/generative-ui/answer-ui-test-trajectory.json"
    fixture = json.loads(path.read_text())
    turns = [
        {"question": str(i), "answer": row["answer"]} for i, row in enumerate(fixture)
    ]
    report = {"turns": 2, "edits": 2}
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        assert json.loads(kwargs["input"]) == fixture
        return subprocess.CompletedProcess(command, 0, stdout=json.dumps(report))

    monkeypatch.setattr(subprocess, "run", run)
    result = (
        expect_answer_ui(turns)
        .ask("0")
        .expect_control_value("Laps", 2)
        .with_control("Laps").change_to(4).expect_output_to_change()
        .expect_duration("Time", 240)
        .follow_up("1")
        .expect_control_state_preserved()
        .expect_control_state_preserved(["Laps", "Pace"])
        .expect_control_range_preserved("Laps")
        .expect_control_range_preserved("Pace")
        .expect_control_value("Pace", "Easy")
        .expect_new_control_default("Warmup", [False, True])
        .expect_new_control_default("Warmup", False)
        .expect_duration("Time", 240)
        .with_control("Warmup").change_to(True).expect_output_to_change()
        .expect_duration("Time", 255)
        .expect_metric("Time", "4 min 15 sec")
        .run()
    )
    assert result == report
    assert calls == [["answer-ui", "test-trajectory", "-"]]


def test_fixture_order_and_incomplete_runs():
    calls = []

    def ask(question):
        calls.append(question)
        return question.upper()

    rows = record_answer_ui(["one", "two"], ask)
    assert rows == [
        {"question": "one", "answer": "ONE"},
        {"question": "two", "answer": "TWO"},
    ]
    trajectory = expect_answer_ui(rows)
    with pytest.raises(AssertionError, match="Call ask"):
        trajectory.to_say("ONE")
    with pytest.raises(AssertionError, match="turn 1"):
        trajectory.ask("two")
    trajectory.ask("one").to_say("ONE")
    with pytest.raises(AssertionError, match="turn 2"):
        trajectory.ask("two")
    with pytest.raises(AssertionError, match="Incomplete"):
        trajectory.run()
    assert calls == ["one", "two"]


def test_rejects_raw_questions_before_calling_the_adapter():
    with pytest.raises(TypeError, match="question text"):
        record_answer_ui([{"text": "one"}], lambda _: pytest.fail("called adapter"))


def test_rejects_raw_provider_responses():
    with pytest.raises(TypeError, match="assistant text"):
        record_answer_ui(["one"], lambda _: {"text": "reply", "metadata": {}})
