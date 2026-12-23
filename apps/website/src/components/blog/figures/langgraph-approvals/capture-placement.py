"""Record how many refunds each placement issues, for Figure 1 of the post
"Human-in-the-Loop LangGraph Agents in Angular".

It builds the refund graph three ways, with the call that moves money before
the pause, after it in the same node, and in the next node. Each graph pauses
once and is resumed with an approval or a decline, on LangGraph's own
`MemorySaver`. Nothing here needs a model.

    python capture-placement.py

Run it from an environment with the interrupts example's lockfile installed
(`cockpit/langgraph/interrupts/python`). It writes `placement.json` beside
this script, and `scenario.spec.ts` checks the figure against it.
"""

import json
from importlib.metadata import version
from pathlib import Path
from typing import TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class Refund(TypedDict, total=False):
    amount: float
    approved: bool


def record(placement: str, approved: bool, second_pause: bool = False) -> dict:
    refunds: list[float] = []
    starts: list[str] = []

    def request_approval(state: Refund) -> dict:
        starts.append("request_approval")
        if placement == "before":
            refunds.append(state["amount"])
        decision = interrupt({"kind": "refund_approval", "amount": state["amount"]})
        if placement == "after" and decision["approved"]:
            refunds.append(state["amount"])
        if second_pause:
            interrupt({"kind": "notify_customer"})
        return {"approved": decision["approved"]}

    def issue(state: Refund) -> dict:
        refunds.append(state["amount"])
        return {}

    graph = StateGraph(Refund)
    graph.add_node("request_approval", request_approval)
    graph.add_edge(START, "request_approval")
    if placement == "next":
        graph.add_node("issue", issue)
        graph.add_conditional_edges(
            "request_approval", lambda s: "issue" if s["approved"] else END
        )
        graph.add_edge("issue", END)
    else:
        graph.add_edge("request_approval", END)
    app = graph.compile(checkpointer=MemorySaver())
    config = {"configurable": {"thread_id": "refund"}}

    app.invoke({"amount": 47.5}, config)
    at_pause = len(refunds)
    app.invoke(Command(resume={"approved": approved}), config)
    if second_pause:
        app.invoke(Command(resume=True), config)
    assert not app.get_state(config).next, "the run must be over"
    return {"atPause": at_pause, "atEnd": len(refunds), "nodeStarts": len(starts)}


if __name__ == "__main__":
    placements = ("before", "after", "next")
    captured = {
        "langgraph": version("langgraph"),
        "placements": {
            p: {"approve": record(p, True), "decline": record(p, False)}
            for p in placements
        },
        # A second pause in the same node replays the refund above it.
        "secondPause": {
            p: record(p, True, second_pause=True) for p in placements
        },
    }
    out = Path(__file__).with_name("placement.json")
    out.write_text(json.dumps(captured, indent=2) + "\n")
    print(out.read_text())
