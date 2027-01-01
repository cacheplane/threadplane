import json
from pathlib import Path
from typing import assert_type

import pytest

from threadplane.middleware.answer_ui import AnswerUiPresentation
from threadplane.middleware.answer_ui.presentation import _action

CASES = json.loads((Path(__file__).parents[3] / "fixtures/generative-ui/answer-ui-presentation.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_presentation(case):
    decision = _action(case["benefit"], None)
    assert_type(decision, AnswerUiPresentation | None)
    assert decision == case["ordinary"]
    for surface in ("number", "form"):
        assert _action(case["benefit"], surface) == case["verified"]


def test_only_plain_json_strings_can_select_a_local_action():
    class PrivateText(str):
        pass

    assert _action(dict(action=PrivateText("reuse"), change="a", observe="b"), "form") is None
    assert _action(dict(change=PrivateText("a"), observe="b"), None) is None
