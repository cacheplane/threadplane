"""Exercise the wheel's public trajectory API against the installed npm CLI."""

import json
from pathlib import Path

from threadplane.middleware.answer_ui.testing import expect_answer_ui

rows = json.loads(Path("trajectory.json").read_text(encoding="utf-8"))
turns = [{"question": str(i), "answer": row["answer"]} for i, row in enumerate(rows)]
report = (
    expect_answer_ui(turns)
    .ask("0")
    .expect_control_value("Laps", 2)
    .with_control("Laps").change_to(4).expect_output_to_change()
    .expect_duration("Time", 240)
    .follow_up("1")
    .expect_control_state_preserved(["Laps", "Pace"])
    .expect_control_range_preserved("Laps")
    .expect_control_range_preserved("Pace")
    .expect_new_control_default("Warmup", [False, True])
    .expect_new_control_default("Warmup", False)
    .expect_duration("Time", 240)
    .with_control("Warmup").change_to(True).expect_output_to_change()
    .expect_duration("Time", 255)
    .run()
)
print(json.dumps(report))
