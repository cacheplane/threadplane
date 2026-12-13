"""Tests for EditForkingAgent: an AG-UI edit (a shorter history ending in a
user message with a new id) replaces the turn it edits instead of being
appended after it. Drives the real bridge over a compiled graph with an
in-process checkpointer and reads the thread back."""
from typing import Any

import pytest
from ag_ui.core import AssistantMessage, RunAgentInput, UserMessage
from ag_ui_langgraph import LangGraphAgent
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, MessagesState, StateGraph

from src.streaming.edit_forking_agent import (
    EditForkingAgent,
    find_regenerate,
    find_truncated_edit,
)
from src.streaming.subagent_emitting_agent import SubagentEmittingAgent

THREAD = "thread-1"


def _graph():
    def reply(state: MessagesState) -> dict[str, Any]:
        last = state["messages"][-1]
        return {"messages": [AIMessage(content=f"echo: {last.content}")]}

    g = StateGraph(MessagesState)
    g.add_node("reply", reply)
    g.set_entry_point("reply")
    g.add_edge("reply", END)
    return g.compile(checkpointer=MemorySaver())


async def _run(agent: LangGraphAgent, run_id: str, messages: list[Any]) -> None:
    run_input = RunAgentInput(
        thread_id=THREAD,
        run_id=run_id,
        messages=messages,
        tools=[],
        context=[],
        state={},
        forwarded_props={},
    )
    # The endpoint clones the agent for every request.
    async for _ in agent.clone().run(run_input):
        pass


async def _thread(agent: LangGraphAgent) -> list[tuple[str, str]]:
    state = await agent.graph.aget_state({"configurable": {"thread_id": THREAD}})
    return [(m.type, m.content) for m in state.values["messages"]]


async def _wire(agent: LangGraphAgent) -> list[Any]:
    """The thread as a client holds it: AG-UI messages with the server's ids."""
    state = await agent.graph.aget_state({"configurable": {"thread_id": THREAD}})
    out: list[Any] = []
    for m in state.values["messages"]:
        if m.type == "human":
            out.append(UserMessage(id=m.id, role="user", content=m.content))
        else:
            out.append(AssistantMessage(id=m.id, role="assistant", content=m.content))
    return out


def _user(message_id: str, text: str) -> UserMessage:
    return UserMessage(id=message_id, role="user", content=text)


async def _two_turns(agent: LangGraphAgent) -> list[Any]:
    await _run(agent, "r1", [_user("u1", "first")])
    await _run(agent, "r2", [*await _wire(agent), _user("u2", "second")])
    return await _wire(agent)


@pytest.mark.asyncio
async def test_editing_the_first_message_replaces_the_whole_thread():
    agent = EditForkingAgent(name="chat", graph=_graph())
    await _two_turns(agent)

    await _run(agent, "r3", [_user("u-edit", "first, edited")])

    assert await _thread(agent) == [
        ("human", "first, edited"),
        ("ai", "echo: first, edited"),
    ]


@pytest.mark.asyncio
async def test_editing_a_later_message_keeps_the_turns_before_it():
    agent = EditForkingAgent(name="chat", graph=_graph())
    wire = await _two_turns(agent)

    await _run(agent, "r3", [*wire[:2], _user("u-edit", "second, edited")])

    assert await _thread(agent) == [
        ("human", "first"),
        ("ai", "echo: first"),
        ("human", "second, edited"),
        ("ai", "echo: second, edited"),
    ]


@pytest.mark.asyncio
async def test_an_ordinary_send_is_still_appended():
    agent = EditForkingAgent(name="chat", graph=_graph())
    wire = await _two_turns(agent)

    await _run(agent, "r3", [*wire, _user("u3", "third")])

    assert [content for _, content in await _thread(agent)] == [
        "first",
        "echo: first",
        "second",
        "echo: second",
        "third",
        "echo: third",
    ]


@pytest.mark.asyncio
async def test_the_stock_bridge_appends_the_edit():
    """Why the subclass exists. If this starts failing, the bridge forks an
    edit with a new id itself and EditForkingAgent can go."""
    agent = LangGraphAgent(name="chat", graph=_graph())
    await _two_turns(agent)

    await _run(agent, "r3", [_user("u-edit", "first, edited")])

    assert [content for _, content in await _thread(agent)][:2] == ["first", "echo: first"]


@pytest.mark.asyncio
async def test_regenerating_the_last_answer_replaces_it():
    agent = EditForkingAgent(name="chat", graph=_graph())
    wire = await _two_turns(agent)

    # A regenerate resends the history up to the prompt, under the ids it has.
    await _run(agent, "r3", wire[:3])

    assert await _thread(agent) == [
        ("human", "first"),
        ("ai", "echo: first"),
        ("human", "second"),
        ("ai", "echo: second"),
    ]
    assert (await _wire(agent))[3].id != wire[3].id


