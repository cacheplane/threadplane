"""Which generative UI format a turn uses, and what the generate node binds for it.

No test here calls a model: ``ChatOpenAI`` is replaced by a recorder.
"""

import asyncio
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest
from langchain_core.messages import AIMessage, AIMessageChunk, ChatMessage, HumanMessage, SystemMessage, ToolMessage

import scripts.answer_ui_benchmarks as ui
import src.graph as graph_module
from src.generative_ui import (
    GENERATIVE_UI_FORMAT_KEY,
    GENERATIVE_UI_FORMATS,
    answer_ui_instructions as production_instructions,
    select_generative_ui_format,
)
from scripts.answer_ui_benchmarks import ANSWER_UI_INSTRUCTIONS_PATH, answer_ui_instructions
from src.graph import SERVER_TOOLS, build_system_prompt, generate

_REPO = Path(__file__).resolve().parents[4]
_SHARED_TABLE = _REPO / "packages/threadplane-middleware/tests/fixtures/generative-ui.json"
_ENGINE = _REPO / "libs/answer-ui"
_WRITER = _REPO / "examples/chat/python/scripts/write-answer-ui-instructions.mjs"
_SERVER_TOOL_NAMES = [tool.name for tool in SERVER_TOOLS]
_GEN_UI_TOOL_NAMES = {"render_a2ui_surface", "generate_json_render_spec"}


class _Recorder:
    """Stands in for ``ChatOpenAI``: keeps what was bound and what was sent."""

    instances: list["_Recorder"] = []

    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.tools: list = []
        self.messages: list = []
        self.config: dict = {}
        _Recorder.instances.append(self)

    def bind_tools(self, tools, **_):
        self.tools = list(tools)
        return self

    async def ainvoke(self, messages, config=None):
        self.messages = list(messages)
        self.config = config or {}
        return AIMessage(content="ok", id="lc_run--1", additional_kwargs={"kept": True})


def _tool_name(tool) -> str:
    if isinstance(tool, dict):
        return tool.get("name") or tool["function"]["name"]
    return tool.name


def _run(state_patch: dict, metadata: dict | None = None, *, benchmark: str | None = None):
    _Recorder.instances = []
    state = {"messages": [HumanMessage(content="Show me something")], **state_patch}
    # The server puts a run's metadata into the config a node receives.
    config = {"configurable": {"thread_id": "t"}}
    if metadata is not None:
        config["metadata"] = metadata
    if benchmark:
        snapshot = metadata if metadata is not None else state
        with ui.answer_ui_run(policy=benchmark, settings=snapshot.get("answer_ui_settings"),
                              rendered=snapshot.get("answer_ui_rendered")):
            result = asyncio.run(ui.generate(state, config))
    else:
        result = asyncio.run(generate(state, config))
    assert len(_Recorder.instances) == 1
    recorder = _Recorder.instances[0]
    return recorder, [_tool_name(tool) for tool in recorder.tools], result["messages"][0]


@pytest.fixture(autouse=True)
def _no_model(monkeypatch):
    monkeypatch.setattr(graph_module, "ChatOpenAI", _Recorder)


def _system(recorder: _Recorder) -> str:
    first = recorder.messages[0]
    assert isinstance(first, SystemMessage)
    return first.content


def _callback_names(recorder: _Recorder) -> list[str]:
    return [type(callback).__name__ for callback in recorder.config.get("callbacks", [])]


# ── The three formats ────────────────────────────────────────────────────────


@pytest.mark.smoke
def test_historical_catalog_answers_an_edited_readout_with_the_submitted_value():
    messages = [
        HumanMessage("Give me a seat calculator."),
        AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK),
        HumanMessage("And now?"),
    ]
    state = {
        "gen_ui_mode": "answer-ui", "messages": messages,
        "answer_ui_settings": [{"message": "a1", "block": 0, "controls": [
            {"label": "Rows", "value": 137, "saidSince": 0},
        ], "shows": ["Seats: 822"]}],
    }
    for changed in (False, True):
        rendered = {**_RENDERED, "controls": ["number"], "changed": changed}
        recorder, _, _ = _run({**state, "answer_ui_rendered": rendered}, benchmark="rules")
        instructions = _system(recorder)
        assert ("```answer-ui-v1" not in instructions) == changed
        assert "Seats: 822" not in instructions
        assert "Seats: 822" in recorder.messages[-1].content


@pytest.mark.smoke
def test_a2ui_mode_binds_the_a2ui_tool_and_its_partial_handler():
    recorder, tools, response = _run({"gen_ui_mode": "a2ui"})
    assert tools == [*_SERVER_TOOL_NAMES, "render_a2ui_surface"]
    assert _callback_names(recorder) == ["A2uiPartialHandler"]
    assert "--- A2UI 1.0 SCHEMA ---" in _system(recorder)
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


@pytest.mark.smoke
def test_json_render_mode_binds_the_json_render_tool_only():
    recorder, tools, response = _run({"gen_ui_mode": "json-render"})
    assert tools == [*_SERVER_TOOL_NAMES, "generate_json_render_spec"]
    assert _callback_names(recorder) == []
    assert "--- A2UI 1.0 SCHEMA ---" not in _system(recorder)
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


@pytest.mark.smoke
def test_answer_ui_mode_binds_no_generative_ui_tool_and_appends_the_instructions():
    recorder, tools, response = _run({"gen_ui_mode": "answer-ui"})
    # The other tools stay bound.
    assert tools == _SERVER_TOOL_NAMES
    assert not _GEN_UI_TOOL_NAMES & set(tools)
    assert _callback_names(recorder) == []
    system = _system(recorder)
    assert system.endswith(production_instructions())
    assert "--- A2UI 1.0 SCHEMA ---" not in system
    # The original message is returned, so the streamed id is kept.
    assert response.id == "lc_run--1"
    assert response.additional_kwargs == {"kept": True, GENERATIVE_UI_FORMAT_KEY: "answer-ui"}


