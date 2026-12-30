"""Replay historical host policies explicitly through the benchmark graph."""

import asyncio
import json
import os
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

import scripts.answer_ui_benchmarks as ui
import src.graph as chat

pytestmark = pytest.mark.smoke
_REPO = Path(__file__).resolve().parents[4]
_WIDTH = json.loads((_REPO / "fixtures/generative-ui/answer-ui-trajectory.json").read_text())
_INTENT = json.loads((_REPO / "fixtures/generative-ui/answer-ui-intent.json").read_text())
_MARK = {ui.GENERATIVE_UI_FORMAT_KEY: "answer-ui"}
_FOLLOW_UPS = [case for case in _INTENT if "question" in case]


@pytest.mark.parametrize("case", _INTENT, ids=lambda case: case["name"])
def test_the_structured_plan_matches_the_shared_cases(case):
    plan = ui.plan_answer_ui(case["context"])
    assert plan.pop("instructions")
    assert plan == case["expected"]


def test_the_instructions_also_agree_with_the_typescript_compiler():
    if not shutil.which("node") or not (_REPO / "node_modules/tsx").exists():
        if os.environ.get("CI"):
            pytest.fail("CI needs Node and workspace dependencies for the prompt drift check")
        pytest.skip("the compiler needs Node and workspace dependencies")
    script = """
        import {readFileSync} from 'node:fs';
        import {planMessageInstructions} from './eval/legacy/index.ts';
        const cases = JSON.parse(readFileSync(0, 'utf8'));
        process.stdout.write(JSON.stringify(cases.map(c => planMessageInstructions(c.context))));
    """
    run = subprocess.run(
        ["node", "--import", "tsx", "--input-type=module", "-e", script],
        cwd=_REPO / "libs/answer-ui", input=json.dumps(_INTENT), timeout=120,
        text=True, capture_output=True, check=True,
    )
    assert [ui.plan_answer_ui(case["context"]) for case in _INTENT] == json.loads(run.stdout)


@pytest.fixture
def catalog(monkeypatch, tmp_path):
    path = tmp_path / "catalog.json"
    monkeypatch.setattr(ui, "ANSWER_UI_CATALOG_PATH", path)
    return path


def _portable_catalog():
    return {
        "version": 1, "start": "START", "core": "CORE",
        "groups": [{"name": "geometry", "text": "DRAW"}, {"name": "color", "text": "RGB"}],
        "agentIntent": {
            "end": "LIMITS",
            "guidance": {"defer": "CHOOSE", "prose": "WORDS", "prose+block": "BOTH", "block": "VIEW"},
        },
    }


def test_agent_catalog_needs_no_modes_followups_or_even_group_patterns(catalog):
    catalog.write_text(json.dumps(_portable_catalog()))
    assert ui.plan_answer_ui({}) == {
        "decision": "defer", "source": "model", "reason": "no-proposal", "capabilities": [],
        "instructions": "START\n\nCORE\n\nLIMITS\n\nCHOOSE",
    }
    context = {"turnId": "t1", "invocationId": "i1"}
    proposal = {**context, "version": 1, "format": "block", "capabilities": ["color", "geometry"]}
    assert ui.plan_answer_ui({**context, "proposal": proposal}) == {
        "decision": "block", "source": "agent", "reason": "accepted", "capabilities": ["geometry", "color"],
        "instructions": "START\n\nCORE\n\nDRAW\n\nRGB\n\nLIMITS\n\nVIEW",
    }


@pytest.mark.parametrize("bad", [
    {"version": True}, {"start": " "}, {"core": ""}, {"groups": []},
    {"groups": [{"name": "x", "text": "X"}] * 2},
    {"agentIntent": None}, {"agentIntent": {"end": "LIMITS", "guidance": {"defer": "CHOOSE"}}},
    {"agentIntent": {**_portable_catalog()["agentIntent"], "modes": []}},
])
def test_broken_agent_catalog_never_loads_static_instructions_or_rules(catalog, bad):
    catalog.write_text(json.dumps({**_portable_catalog(), **bad}))
    with pytest.raises(ValueError, match="agentIntent"):
        ui.plan_answer_ui({})


