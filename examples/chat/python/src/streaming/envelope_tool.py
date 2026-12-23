"""Parent-LLM-bound tool that emits A2UI 1.0 envelopes as structured tool
arguments. Replaces the old two-LLM `generate_a2ui_schema` flow (parent
calls a sub-LLM that produces envelopes); the parent now emits envelopes
directly so the natural token stream IS the surface-rendering stream.

The tool validates the frame headers before publishing the surface.
"""
from __future__ import annotations

import json
from typing import Literal, Optional

from langchain_core.tools import tool
from pydantic import BaseModel, Field, model_validator

from src.schemas.a2ui_v1 import BASIC_CATALOG_ID, FOUNDATION_CATALOG_ID


class A2uiEnvelope(BaseModel):
    """Single A2UI 1.0 envelope. Carries the protocol `version` plus
    exactly one of the four discriminators — the model_validator below
    enforces this so the parent LLM cannot emit ambiguous or empty
    envelopes."""
    model_config = {"extra": "forbid"}
    version: Literal["1.0"]
    createSurface: Optional[dict] = Field(
        default=None,
        description="Surface-creation envelope: {surfaceId, catalogId, dataModel?, "
        "sendDataModel?}. Required first envelope per surface.",
    )
    updateComponents: Optional[dict] = Field(
        default=None,
        description="Component-tree envelope: {surfaceId, components}. The first "
        "one must include the component with id 'root'.",
    )
    updateDataModel: Optional[dict] = Field(
        default=None,
        description="Data-model envelope: {surfaceId, path?, value}. path "
        "defaults to '/' (whole-model replace). Use null to delete a key.",
    )
    deleteSurface: Optional[dict] = Field(
        default=None,
        description="Surface-deletion envelope: {surfaceId}.",
    )

    @model_validator(mode="after")
    def _exactly_one_discriminator(self) -> "A2uiEnvelope":
        present = sum(
            1 for v in (
                self.createSurface,
                self.updateComponents,
                self.updateDataModel,
                self.deleteSurface,
            )
            if v is not None
        )
        if present != 1:
            raise ValueError(
                f"A2uiEnvelope requires exactly one of "
                f"createSurface / updateComponents / updateDataModel / "
                f"deleteSurface; got {present}"
            )
        body = next(body for body in (
            self.createSurface, self.updateComponents, self.updateDataModel, self.deleteSurface
        ) if body is not None)
        if not isinstance(body.get("surfaceId"), str) or not body["surfaceId"]:
            raise ValueError("A surfaceId is required")
        if self.createSurface is not None and (
            body.get("catalogId") not in (BASIC_CATALOG_ID, FOUNDATION_CATALOG_ID) or "theme" in body
        ):
            raise ValueError("Use the negotiated A2UI 1.0 catalog without a theme override")
        if self.updateDataModel is not None and "value" not in body:
            raise ValueError("updateDataModel requires a value")
        if self.updateComponents is not None and not isinstance(body.get("components"), list):
            raise ValueError("updateComponents requires a components array")
        return self


@tool
def render_a2ui_surface(envelopes: list[A2uiEnvelope]) -> str:
    """Render a UI surface using A2UI 1.0 envelopes. Emit:
      - exactly one `createSurface` (surfaceId + catalogId) FIRST,
      - one or more `updateComponents` (component tree; the FIRST one must
        include the component with id "root" — rendering starts when the
        root component is defined),
      - zero or more `updateDataModel` entries (initial state).

    Envelope order in this call must be: createSurface, then
    updateComponents (root component first), then any updateDataModel
    entries (so the surface mounts and per-component placeholders show
    before initial state arrives).
    """
    if not envelopes:
        raise ValueError("render_a2ui_surface requires at least one envelope")
    return json.dumps([e.model_dump(exclude_none=True) for e in envelopes])