@pytest.mark.smoke
def test_client_tools_stay_bound_in_answer_ui_mode():
    stub = {"name": "add_stop", "description": "Add a stop", "parameters": {"type": "object", "properties": {}}}
    _, tools, _ = _run({"gen_ui_mode": "answer-ui", "client_tools": [stub]})
    assert tools == [*_SERVER_TOOL_NAMES, "add_stop"]


# ── What is not one of the three ─────────────────────────────────────────────


@pytest.mark.smoke
@pytest.mark.parametrize("preference", [None, "", "html", "A2UI", "JSON-RENDER", 7])
def test_a_missing_or_unknown_preference_is_a2ui_never_a_silent_json_render(preference):
    recorder, tools, _ = _run({"gen_ui_mode": preference})
    assert tools == [*_SERVER_TOOL_NAMES, "render_a2ui_surface"]
    assert _callback_names(recorder) == ["A2uiPartialHandler"]


@pytest.mark.smoke
def test_an_absent_preference_key_is_a2ui():
    _, tools, _ = _run({})
    assert tools == [*_SERVER_TOOL_NAMES, "render_a2ui_surface"]


@pytest.mark.smoke
def test_an_explicit_markdown_preference_binds_no_generative_ui_tool():
    recorder, tools, response = _run({"gen_ui_mode": "markdown"})
    assert tools == _SERVER_TOOL_NAMES
    assert _callback_names(recorder) == []
    system = _system(recorder)
    assert "Respond in Markdown only" in system
    assert "--- A2UI 1.0 SCHEMA ---" not in system
    assert production_instructions() not in system
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


# ── A regenerated or edited turn ─────────────────────────────────────────────
#
# Those runs restart from the checkpoint saved before the prompt and resend
# only its text, so the state they see holds an earlier turn's mode, or none.
# The client sends the preference as that run's metadata instead.


@pytest.mark.smoke
def test_the_run_metadata_carries_the_preference_when_the_checkpoint_has_none():
    recorder, tools, response = _run({}, {"gen_ui_mode": "answer-ui"})
    assert tools == _SERVER_TOOL_NAMES
    assert _system(recorder).endswith(production_instructions())
    assert response.additional_kwargs[GENERATIVE_UI_FORMAT_KEY] == "answer-ui"


@pytest.mark.smoke
def test_the_run_metadata_wins_over_the_mode_an_earlier_turn_left_in_the_checkpoint():
    recorder, tools, response = _run({"gen_ui_mode": "a2ui"}, {"gen_ui_mode": "answer-ui"})
    assert tools == _SERVER_TOOL_NAMES
    assert _callback_names(recorder) == []
    assert response.additional_kwargs[GENERATIVE_UI_FORMAT_KEY] == "answer-ui"

    recorder, tools, response = _run({"gen_ui_mode": "answer-ui"}, {"gen_ui_mode": "json-render"})
    assert tools == [*_SERVER_TOOL_NAMES, "generate_json_render_spec"]
    assert production_instructions() not in _system(recorder)
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


@pytest.mark.smoke
@pytest.mark.parametrize("configured", [None, 7, ["answer-ui"], {"mode": "answer-ui"}])
def test_run_metadata_that_is_not_text_leaves_the_state_in_charge(configured):
    _, tools, _ = _run({"gen_ui_mode": "json-render"}, {"gen_ui_mode": configured, "run_id": "r"})
    assert tools == [*_SERVER_TOOL_NAMES, "generate_json_render_spec"]


@pytest.mark.smoke
def test_the_thread_config_is_not_where_the_preference_is_read():
    # The server keeps `configurable` on the thread, so a value there would
    # outlive the run that sent it.
    _Recorder.instances = []
    state = {"messages": [HumanMessage(content="Show me something")], "gen_ui_mode": "json-render"}
    asyncio.run(generate(state, {"configurable": {"gen_ui_mode": "answer-ui"}}))
    assert [_tool_name(tool) for tool in _Recorder.instances[0].tools] == [
        *_SERVER_TOOL_NAMES, "generate_json_render_spec",
    ]


@pytest.mark.smoke
def test_an_unknown_run_metadata_preference_is_a2ui_like_any_unknown_preference():
    _, tools, _ = _run({"gen_ui_mode": "answer-ui"}, {"gen_ui_mode": "html"})
    assert tools == [*_SERVER_TOOL_NAMES, "render_a2ui_surface"]


# ── The prompt ───────────────────────────────────────────────────────────────


@pytest.mark.smoke
def test_the_a2ui_and_json_render_prompts_do_not_carry_the_answer_ui_instructions():
    for mode in ("a2ui", "json-render"):
        prompt = build_system_prompt(gen_ui_mode=mode, client_tools=[], itinerary=[])
        assert prompt.startswith(graph_module.SYSTEM_PROMPT)
        assert "dispatch the schema-generation tool" in prompt
        assert "answer-ui-v1" not in prompt
    assert build_system_prompt(gen_ui_mode="json-render", client_tools=[], itinerary=[]) == graph_module.SYSTEM_PROMPT