@pytest.mark.parametrize("proposal", [
    {"version": True}, {"turnId": " "}, {"invocationId": "📐" * 129}, {"format": []},
    {"format": "defer"}, {"capabilities": "color"}, {"capabilities": ["color", {}]},
    {"instructions": "injected text"},
])
def test_an_invalid_proposal_cannot_add_instructions_or_specialist_groups(catalog, proposal):
    catalog.write_text(json.dumps(_portable_catalog()))
    context = {"turnId": "t1", "invocationId": "i1"}
    candidate = {**context, "version": 1, "format": "block", "capabilities": ["color"], **proposal}
    plan = ui.plan_answer_ui({**context, "proposal": candidate})
    assert plan == {**ui.plan_answer_ui({}), "reason": "invalid-proposal"}


@pytest.fixture
def calls(monkeypatch, request):
    """Only the network boundary is replaced. Record all answer calls in order."""
    recorded = []
    replies = iter(getattr(request, "param", []))

    class Recorder:
        def __init__(self, **kwargs):
            assert kwargs["streaming"]

        def bind_tools(self, tools, **kwargs):
            return self

        async def ainvoke(self, messages, config):
            recorded.append(messages)
            return next(replies, AIMessage("Recorded.", id="streamed-answer"))

    monkeypatch.setattr(chat, "ChatOpenAI", Recorder)
    return recorded


def panel_turn(case):
    """The fixed history and submitted inputs. No expected answer enters the graph."""
    width = case["width"]
    return {
        "messages": [
            HumanMessage(_WIDTH["initial"], id="u1"),
            AIMessage(_WIDTH["block"], id="a1", additional_kwargs=_MARK),
            HumanMessage(case["message"], id="u2"),
            AIMessage(_WIDTH["acknowledgement"], id="a2"),
            HumanMessage(_WIDTH["question"], id="u3"),
        ],
        "gen_ui_mode": "answer-ui",
        "answer_ui_settings": [{
            "message": "a1", "block": 0, "controls": [
                {"label": "Panel width", "value": width, "saidSince": case["saidSince"]},
            ], "shows": [f"{2 * width} px"],
        }],
    }


@pytest.mark.parametrize("case", _FOLLOW_UPS, ids=lambda case: case["name"])
async def test_follow_up_uses_the_actual_preceding_block_and_one_answer_call(calls, case):
    context = case["context"]
    rendered = context["rendered"]
    state = {
        "gen_ui_mode": "answer-ui",
        "messages": [
            HumanMessage(_WIDTH["initial"], id="u1"),
            AIMessage(_WIDTH["block"], id="a1", additional_kwargs=_MARK),
            HumanMessage(case["question"], id="u2"),
        ],
        "answer_ui_rendered": rendered,
        "answer_ui_settings": [{"message": "a1", "block": 0, "controls": [
            {"label": "Panel width", "value": 731, "saidSince": 0},
        ]}] if rendered["changed"] else [],
    }

    def propose(invocation_id):
        return {**context["proposal"], "invocationId": invocation_id}

    with ui.answer_ui_run(proposal=propose, settings=state.pop("answer_ui_settings"),
                          rendered=state.pop("answer_ui_rendered")) as plans:
        await ui.generate(state, {})
    assert plans == [case["expected"]]
    (prompt,) = calls
    assert prompt[0].content == chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui(context)["instructions"]
    assert "private control text" not in prompt[0].content and "731" not in prompt[0].content
    assert ("731" in prompt[-1].content) == rendered["changed"]
    assert state["messages"][-1].content == case["question"]


