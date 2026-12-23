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
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

import src.graph as graph_module
from src.generative_ui import (
    GENERATIVE_UI_FORMAT_KEY,
    GENERATIVE_UI_FORMATS,
    INTELLIGENT_UI_INSTRUCTIONS_PATH,
    intelligent_ui_instructions,
    select_generative_ui_format,
)
from src.graph import SERVER_TOOLS, build_system_prompt, generate

_REPO = Path(__file__).resolve().parents[4]
_SHARED_TABLE = _REPO / "packages/threadplane-middleware/tests/fixtures/generative-ui.json"
_ENGINE = _REPO / "libs/intelligent-ui"
_WRITER = _REPO / "examples/chat/python/scripts/write-intelligent-ui-instructions.mjs"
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


def _run(state_patch: dict, metadata: dict | None = None):
    _Recorder.instances = []
    state = {"messages": [HumanMessage(content="Show me something")], **state_patch}
    # The server puts a run's metadata into the config a node receives.
    config = {"configurable": {"thread_id": "t"}}
    if metadata is not None:
        config["metadata"] = metadata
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
def test_intelligent_ui_mode_binds_no_generative_ui_tool_and_appends_the_instructions():
    recorder, tools, response = _run({"gen_ui_mode": "intelligent-ui"})
    # The other tools stay bound.
    assert tools == _SERVER_TOOL_NAMES
    assert not _GEN_UI_TOOL_NAMES & set(tools)
    assert _callback_names(recorder) == []
    system = _system(recorder)
    assert system.endswith(intelligent_ui_instructions())
    assert "--- A2UI 1.0 SCHEMA ---" not in system
    # The original message is returned, so the streamed id is kept.
    assert response.id == "lc_run--1"
    assert response.additional_kwargs == {"kept": True, GENERATIVE_UI_FORMAT_KEY: "intelligent-ui"}


@pytest.mark.smoke
def test_client_tools_stay_bound_in_intelligent_ui_mode():
    stub = {"name": "add_stop", "description": "Add a stop", "parameters": {"type": "object", "properties": {}}}
    _, tools, _ = _run({"gen_ui_mode": "intelligent-ui", "client_tools": [stub]})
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
    assert "--- A2UI 1.0 SCHEMA ---" not in system
    assert intelligent_ui_instructions() not in system
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


# ── A regenerated or edited turn ─────────────────────────────────────────────
#
# Those runs restart from the checkpoint saved before the prompt and resend
# only its text, so the state they see holds an earlier turn's mode, or none.
# The client sends the preference as that run's metadata instead.


@pytest.mark.smoke
def test_the_run_metadata_carries_the_preference_when_the_checkpoint_has_none():
    recorder, tools, response = _run({}, {"gen_ui_mode": "intelligent-ui"})
    assert tools == _SERVER_TOOL_NAMES
    assert _system(recorder).endswith(intelligent_ui_instructions())
    assert response.additional_kwargs[GENERATIVE_UI_FORMAT_KEY] == "intelligent-ui"


@pytest.mark.smoke
def test_the_run_metadata_wins_over_the_mode_an_earlier_turn_left_in_the_checkpoint():
    recorder, tools, response = _run({"gen_ui_mode": "a2ui"}, {"gen_ui_mode": "intelligent-ui"})
    assert tools == _SERVER_TOOL_NAMES
    assert _callback_names(recorder) == []
    assert response.additional_kwargs[GENERATIVE_UI_FORMAT_KEY] == "intelligent-ui"

    recorder, tools, response = _run({"gen_ui_mode": "intelligent-ui"}, {"gen_ui_mode": "json-render"})
    assert tools == [*_SERVER_TOOL_NAMES, "generate_json_render_spec"]
    assert intelligent_ui_instructions() not in _system(recorder)
    assert GENERATIVE_UI_FORMAT_KEY not in response.additional_kwargs


@pytest.mark.smoke
@pytest.mark.parametrize("configured", [None, 7, ["intelligent-ui"], {"mode": "intelligent-ui"}])
def test_run_metadata_that_is_not_text_leaves_the_state_in_charge(configured):
    _, tools, _ = _run({"gen_ui_mode": "json-render"}, {"gen_ui_mode": configured, "run_id": "r"})
    assert tools == [*_SERVER_TOOL_NAMES, "generate_json_render_spec"]


@pytest.mark.smoke
def test_the_thread_config_is_not_where_the_preference_is_read():
    # The server keeps `configurable` on the thread, so a value there would
    # outlive the run that sent it.
    _Recorder.instances = []
    state = {"messages": [HumanMessage(content="Show me something")], "gen_ui_mode": "json-render"}
    asyncio.run(generate(state, {"configurable": {"gen_ui_mode": "intelligent-ui"}}))
    assert [_tool_name(tool) for tool in _Recorder.instances[0].tools] == [
        *_SERVER_TOOL_NAMES, "generate_json_render_spec",
    ]