@pytest.mark.smoke
@pytest.mark.parametrize("mode", ["answer-ui", "markdown"])
def test_direct_answer_prompts_keep_shared_tool_and_citation_rules_without_schema_dispatch(mode):
    recorder, tools, _ = _run({"gen_ui_mode": mode})
    prompt = _system(recorder)
    assert tools == _SERVER_TOOL_NAMES
    assert prompt.startswith("You are a helpful, concise assistant.")
    assert "search_documents" in prompt and "[^ng-signals-overview]" in prompt
    assert "request_approval" in prompt and "delete_backups" in prompt
    assert "research" in prompt
    assert "schema-generation" not in prompt
    assert all(name not in prompt for name in _GEN_UI_TOOL_NAMES)


@pytest.mark.smoke
def test_model_intent_benchmark_uses_the_same_generate_node_and_keeps_explicit_formats():
    state = {"messages": [HumanMessage("Compare these two approaches")], "gen_ui_mode": "answer-ui"}
    original, tools, _ = _run(state)
    recorder, selected_tools, _ = _run(state, benchmark="model")
    assert len(_Recorder.instances) == 1
    assert selected_tools == tools
    assert "Choose from the latest request" in _system(recorder)
    assert "Choose from the latest request" not in _system(original)
    plain = [HumanMessage("How many bits in a byte? Just the number.")]
    assert ui.answer_ui_for_messages(plain, model_intent=True) == ui.answer_ui_for_messages(plain)
    assert "answer-ui-v1" not in ui.answer_ui_for_messages(plain, model_intent=True)
    assert "answer-ui-v1" not in _system(_run({**state, "gen_ui_mode": "markdown"})[0])


@pytest.mark.smoke
def test_the_answer_ui_prompt_keeps_the_planner_framing_before_the_message_contract():
    prompt = build_system_prompt(
        gen_ui_mode="answer-ui", client_tools=[{"name": "add_stop"}],
        itinerary=[{"id": "a", "day": 1, "place": "Louvre"}],
    )
    assert "trip-planning" in prompt.lower() and "add_stop" in prompt
    assert "Louvre" in prompt
    assert prompt.endswith(production_instructions())


# ── The selection helper ─────────────────────────────────────────────────────


def _shared_cases():
    table = json.loads(_SHARED_TABLE.read_text(encoding="utf-8"))
    return [pytest.param(case, id=case["name"]) for case in table["selectFormat"]]


@pytest.mark.smoke
@pytest.mark.parametrize("case", _shared_cases())
def test_the_local_helper_agrees_with_the_middleware_table(case):
    """The example's copy answers every case of the table the package is held to."""
    assert select_generative_ui_format(**case["input"]) == case["expected"]


@pytest.mark.smoke
def test_the_deployment_allows_exactly_the_three_formats():
    assert GENERATIVE_UI_FORMATS == ("a2ui", "json-render", "answer-ui")


# ── The instructions resource ────────────────────────────────────────────────


_CATALOG = {
    "version": 1, "start": "START", "core": "CORE", "end": "END",
    "modes": [
        {"name": "plain", "pattern": "^brief", "text": "PLAIN"},
        {"name": "diagram", "pattern": "draw", "text": "DRAW"},
        {"name": "default", "pattern": "", "text": "DEFAULT"},
    ],
    "groups": [
        {"name": "line", "pattern": r"\bline\b", "text": "LINE"},
        {"name": "cube", "pattern": "cube", "text": "CUBE"},
        {"name": "excluded", "pattern": "private", "text": "EXCLUDED"},
    ],
}


_FOLLOW = {
    "reset": "^reset",
    "rules": [
        {"from": ["default"], "to": "diagram", "current": "^again$", "previous": "^cube$"},
        {"from": ["diagram", "default"], "to": "plain", "current": "^again$"},
        {"from": ["default"], "to": "diagram", "current": "^(next|reset)$", "afterBlock": True},
    ],
}
_CONVERSATION = {**_CATALOG, "followUp": _FOLLOW}
_AGENT_INTENT = {
    "end": "LIMITS",
    "guidance": {"defer": "CHOOSE", "prose": "WORDS", "prose+block": "BOTH", "block": "JUST VIEW"},
}
_SEMANTIC = {
    "prefix": "Needs ", "goals": {"compare": "see differences"}, "subjects": {"space": ["line", "cube"]},
    "interaction": {"unspecified": ""}, "constraints": {"brief": "brief"},
}
_BLOCK = "```answer-ui-v1\nfunction Answer() { return <text>private</text> }\n```"
_MARK = {GENERATIVE_UI_FORMAT_KEY: "answer-ui"}
_RENDERED = {"message": "a1", "controls": ["number", "toggle"], "changed": True}
_CONTROL_RULE = {"from": ["default"], "to": "plain", "current": "^next$", "rendered": "changed"}


@pytest.fixture
def control_catalog(monkeypatch):
    follow = {**_FOLLOW, "renderedRules": [
        _CONTROL_RULE,
        {**_CONTROL_RULE, "rendered": "controls", "current": "^read$"},
        {**_CONTROL_RULE, "rendered": "drag", "current": "^move$", "previous": "^cube$"},
        {**_CONTROL_RULE, "rendered": "controls", "current": "^reset$"},
    ]}
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: {**_CATALOG, "followUp": follow})


@pytest.mark.smoke
def test_benchmark_selects_before_settings_are_added_on_send_edit_and_regeneration(control_catalog):
    def run(state, metadata=None):
        return _run(state, metadata, benchmark="rules")

    messages = [
        HumanMessage("cube"), AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK), HumanMessage("next"),
        AIMessage("calling"), ToolMessage("private", tool_call_id="t"),
    ]
    state = {"gen_ui_mode": "answer-ui", "messages": messages}
    controls = {
        "answer_ui_rendered": _RENDERED,
        "answer_ui_settings": [{"message": "a1", "shows": ["private"]}],
    }
    for recorder, _, _ in (run({**state, **controls}), run(state, controls)):
        assert _system(recorder).endswith("START\n\nPLAIN")
        assert "private" not in _system(recorder)
        assert "Added by the app" in recorder.messages[-3].content
    assert messages[2].content == "next"
    assert _system(run(state)[0]).endswith("DRAW")
    unchanged = {**_RENDERED, "changed": False}
    assert _system(run({**state, **controls}, {"answer_ui_rendered": unchanged})[0]).endswith("DRAW")
    # A rerun with no remaining live controls cannot borrow an older snapshot.
    assert _system(run({**state, **controls}, {"answer_ui_settings": []})[0]).endswith("DRAW")