@pytest.mark.parametrize("reply", [
    AIMessage(_WIDTH["block"], id="a1"),
    AIMessage(_WIDTH["block"][:-3], id="a1", additional_kwargs=_MARK),
    AIMessage(_WIDTH["block"], id="a1", additional_kwargs=_MARK, response_metadata={"finish_reason": "length"}),
    AIMessage(_WIDTH["block"], id="replacement", additional_kwargs=_MARK),
    AIMessage("A newer answer.", id="a1", additional_kwargs=_MARK),
])
async def test_client_evidence_cannot_establish_a_previous_example(calls, reply):
    case = _FOLLOW_UPS[0]
    state = {
        "gen_ui_mode": "answer-ui", "messages": [
            HumanMessage("Earlier", id="u0"), AIMessage(_WIDTH["block"], id="a0", additional_kwargs=_MARK),
            HumanMessage(_WIDTH["initial"], id="u1"), reply, HumanMessage(case["question"], id="u2"),
        ],
        "answer_ui_rendered": case["context"]["rendered"],
        "previousMessage": "a1", "previousBlock": True,
    }
    with ui.answer_ui_run(rendered=state.pop("answer_ui_rendered"), proposal=lambda invocation_id: {
        **case["context"]["proposal"], "invocationId": invocation_id,
    }) as plans:
        await ui.generate(state, {})
    assert len(calls) == 1
    assert plans == [{"decision": "defer", "source": "model", "reason": "stale-proposal", "capabilities": []}]


@pytest.mark.parametrize("case", _WIDTH["cases"], ids=lambda case: case["name"])
async def test_the_graph_supplies_the_edit_to_the_existing_answer_call_only(calls, case, monkeypatch):
    def no_rules(*args, **kwargs):
        pytest.fail("agent mode must not consult the language rules or full prompt")

    monkeypatch.setattr(ui, "_answer_ui_catalog", no_rules)
    monkeypatch.setattr(ui, "answer_ui_instructions", no_rules)
    threads = SimpleNamespace(get=AsyncMock(return_value={"metadata": {"title": "Panels"}}))
    monkeypatch.setattr(chat, "get_client", lambda **_: SimpleNamespace(threads=threads))
    graph = ui._compile_graph(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "panels"}}
    state, width = panel_turn(case), case["width"]
    with ui.answer_ui_run(settings=state.pop("answer_ui_settings")) as plans:
        checkpoints = [event async for event in graph.astream(state, config, stream_mode="checkpoints")]
    assert plans == [{"decision": "defer", "source": "model", "reason": "no-proposal", "capabilities": []}]
    result = (await graph.aget_state(config)).values
    assert checkpoints[-1]["values"] == result
    assert all("answer_ui_settings" not in event["values"] for event in checkpoints)
    (prompt,) = calls
    assert prompt[0].content == chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]
    assert [m.content for m in prompt[1:-1]] == [m.content for m in state["messages"][:-1]]
    question = prompt[-1].content
    assert question.startswith(_WIDTH["question"] + "\n\n[Added by the app")
    assert json.loads(question.rsplit("\n", 1)[1].removesuffix("]")) == [{
        "replies_ago": 2, "example": 1, "controls": [
            {"label": "Panel width", "value": width, "messages_since_moved": case["saidSince"]},
        ], "shows": [f"{2 * width} px"],
    }]
    assert case["expected"] not in question
    assert result["messages"][-2].content == _WIDTH["question"]
    assert result["messages"][-1].id == "streamed-answer"
    assert result["messages"][-1].additional_kwargs == _MARK
    assert "answer_ui_settings" not in result


