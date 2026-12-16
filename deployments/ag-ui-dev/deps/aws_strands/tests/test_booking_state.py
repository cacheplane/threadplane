"""Scheduler decisions and display snapshots, without a provider."""

from types import SimpleNamespace

import pytest

from src.agent import (
    agent,
    availability_state,
    booking_result_state,
    booking_state,
    _receipt,
)


def context(thread, call="request"):
    return SimpleNamespace(
        input_data=SimpleNamespace(thread_id=thread),
        tool_input={"topic": "Q3", "slot": "Tuesday 10:00"},
        tool_use_id=call,
        result_data={"day": "Tuesday", "slots": ["10:00"]},
    )


@pytest.mark.parametrize("approved", [True, False])
async def test_publish_only_the_correlated_result(approved):
    behavior = agent.config.tool_behaviors["book_meeting"]
    assert behavior.state_from_args is booking_state
    assert behavior.state_from_result is booking_result_state
    ctx = context(str(approved))
    await availability_state(ctx)
    pending = await booking_state(ctx)
    other = context(f"other-{approved}")
    assert (await booking_state(other))["availability"] is None
    ctx.result_data = _receipt(
        "Q3", "Tuesday 10:00", "request", {"response": {"approved": approved}}
    )
    assert ctx.result_data["reservation"] == ("demo-request" if approved else None)
    stale = context(str(approved), "stale")
    stale.result_data = ctx.result_data
    assert await booking_result_state(stale) is None
    result = await booking_result_state(ctx)
    assert result["booking"]["status"] == ("booked" if approved else "declined")
    assert result["availability"] == {"day": "Tuesday", "slots": ["10:00"]}
    assert pending["booking"]["status"] == "pending"
    assert await booking_result_state(ctx) is None
    assert (await availability_state(other))["booking"]["status"] == "pending"


@pytest.mark.parametrize(
    "answer",
    [
        None,
        {},
        {"response": []},
        {"response": {}},
        {"response": {"approved": "false"}},
        {"response": {"approved": 1}},
        {"response": {"approved": True, "cancelled": True}},
        {"response": {"approved": True}, "cancelled": True},
    ],
)
def test_invalid_or_cancelled_is_not_a_decision(answer):
    with pytest.raises(ValueError):
        _receipt("Q3", "Tuesday 10:00", "request", answer)


@pytest.mark.parametrize("topic,slot", [("", "Tuesday 10:00"), ("Q3", "Tuesday 11:00")])
def test_validate_again_when_answered(topic, slot):
    with pytest.raises(ValueError):
        _receipt(topic, slot, "request", {"response": {"approved": True}})
