"""Exercise the Python API against the same compiled command as TypeScript."""

import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
# Omit the workspace path with an installed wheel.
sys.path.insert(0, str(root / "packages/threadplane-middleware/src"))
from threadplane.middleware.answer_ui.testing import expect_answer_ui, record_answer_ui

cli = str(root / "dist/libs/answer-ui/cli.js")
rows = json.loads(Path(__file__).with_name("turns.json").read_text(encoding="utf-8"))
questions = [row["question"] for row in rows]
answers = {row["question"]: row["answer"] for row in rows}
turns = record_answer_ui(questions, answers.__getitem__)
assert set(turns[0]) == {"question", "answer"}
result = (
    expect_answer_ui(turns, cli=cli)
    .ask(questions[0]).to_render("input").expect_metric("Mugs", 24.0)
    .with_control("Boxes").change_to(7).expect_output_to_change().expect_metric("Mugs", 42)
    .follow_up(questions[1]).expect_metric("Mugs", 26)
    .with_control("Boxes").change_to(7).expect_output_to_change().expect_metric("Mugs", 44)
    .follow_up(questions[2]).to_say("44")
    .follow_up(questions[3]).expect_metric("Mugs", 42)
    .with_control("Boxes").change_to(8).expect_output_to_change().expect_metric("Mugs", 48)
    .follow_up(questions[4]).to_say("42")
    .follow_up(questions[5]).to_say("6")
    .run()
)
assert result == {"turns": 6, "edits": 3}


def follow(second):
    return (
        expect_answer_ui([turns[0], second], cli=cli)
        .ask(questions[0]).with_control("Boxes").change_to(7)
        .follow_up(second["question"]).expect_control_state_preserved().run()
    )


try:
    follow(turns[1])
except AssertionError as error:
    assert "turn 2" in str(error) and "preserved" in str(error)
else:
    raise AssertionError("An ordinary follow-up must not inherit the local edit")
# The next question asks for seven explicitly. No control handoff is needed.
assert follow(turns[3]) == {"turns": 2, "edits": 1}
print("Python checked six turns, three local edits and both follow-up outcomes.")