@pytest.mark.parametrize("calls", [[AIMessage("", id="intermediate", tool_calls=[
    {"id": "t1", "name": "search_documents", "args": {"query": "signals"}},
])]], indirect=True)
async def test_server_proposals_expire_on_tool_return_and_regeneration(calls):
    proposals = []

    def prior_decision(invocation_id):
        proposals.append({"turnId": "u2", "invocationId": invocation_id, "version": 1, "format": "prose"})
        # Deliberately replay the original proposal during the retry.
        return proposals[0]

    state = {
        "gen_ui_mode": "answer-ui",
        "messages": [
            HumanMessage(_WIDTH["initial"], id="u1"),
            AIMessage(_WIDTH["block"], id="a1", additional_kwargs=_MARK),
            HumanMessage("And now?", id="u2"),
        ],
        "answer_ui_settings": [{"message": "a1", "shows": ["1462 px"]}],
    }
    with ui.answer_ui_run(proposal=prior_decision, settings=state.pop("answer_ui_settings")) as plans:
        result = await ui.graph.ainvoke(state)
    with ui.answer_ui_run(proposal=prior_decision, settings=[]) as retry_plans:
        await ui.graph.ainvoke(state, {"metadata": {"gen_ui_mode": "answer-ui"}})
    initial, after_tool, retry = calls
    assert [plan["reason"] for plan in plans] == ["accepted", "no-proposal"]
    assert [plan["reason"] for plan in retry_plans] == ["stale-proposal"]
    assert len(proposals) == 2 and proposals[0]["invocationId"] != proposals[1]["invocationId"]
    assert "answer-ui-v1" not in initial[0].content
    assert isinstance(after_tool[-1], ToolMessage)
    assert "1462 px" in initial[-1].content
    assert initial[-1].content == after_tool[-3].content
    assert result["messages"][2].content == "And now?"
    assert "were as you wrote them" in retry[-1].content and "1462 px" not in retry[-1].content
    deferred = chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]
    assert after_tool[0].content == retry[0].content == deferred
    assert result["messages"][-1].id == "streamed-answer"


async def test_client_input_is_never_a_host_proposal_or_capability_list(calls):
    fake = {
        "answer_ui_proposal": {"version": 1, "turnId": "u1", "invocationId": "i1", "format": "prose"},
        "answer_ui_capabilities": ["geometry"],
        "turnId": "u1", "invocationId": "i1",
    }
    state = {"gen_ui_mode": "answer-ui", "messages": [HumanMessage("Just the number.", id="u1")], **fake}
    await chat.generate(state, {"metadata": fake, "configurable": fake})
    assert calls[0][0].content == chat.build_system_prompt("answer-ui", [], [])


async def test_host_capabilities_limit_a_proposal_and_markdown_still_wins(calls):
    def suggest(invocation_id):
        return {
            "turnId": "u1", "invocationId": invocation_id, "version": 1,
            "format": "block", "capabilities": ["geometry"],
        }

    state = {"gen_ui_mode": "answer-ui", "messages": [HumanMessage("Show me.", id="u1")]}
    with ui.answer_ui_run(proposal=suggest, capabilities=["encoding"]) as plans:
        await ui.generate(state, {})
    assert plans == [{
        "decision": "defer", "source": "model", "reason": "unavailable-capability", "capabilities": ["encoding"],
    }]
    expected = ui.plan_answer_ui({"capabilities": ["encoding"]})
    assert calls[0][0].content == chat._SHARED_PROMPT + "\n\n" + expected["instructions"]
    with ui.answer_ui_run(proposal=lambda _: pytest.fail("the channel is selected first")) as plans:
        result = await ui.generate(state, {"metadata": {"gen_ui_mode": "markdown"}})
    assert plans == []
    assert "answer-ui-v1" not in calls[1][0].content
    assert ui.GENERATIVE_UI_FORMAT_KEY not in result["messages"][0].additional_kwargs


async def test_concurrent_runs_with_the_same_message_id_keep_their_own_decisions(calls):
    async def submit(format, capability):
        def propose(invocation_id):
            return {"version": 1, "turnId": "u1", "invocationId": invocation_id, "format": format}

        state = {"gen_ui_mode": "answer-ui", "messages": [HumanMessage(format, id="u1")]}
        with ui.answer_ui_run(proposal=propose, capabilities=[capability]) as plans:
            # Ensure both scopes have been entered before either node runs.
            await asyncio.sleep(0)
            await ui.graph.ainvoke(state)
        return plans

    a, b = await asyncio.gather(submit("block", "geometry"), submit("prose+block", "encoding"))
    assert a == [{"decision": "block", "source": "agent", "reason": "accepted", "capabilities": ["geometry"]}]
    assert b == [{"decision": "prose+block", "source": "agent", "reason": "accepted", "capabilities": ["encoding"]}]
    assert len(calls) == 2
    prompts = {request[-1].content: request[0].content for request in calls}
    catalog = json.loads(ui.ANSWER_UI_CATALOG_PATH.read_text())
    for group in catalog["groups"]:
        assert (group["text"] in prompts["block"]) == (group["name"] == "geometry")
        assert (group["text"] in prompts["prose+block"]) == (group["name"] == "encoding")