@pytest.mark.smoke
def test_a_control_kind_and_a_change_are_different_hints(control_catalog):
    # A stopped reply can retain its question's mark.
    def select(question, rendered, initial="cube"):
        messages = [HumanMessage(initial, additional_kwargs=_MARK), AIMessage(_BLOCK, id="a1"), HumanMessage(question)]
        return ui.answer_ui_for_messages(messages, rendered=rendered).split("\n")[-1]

    untouched = {**_RENDERED, "changed": False}
    assert select("read", untouched) == "PLAIN"
    assert select("next", untouched) == "DRAW"
    assert select("move", untouched) == "DEFAULT"
    drag = {**untouched, "controls": ["drag"]}
    assert select("move", drag) == "PLAIN"
    assert select("move", drag, "line") == "DEFAULT"
    assert select("reset", _RENDERED) == "DEFAULT"


@pytest.mark.smoke
@pytest.mark.parametrize("invalid", [
    None, [], {"message": "a1"}, {**_RENDERED, "message": "stale"}, {**_RENDERED, "changed": 1},
    *({**_RENDERED, "controls": bad} for bad in (
        [], ["number", "number"], ["toggle"] * 8, ["unknown"], ["number", {}], "text", None,
    )),
])
def test_bad_rendered_metadata_keeps_the_ordinary_follow_up_rules(control_catalog, invalid):
    messages = [HumanMessage("cube"), AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK), HumanMessage("next")]
    assert ui.answer_ui_for_messages(messages, rendered=invalid) == ui.answer_ui_for_messages(messages)


@pytest.mark.smoke
def test_controls_cannot_qualify_an_incomplete_unmarked_or_older_reply(control_catalog):
    for prior in (
        [AIMessage(_BLOCK, id="a1")],
        [AIMessage(_BLOCK[:-3], id="a1", additional_kwargs=_MARK)],
        [AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK, response_metadata={"status": "incomplete"})],
        [AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK), AIMessage(_BLOCK, id="a2", additional_kwargs=_MARK)],
    ):
        messages = [HumanMessage("cube"), *prior, HumanMessage("next")]
        assert ui.answer_ui_for_messages(messages, rendered=_RENDERED) == ui.answer_ui_for_messages(messages)


@pytest.mark.smoke
def test_first_follow_up_rule_uses_previous_question_once_and_respects_resets(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CONVERSATION)

    def select(*texts):
        return ui.answer_ui_for_messages([HumanMessage(t) for t in texts])

    assert select(" CUBE ", " Again ") == "START\n\nCORE\n\nCUBE\n\nEND\n\nDRAW"
    assert select("cube", "line", "again") == "START\n\nPLAIN"
    assert select("cube", "  ", "again") == "START\n\nCORE\n\nCUBE\n\nEND\n\nDEFAULT"
    assert select("again") == "START\n\nCORE\n\nEND\n\nDEFAULT"
    assert select("cube", " Reset LINE", "draw") == "START\n\nCORE\n\nLINE\n\nEND\n\nDRAW"
    assert select("reset cube", "reset line", "draw") == "START\n\nCORE\n\nLINE\n\nEND\n\nDRAW"


@pytest.mark.smoke
def test_prior_block_is_a_hint_only_from_the_preceding_complete_assistant_reply(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CONVERSATION)
    user = ChatMessage(role="user", content="next")
    reply = AIMessage(["Intro\r\n", {"type": "text", "text": _BLOCK[:9]}, _BLOCK[9:]])
    initial = HumanMessage("cube")
    tools = [AIMessage("calling"), ToolMessage("private", tool_call_id="tool")]
    result = ui.answer_ui_for_messages([initial, reply, user, *tools])
    assert result == "START\n\nCORE\n\nCUBE\n\nEND\n\nDRAW"
    legacy = AIMessage("~~~ threadplane-ui-v1\rprivate\r  ~~~~")
    assert ui.answer_ui_for_messages([initial, legacy, SystemMessage("private"), user]) == result
    padded = AIMessage("~~~\ufeffanswer-ui-v1\r\nprivate\r\n~~~\ufeff")
    assert ui.answer_ui_for_messages([initial, padded, user]) == result
    example = AIMessage("````md\n" + _BLOCK + "\n`````\n" + _BLOCK)
    assert ui.answer_ui_for_messages([initial, example, user]) == result
    assert ui.answer_ui_for_messages([initial, AIMessage("\ufeff" + _BLOCK), user]) != result
    boundary = AIMessage("a" * (65_535 - len(_BLOCK)) + "\n" + _BLOCK)
    assert ui.answer_ui_for_messages([initial, boundary, user]) == result
    assert ui.answer_ui_for_messages([initial, reply, HumanMessage("reset")]) == "START\n\nCORE\n\nEND\n\nDEFAULT"


