"""Optional provider JSON Schema, separate from the original business validators."""

from dataclasses import dataclass
from typing import Generic, TypeVar

from pydantic import AliasChoices, AliasPath, BaseModel

from .selection import Configuration

Plan = TypeVar("Plan", bound=BaseModel)


def _object(properties, strict):
    schema = {
        "type": "object", "additionalProperties": False,
        "properties": {key: {"anyOf": [value, {"type": "null"}]} for key, value in properties.items()},
    }
    if strict:
        schema["required"] = list(properties)
    return schema


def selection_schema(catalog, cfg: Configuration) -> dict:
    properties = {}
    if cfg.allowed:
        properties["capabilities"] = {
            "type": "array", "items": {"type": "string", "enum": list(cfg.allowed)},
            "description": "\n".join(g["id"] + " — " + g["description"]
                                     for g in catalog["groups"] if g["id"] in cfg.allowed),
        }
    if cfg.intent:
        fields = {}
        for name, values in catalog["vocabulary"].items():
            item = {"type": "string", "enum": list(values)}
            fields[name] = item if name in ("interaction", "followUp") else {
                "type": "array", "items": item,
                "minItems": 1 if name == "goals" else 0, "maxItems": 3,
            }
        properties["intent"] = _object(fields, cfg.strict)
    return _object(properties, cfg.strict)


@dataclass(frozen=True)
class ParsedPlan(Generic[Plan]):
    plan: Plan
    selection: object


@dataclass(frozen=True)
class PlanExtension(Generic[Plan]):
    provider_schema: dict
    _plan: type[Plan]

    def parse(self, raw: object) -> ParsedPlan[Plan]:
        if not isinstance(raw, dict):
            return ParsedPlan(self._plan.model_validate(raw), None)
        business = raw.copy()
        selection = business.pop("answerUi", None)
        # A provider cannot assert a host identity.
        if isinstance(selection, dict) and "binding" in selection:
            selection = False
        return ParsedPlan(self._plan.model_validate(business), selection)


def _collision(alias, key):
    if isinstance(alias, AliasChoices):
        return any(_collision(choice, key) for choice in alias.choices)
    if isinstance(alias, AliasPath):
        return alias.path[0] == key
    return alias == key


def check_plan_field(plan: type[Plan], key: str) -> None:
    for name, field in plan.model_fields.items():
        aliases = (name, field.alias, field.validation_alias, field.serialization_alias)
        if any(_collision(alias, key) for alias in aliases):
            raise ValueError(f"Plan {key} collision")


def extend_plan(plan: type[Plan], extension: dict, strict: bool) -> PlanExtension[Plan]:
    check_plan_field(plan, "answerUi")
    schema = plan.model_json_schema(by_alias=True, mode="validation")
    if schema.get("type") != "object" or "properties" not in schema:
        raise ValueError("Expected an object plan schema")
    schema["properties"]["answerUi"] = {"anyOf": [extension, {"type": "null"}]}
    if strict:
        schema.setdefault("required", []).append("answerUi")
    return PlanExtension(schema, plan)
