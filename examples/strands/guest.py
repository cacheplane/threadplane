"""A Strands tool requests editable A2UI details, then a separate decision."""

import re
import sqlite3
from contextlib import closing

from strands import tool
from strands.types.tools import ToolContext

BASIC = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"


def guest_form(surface):
    fields = {
        "title": "Meeting title",
        "time": "Tuesday start (HH:MM)",
        "guest": "Guest",
    }
    context = {key: {"@path": "/" + key} for key in fields}
    inputs = []
    checks = []
    for key, label in fields.items():
        check = {
            "condition": {"@call": "required", "args": {"value": context[key]}},
            "message": f"{label} is required.",
        }
        checks.append(check)
        inputs.append(
            {
                "id": key,
                "component": "TextField",
                "label": label,
                "value": context[key],
                "@checks": [check],
            }
        )
    return {
        "version": "1.0",
        "createSurface": {
            "surfaceId": surface,
            "catalogId": BASIC,
            "dataModel": {"title": "Design review", "time": "10:00", "guest": ""},
            "components": [
                {"id": "root", "component": "Column", "children": [*fields, "request"]},
                *inputs,
                {
                    "id": "request",
                    "component": "Button",
                    "child": "label",
                    "@checks": checks,
                    "action": {
                        "event": {"name": "requestApproval", "context": context}
                    },
                },
                {"id": "label", "component": "Text", "text": "Request approval"},
            ],
        },
    }


def init_guests(db):
    db.execute("""CREATE TABLE IF NOT EXISTS meeting_reviews (
        thread TEXT PRIMARY KEY, surface TEXT UNIQUE, guest TEXT NOT NULL,
        title TEXT NOT NULL, start_time TEXT NOT NULL, approved INTEGER NOT NULL)""")


def meeting_details(surface, frame):
    action = frame.get("action") if isinstance(frame, dict) else None
    context = action.get("context") if isinstance(action, dict) else None
    if (
        not isinstance(context, dict)
        or frame.get("version") != "1.0"
        or action.get("surfaceId") != surface
        or action.get("sourceComponentId") != "request"
        or action.get("name") != "requestApproval"
        or set(context) != {"guest", "title", "time"}
        or not all(
            isinstance(v, str) and 1 <= len(v.strip()) <= 80 for v in context.values()
        )
        or not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", context["time"].strip())
    ):
        raise ValueError("Invalid meeting details")
    return dict(surfaceId=surface, **{k: v.strip() for k, v in context.items()})


def record_meeting(path, thread, proposal, decision):
    surface = proposal["surfaceId"]
    if (
        not isinstance(decision, dict)
        or set(decision) != {"approved", "surfaceId"}
        or decision["surfaceId"] != surface
        or type(decision["approved"]) is not bool
    ):
        raise ValueError("Invalid decision")
    values = (
        surface,
        proposal["guest"],
        proposal["title"],
        proposal["time"],
        decision["approved"],
    )
    with closing(sqlite3.connect(path)) as db, db:
        db.execute(
            "INSERT OR IGNORE INTO meeting_reviews VALUES (?,?,?,?,?,?)",
            (thread, *values),
        )
        saved = db.execute(
            "SELECT surface, guest, title, start_time, approved FROM meeting_reviews WHERE thread=?",
            (thread,),
        ).fetchone()
        if saved != values:
            raise ValueError("Conflicting decision")
    return dict(threadId=thread, **proposal, approved=decision["approved"])


@tool(context=True)
def review_meeting(tool_context: ToolContext) -> dict:
    """Collect meeting details, then record the decision on that proposal."""
    surface = tool_context.tool_use["toolUseId"]
    answer = tool_context.interrupt("guest", reason=guest_form(surface))
    if answer.get("cancelled"):
        raise ValueError("Cancelled guest form")
    proposal = meeting_details(surface, answer.get("response"))
    # On resume Strands replays the tool. Keep both pauses ahead of the write.
    reply = tool_context.interrupt("approve_meeting", reason=proposal)
    if reply.get("cancelled"):
        raise ValueError("Cancelled review")
    state = tool_context.invocation_state
    return record_meeting(
        state["database"], state["owner"], proposal, reply.get("response")
    )