@pytest.mark.smoke
@pytest.mark.parametrize("prior", [
    [ChatMessage(role="assistant", content=_BLOCK), SystemMessage(_BLOCK), ToolMessage(_BLOCK, tool_call_id="t")],
    [AIMessage(_BLOCK), AIMessage("plain")],
    [AIMessage(_BLOCK), HumanMessage("second question")],
    [AIMessageChunk(content=_BLOCK)],
    [AIMessage(_BLOCK, tool_calls=[{"id": "t", "name": "lookup", "args": {}}])],
    [AIMessage(_BLOCK), ToolMessage("done", tool_call_id="t")],
    [AIMessage(_BLOCK, response_metadata={"finish_reason": "length"})],
    [AIMessage([{"type": "image", "text": _BLOCK}])],
    [AIMessage(_BLOCK[:-3])],
    [AIMessage(" " + _BLOCK)],
    [AIMessage("~~~md\n" + _BLOCK + "\n~~~")],
    [AIMessage("````md\n" + _BLOCK + "\n````")],
    [AIMessage("~~~~~md\n~~~~\n" + _BLOCK.replace("answer-ui", "threadplane-ui"))],
    [AIMessage("~~~answer-ui-v1\n  \n~~~")],
    [AIMessage("📐" * 32768 + "\n" + _BLOCK)],
], ids=["other roles", "superseded", "old turn", "chunk", "tool", "tool result", "truncated", "image", "open",
        "indented", "quoted", "long fence", "unclosed long fence", "empty", "over limit"])
def test_other_content_cannot_claim_a_previous_block(monkeypatch, prior):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CONVERSATION)
    messages = [HumanMessage("question"), *prior, HumanMessage("next"), AIMessage(_BLOCK)]
    assert ui.answer_ui_for_messages(messages) == "START\n\nCORE\n\nEND\n\nDEFAULT"


@pytest.mark.smoke
def test_only_recent_human_text_selects_rules_even_after_a_tool_and_control_update(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CATALOG)
    messages = [
        HumanMessage("private"), HumanMessage("Brief CUBE"),
        AIMessage("private", id="a1", additional_kwargs={GENERATIVE_UI_FORMAT_KEY: "answer-ui"}),
        HumanMessage([{"type": "image", "text": "private"}, {"type": "text", "text": "éLINE"}]),
        SystemMessage("private"), HumanMessage("DRAW it, please"),
        AIMessage("private"), ToolMessage("private", tool_call_id="t1"),
    ]
    recorder, _, _ = _run({
        "gen_ui_mode": "answer-ui", "messages": messages,
        "answer_ui_settings": [{"message": "a1", "shows": ["private"]}],
    }, benchmark="rules")
    assert _system(recorder).endswith("START\n\nCORE\n\nLINE\n\nCUBE\n\nEND\n\nDRAW")
    assert "EXCLUDED" not in _system(recorder)
    assert "DRAW it, please" not in _system(recorder)
    assert "Added by the app" in recorder.messages[-3].content


@pytest.mark.smoke
def test_latest_mode_wins_and_turns_are_bounded_in_codepoints(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CATALOG)

    def select(*texts):
        return ui.answer_ui_for_messages([HumanMessage(t) for t in texts])

    assert select("cube", "BRIEF draw") == "START\n\nPLAIN"
    assert select("brief draw", "privateCUBE" + "📐" * 8188) == "START\n\nCORE\n\nCUBE\n\nEND\n\nDEFAULT"
    for turns in [(), ("cube", ""), ("cube", "draw" + " " * 8192), ("cube", [{"type": "image"}])]:
        assert select(*turns) == answer_ui_instructions()


@pytest.mark.smoke
def test_clip_multipart_questions_before_joining_split_text(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CATALOG)

    class EarlierBlock(dict):
        def get(self, *args):
            pytest.fail("The retained suffix was complete before this block")

    message = HumanMessage([
        {"type": "text", "text": "privateCU"},
        {"type": "image", "text": "private"},
        "BE",
        {"type": "text", "text": "📐" * 8188},
    ])
    message.content.insert(0, EarlierBlock(type="text", text="ignored"))
    assert ui.answer_ui_for_messages([message]) == "START\n\nCORE\n\nCUBE\n\nEND\n\nDEFAULT"


@pytest.mark.smoke
def test_selection_normalizes_unicode_spacing_but_preserves_ascii_whitespace(monkeypatch):
    phrase = {"name": "plain", "pattern": r"^one two three four\tfive\r\nsix$", "text": "PLAIN"}
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: {**_CATALOG, "modes": [phrase, *_CATALOG["modes"]]})
    message = ChatMessage(role="user", content="ONE\u00a0two\u202fthree\u3000four\tfive\r\nsix")
    assert ui.answer_ui_for_messages([message]) == "START\n\nPLAIN"
    assert ui.answer_ui_for_messages([HumanMessage("\u0085")]) == "START\n\nCORE\n\nEND\n\nDEFAULT"


@pytest.mark.smoke
def test_carriage_return_matches_an_explicit_class_but_not_a_wildcard(monkeypatch):
    modes = [
        {"name": "wildcard", "pattern": r"^a.b$", "text": "WILDCARD"},
        {"name": "plain", "pattern": r"^a[^\n]b(?:\.[.])?$", "text": "CLASS"},
        _CATALOG["modes"][-1],
    ]
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: {**_CATALOG, "modes": modes})
    assert ui.answer_ui_for_messages([HumanMessage("a\rb")]) == "START\n\nCLASS"
    assert ui.answer_ui_for_messages([HumanMessage("a\rb..")]) == "START\n\nCLASS"


@pytest.mark.smoke
def test_user_chat_messages_count_as_questions(monkeypatch):
    monkeypatch.setattr(ui, "_answer_ui_catalog", lambda: _CATALOG)
    messages = [
        ChatMessage(role="user", content="cube"),
        HumanMessage("line"),
        ChatMessage(role="user", content=[{"type": "text", "text": "DRAW"}]),
        ChatMessage(role="assistant", content="brief private"),
    ]
    assert ui.answer_ui_for_messages(messages) == "START\n\nCORE\n\nLINE\n\nCUBE\n\nEND\n\nDRAW"


