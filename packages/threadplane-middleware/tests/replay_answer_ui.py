"""Replay the portable fixture against the installed Python package, without Node."""

import json
import sys

from threadplane.middleware.answer_ui import create_answer_ui


def replay(fixture):
    options = fixture["options"]
    ui = create_answer_ui(
        allowed_capabilities=options["allowedCapabilities"],
        default_capabilities=options["defaultCapabilities"],
        intent=options["intent"],
    )
    for case in fixture["cases"]:
        args = case["input"]
        result = ui.prepare(selection=args.get("selection"),
                            context=args.get("context", fixture["context"]),
                            tool_selections=args.get("toolSelections", ()))
        yield {
            "name": case["name"], "instructions": result.instructions,
            "capabilities": result.capabilities,
            "intent": dict(result.intent) if result.intent else None,
            "diagnostics": dict(result.diagnostics),
        }


if __name__ == "__main__":
    json.dump(list(replay(json.load(sys.stdin))), sys.stdout, ensure_ascii=False)
