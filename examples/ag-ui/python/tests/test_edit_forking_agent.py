"""Tests for EditForkingAgent: an AG-UI edit (a shorter history ending in a
user message with a new id) replaces the turn it edits instead of being
appended after it. Drives the real bridge over a compiled graph with an
in-process checkpointer and reads the thread back."""
import asyncio
from typing import Any

import pytest
from ag_ui.core import AssistantMessage, EventType, ReasoningMessage, RunAgentInput, UserMessage
from ag_ui_langgraph import LangGraphAgent
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, MessagesState, StateGraph
from langgraph.types import interrupt

from src.streaming.edit_forking_agent import (
    EditForkingAgent,
    drop_made_up_reasoning,
    find_history_the_fork_lacks,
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


async def _run(
    agent: LangGraphAgent, run_id: str, messages: list[Any], *,
    state: dict | None = None, **forwarded: Any,
) -> None:
    run_input = RunAgentInput(
        thread_id=THREAD,
        run_id=run_id,
        messages=messages,
        tools=[],
        context=[],
        state=state or {},
        forwarded_props=forwarded,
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


class _ModeState(MessagesState):
    gen_ui_mode: str
    threadplane_answer_ui: dict
    tp_ref: str


@pytest.mark.asyncio
async def test_drops_nested_private_fields_before_the_bridge_even_without_a_receiver(monkeypatch):
    # This standalone app still runs against the released middleware wheel.
    private = {key: "synthetic-marker" for key in (
        "threadplane_answer_ui", "threadplaneAnswerUi", "threadplane_answer_ui_ref",
        "threadplaneAnswerUiRef", "tp_ref", "tpRef", "tp_mode", "tpMode",
        "untrusted_controls", "untrustedControls", "answer_ui_settings", "answerUiSettings",
        "answer_ui_rendered", "answerUiRendered",
    )}
    request = RunAgentInput(
        thread_id=THREAD, run_id="private", messages=[_user("u1", "hi")],
        tools=[], context=[],
        state={**private, "app": [{"public": 1, **private}]},
        forwarded_props={
            **private,
            "command": {"resume": False, **private},
            "renderer": {"capabilities": [{"name": "public", **private}]},
        },
    )
    seen = []

    async def inspect(self, input):
        seen.append(input)
        yield None

    monkeypatch.setattr(LangGraphAgent, "run", inspect)
    agent = EditForkingAgent(name="chat", graph=_graph())
    async for _ in agent.run(request):
        pass

    assert seen[0].state == {"app": [{"public": 1}]}
    assert seen[0].forwarded_props == {
        "command": {"resume": False},
        "renderer": {"capabilities": [{"name": "public"}]},
    }
    assert request.state["app"][0]["tp_ref"] == "synthetic-marker"
    assert request.forwarded_props["command"]["tp_ref"] == "synthetic-marker"


@pytest.mark.asyncio
@pytest.mark.parametrize("agent_type,old,new", [
    (EditForkingAgent, "answer-ui", "markdown"),
    (EditForkingAgent, "markdown", "answer-ui"),
    (SubagentEmittingAgent, "answer-ui", "markdown"),
    (SubagentEmittingAgent, "markdown", "answer-ui"),
    (SubagentEmittingAgent, "a2ui", "json-render"),
    (SubagentEmittingAgent, "json-render", "a2ui"),
])
@pytest.mark.parametrize("field", ["state", "forwarded"])
async def test_current_mode_survives_both_forks_without_controls(agent_type, old, new, field):
    seen = []

    def reply(state: _ModeState):
        seen.append(state.get("gen_ui_mode"))
        return {"messages": [AIMessage(content="ok")]}

    graph = StateGraph(_ModeState)
    graph.add_node("reply", reply)
    graph.set_entry_point("reply")
    graph.add_edge("reply", END)
    agent = agent_type(name="chat", graph=graph.compile(checkpointer=MemorySaver()))

    def preference(mode):
        patch = {"gen_ui_mode": mode}
        return {"state": patch} if field == "state" else patch

    await _run(agent, "r1", [_user("u1", "first")], **preference(old))
    kept = await _wire(agent)
    second = [*kept, _user("u2", "second")]
    await _run(agent, "r2", second, **preference(old))
    await _run(agent, "regenerate", second, **preference(new))
    await _run(agent, "edit", [*kept, _user("u3", "edited")], **preference(new))
    assert seen == [old, old, new, new]

    # A preference cannot introduce a mode outside the host's policy. The
    # demo does not advertise a receiver, even to a misconfigured client.
    await _run(agent, "disabled", [*await _wire(agent), _user("u4", "last")],
               gen_ui_mode="unsupported", threadplane_answer_ui={"marker": 42},
               state={"tp_ref": "forged"})
    assert seen[-1] == ("markdown" if agent_type is EditForkingAgent else "a2ui")
    config = {"configurable": {"thread_id": THREAD}}
    async for snapshot in agent.graph.aget_state_history(config):
        assert "threadplane_answer_ui" not in snapshot.values
        assert "tp_ref" not in snapshot.values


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


def _stoppable_graph():
    """`_graph`, except that a prompt starting with "long" never gets its
    answer: the node reports that it started and then waits, as a model does
    mid-stream, until the run is cancelled."""
    started = asyncio.Event()

    async def reply(state: MessagesState) -> dict[str, Any]:
        last = state["messages"][-1]
        if last.type == "human" and last.content.startswith("long"):
            started.set()
            await asyncio.Event().wait()
        seen = " | ".join(m.content for m in state["messages"])
        return {"messages": [AIMessage(content=f"saw: {seen}")]}

    g = StateGraph(MessagesState)
    g.add_node("reply", reply)
    g.set_entry_point("reply")
    g.add_edge("reply", END)
    return g.compile(checkpointer=MemorySaver()), started


async def _stopped_turn_then_a_follow_up(agent: LangGraphAgent, started: asyncio.Event) -> list[Any]:
    """Stop the first answer mid-stream, then send a second prompt.

    The stopped answer never reaches a checkpoint: the client alone holds its
    partial text, and sends it to the server as history with the second
    prompt. Returns that request's messages."""
    run = asyncio.create_task(_run(agent, "r1", [_user("u1", "long question")]))
    await asyncio.wait_for(started.wait(), timeout=5)
    run.cancel()
    with pytest.raises(asyncio.CancelledError):
        await run
    assert await _thread(agent) == [("human", "long question")]

    sent = [
        _user("u1", "long question"),
        AssistantMessage(id="a-stopped", role="assistant", content="partial answer"),
        _user("u2", "second"),
    ]
    await _run(agent, "r2", sent)
    assert await _thread(agent) == [
        ("human", "long question"),
        ("ai", "partial answer"),
        ("human", "second"),
        ("ai", "saw: long question | partial answer | second"),
    ]
    return sent


@pytest.mark.asyncio
async def test_regenerating_keeps_a_stopped_answer_only_the_client_held():
    graph, started = _stoppable_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    sent = await _stopped_turn_then_a_follow_up(agent, started)

    # The checkpoint before the second prompt holds the first prompt alone, so
    # the fork has to take the stopped answer from the request.
    await _run(agent, "r3", sent)

    assert await _thread(agent) == [
        ("human", "long question"),
        ("ai", "partial answer"),
        ("human", "second"),
        ("ai", "saw: long question | partial answer | second"),
    ]
    assert [m.id for m in (await _wire(agent))[:3]] == ["u1", "a-stopped", "u2"]


@pytest.mark.asyncio
async def test_editing_keeps_a_stopped_answer_only_the_client_held():
    graph, started = _stoppable_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    sent = await _stopped_turn_then_a_follow_up(agent, started)

    await _run(agent, "r3", [*sent[:2], _user("u-edit", "second, edited")])

    assert await _thread(agent) == [
        ("human", "long question"),
        ("ai", "partial answer"),
        ("human", "second, edited"),
        ("ai", "saw: long question | partial answer | second, edited"),
    ]
    assert [m.id for m in (await _wire(agent))[:3]] == ["u1", "a-stopped", "u-edit"]


@pytest.mark.asyncio
async def test_a_fork_does_not_repeat_what_its_checkpoint_holds():
    """A regenerate and an edit after ordinary turns carry records the fork
    checkpoint already holds. None of them is added a second time."""
    graph, _ = _stoppable_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    await _run(agent, "r1", [_user("u1", "first")])
    await _run(agent, "r2", [*await _wire(agent), _user("u2", "second")])
    await _run(agent, "r3", [*await _wire(agent), _user("u3", "third")])
    wire = await _wire(agent)

    await _run(agent, "r4", wire[:5])
    assert [m.id for m in (await _wire(agent))[:5]] == [m.id for m in wire[:5]]
    assert len(await _thread(agent)) == 6

    await _run(agent, "r5", [*wire[:4], _user("u-edit", "third, edited")])
    after = await _wire(agent)
    assert [m.id for m in after[:5]] == [*[m.id for m in wire[:4]], "u-edit"]
    assert (await _thread(agent))[-1] == (
        "ai",
        "saw: first | saw: first | second | saw: first | saw: first | second"
        " | third, edited",
    )
    assert len(after) == 6


def _unheard_graph():
    """`_graph`, except that a prompt starting with "long" gets its answer only
    when the returned event is set, so a test can stop the run before that."""
    finish = asyncio.Event()

    async def reply(state: MessagesState) -> dict[str, Any]:
        seen = " | ".join(m.text for m in state["messages"])
        if state["messages"][-1].text.startswith("long"):
            await finish.wait()
            return {"messages": [AIMessage(id="a-stopped", content="the whole answer")]}
        return {"messages": [AIMessage(content=f"saw: {seen}")]}

    g = StateGraph(MessagesState)
    g.add_node("reply", reply)
    g.set_entry_point("reply")
    g.add_edge("reply", END)
    return g.compile(checkpointer=MemorySaver()), finish


async def _stop_too_late(agent: LangGraphAgent, finish: asyncio.Event) -> list[Any]:
    """Stop reading the first run, as the endpoint does when the client has
    gone. The model call goes on to its end, and its answer waits in the thread
    as a task result that no checkpoint has. Returns what the client holds: the
    part of the answer that reached it."""
    run = agent.clone().run(RunAgentInput(
        thread_id=THREAD, run_id="r1", messages=[_user("u1", "long question")],
        tools=[], context=[], state={}, forwarded_props={},
    ))
    async for event in run:
        if event.type == EventType.STEP_STARTED:
            break
    await run.aclose()
    finish.set()
    config = {"configurable": {"thread_id": THREAD}}
    for _ in range(500):
        state = await agent.graph.aget_state(config)
        if any(task.result for task in state.tasks):
            break
        await asyncio.sleep(0.01)
    assert [bool(task.result) for task in state.tasks] == [True]
    assert [m.id for m in state.values["messages"]] == ["u1", "a-stopped"]
    return [
        _user("u1", "long question"),
        AssistantMessage(id="a-stopped", role="assistant", content="the who"),
    ]


@pytest.mark.asyncio
async def test_a_stopped_answer_the_server_finished_stays_as_the_client_holds_it():
    graph, finish = _unheard_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    client = await _stop_too_late(agent, finish)

    await _run(agent, "r2", [*client, _user("u2", "second")])

    assert await _thread(agent) == [
        ("human", "long question"),
        ("ai", "the who"),
        ("human", "second"),
        ("ai", "saw: long question | the who | second"),
    ]


@pytest.mark.asyncio
async def test_the_stock_bridge_loses_the_stopped_answer():
    """Why the subclass reads the thread as stored. If this starts failing, the
    bridge keeps the answer itself and `_as_stored` can go."""
    graph, finish = _unheard_graph()
    agent = LangGraphAgent(name="chat", graph=graph)
    client = await _stop_too_late(agent, finish)

    await _run(agent, "r2", [*client, _user("u2", "second")])

    assert [content for _, content in await _thread(agent)][:2] == ["long question", "second"]


@pytest.mark.asyncio
async def test_regenerating_a_stopped_answer_replaces_it():
    graph, finish = _unheard_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    client = await _stop_too_late(agent, finish)

    await _run(agent, "r2", client[:1])

    assert await _thread(agent) == [("human", "long question"), ("ai", "the whole answer")]


@pytest.mark.asyncio
async def test_editing_the_prompt_of_a_stopped_answer_replaces_the_turn():
    graph, finish = _unheard_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    await _stop_too_late(agent, finish)

    await _run(agent, "r2", [_user("u-edit", "short question")])

    assert await _thread(agent) == [
        ("human", "short question"),
        ("ai", "saw: short question"),
    ]


@pytest.mark.asyncio
async def test_a_resume_keeps_the_result_of_the_step_that_waits_with_it():
    """Two nodes run side by side and one pauses. The other one's result is
    used when the pause is answered, so it is not read as a stopped answer."""
    def note(_: MessagesState) -> dict[str, Any]:
        return {"messages": [AIMessage(id="a-note", content="noted")]}

    def ask(_: MessagesState) -> dict[str, Any]:
        return {"messages": [AIMessage(id="a-ask", content=f"got {interrupt('ok?')}")]}

    g = StateGraph(MessagesState)
    g.add_node("note", note)
    g.add_node("ask", ask)
    g.set_conditional_entry_point(lambda _: ["note", "ask"], ["note", "ask"])
    agent = EditForkingAgent(name="chat", graph=g.compile(checkpointer=MemorySaver()))
    await _run(agent, "r1", [_user("u1", "first")])

    await _run(agent, "r2", await _wire(agent), command={"resume": "yes"})

    assert sorted(await _thread(agent)) == [
        ("ai", "got yes"),
        ("ai", "noted"),
        ("human", "first"),
    ]


MADE_UP = "5706019a-3a3e-4a57-9d55-0c3a2b1f7e10"


def _reasoning(record_id: str, text: str) -> ReasoningMessage:
    return ReasoningMessage(id=record_id, role="reasoning", content=text)


@pytest.mark.asyncio
async def test_reasoning_under_an_id_the_bridge_made_up_does_not_reach_the_model():
    """OpenAI refuses a reasoning item whose id it did not send, and the thread
    would send it again with every later message."""
    agent = EditForkingAgent(name="chat", graph=_graph())

    await _run(agent, "r1", [
        _user("u1", "first"),
        _reasoning("rs_1", "part one"),
        _reasoning(MADE_UP, "part two"),
        AssistantMessage(id="a-stopped", role="assistant", content="partial"),
        _user("u2", "second"),
    ])

    state = await agent.graph.aget_state({"configurable": {"thread_id": THREAD}})
    stopped = state.values["messages"][1]
    assert [block.get("id") for block in stopped.content if block["type"] == "reasoning"] == ["rs_1"]
    assert stopped.text == "partial"


@pytest.mark.asyncio
async def test_a_fork_leaves_out_made_up_reasoning_too():
    graph, started = _stoppable_graph()
    agent = EditForkingAgent(name="chat", graph=graph)
    sent = await _stopped_turn_then_a_follow_up(agent, started)

    await _run(agent, "r3", [sent[0], _reasoning(MADE_UP, "why"), *sent[1:]])

    state = await agent.graph.aget_state({"configurable": {"thread_id": THREAD}})
    assert state.values["messages"][1].content == "partial answer"


def test_only_made_up_reasoning_is_dropped():
    answer = AssistantMessage(id=MADE_UP, role="assistant", content="kept")
    kept = [_reasoning("rs_68a1", "a"), _reasoning("thought-7", "b"), answer]
    assert drop_made_up_reasoning([
        kept[0],
        _reasoning(MADE_UP, "c"),
        kept[1],
        _reasoning("lc_run--1-reasoning-0", "d"),
        answer,
    ]) == kept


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


def test_finds_the_history_the_fork_checkpoint_lacks():
    stopped = AIMessage(id="a-stopped", content="partial")
    prompt = HumanMessage(id="u2", content="second")
    incoming = [SystemMessage(content="s"), CHECKPOINT[0], stopped, prompt]
    # The checkpoint before the prompt holds the first user message alone.
    assert find_history_the_fork_lacks(incoming, prompt, CHECKPOINT[:1]) == [stopped]
    # Nothing is repeated when the fork checkpoint holds it all.
    assert find_history_the_fork_lacks([*CHECKPOINT[:2], prompt], prompt, CHECKPOINT[:2]) == []
    # An empty fork checkpoint lacks every record, in the order sent.
    assert find_history_the_fork_lacks(incoming, prompt, []) == [CHECKPOINT[0], stopped]


def test_a_tool_result_the_fork_checkpoint_holds_is_not_sent_again():
    call = AIMessage(id="a1", content="", tool_calls=[{"id": "c1", "name": "t", "args": {}}])
    fork = [
        HumanMessage(id="u1", content="first"),
        call,
        ToolMessage(id="t1", tool_call_id="c1", content="r"),
    ]
    prompt = HumanMessage(id="u2", content="second")
    # The client's copy of the tool result carries an id of its own.
    theirs = ToolMessage(id="client-tool-id", tool_call_id="c1", content="r")
    assert find_history_the_fork_lacks([fork[0], call, theirs, prompt], prompt, fork) == []
    # A result the fork checkpoint has no copy of is kept.
    assert find_history_the_fork_lacks([fork[0], call, theirs, prompt], prompt, fork[:2]) == [theirs]