def _invalid_mode(**fields):
    first, *rest = _CATALOG["modes"]
    return {**_CATALOG, "modes": [{**first, **fields}, *rest]}


def _invalid_rule(key, value):
    rule = {**_FOLLOW["rules"][0], key: value}
    return json.dumps({**_CATALOG, "followUp": {**_FOLLOW, "rules": [rule]}})


@pytest.mark.smoke
@pytest.mark.parametrize("catalog", [
    None, "", "{", "[]", '{"version":1}',
    json.dumps({**_CATALOG, "version": 2}),
    json.dumps({**_CATALOG, "core": " "}),
    json.dumps({**_CATALOG, "modes": []}),
    json.dumps({**_CATALOG, "modes": _CATALOG["modes"][:-1]}),
    json.dumps({**_CATALOG, "groups": []}),
    json.dumps({**_CATALOG, "groups": [None]}),
    json.dumps({**_CATALOG, "groups": [{**_CATALOG["groups"][0], "pattern": "["}]}),
    json.dumps({**_CATALOG, "followUp": None}),
    json.dumps({**_CATALOG, "followUp": {**_FOLLOW, "reset": "["}}),
    json.dumps({**_CATALOG, "followUp": {**_FOLLOW, "rules": {}}}),
    _invalid_rule("from", []), _invalid_rule("from", ["missing"]), _invalid_rule("to", "missing"),
    _invalid_rule("current", 1), _invalid_rule("previous", "["), _invalid_rule("afterBlock", 1),
    json.dumps(_invalid_mode(withoutControls="[")), json.dumps(_invalid_mode(renderedText=" ")),
    _invalid_rule("rendered", "controls"),
    *(json.dumps({**_CATALOG, "followUp": {**_FOLLOW, "renderedRules": bad}}) for bad in (
        None, [_FOLLOW["rules"][0]], [{**_CONTROL_RULE, "rendered": "private"}],
    )),
], ids=["missing", "empty", "invalid", "array", "incomplete", "version", "blank", "no modes",
        "no default", "no groups", "bad group", "bad regex", "no object", "reset", "rules",
        "no sources", "unknown source", "unknown target", "current", "previous", "afterBlock",
        "bad mode pattern", "bad rendered text", "misplaced condition", "bad rendered rules", "missing condition", "unknown control"])
def test_unusable_catalog_uses_static_instructions(monkeypatch, tmp_path, catalog):
    path = tmp_path / "catalog.json"
    if catalog is not None:
        path.write_text(catalog, encoding="utf-8")
    monkeypatch.setattr(ui, "ANSWER_UI_CATALOG_PATH", path)
    ui._answer_ui_catalog.cache_clear()
    try:
        assert ui.answer_ui_for_messages([HumanMessage("draw a cube")]) == answer_ui_instructions()
    finally:
        ui._answer_ui_catalog.cache_clear()


@pytest.mark.smoke
def test_the_instructions_resource_is_the_message_contract():
    text = answer_ui_instructions()
    assert text == ANSWER_UI_INSTRUCTIONS_PATH.read_text(encoding="utf-8").rstrip("\n")
    assert "```answer-ui-v1\n" in text
    assert "Use at most four" in text
    assert "function Answer()" in text


def _instructions(*flags: str, turns: list[str] | None = None) -> str:
    node = shutil.which("node")
    tsx = _REPO / "node_modules/tsx/dist/cli.mjs"
    if node is None or not tsx.exists() or not (_ENGINE / "eval/legacy/cli.ts").exists():
        if os.environ.get("CI"):
            pytest.fail("CI must run the drift check: the engine CLI needs Node and node_modules")
        pytest.skip("the engine CLI needs Node and the workspace's node_modules")
    return subprocess.run(
        [node, str(tsx), "eval/legacy/cli.ts", *flags], cwd=_ENGINE,
        input=json.dumps(turns, ensure_ascii=False) if turns is not None else None,
        capture_output=True, text=True, timeout=120, check=True,
    ).stdout


@pytest.mark.smoke
@pytest.mark.parametrize("turns", [
    ["Compare two ways of reading a Python list."],
    ["Why does JS count five characters in 👩‍💻?"],
    ["Plot displacement versus time.", "Let me change the velocity."],
    ["Unicode labels on a velocity-time graph"],
    ["How many bits in a byte? Just the number."],
])
def test_model_intent_matches_the_typescript_resolver(turns):
    expected = _instructions("--turns", "-", "--model-intent", turns=turns).rstrip("\n")
    messages = [HumanMessage(q) for q in turns]
    assert ui.answer_ui_for_messages(messages, model_intent=True) == expected


@pytest.mark.smoke
def test_the_instructions_resource_matches_the_engine_cli():
    """Fails when the committed text drifts from `answer-ui instructions --message`.

    Regenerate with `npx nx run examples-chat-python:answer-ui-instructions`.
    It is a smoke test so that CI runs it: the `examples/chat — python smoke`
    job has Node and the workspace's node_modules. There a missing CLI is a
    failure; only a checkout without Node skips. The Angular example's
    `answer-ui-instructions.spec.ts` makes the same comparison in
    `nx test examples-chat-angular`, which no CI job runs.
    """
    assert ANSWER_UI_INSTRUCTIONS_PATH.read_text(encoding="utf-8") == _instructions("--message")
    assert ui.ANSWER_UI_CATALOG_PATH.read_text(encoding="utf-8") == _instructions("--catalog")


