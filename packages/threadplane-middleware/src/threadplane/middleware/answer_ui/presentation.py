"""Local presentation suggestions independent of capability selection."""

from typing import Literal, get_args

_ControlAction = Literal["direct", "reuse", "extend", "replace"]
_ACTIONS = get_args(_ControlAction)
AnswerUiPresentation = Literal["example"] | _ControlAction


def _action(benefit: object, surface: str | None) -> AnswerUiPresentation | None:
    """Only a verified replay supplies a surface. Never keep planner free text."""
    keys = {"change", "observe", "action"} if surface else {"change", "observe"}
    if type(benefit) is not dict or set(benefit) != keys:
        return None
    action = benefit.get("action", "example")
    if type(action) is not str or (surface and action not in _ACTIONS):
        return None
    change, observe = benefit["change"], benefit["observe"]
    if action == "direct":
        return "direct" if change is None and observe is None else None
    if not all(type(item) is str and item.replace("\ufeff", "").strip() for item in (change, observe)):
        return None
    return action