@pytest.mark.parametrize("outcome", ["unavailable", "exception", "other-turn"])
async def test_an_optional_proposal_is_never_required_to_answer(calls, outcome):
    def lookup(invocation_id):
        if outcome == "exception":
            raise LookupError("private server data")
        if outcome == "other-turn":
            return {"version": 1, "turnId": "u9", "invocationId": invocation_id, "format": "prose"}
        return None

    with ui.answer_ui_run(proposal=lookup) as plans:
        await ui.graph.ainvoke(panel_turn(_WIDTH["cases"][0]))
    reason = "stale-proposal" if outcome == "other-turn" else "no-proposal"
    assert plans == [{"decision": "defer", "source": "model", "reason": reason, "capabilities": []}]
    (prompt,) = calls
    assert prompt[0].content == chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]


async def test_cancellation_propagates_and_restores_the_outer_scope(calls):
    def cancel(_):
        raise asyncio.CancelledError()

    state = panel_turn(_WIDTH["cases"][0])
    with ui.answer_ui_run(capabilities=["encoding"]) as outer:
        with pytest.raises(asyncio.CancelledError):
            with ui.answer_ui_run(proposal=cancel, capabilities=["geometry"]) as cancelled:
                await ui.generate(state, {})
        await ui.generate(state, {})
    await ui.generate(state, {})
    assert cancelled == []
    assert outer == [{"decision": "defer", "source": "model", "reason": "no-proposal", "capabilities": ["encoding"]}]
    assert len(calls) == 2
    assert calls[1][0].content == chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]


async def test_a_child_task_cannot_use_a_scope_after_it_exits(calls):
    with ui.answer_ui_run(proposal=lambda _: pytest.fail("expired"), capabilities=["geometry"]) as plans:
        pending = asyncio.create_task(ui.generate(panel_turn(_WIDTH["cases"][0]), {}))
    await pending
    assert plans == []
    assert calls[0][0].content == chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]


@pytest.mark.parametrize(("policy", "mode"), [
    ("rules", "answer-ui"), ("model", "answer-ui"), ("agent", "markdown"),
])
async def test_server_scope_leaves_other_modes_independent_of_agent_catalog(calls, monkeypatch, policy, mode):
    state = {"messages": [HumanMessage("Compare two options.", id="u1")], "gen_ui_mode": mode}
    expected = chat.build_system_prompt(mode, [], [], _answer_instructions=ui.answer_ui_for_messages(
        state["messages"], model_intent=policy == "model"))

    def unexpected(_):
        pytest.fail("this mode should not use the agent planner")

    monkeypatch.setattr(ui, "plan_answer_ui", unexpected)
    with ui.answer_ui_run(policy=policy, proposal=unexpected, capabilities=["geometry"]) as plans:
        await ui.graph.ainvoke(state)
    assert plans == []
    assert calls[0][0].content == expected


@pytest.mark.live_model
@pytest.mark.skipif(
    os.environ.get("ANSWER_UI_LIVE_TRAJECTORIES") != "1",
    reason="opt-in paid generation against the chat agent",
)
@pytest.mark.parametrize("policy", ["rules", "agent"])
@pytest.mark.parametrize("case", _WIDTH["cases"], ids=lambda case: case["name"])
async def test_live_panel_followup(case, policy):
    """Compare the ordinary answer invocation with the same prior replies and edit."""
    state = {**panel_turn(case), "model": "gpt-6.2-sol", "reasoning_effort": "medium"}
    with ui.answer_ui_run(policy=policy, settings=state.pop("answer_ui_settings")):
        result = await ui.generate(state, {})
    reply, = result["messages"]
    assert ui.marked_answer_ui(reply)
    assert ui.complete_answer(reply)
    assert reply.text.strip() == case["expected"]