@pytest.mark.smoke
def test_revision_tools_leave_agent_format_open():
    instructions = ui.plan_answer_ui({"capabilities": ["revision"]})["instructions"]
    assert "edits: {" in instructions and "regions: {" in instructions
    assert "open with the finding" not in instructions
    for model_intent in (False, True):
        legacy = ui.answer_ui_for_messages([HumanMessage("Compare these two revisions.")], model_intent=model_intent)
        assert "open with the finding" in legacy


@pytest.mark.smoke
@pytest.mark.parametrize("turns", [
    ["Show me a unit CUBE cut at x+y+z=1.4 and let me rotate it.", "Move it to 1.6."],
    ["Let me practice solving an equation for x.", "What is 4+5? Just the number."],
    ["How many minutes? Just the number.\n"],
    ["Explain the result, not just the chart."],
    ["Show me the raw rows in this join", "Plot a CUBE " + "📐" * 8187],
    ["Draw a cube", "Just the number" + " " * 8192],
    ["Can we compare the two distributions?"],
    ["Can we compare the two distributions?", "Does it still work?"],
    ["What did they use before?"],
    ["  Does it still work?\r\n"],
    ["I don’t want just the code."],
    ["How many items? Just\u00a0the number."],
    ["Can I vary the size and see the new total?", "Make it 16 instead."],
    ["I need the calculator on its own.", "Make it 16 instead."],
    ["Show the CUBE", "New topic: What is a tuple?"],
    ["Give me a one line PR title."],
    ["What does Math.round(3.5) actually return?"],
    ["Can you graph the totals by month?"],
    ["Can you graph those totals and explain the outlier?"],
    ["Why does indexOf('oak') give 0 when it's also at 2?"],
    ["Points at (1, 3) and (3, 7). Where’s the midpoint?"],
    ["Which storage layout would work?", "And how much does an index add on top of that?"],
], ids=["follow-up", "plain", "trailing newline", "negation", "unicode limit", "blank suffix",
        "worked", "direct follow-up", "direct clarification", "padded clarification", "negated limit",
        "nonbreaking space", "short edit", "no prior block", "topic reset",
        "copy", "return value", "chart", "chart and analysis",
        "observed output", "fixed point", "incremental change"])
def test_answer_ui_selection_matches_the_engine_cli(turns):
    expected = _instructions("--turns", "-", turns=turns).rstrip("\n")
    assert ui.answer_ui_for_messages([HumanMessage(t) for t in turns]) == expected


@pytest.mark.smoke
def test_a_measurement_request_uses_only_the_preceding_numeric_controls():
    messages = [
        HumanMessage("Let me adjust the width and height."),
        AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK),
        HumanMessage("What are the two totals now?"),
    ]
    assert "answer-ui-v1" not in ui.answer_ui_for_messages(messages, rendered=_RENDERED)
    for other in [{"message": "old"}, {"controls": ["toggle"]}]:
        assert "answer-ui-v1" in ui.answer_ui_for_messages(messages, rendered={**_RENDERED, **other})


@pytest.mark.smoke
def test_one_substitution_requires_current_controls():
    messages = [
        HumanMessage("Let me change the dimensions."),
        AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK),
        HumanMessage("I cut it to 12 on each side. What does the strip measure now?"),
    ]
    assert "answer-ui-v1" in ui.answer_ui_for_messages(messages)
    assert "answer-ui-v1" not in ui.answer_ui_for_messages(messages, rendered=_RENDERED)


@pytest.mark.smoke
def test_existing_controls_change_measurement_guidance_even_without_an_edit():
    messages = [
        HumanMessage("Change the speed."), AIMessage(_BLOCK, id="a1", additional_kwargs=_MARK),
        HumanMessage("Estimate the wait in minutes."),
    ]
    plain = ui.answer_ui_for_messages(messages)
    live = ui.answer_ui_for_messages(messages, rendered={**_RENDERED, "changed": False})
    assert plain != live
    assert "existing controls" in live
    assert ui.answer_ui_for_messages(messages, rendered={**_RENDERED, "message": "old"}) == plain


@pytest.mark.smoke
@pytest.mark.parametrize("edit", ["Make it 16 instead.", "Make\rthat 16 instead."], ids=["edit", "carriage return"])
def test_follow_up_with_a_previous_block_matches_the_engine_cli(edit):
    turns = ["I need the calculator on its own.", edit]
    expected = _instructions("--turns", "-", "--previous-block", turns=turns).rstrip("\n")
    messages = [HumanMessage(turns[0]), AIMessage(_BLOCK), HumanMessage(turns[1])]
    assert ui.answer_ui_for_messages(messages) == expected


# ── Regenerating the instructions resource ───────────────────────────────────


def _write(out: Path, *command: str) -> subprocess.CompletedProcess:
    node = shutil.which("node")
    if node is None:
        if os.environ.get("CI"):
            pytest.fail("CI must run this check: it needs Node")
        pytest.skip("the writer is a Node script")
    return subprocess.run(
        [node, str(_WRITER), "--out", str(out), "--", *command, "--"],
        capture_output=True, text=True, timeout=60,
    )


_GOOD = "process.stdout.write('```answer-ui-v1\\nfunction Answer() {}\\n```\\n')"


