"""Local, stateless preparation. No renderer or network client is needed."""

import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from importlib.resources import files
from types import MappingProxyType

from .schema import Plan, PlanExtension, extend_plan, selection_schema
from .selection import Configuration, configuration, select


def _json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _instructions(catalog: dict, capabilities: Sequence[str], intent: Mapping | None,
                  cue: str | None = None) -> str:
    controls = catalog["controls"]
    presentation = controls["format"] if cue is None else cue
    fragments = [catalog["core"], presentation + " " + controls["limits"]]
    fragments.extend(g["text"] for g in catalog["groups"] if g["id"] in capabilities)
    if intent:
        fragments.append("Possible user needs (verify against the latest request) — " + _json(dict(intent)))
    return "\n\n".join(fragments)


def _catalog():
    try:
        payload = json.loads(files(__package__).joinpath("catalog.json").read_text(encoding="utf-8"))
        digest = payload.pop("digest")
        if (payload["version"] == 1 and payload["fence"] == "answer-ui-v1"
                and payload["compiler"] == "threadplane-jsx-1"
                and isinstance(payload["controls"]["limits"], str) and payload["controls"]["limits"].strip()
                and hashlib.sha256(_json(payload).encode()).hexdigest() == digest):
            return {**payload, "digest": digest}
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        pass
    raise ValueError("Missing or incompatible Answer UI catalog. Expected version 1.")


@dataclass(frozen=True)
class PreparedAnswerUi:
    instructions: str
    capabilities: tuple[str, ...]
    intent: Mapping | None
    diagnostics: Mapping


@dataclass(frozen=True)
class AnswerUi:
    _catalog: dict
    _config: Configuration

    @property
    def selection_schema(self) -> dict:
        return selection_schema(self._catalog, self._config)

    def extend_plan(self, plan: type[Plan]) -> PlanExtension[Plan]:
        return extend_plan(plan, self.selection_schema, self._config.strict)

    def prepare(self, *, selection: object = None, context: dict | None = None,
                tool_selections: Sequence[object] = ()) -> PreparedAnswerUi:
        """Use private planner output and trusted server decisions from this execution only."""
        capabilities, intent, source, rejections = select(
            self._catalog, self._config, selection, context, tool_selections
        )
        instructions = _instructions(self._catalog, capabilities, intent)
        diagnostics = MappingProxyType({
            "catalogVersion": self._catalog["version"], "digest": self._catalog["digest"],
            "source": source, "capabilities": capabilities, "rejections": rejections,
            "instructionBytes": len(instructions.encode()), "selectionCalls": 0,
        })
        return PreparedAnswerUi(instructions, capabilities, MappingProxyType(intent) if intent else None, diagnostics)


def create_answer_ui(*, allowed_capabilities: Sequence[str] | None = None,
                     default_capabilities: Sequence[str] = (),
                     intent: bool = False, strict: bool = False) -> AnswerUi:
    """Configure allowed groups, defaults and optional planner observations once per app."""
    catalog = _catalog()
    ids = tuple(group["id"] for group in catalog["groups"])
    return AnswerUi(catalog, configuration(ids, allowed_capabilities, default_capabilities, intent, strict))
