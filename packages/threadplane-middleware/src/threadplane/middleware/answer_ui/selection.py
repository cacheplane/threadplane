"""Normalize a trusted current decision without reading conversation text."""

import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass

_KEYS = ("threadId", "branchId", "turnId", "invocationId")


@dataclass(frozen=True)
class Configuration:
    allowed: tuple[str, ...]
    defaults: tuple[str, ...]
    intent: bool
    strict: bool


def configuration(ids, allowed, defaults, intent, strict) -> Configuration:
    if allowed is None:
        allowed = ids
    for values, permitted in ((allowed, ids), (defaults, allowed)):
        if (not isinstance(values, (list, tuple))
                or any(v not in permitted for v in values) or len(values) != len(set(values))):
            raise ValueError("Invalid Answer UI capabilities or defaults outside allowlist")
    if not isinstance(intent, bool) or not isinstance(strict, bool):
        raise ValueError("Expected boolean Answer UI options")
    return Configuration(tuple(k for k in ids if k in allowed),
                         tuple(k for k in ids if k in defaults), intent, strict)


def _current(context):
    if not isinstance(context, dict):
        return False
    for key in _KEYS:
        value = context.get(key)
        if (not isinstance(value, str) or not value.strip()
                or len(value.encode("utf-16-le", "surrogatepass")) > 512):
            return False
    deadline = context.get("expiresAt")
    return "expiresAt" not in context or (
        type(deadline) is int and time.time() * 1000 < deadline < 2**53
    )


def _observations(value, vocabulary, matched, reject):
    if value is None:
        return None
    if not isinstance(value, dict):
        reject("invalid-intent")
        return None
    result = {}
    for name, choices in vocabulary.items():
        raw = value.get(name)
        if raw is None:
            continue
        single = name in ("interaction", "followUp")
        items = [raw] if single else raw
        if (not isinstance(items, list) or len(items) > 3 or (name == "goals" and not items)
                or any(item not in choices for item in items) or len(items) != len(set(items))):
            reject("invalid-intent")
        elif name == "followUp" and not matched:
            reject("stale-follow-up")
        else:
            result[name] = raw if single else tuple(items)
    return result or None


def _proposal(raw, catalog, cfg, context, reject: Callable[[str], None]):
    if not isinstance(raw, dict) or set(raw) - {"binding", "capabilities", "intent"}:
        reject("malformed")
        return None
    binding = raw.get("binding")
    if "binding" in raw and (not _current(context) or not _current(binding)
                             or any(context[key] != binding[key] for key in _KEYS)):
        reject("stale")
        return None
    capabilities = raw.get("capabilities")
    if capabilities is not None and (
        not isinstance(capabilities, list) or len(capabilities) > 64
        or any(not isinstance(key, str) for key in capabilities)
    ):
        reject("malformed")
        return None
    ids = [g["id"] for g in catalog["groups"]]
    selected = set()
    for key in capabilities or ():
        if key not in ids:
            reject("unknown")
        elif key not in cfg.allowed:
            reject("denied")
        elif key in selected:
            reject("duplicate")
        else:
            selected.add(key)
    previous = (context or {}).get("previousMessage")
    matched = previous and previous == (binding or {}).get("previousMessage")
    intent = _observations(raw.get("intent"), catalog["vocabulary"], matched, reject) if cfg.intent else None
    return (None if capabilities is None else tuple(k for k in ids if k in selected)), intent


def select(catalog, cfg: Configuration, selection, context, tool_selections: Sequence):
    rejections = []

    def reject(code):
        if code not in rejections:
            rejections.append(code)

    decision = None
    if context is not None and not _current(context):
        reject("stale")
    elif selection is not None:
        decision = _proposal(selection, catalog, cfg, context, reject)
    elif not isinstance(tool_selections, (list, tuple)) or len(tool_selections) > 64:
        reject("malformed")
    elif tool_selections:
        tools = [_proposal(item, catalog, cfg, context, reject) for item in tool_selections]
        if all(item == tools[0] for item in tools):
            decision = tools[0]
        else:
            reject("conflict")
    capabilities, intent = decision or (None, None)
    if capabilities is not None:
        source = "plan" if selection is not None else "tool"
    else:
        capabilities = cfg.defaults
        source = "default" if capabilities else "core"
    return capabilities, intent, source, tuple(rejections)
