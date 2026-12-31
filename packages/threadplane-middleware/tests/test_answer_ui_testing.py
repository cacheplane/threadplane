import pytest

from threadplane.middleware.answer_ui.testing import expect_answer_ui, record_answer_ui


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