@pytest.mark.smoke
@pytest.mark.parametrize("catalog", [
    _CATALOG, _CONVERSATION, {**_CATALOG, "agentIntent": _AGENT_INTENT},
    {**_CATALOG, "agentIntent": _AGENT_INTENT, "semantic": _SEMANTIC},
], ids=["original", "follow-up", "agent without rules", "semantic"])
def test_the_writer_replaces_the_resource_with_what_the_cli_printed(tmp_path, catalog):
    out = tmp_path / "instructions.txt"
    out.write_text("old", encoding="utf-8")
    script = f"if (process.argv[1] === '--message') {_GOOD}; else console.log(JSON.stringify({json.dumps(catalog)}))"
    done = _write(out, "node", "-e", script)
    assert done.returncode == 0, done.stderr
    assert out.read_text(encoding="utf-8") == "```answer-ui-v1\nfunction Answer() {}\n```\n"
    assert json.loads(out.with_suffix(".json").read_text(encoding="utf-8")) == catalog
    assert sorted(entry.name for entry in tmp_path.iterdir()) == ["instructions.json", "instructions.txt"]


@pytest.mark.smoke
@pytest.mark.parametrize("catalog", [
    {}, {**_CATALOG, "groups": []}, {**_CATALOG, "start": " "},
    {**_CATALOG, "agentIntent": {**_AGENT_INTENT, "guidance": {"defer": "CHOOSE"}}},
    {**_CATALOG, "agentIntent": {**_AGENT_INTENT, "end": " "}},
    {**_CATALOG, "agentIntent": {**_AGENT_INTENT, "followUp": _FOLLOW}},
    {**_CATALOG, "agentIntent": {**_AGENT_INTENT, "modes": _CATALOG["modes"]}},
    {**_CATALOG, "agentIntent": _AGENT_INTENT, "groups": [_CATALOG["groups"][0]] * 2},
    {**_CATALOG, "agentIntent": _AGENT_INTENT, "groups": [{**_CATALOG["groups"][0], "agentText": " "}]},
    *({**_CATALOG, "agentIntent": _AGENT_INTENT, "semantic": {**_SEMANTIC, **bad}} for bad in (
        {"subjects": {"space": ["unknown"]}}, {"interaction": {"read": ""}}, {"format": "block"},
    )),
    {**_CATALOG, "modelIntent": {"end": "truncated", "modes": []}},
    {**_CATALOG, "modelIntent": {**_CONVERSATION, "end": ""}},
    {**_CATALOG, "groups": [{**_CATALOG["groups"][0], "pattern": "["}]},
    {**_CATALOG, "followUp": None},
    {**_CATALOG, "followUp": {**_FOLLOW, "reset": "["}},
    {**_CATALOG, "followUp": {**_FOLLOW, "rules": []}},
    {**_CONVERSATION, "modes": [_CATALOG["modes"][0], *_CATALOG["modes"]]},
    json.loads(_invalid_rule("from", ["missing"])), json.loads(_invalid_rule("to", "missing")),
    json.loads(_invalid_rule("current", "[")), json.loads(_invalid_rule("previous", "")),
    json.loads(_invalid_rule("afterBlock", False)), _invalid_mode(withoutControls="["), _invalid_mode(renderedText=3),
    json.loads(_invalid_rule("rendered", "controls")),
    *({**_CATALOG, "followUp": {**_FOLLOW, "renderedRules": bad}} for bad in (
        None, [_FOLLOW["rules"][0]], [{**_CONTROL_RULE, "rendered": "private"}],
    )),
], ids=["incomplete", "empty groups", "blank start",
        "agent incomplete", "agent blank", "agent follow up", "agent modes", "agent duplicate groups", "agent blank group",
        "unknown mapping", "empty observation", "semantic format",
        "incomplete policy", "empty policy end",
        "bad group pattern", "no object", "reset",
        "empty rules", "duplicate modes", "unknown source", "unknown target", "current", "previous", "flag",
        "bad mode pattern", "bad rendered text", "misplaced condition", "bad rendered rules", "missing condition", "unknown control"])
def test_bad_catalog_keeps_both_previous_files(tmp_path, catalog):
    out = tmp_path / "instructions.txt"
    out.write_text("old text", encoding="utf-8")
    out.with_suffix(".json").write_text("old catalog", encoding="utf-8")
    script = f"if (process.argv[1] === '--message') {_GOOD}; else console.log(JSON.stringify({json.dumps(catalog)}))"
    assert _write(out, "node", "-e", script).returncode != 0
    assert out.read_text(encoding="utf-8") == "old text"
    assert out.with_suffix(".json").read_text(encoding="utf-8") == "old catalog"


@pytest.mark.smoke
@pytest.mark.parametrize(
    "script",
    [
        # The engine does not compile: nothing printed, exit 1.
        "process.exit(1)",
        # It printed part of the text and then failed.
        _GOOD + "; process.exit(1)",
        # It exited cleanly and printed nothing, or something else.
        "",
        "process.stdout.write('Usage: answer-ui <command>')",
    ],
    ids=["fails", "fails-after-output", "prints-nothing", "prints-something-else"],
)
def test_the_writer_keeps_the_resource_when_the_cli_does_not_print_the_instructions(tmp_path, script):
    out = tmp_path / "instructions.txt"
    out.write_text("committed", encoding="utf-8")
    done = _write(out, "node", "-e", script)
    assert done.returncode != 0
    assert out.read_text(encoding="utf-8") == "committed"
    assert [entry.name for entry in tmp_path.iterdir()] == ["instructions.txt"]


@pytest.mark.smoke
def test_the_nx_target_regenerates_through_the_writer_and_never_by_redirection():
    project = json.loads((_REPO / "examples/chat/python/project.json").read_text(encoding="utf-8"))
    target = project["targets"]["answer-ui-instructions"]["options"]
    # A shell redirection empties the file before the CLI has run.
    assert ">" not in target["command"]
    assert target["command"] == "node examples/chat/python/scripts/write-answer-ui-instructions.mjs"
    assert "cwd" not in target
