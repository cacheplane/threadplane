"""Local, single-user approval example. No cloud service or calendar."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import UUID, uuid4

from ag_ui_strands import StrandsAgent, StrandsAgentConfig, add_strands_fastapi_endpoint
from fastapi import FastAPI, HTTPException
from guest import init_guests, review_meeting
from strands import Agent, tool
from strands.models.model import Model
from strands.session import SnapshotSessionManager
from strands.storage import LocalFileStorage
from strands.types.tools import ToolContext

DATA = Path(".sessions")
DATA.mkdir(mode=0o700, exist_ok=True)
DB = DATA / "calendar.db"
with closing(sqlite3.connect(DB)) as db:
    init_guests(db)
    db.execute("""CREATE TABLE IF NOT EXISTS decisions (
        thread TEXT PRIMARY KEY, decision TEXT UNIQUE, slot TEXT,
        status TEXT, reservation TEXT UNIQUE)""")
    db.execute("""CREATE UNIQUE INDEX IF NOT EXISTS booked_slot
        ON decisions(slot) WHERE status='booked'""")


class ScriptedModel(Model):
    def __init__(self, name, arguments):
        self.name = name
        self.arguments = arguments

    def get_config(self):
        return {"model_id": "local"}

    def update_config(self, **kwargs):
        pass

    def structured_output(self, *args, **kwargs):
        raise NotImplementedError

    async def stream(self, messages, *args, **kwargs):
        yield {"messageStart": {"role": "assistant"}}
        if "toolResult" in messages[-1]["content"][0]:
            delta, stop = {"text": "Done"}, "end_turn"
        else:
            yield {
                "contentBlockStart": {
                    "contentBlockIndex": 0,
                    "start": {
                        "toolUse": {"toolUseId": str(uuid4()), "name": self.name}
                    },
                }
            }
            delta, stop = (
                {"toolUse": {"input": json.dumps(self.arguments)}},
                "tool_use",
            )
        yield {"contentBlockDelta": {"contentBlockIndex": 0, "delta": delta}}
        yield {"contentBlockStop": {"contentBlockIndex": 0}}
        yield {"messageStop": {"stopReason": stop}}


def decide(thread, decision, slot, approved):
    """One transaction owns both the fictional booking and its receipt."""
    if type(approved) is not bool or slot != "Tuesday 10:00":
        raise ValueError("Invalid booking decision")
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute(
            "SELECT decision, slot, status, reservation FROM decisions WHERE thread=?",
            (thread,),
        ).fetchone()
        if previous:
            if previous[:2] != (decision, slot):
                raise ValueError("Stale decision")
            status, reservation = previous[2:]
        else:
            taken = db.execute(
                "SELECT 1 FROM decisions WHERE slot=? AND status='booked'", (slot,)
            ).fetchone()
            status = ("unavailable" if taken else "booked") if approved else "declined"
            reservation = str(uuid4()) if status == "booked" else None
            db.execute(
                "INSERT INTO decisions VALUES (?,?,?,?,?)",
                (thread, decision, slot, status, reservation),
            )
    return dict(
        threadId=thread,
        decisionId=decision,
        slot=slot,
        status=status,
        reservation=reservation,
    )


@tool(context=True)
def reserve(slot: str, tool_context: ToolContext) -> dict:
    """Reserve a fictional slot after a decision.

    Args:
        slot: Proposed meeting time.
    """
    decision = tool_context.tool_use["toolUseId"]
    answer = tool_context.interrupt(
        "reserve", reason={"slot": slot, "decisionId": decision}
    )
    payload = answer.get("response")
    if (
        answer.get("cancelled")
        or not isinstance(payload, dict)
        or payload.get("decisionId") != decision
    ):
        raise ValueError("Missing or stale decision")
    return decide(
        tool_context.invocation_state["owner"], decision, slot, payload.get("approved")
    )


def identify(request, data):
    # Local demo only. A public service must authenticate every request and
    # authorize both the thread and its receipt against the current principal.
    try:
        if str(UUID(data.thread_id)) != data.thread_id:
            raise ValueError
    except ValueError:
        raise HTTPException(400, "Expected a UUID thread")
    return {"owner": data.thread_id, "database": str(DB)}


def make_bridge(name, model, handler):
    return StrandsAgent(
        Agent(model=model, tools=[handler], callback_handler=None),
        name=name,
        config=StrandsAgentConfig(
            thread_idle_timeout=900,
            # Match template defaults with fresh per-thread state.
            thread_agent_kwargs=lambda _: {
                "sort_tools": False,
                "conversation_manager": None,
            },
            session_manager_provider=lambda data: SnapshotSessionManager(
                session_id=data.thread_id,
                storage=LocalFileStorage(
                    str(DATA if name == "calendar" else DATA / name)
                ),
            ),
        ),
    )


app = FastAPI()
bridge = make_bridge(
    "calendar", ScriptedModel("reserve", {"slot": "Tuesday 10:00"}), reserve
)
guest_bridge = make_bridge("guest", ScriptedModel("review_meeting", {}), review_meeting)
add_strands_fastapi_endpoint(
    app, guest_bridge, "/guest-agent", invocation_state_provider=identify
)
add_strands_fastapi_endpoint(app, bridge, "/agent", invocation_state_provider=identify)


@app.get("/guest-receipt/{thread}/{surface}")
def guest_receipt(thread: UUID, surface: UUID):
    with closing(sqlite3.connect(DB)) as db:
        row = db.execute(
            "SELECT guest, title, start_time, approved FROM meeting_reviews WHERE thread=? AND surface=?",
            (str(thread), str(surface)),
        ).fetchone()
    if not row:
        raise HTTPException(404, "No guest receipt yet")
    return dict(
        threadId=str(thread),
        surfaceId=str(surface),
        guest=row[0],
        title=row[1],
        time=row[2],
        approved=bool(row[3]),
    )


@app.get("/receipt/{thread}/{decision}")
def receipt(thread: UUID, decision: UUID):
    with closing(sqlite3.connect(DB)) as db:
        row = db.execute(
            "SELECT slot, status, reservation FROM decisions WHERE thread=? AND decision=?",
            (str(thread), str(decision)),
        ).fetchone()
    if not row:
        raise HTTPException(404, "No receipt yet")
    return dict(
        threadId=str(thread),
        decisionId=str(decision),
        slot=row[0],
        status=row[1],
        reservation=row[2],
    )
