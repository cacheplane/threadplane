"""Semantic evidence is scoped to one answer and never chooses a format."""

import json
from unittest.mock import AsyncMock, Mock

import pytest
from langchain_core.messages import AIMessage, HumanMessage

import scripts.answer_ui_benchmarks as ui
import src.graph as chat

pytestmark = pytest.mark.smoke
_IDS = {"turnId": "u2", "invocationId": "private-id"}
_FACTS = {
    "goals": ["compare", "explore"], "subjects": ["navigation", "space"],
    "interaction": "adjust", "constraints": ["brief"],
}
_PROPOSAL = {"version": 2, **_IDS, **_FACTS}


@pytest.fixture
def catalog(monkeypatch, tmp_path):
    catalog = json.loads(ui.ANSWER_UI_CATALOG_PATH.read_text())
    monkeypatch.setattr(ui, "ANSWER_UI_CATALOG_PATH", tmp_path / "catalog.json")
    return catalog


def test_accepted_facts_only_select_reviewed_phrases_and_groups(catalog):
    catalog["semantic"] = {
        "prefix": "Request — ",
        "goals": {"compare": "alternatives", "explore": "possibilities"},
        "subjects": {"navigation": ["direction", "geometry"], "space": ["geometry"]},
        "interaction": {"adjust": "vary a value", "unspecified": ""},
        "constraints": {"brief": "short"},
    }
    ui.ANSWER_UI_CATALOG_PATH.write_text(json.dumps(catalog))
    plan = ui.plan_answer_ui({**_IDS, "proposal": _PROPOSAL})
    guidance = catalog["agentIntent"]["guidance"]["defer"]
    instructions = ui.plan_answer_ui({"capabilities": ["geometry", "direction"]})["instructions"]
    assert plan == {
        "decision": "defer", "source": "model", "reason": "accepted",
        "semantic": _FACTS, "capabilities": ["geometry", "direction"],
        "instructions": instructions.removesuffix(guidance)
        + "Request — alternatives, possibilities, vary a value, short\n\n" + guidance,
    }
    general = {**_PROPOSAL, "subjects": [], "interaction": "unspecified", "constraints": []}
    answer = ui.plan_answer_ui({**_IDS, "capabilities": ["geometry"], "proposal": general})
    assert answer["capabilities"] == []
    assert answer["instructions"].endswith("Request — alternatives, possibilities\n\n" + guidance)


@pytest.mark.parametrize("bad", [
    {"goals": []}, {"goals": ["compare", "compare"]}, {"goals": ["compare", "lookup", "create", "debug"]},
    {"subjects": ["navigation", {}]}, {"subjects": ["geometry"]}, {"interaction": ["adjust"]},
    {"constraints": ["injected"]}, {"turnId": " "}, {"invocationId": "📐" * 129},
    {"format": "block"}, {"capabilities": ["execution"]}, {"instructions": "injected"},
])
def test_invalid_semantics_cannot_change_the_prompt(bad):
    plan = ui.plan_answer_ui({**_IDS, "proposal": {**_PROPOSAL, **bad}})
    assert plan == {**ui.plan_answer_ui({}), "reason": "invalid-proposal"}


@pytest.mark.parametrize("bad", [
    {"subjects": {"navigation": ["missing"]}}, {"subjects": {"space": ["geometry", "geometry"]}},
    {"prefix": " "}, {"interaction": []}, {"constraints": {}}, {"goals": {"compare": ""}},
    {"interaction": {"adjust": ""}}, {"format": "prose"},
])
def test_invalid_catalog_cannot_enable_semantic_selection(catalog, bad):
    catalog["semantic"].update(bad)
    ui.ANSWER_UI_CATALOG_PATH.write_text(json.dumps(catalog))
    with pytest.raises(ValueError, match="semantic"):
        ui.plan_answer_ui({**_IDS, "proposal": _PROPOSAL})


