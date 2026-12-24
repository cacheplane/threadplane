"""What the JSON Render sub-model prompt teaches about filtering a surface.

No model is called: these read the prompt text only.
"""

import json
import re

import pytest

from src.schemas.json_render import JSON_RENDER_SCHEMA_PROMPT

_FENCED_JSON = re.compile(r"```json\n(.*?)\n```", re.DOTALL)


def _example_specs() -> list[dict]:
    """Every fenced example in the prompt that is a whole Spec."""
    specs = []
    for body in _FENCED_JSON.findall(JSON_RENDER_SCHEMA_PROMPT):
        try:
            value = json.loads(body)
        except ValueError:
            continue  # the shape sketch uses placeholders and is not JSON
        if isinstance(value, dict) and "root" in value and "elements" in value:
            specs.append(value)
    return specs


@pytest.mark.smoke
def test_the_prompt_teaches_conditional_visibility_for_filters():
    prompt = JSON_RENDER_SCHEMA_PROMPT
    assert '"visible"' in prompt
    assert '{ "$state": "/delayedOnly", "not": true }' in prompt
    # A filter is local: the model must not reach for an action to do it.
    assert "never an action" in prompt


@pytest.mark.smoke
def test_the_filter_example_hides_rows_from_the_state_its_checkbox_writes():
    filtered = [
        spec for spec in _example_specs()
        if any("visible" in element for element in spec["elements"].values())
    ]
    assert len(filtered) == 1
    spec = filtered[0]
    elements = spec["elements"]
    bound = {
        prop["statePath"]
        for element in elements.values()
        for prop in element.get("props", {}).values()
        if isinstance(prop, dict) and "statePath" in prop
    }
    conditions = [element["visible"] for element in elements.values() if "visible" in element]
    for condition in conditions:
        # The condition reads a path a control on the same surface writes,
        # and that path has an initial value.
        assert condition["$state"] in bound
        assert condition["$state"].lstrip("/") in spec["state"]
    # Some rows always show, so checking the filter leaves something behind.
    rows = [key for key, element in elements.items() if element["type"] == "Text" and key != spec["root"]]
    assert any("visible" not in elements[key] for key in rows)
    # Every element the tree names exists.
    for element in elements.values():
        for child in element.get("children", []):
            assert child in elements