@pytest.mark.asyncio
async def test_regenerating_an_earlier_answer_drops_the_turns_after_it():
    agent = EditForkingAgent(name="chat", graph=_graph())
    wire = await _two_turns(agent)

    await _run(agent, "r3", wire[:1])

    assert await _thread(agent) == [("human", "first"), ("ai", "echo: first")]


@pytest.mark.asyncio
async def test_the_stock_bridge_appends_the_regenerate():
    """Why the subclass covers a regenerate too: the bridge reads a history
    whose ids the checkpoint all holds as a continuation. If this starts
    failing, the bridge forks it itself and `find_regenerate` can go."""
    agent = LangGraphAgent(name="chat", graph=_graph())
    wire = await _two_turns(agent)

    await _run(agent, "r3", wire[:3])

    assert len(await _thread(agent)) > 4


def test_the_example_agent_forks_edits():
    assert issubclass(SubagentEmittingAgent, EditForkingAgent)


CHECKPOINT = [
    HumanMessage(id="u1", content="first"),
    AIMessage(id="a1", content="one"),
    HumanMessage(id="u2", content="second"),
    AIMessage(id="a2", content="two"),
]


def test_finds_the_first_dropped_user_message():
    new = HumanMessage(id="new", content="second, edited")
    assert find_truncated_edit([*CHECKPOINT[:2], new], CHECKPOINT) == (new, "u2")
    assert find_truncated_edit([SystemMessage(content="s"), new], CHECKPOINT) == (new, "u1")


@pytest.mark.parametrize(
    "incoming",
    [
        # an ordinary send: nothing is dropped
        [*CHECKPOINT, HumanMessage(id="u3", content="third")],
        # a regenerate: the last user message is one the checkpoint holds;
        # `find_regenerate` takes it
        CHECKPOINT[:3],
        # a history the checkpoint does not recognise
        [HumanMessage(id="other", content="x"), AIMessage(id="zz", content="y"),
         HumanMessage(id="new", content="z")],
        # no user message at the end
        CHECKPOINT[:2],
        [],
    ],
)
def test_leaves_other_requests_to_the_bridge(incoming):
    assert find_truncated_edit(incoming, CHECKPOINT) is None


def test_finds_the_prompt_whose_answer_is_regenerated():
    assert find_regenerate(CHECKPOINT[:3], CHECKPOINT) is CHECKPOINT[2]
    assert find_regenerate(CHECKPOINT[:1], CHECKPOINT) is CHECKPOINT[0]
    assert (
        find_regenerate([SystemMessage(content="s"), *CHECKPOINT[:3]], CHECKPOINT)
        is CHECKPOINT[2]
    )


@pytest.mark.parametrize(
    "incoming",
    [
        # an ordinary send: the last user message is new
        [*CHECKPOINT, HumanMessage(id="u3", content="third")],
        # an edit: the last user message is new
        [*CHECKPOINT[:2], HumanMessage(id="new", content="second, edited")],
        # a continuation: the history does not end in a user message
        CHECKPOINT,
        CHECKPOINT[:2],
        # a history that is not a leading part of the checkpoint
        [CHECKPOINT[3], CHECKPOINT[2]],
        [HumanMessage(id="other", content="x"), CHECKPOINT[2]],
        [],
    ],
)
def test_other_requests_are_not_a_regenerate(incoming):
    assert find_regenerate(incoming, CHECKPOINT) is None


def test_a_prompt_with_no_answer_yet_is_not_a_regenerate():
    # A retry of a turn the server never answered: there is nothing to replace.
    assert find_regenerate(CHECKPOINT[:3], CHECKPOINT[:3]) is None


def test_tool_results_do_not_hide_an_edit():
    checkpoint = [
        HumanMessage(id="u1", content="first"),
        AIMessage(id="a1", content="", tool_calls=[{"id": "c1", "name": "t", "args": {}}]),
        ToolMessage(id="t1", tool_call_id="c1", content="r"),
        AIMessage(id="a2", content="one"),
        HumanMessage(id="u2", content="second"),
        AIMessage(id="a3", content="two"),
    ]
    new = HumanMessage(id="new", content="second, edited")
    # The client's copy of the tool result carries an id of its own.
    incoming = [
        checkpoint[0],
        checkpoint[1],
        ToolMessage(id="client-tool-id", tool_call_id="c1", content="r"),
        checkpoint[3],
        new,
    ]
    assert find_truncated_edit(incoming, checkpoint) == (new, "u2")
