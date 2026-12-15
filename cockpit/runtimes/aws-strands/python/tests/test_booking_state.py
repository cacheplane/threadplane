"""The booking's shared state must follow the decision. `book_meeting`
records `booked` or `declined`, and the bridge emits state only from a
`ToolBehavior` hook, so the result hook is what replaces the `pending`
snapshot the frontend received before the approval. No live model calls."""

import asyncio
from types import SimpleNamespace

from src import agent as module
from src.agent import agent, booking_result_state, booking_state


def _reset() -> None:
    module._state["availability"] = None
    module._state["booking"] = None


def test_book_meeting_publishes_state_from_arguments_and_from_its_result():
    behavior = agent.config.tool_behaviors["book_meeting"]
    assert behavior.state_from_args is booking_state
    assert behavior.state_from_result is booking_result_state


def test_result_hook_publishes_the_decided_status_with_sibling_state():
    _reset()
    try:
        module._state["availability"] = {"day": "Tuesday", "slots": ["10:00"]}
        pending = asyncio.run(
            booking_state(SimpleNamespace(tool_input={"topic": "Q3", "slot": "Tuesday 10:00"}))
        )
        assert pending["booking"]["status"] == "pending"

        # What book_meeting records once the human answers.
        module._state["booking"] = {"topic": "Q3", "slot": "Tuesday 10:00", "status": "booked"}
        decided = asyncio.run(booking_result_state(SimpleNamespace(result_data="Meeting booked")))

        assert decided["booking"]["status"] == "booked"
        # Snapshots replace the whole object, so the sibling key must survive.
        assert decided["availability"] == {"day": "Tuesday", "slots": ["10:00"]}
    finally:
        _reset()


def test_result_hook_publishes_nothing_before_any_booking():
    _reset()
    assert asyncio.run(booking_result_state(SimpleNamespace(result_data=""))) is None