def test_older_agent_catalog_still_honors_presentation_only(catalog):
    del catalog["semantic"]
    ui.ANSWER_UI_CATALOG_PATH.write_text(json.dumps(catalog))
    assert ui.plan_answer_ui({**_IDS, "proposal": _PROPOSAL})["reason"] == "invalid-proposal"
    presentation = {**_IDS, "version": 1, "format": "prose"}
    assert ui.plan_answer_ui({**_IDS, "proposal": presentation})["decision"] == "prose"


@pytest.mark.parametrize("messages", [[], [HumanMessage("  ")], [HumanMessage([{"type": "image", "url": "local"}])]])
def test_guidance_without_a_text_question_keeps_the_agent_plan(messages):
    context = {**_IDS, "proposal": _PROPOSAL}
    assert ui.plan_answer_ui(context, rule_messages=messages) == ui.plan_answer_ui(context)


async def test_rule_presentation_is_a_server_option_on_the_existing_answer_call(monkeypatch):
    model = Mock()
    model.bind_tools.return_value = model
    model.ainvoke = AsyncMock(return_value=AIMessage("Done"))
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **kwargs: model)
    messages = [HumanMessage("Just the number.", id=_IDS["turnId"])]
    state = {"gen_ui_mode": "answer-ui", "messages": messages}

    def propose(invocation_id):
        return {**_PROPOSAL, "invocationId": invocation_id}

    with ui.answer_ui_run(proposal=propose, rule_presentation=True) as plans:
        await ui.generate(state, {})
    assert model.ainvoke.await_count == 1
    assert plans[0]["ruleMode"] == "plain"
    assert plans[0]["semantic"] == _FACTS
    assert model.ainvoke.call_args.args[0][0].content.endswith(ui.answer_ui_rule(messages).text)


async def test_facts_expire_after_one_call_and_controls_stay_on_the_user_message(monkeypatch):
    model = Mock()
    model.bind_tools.return_value = model
    model.ainvoke = AsyncMock(return_value=AIMessage("Done"))
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **kwargs: model)
    fake = {"proposal": _PROPOSAL, "capabilities": ["encoding"], **_IDS}
    state = {
        "gen_ui_mode": "answer-ui", **fake,
        "messages": [
            HumanMessage("Compare these routes.", id="u1"),
            AIMessage("Routes", id="a1", additional_kwargs={ui.GENERATIVE_UI_FORMAT_KEY: "answer-ui"}),
            HumanMessage("And now?", id="u2"),
        ],
        "answer_ui_settings": [{"message": "a1", "controls": [{"label": "private input", "value": 37}]}],
    }
    proposal = {}

    def propose(invocation_id):
        if not proposal:
            proposal.update(_PROPOSAL, invocationId=invocation_id)
        return proposal

    settings = state.pop("answer_ui_settings")
    with ui.answer_ui_run(proposal=propose, settings=settings, capabilities=["direction", "encoding"]) as plans:
        await ui.generate(state, {})
        await ui.generate(state, {})
    with ui.answer_ui_run(proposal=propose, settings=settings) as retry:
        await ui.generate(state, {"metadata": fake, "configurable": fake})
    await ui.generate(state, {"metadata": fake, "configurable": fake})
    assert plans[0] == {
        "decision": "defer", "source": "model", "reason": "accepted",
        "semantic": _FACTS, "capabilities": ["direction"],
    }
    assert plans[1]["reason"] == "no-proposal" and "semantic" not in plans[1]
    assert retry[0]["reason"] == "stale-proposal" and "semantic" not in retry[0]
    assert model.ainvoke.await_count == 4
    assert "private input" not in model.ainvoke.await_args_list[-1].args[0][-1].content
    for call in model.ainvoke.await_args_list[:-1]:
        messages, = call.args
        assert "private input" not in messages[0].content
        assert "private input" in messages[-1].content
    expected = chat._SHARED_PROMPT + "\n\n" + ui.plan_answer_ui({})["instructions"]
    for call in model.ainvoke.await_args_list[-2:]:
        assert call.args[0][0].content == expected
    assert state["messages"][-1].content == "And now?"
