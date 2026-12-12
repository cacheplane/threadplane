import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from src.graph import _close_unanswered_tool_calls


def _call(id_: str, name: str = "research") -> dict:
    return {"id": id_, "name": name, "args": {}, "type": "tool_call"}


@pytest.mark.smoke
def test_a_call_stopped_before_its_result_gets_one_after_it():
    # A run stopped while the tool ran saved the call and no result; the next
    # message must not send the model an unanswered call.
    messages = [
        HumanMessage(content="Write an essay", id="h1"),
        AIMessage(content="Delegating", tool_calls=[_call("call-1")], id="a1"),
        HumanMessage(content="Never mind", id="h2"),
    ]
    out = _close_unanswered_tool_calls(messages)
    assert [type(m).__name__ for m in out] == [
        "HumanMessage", "AIMessage", "ToolMessage", "HumanMessage",
    ]
    assert out[2].tool_call_id == "call-1"
    assert "stopped" in out[2].content


@pytest.mark.smoke
def test_answered_calls_are_left_alone():
    messages = [
        HumanMessage(content="Hi", id="h1"),
        AIMessage(content="", tool_calls=[_call("call-1"), _call("call-2")], id="a1"),
        ToolMessage(content="one", tool_call_id="call-1", id="t1"),
        ToolMessage(content="two", tool_call_id="call-2", id="t2"),
    ]
    assert _close_unanswered_tool_calls(messages) == messages


@pytest.mark.smoke
def test_only_the_missing_result_of_a_batch_is_added():
    messages = [
        AIMessage(content="", tool_calls=[_call("call-1"), _call("call-2")], id="a1"),
        ToolMessage(content="one", tool_call_id="call-1", id="t1"),
        HumanMessage(content="Next", id="h1"),
    ]
    out = _close_unanswered_tool_calls(messages)
    assert [getattr(m, "tool_call_id", None) for m in out] == [
        None, "call-1", "call-2", None,
    ]


@pytest.mark.smoke
def test_the_input_list_is_not_changed():
    messages = [AIMessage(content="", tool_calls=[_call("call-1")], id="a1")]
    _close_unanswered_tool_calls(messages)
    assert len(messages) == 1