@pytest.mark.smoke
def test_an_unknown_run_metadata_preference_is_a2ui_like_any_unknown_preference():
    _, tools, _ = _run({"gen_ui_mode": "intelligent-ui"}, {"gen_ui_mode": "html"})
    assert tools == [*_SERVER_TOOL_NAMES, "render_a2ui_surface"]


# ── The prompt ───────────────────────────────────────────────────────────────


@pytest.mark.smoke
def test_the_a2ui_and_json_render_prompts_do_not_carry_the_intelligent_ui_instructions():
    for mode in ("a2ui", "json-render"):
        prompt = build_system_prompt(gen_ui_mode=mode, client_tools=[], itinerary=[])
        assert "threadplane-ui-v1" not in prompt
    assert build_system_prompt(gen_ui_mode="json-render", client_tools=[], itinerary=[]) == graph_module.SYSTEM_PROMPT


@pytest.mark.smoke
def test_the_intelligent_ui_prompt_says_no_tool_is_bound_and_keeps_the_planner_framing():
    prompt = build_system_prompt(
        gen_ui_mode="intelligent-ui", client_tools=[{"name": "add_stop"}], itinerary=[],
    )
    assert prompt.startswith(graph_module.SYSTEM_PROMPT)
    assert "No schema-generation tool is bound" in prompt
    assert "trip-planning" in prompt.lower()
    assert prompt.endswith(intelligent_ui_instructions())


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
    assert GENERATIVE_UI_FORMATS == ("a2ui", "json-render", "intelligent-ui")


# ── The instructions resource ────────────────────────────────────────────────


@pytest.mark.smoke
def test_the_instructions_resource_is_the_message_contract():
    text = intelligent_ui_instructions()
    assert text == INTELLIGENT_UI_INSTRUCTIONS_PATH.read_text(encoding="utf-8").rstrip("\n")
    assert "```threadplane-ui-v1\n" in text
    assert "Use at most four" in text
    assert "function Answer()" in text


def _engine_cli() -> list[str] | None:
    node = shutil.which("node")
    tsx = _REPO / "node_modules/tsx/dist/cli.mjs"
    if node is None or not tsx.exists() or not (_ENGINE / "package/cli.ts").exists():
        return None
    return [node, str(tsx), "package/cli.ts", "instructions", "--message"]


@pytest.mark.smoke
def test_the_instructions_resource_matches_the_engine_cli():
    """Fails when the committed text drifts from `threadplane-ui instructions --message`.

    Regenerate with `npx nx run examples-chat-python:intelligent-ui-instructions`.
    It is a smoke test so that CI runs it: the `examples/chat — python smoke`
    job has Node and the workspace's node_modules. There a missing CLI is a
    failure; only a checkout without Node skips. The Angular example's
    `intelligent-ui-instructions.spec.ts` makes the same comparison in
    `nx test examples-chat-angular`, which no CI job runs.
    """
    command = _engine_cli()
    if command is None:
        if os.environ.get("CI"):
            pytest.fail("CI must run the drift check: the engine CLI needs Node and node_modules")
        pytest.skip("the engine CLI needs Node and the workspace's node_modules")
    printed = subprocess.run(
        command, cwd=_ENGINE, capture_output=True, text=True, timeout=120, check=True,
    ).stdout
    assert INTELLIGENT_UI_INSTRUCTIONS_PATH.read_text(encoding="utf-8") == printed


# ── Regenerating the instructions resource ───────────────────────────────────


def _write(out: Path, *command: str) -> subprocess.CompletedProcess:
    node = shutil.which("node")
    if node is None:
        if os.environ.get("CI"):
            pytest.fail("CI must run this check: it needs Node")
        pytest.skip("the writer is a Node script")
    return subprocess.run(
        [node, str(_WRITER), "--out", str(out), "--", *command],
        capture_output=True, text=True, timeout=60,
    )


_GOOD = "process.stdout.write('```threadplane-ui-v1\\nfunction Answer() {}\\n```\\n')"


@pytest.mark.smoke
def test_the_writer_replaces_the_resource_with_what_the_cli_printed(tmp_path):
    out = tmp_path / "instructions.txt"
    out.write_text("old", encoding="utf-8")
    done = _write(out, "node", "-e", _GOOD)
    assert done.returncode == 0, done.stderr
    assert out.read_text(encoding="utf-8") == "```threadplane-ui-v1\nfunction Answer() {}\n```\n"
    assert [entry.name for entry in tmp_path.iterdir()] == ["instructions.txt"]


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
        "process.stdout.write('Usage: threadplane-ui <command>')",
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
    target = project["targets"]["intelligent-ui-instructions"]["options"]
    # A shell redirection empties the file before the CLI has run.
    assert ">" not in target["command"]
    assert target["command"] == "node examples/chat/python/scripts/write-intelligent-ui-instructions.mjs"
    assert "cwd" not in target
