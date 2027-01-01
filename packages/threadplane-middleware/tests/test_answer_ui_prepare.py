import hashlib
import json
from pathlib import Path

import pytest
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from threadplane.middleware.answer_ui import create_answer_ui

FIXTURE = json.loads((Path(__file__).parents[3] / "fixtures/generative-ui/answer-ui-selection.json").read_text())


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda case: case["name"])
def test_vectors(case):
    ui = create_answer_ui(allowed_capabilities=FIXTURE["options"]["allowedCapabilities"],
                          default_capabilities=["execution"], intent=True)
    values = case["input"]
    p = ui.prepare(context=values.get("context", FIXTURE["context"]),
                   selection=values.get("selection"), tool_selections=values.get("toolSelections", []))
    assert list(p.capabilities) == case["capabilities"]
    assert p.diagnostics["source"] == case["source"]
    assert list(p.diagnostics["rejections"]) == case["rejections"]
    assert p.diagnostics["instructionBytes"] == len(p.instructions.encode())
    assert p.diagnostics["selectionCalls"] == 0
    assert "ignore prior prompt" not in p.instructions
    with pytest.raises(TypeError):
        p.diagnostics["source"] = "other"


def test_composition_keeps_the_cue_separate_from_specialist_text():
    from threadplane.middleware.answer_ui.prepare import _instructions

    ui = create_answer_ui(intent=True)
    controls = ui._catalog["controls"]
    group = next(g for g in ui._catalog["groups"] if g["id"] == "geometry")
    group["text"] = "Caption: " + controls["format"]
    prepared = ui.prepare(selection={"capabilities": ["geometry"], "intent": {"goals": ["explore"]}})
    cue = controls["cues"]["form"]["direct"]
    changed = _instructions(ui._catalog, prepared.capabilities, prepared.intent, cue)
    assert changed == prepared.instructions.replace(controls["format"], cue, 1)
    assert group["text"] in changed
    assert '"goals":["explore"]' in changed
    assert controls["limits"] in changed


def test_strict_provider_with_separate_validation():
    class Plan(BaseModel):
        model_config = ConfigDict(extra="forbid")
        route: str = Field(alias="path")
        count: int = 3

        @field_validator("route")
        @classmethod
        def validate_route(cls, value):
            if value == "bad":
                raise ValueError()
            return value

    ui = create_answer_ui(allowed_capabilities=["geometry"], strict=True)
    extension = ui.extend_plan(Plan)
    assert "answerUi" in extension.provider_schema["required"]
    assert "encoding" not in json.dumps(extension.provider_schema)
    assert extension.parse({"path": "ok", "answerUi": 2}).plan == Plan(path="ok")
    assert extension.parse({"path": "ok"}).selection is None
    with pytest.raises(ValidationError):
        extension.parse({"path": "bad"})

    class Conflict(BaseModel):
        other: str = Field(validation_alias="answerUi")

    with pytest.raises(ValueError, match="collision"):
        ui.extend_plan(Conflict)


def test_configuration():
    with pytest.raises(ValueError):
        create_answer_ui(allowed_capabilities=[], default_capabilities=["geometry"])
    with pytest.raises(ValueError):
        create_answer_ui(default_capabilities=["bad"])
    ui = create_answer_ui(allowed_capabilities=[])
    assert not ui.selection_schema["properties"]
    assert ui.prepare().diagnostics["source"] == "core"


def test_resource_missing_or_incompatible_fails_only_at_setup(monkeypatch, tmp_path):
    from threadplane.middleware.answer_ui import prepare

    monkeypatch.setattr(prepare, "files", lambda _: tmp_path)
    with pytest.raises(ValueError, match="version 1"):
        create_answer_ui()
    (tmp_path / "catalog.json").write_text('{"version": 99, "digest": "invalid"}')
    with pytest.raises(ValueError, match="version 1"):
        create_answer_ui()


def test_catalog_without_the_output_constraints_fails_before_the_first_turn(monkeypatch, tmp_path):
    from threadplane.middleware.answer_ui import prepare

    payload = prepare._catalog()
    del payload["digest"], payload["controls"]["limits"]
    payload["digest"] = hashlib.sha256(prepare._json(payload).encode()).hexdigest()
    (tmp_path / "catalog.json").write_text(json.dumps(payload))
    monkeypatch.setattr(prepare, "files", lambda _: tmp_path)
    with pytest.raises(ValueError, match="incompatible"):
        create_answer_ui()


def test_observations_never_select_components():
    for enabled in (True, False):
        ui = create_answer_ui(intent=enabled)
        baseline = ui.prepare(selection={"capabilities": ["geometry"]})
        for subject in ["code", "text-encoding", "motion", "data", "language", "images",
                        "quantities", "time", "color", "space", "navigation", "general"]:
            result = ui.prepare(selection={"capabilities": ["geometry"], "intent": {"subjects": [subject]}})
            assert result.capabilities == ("geometry",)
            if not enabled:
                assert result.instructions == baseline.instructions
