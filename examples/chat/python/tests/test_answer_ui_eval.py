"""Offline coverage of the example's question-export collector."""

import asyncio
import hashlib
import json
from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

import src.graph as chat
import scripts.answer_ui_eval as runner
from scripts.answer_ui_eval import main
from scripts.answer_ui_plans import Presentation, planned_search, take_search_plan
from scripts.answer_ui_recordings import transcript
from scripts.answer_ui_benchmarks import ANSWER_UI_CATALOG_PATH

pytestmark = pytest.mark.smoke
_THREAD = {"id": "one", "domain": "programming", "need": "private label", "turns": ["Find signals.", "Why?"]}
_SEARCH = {"name": "search_documents", "id": "s", "args": {"query": "signals"}}


@pytest.fixture
def collect(tmp_path, monkeypatch, recording_flags):
    calls = []
    answers = []

    class Model:
        def __init__(self, **kwargs):
            assert kwargs["model"] == "gpt-6.2-sol" and kwargs["reasoning"]["effort"] == "medium"
            assert kwargs["max_retries"] == 0 and kwargs["max_tokens"] == 1500

        def bind_tools(self, *args, **kwargs):
            return self

        async def ainvoke(self, messages, config):
            calls.append(messages)
            result = answers.pop(0)
            if isinstance(result, Exception):
                raise result
            return result

    monkeypatch.setattr(chat, "ChatOpenAI", Model)
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    source, out = tmp_path / "questions.json", tmp_path / "answers.json"

    def run(*responses, policy="agent", threads=None, live=True, retry=None, max_calls=12, extra=()):
        answers.extend(responses)
        source.write_text(json.dumps([_THREAD] if threads is None else threads))
        flags = ["--retry-api-errors-from", str(retry)] if retry else []
        if live:
            flags.extend(["--live", *recording_flags])
            if max_calls is not None:
                flags.extend(["--max-calls", str(max_calls)])
        main([str(source), str(out), "--policy", policy, *flags, *extra])

    return run, calls, out


def test_snapshot_includes_the_shared_prompt_router_and_search_schema(tmp_path, monkeypatch):
    first = runner.instruction_digest("semantic")
    assert first != runner.instruction_digest("semantic-explicit")
    monkeypatch.setattr(chat, "_SHARED_PROMPT", "Different")
    assert first != runner.instruction_digest("semantic")
    router = tmp_path / "delegation.py"
    monkeypatch.setattr(runner, "ROUTER_PATH", router)
    router.write_text("first")
    a = runner.instruction_digest("semantic")
    router.write_text("second")
    b = runner.instruction_digest("semantic")
    assert a != b
    monkeypatch.setitem(runner.SEARCH, "semantic", planned_search)
    assert b != runner.instruction_digest("semantic")


def test_dry_run_needs_no_key_and_creates_no_answers(collect, monkeypatch, capsys):
    run, calls, out = collect
    monkeypatch.delenv("OPENAI_API_KEY")
    run(live=False)
    assert calls == [] and not out.exists()
    preview = capsys.readouterr().out
    assert "2 turns" in preview and "10 model calls" in preview
    with pytest.raises(SystemExit):
        run()
    assert not out.exists()


def test_default_openai_preserves_legacy_snapshot_and_recording_keys(collect, monkeypatch):
    run, calls, out = collect
    for name in ("THREADPLANE_CHAT_PROVIDER", "OPENAI_API_BASE", "OPENAI_BASE_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://unrelated.invalid")
    run(AIMessage("Answer"), threads=[{**_THREAD, "turns": ["Hello"]}])
    row, = json.loads(out.read_bytes())
    snapshot = dict(policy="agent", model="gpt-6.2-sol", effort="medium", shared=chat._SHARED_PROMPT,
                    catalog=ANSWER_UI_CATALOG_PATH.read_text(encoding="utf-8"),
                    search=convert_to_openai_tool(chat.search_documents))
    assert row["instructionDigest"] == hashlib.sha256(json.dumps(snapshot, sort_keys=True).encode()).hexdigest()
    request = dict(
        kind="chat", endpoint=hashlib.sha256(b"openai").hexdigest(), sample=None, schema=None,
        params=dict(model="gpt-6.2-sol", streaming=True, reasoning=dict(summary="auto", effort="medium"),
                    max_tokens=1500, max_retries=0),
        tools=[convert_to_openai_tool(tool) for tool in chat.SERVER_TOOLS], messages=transcript(calls[0]),
    )
    canonical = json.dumps([1, "1", request], sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    assert row["replies"][0]["requestKeys"] == [hashlib.sha256(canonical.encode()).hexdigest()]


def test_only_the_full_live_flag_can_start_collection(collect, tmp_path):
    run, calls, out = collect
    run(live=False)
    with pytest.raises(SystemExit):
        main([str(tmp_path / "questions.json"), str(out), "--policy", "rules", "--l"])
    assert not calls and not out.exists()


@pytest.mark.parametrize(("policy", "max_calls"), [
    ("rules", None), ("agent", 0), ("semantic-tool", 9),
    ("planned", 11), ("semantic", 11), ("semantic-routed", 11), ("semantic-explicit", 11),
])
def test_rejects_missing_or_insufficient_live_budget_before_collection(collect, monkeypatch, capsys, policy, max_calls):
    run, calls, out = collect
    monkeypatch.setattr(runner, "build_planner", lambda **kwargs: pytest.fail("unexpected planner"))
    with pytest.raises(SystemExit):
        run(policy=policy, max_calls=max_calls)
    assert "--max-calls" in capsys.readouterr().err
    assert not calls and not out.exists()


def test_exact_budget_includes_every_search_round(collect):
    run, calls, out = collect
    answers = [AIMessage("", tool_calls=[_SEARCH]) for _ in range(4)] + [AIMessage("Done")]
    run(*answers, *answers, policy="rules", max_calls=10)
    assert len(calls) == 10
    assert [r["rounds"] for r in json.loads(out.read_text())[0]["replies"]] == [5, 5]


def test_routed_semantics_use_actual_mode_on_each_call_even_when_planning_fails(collect, monkeypatch):
    run, calls, out = collect

    async def fail(messages):
        raise ValueError

    monkeypatch.setattr(runner, "build_planner", lambda **kwargs: fail)
    run(AIMessage("5"), AIMessage("Explanation"), policy="semantic-routed",
        threads=[{**_THREAD, "turns": ["Just the number.", "Why does a queue grow?"]}])
    catalog = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())
    modes = {mode["name"]: mode["text"] for mode in catalog["modes"]}
    first, second = json.loads(out.read_text())[0]["replies"]
    assert first["plans"][0]["ruleMode"] == "plain"
    assert second["plans"][0]["ruleMode"] != "plain"
    for reply, request in zip((first, second), calls):
        plan, = reply["plans"]
        assert plan["decision"] == "defer" and plan["reason"] == "no-proposal"
        assert plan["capabilities"] == [] and "semantic" not in plan
        assert request[0].text.endswith(modes[plan["ruleMode"]])
        assert catalog["core"] in request[0].text
    assert runner.instruction_digest("semantic-routed") != runner.instruction_digest("semantic")


@pytest.mark.parametrize("bad", [
    {"id": "two", "ideal": {}}, {"id": "two", "turns": [{"say": "Try", "expected": "no"}]},
    {"id": "two", "turns": []}, {"id": "two", "need": {"answer": "x"}}, {"id": "one"},
])
def test_bad_exports_stop_before_the_first_request(collect, bad):
    run, calls, out = collect
    with pytest.raises(SystemExit):
        run(threads=[_THREAD, {**_THREAD, **bad}])
    assert calls == [] and not out.exists()


def test_existing_output_is_never_replaced(collect):
    run, calls, out = collect
    out.write_text("existing")
    with pytest.raises(SystemExit):
        run()
    assert calls == [] and out.read_text() == "existing"


def test_strict_offline_replay_across_search_rounds(collect, tmp_path, monkeypatch):
    run, calls, out = collect
    usage = {"input_tokens": 11, "output_tokens": 2, "total_tokens": 13}
    run(AIMessage("", id="search", tool_calls=[_SEARCH], usage_metadata=usage),
        AIMessage("First", id="first", usage_metadata=usage),
        AIMessage("Next", usage_metadata=usage), extra=["--capture-instructions"])
    assert calls[2][-2].id == "first"
    original = out.read_bytes()
    first, _ = json.loads(original)[0]["replies"]
    assert first["usage"] == dict(calls=2, inputTokens=22, outputTokens=4, costMicros=34, estimated=False)
    assert first["instructions"] == calls[1][0].text and len(first["requestKeys"]) == 2
    out.rename(tmp_path / "source.json")
    calls.clear()
    generate = chat.generate
    preceding_ids = []

    async def observe(state, *args, **kwargs):
        if len(state["messages"]) > 1:
            preceding_ids.append(state["messages"][-2].id)
        return await generate(state, *args, **kwargs)

    monkeypatch.setattr(chat, "generate", observe)
    monkeypatch.delenv("OPENAI_API_KEY")
    flags = ["--stage", "local", "--recordings", str(tmp_path / "recordings.db"), "--capture-instructions"]
    run(live=False, extra=flags)
    assert out.read_bytes() == original and not calls
    assert preceding_ids == ["search", "first"]
    out.rename(tmp_path / "replay.json")
    monkeypatch.setattr(chat, "_SHARED_PROMPT", "Changed")
    with pytest.raises(SystemExit):
        run(live=False, extra=flags)
    assert not calls and not out.exists()


@pytest.mark.parametrize("counts", [(0, 0, 0), (0, 3, 3), (10, 0, 10), (10, 3, 999)])
def test_unreliable_usage_retains_the_reservation(collect, counts):
    run, calls, out = collect
    usage = dict(zip(("input_tokens", "output_tokens", "total_tokens"), counts))
    run(AIMessage("Done", usage_metadata=usage), threads=[{**_THREAD, "turns": ["One question"]}])
    recorded = json.loads(out.read_bytes())[0]["replies"][0]["usage"]
    assert len(calls) == 1 and recorded["estimated"] is True
    assert recorded["inputTokens"] >= 2048 and recorded["outputTokens"] == 1500


def test_interruption_retains_completed_calls(collect, monkeypatch):
    run, calls, out = collect
    original = runner._turn

    async def interrupt(state, *args):
        if state["messages"][-1].id == "u2":
            raise asyncio.CancelledError
        return await original(state, *args)

    monkeypatch.setattr(runner, "_turn", interrupt)
    with pytest.raises(asyncio.CancelledError):
        run(AIMessage("Saved"))
    assert len(calls) == 1 and not out.exists()
    monkeypatch.setattr(runner, "_turn", original)
    run(AIMessage("Resumed"))
    assert len(calls) == 2 and calls[-1][-2].content == "Saved"
    assert [r["text"] for r in json.loads(out.read_bytes())[0]["replies"]] == ["Saved", "Resumed"]


def test_real_router_adapter_tracks_planner_and_answer_in_one_ledger(tmp_path, monkeypatch, recording_flags):
    calls = []
    usage = {"input_tokens": 5, "output_tokens": 4, "total_tokens": 9}

    class Model:
        schema = None

        def __init__(self, **kwargs):
            assert kwargs["max_retries"] == 0 and kwargs["max_tokens"] == 1500
            calls.append(kwargs["model"])

        def with_structured_output(self, schema, *, include_raw):
            assert include_raw
            self.schema = schema
            return self

        def bind_tools(self, tools):
            return self

        async def ainvoke(self, messages, config=None):
            raw = AIMessage("Answer", usage_metadata=usage)
            if self.schema:
                parsed = self.schema(needs_research=False, presentation=Presentation(format="prose", capabilities=[]))
                return dict(raw=raw, parsed=parsed, parsing_error=None)
            return raw

    monkeypatch.setattr(chat, "ChatOpenAI", Model)
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    source, out = tmp_path / "questions.json", tmp_path / "run.json"
    source.write_text(json.dumps([{**_THREAD, "turns": ["Hello"]}]))
    argv = [str(source), str(out), "--policy", "planned"]
    main([*argv, *recording_flags, "--live", "--max-calls", "6"])
    original = out.read_bytes()
    reply = json.loads(original)[0]["replies"][0]
    assert reply["usage"] == dict(calls=2, inputTokens=10, outputTokens=8, costMicros=34, estimated=False)
    assert "instructions" not in reply and reply["plans"][0]["origin"] == "planner"
    out.rename(tmp_path / "source.json")
    monkeypatch.delenv("OPENAI_API_KEY")
    main([*argv, "--stage", "local", "--recordings", str(tmp_path / "recordings.db")])
    assert out.read_bytes() == original and calls == ["gpt-6.1-terra", "gpt-6.2-sol"]


class APIError(Exception):
    """Only the exception name is recorded in an answer export."""


@pytest.mark.parametrize("fields", [
    {"status_code": 429, "code": "insufficient_quota"},
    {"body": {"error": {"type": "billing_hard_limit_reached"}}},
    {"status_code": 402},
])
def test_quota_stops_new_collections_with_the_same_journal(collect, fields, tmp_path, capsys):
    run, calls, out = collect
    denial = APIError("private detail")
    vars(denial).update(fields)
    run(denial)
    result = json.loads(out.read_text())[0]["replies"][0]
    assert result["error"] == "ProviderQuotaExceeded"
    assert b"private detail" not in (tmp_path / "recordings.db").read_bytes()
    out.rename(tmp_path / "denied.json")
    with pytest.raises(SystemExit):
        run(AIMessage("Unexpected"), extra=("--retry-errors",))
    assert "quota" in capsys.readouterr().err
    assert len(calls) == 1 and not out.exists()


@pytest.mark.parametrize("error", [
    "APIError", "APIConnectionError", "APITimeoutError", "InternalServerError", "RateLimitError",
])
def test_retry_reuses_exact_history_and_only_retries_the_failed_request(collect, tmp_path, error):
    run, calls, out = collect
    threads = [
        {**_THREAD, "id": "done", "turns": _THREAD["turns"][:1]},
        {**_THREAD, "turns": [*_THREAD["turns"], "One more?"]},
        {**_THREAD, "id": "stopped", "turns": ["Research?"]},
    ]
    run(AIMessage("Saved answer"), type(error, (Exception,), {})("detail"),
        AIMessage("", tool_calls=[{**_SEARCH, "name": "research"}]), threads=threads, max_calls=25)
    assert len(calls) == 3
    saved = json.loads(out.read_text())
    completed, original, stopped = saved
    assert original["replies"][-1]["error"] == error
    assert stopped["replies"][0]["toolStop"] == "research"
    source = out.rename(tmp_path / "previous.json")
    calls.clear()
    with pytest.raises(SystemExit):
        run(threads=threads, retry=source, max_calls=14)
    assert not calls and not out.exists()
    run(AIMessage("New reason"), AIMessage("Done"),
        threads=threads, retry=source, max_calls=15)
    assert len(calls) == 2 and calls[0][-2].content == "Saved answer"
    assert calls[1][-2].content == "New reason"
    before, updated, after = json.loads(out.read_text())
    assert before == completed and after == stopped
    assert updated["id"] == "one" and updated["instructionDigest"] == original["instructionDigest"]
    assert [r["text"] for r in updated["replies"]] == ["Saved answer", "New reason", "Done"]
    assert json.loads(source.read_text()) == saved


def test_retry_needs_live_key_and_fresh_path_and_does_not_loop(collect, tmp_path, monkeypatch, capsys):
    run, calls, out = collect
    run(APIError())
    with pytest.raises(SystemExit):
        run(retry=out)
    previous = out.rename(tmp_path / "previous.json")
    calls.clear()
    monkeypatch.delenv("OPENAI_API_KEY")
    capsys.readouterr()
    run(retry=previous, live=False)
    assert "2 turns" in capsys.readouterr().out
    with pytest.raises(SystemExit):
        run(retry=previous)
    assert not calls and not out.exists()
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    run(APIError(), retry=previous)
    assert len(calls) == 1
    assert json.loads(out.read_text())[0]["replies"][0]["error"] == "APIError"


@pytest.mark.parametrize("error", ["incomplete reply", "RuntimeError", "AuthenticationError", "BadRequestError"])
def test_retry_keeps_other_failures_intact(collect, tmp_path, error):
    run, calls, out = collect
    run(AIMessage("Cut off", response_metadata={"finish_reason": "length"}) if error == "incomplete reply"
        else type(error, (Exception,), {})())
    saved = json.loads(out.read_text())
    assert saved[0]["replies"][0]["error"] == error
    source = out.rename(tmp_path / "previous.json")
    calls.clear()
    run(retry=source)
    assert not calls and json.loads(out.read_text()) == saved


@pytest.mark.parametrize("change", ["ledger", "sample", "endpoint", "text", "key"])
def test_retry_checks_retained_replies_before_any_new_attempt(collect, tmp_path, monkeypatch, change):
    run, calls, out = collect
    threads = [{**_THREAD, "id": "done", "turns": ["Other question"]}, _THREAD]
    run(AIMessage("Retained"), APIError(), threads=threads, max_calls=15)
    source = out.rename(tmp_path / "previous.json")
    extra = []
    if change == "ledger":
        extra = ["--recordings", str(tmp_path / "unrelated.db")]
    elif change == "sample":
        extra = ["--sample", "independent"]
    elif change == "endpoint":
        monkeypatch.setenv("OPENAI_API_BASE", "https://different.invalid")
    else:
        saved = json.loads(source.read_bytes())
        retained = saved[0]["replies"][0]
        retained.update({"text": "Tampered"} if change == "text" else {"requestKeys": ["0" * 64]})
        source.write_text(json.dumps(saved))
    calls.clear()
    with pytest.raises(SystemExit):
        run(threads=threads, retry=source, extra=extra)
    assert not calls and not out.exists()


@pytest.mark.parametrize("change", [
    lambda rows: rows.pop(),
    lambda rows: rows.reverse(),
    lambda rows: rows[1].update(id="one"),
    lambda rows: rows[1].update(turns=["Wrong?", "Why?"]),
    lambda rows: rows[1].update(domain="math"),
    lambda rows: rows[1].update(need="wrong"),
    lambda rows: rows[1].update(requestedModel="wrong"),
    lambda rows: rows[1].update(requestedEffort="wrong"),
    lambda rows: rows[1].update(instructionDigest="0" * 64),
    lambda rows: rows[1].update(diagnostic="replay"),
    lambda rows: rows[1].update(replies=[]),
    lambda rows: rows[1]["replies"].pop(),
    lambda rows: rows[1]["replies"][1].update(question="Wrong?"),
    lambda rows: rows[1]["replies"][0].update(error="APIError"),
    lambda rows: rows[1]["replies"][1].update(error=" "),
    lambda rows: rows[1]["replies"][1].update(toolStop="research"),
    lambda rows: rows[1]["replies"][1].update(text="Completed"),
    lambda rows: rows[1]["replies"].append({}),
])
def test_retry_validates_the_entire_previous_run_before_collecting(collect, tmp_path, change):
    run, calls, out = collect
    run(AIMessage("First"), APIError())
    previous, = json.loads(out.read_text())
    rows = [previous, {**previous, "id": "two", "replies": [r.copy() for r in previous["replies"]]}]
    threads = [_THREAD, {**_THREAD, "id": "two"}]
    change(rows)
    source = out.rename(tmp_path / "previous.json")
    source.write_text(json.dumps(rows))
    calls.clear()
    with pytest.raises(SystemExit):
        run(retry=source, threads=threads)
    assert not calls and not out.exists()


@pytest.mark.parametrize("policy", ["rules", "agent"])
def test_local_search_and_history_reach_the_same_graph_node(collect, policy):
    run, calls, out = collect
    run(AIMessage("", tool_calls=[_SEARCH]), AIMessage("Signals.", usage_metadata={
        "input_tokens": 5, "output_tokens": 2, "total_tokens": 7,
    }), AIMessage("Reason."), policy=policy)
    assert len(calls) == 3
    assert isinstance(calls[1][-1], ToolMessage) and calls[1][-1].tool_call_id == "s"
    assert calls[2][1:4] == calls[1][1:]
    assert calls[2][-2].content == "Signals."
    assert calls[2][-1].content.startswith("Why?") and "were as you wrote them" in calls[2][-1].content
    assert all("private label" not in m.text for call in calls for m in call)
    thread, = json.loads(out.read_text())
    first, last = thread.pop("replies")
    digest = runner.instruction_digest(policy)
    assert thread == {**_THREAD, "instructionDigest": digest, "requestedModel": "gpt-6.2-sol", "requestedEffort": "medium"}
    assert first["text"] == "Signals." and first["rounds"] == 2 and first["tokens"] == 2
    assert last["text"] == "Reason." and last["rounds"] == 1
    for reply, question in zip([first, last], _THREAD["turns"]):
        assert reply["question"] == question and reply["marks"] == [] and reply["ms"] >= 0
        assert reply["plans"] == ([{
            "decision": "defer", "source": "model", "reason": "no-proposal", "capabilities": [],
        }] * reply["rounds"] if policy == "agent" else [])


@pytest.mark.parametrize("response,rounds,error", [
    (AIMessage("", tool_calls=[_SEARCH, {"name": "research", "id": "r", "args": {}}]), 1, "tool requested"),
    (AIMessage("", tool_calls=[_SEARCH]), 5, "tool requested"),
    (AIMessage("Partial", response_metadata={"finish_reason": "length"}), 1, "incomplete reply"),
    (AIMessage("Partial", response_metadata={"status": "incomplete"}), 1, "incomplete reply"),
    (RuntimeError("private detail"), 1, "RuntimeError"),
])
def test_unsupported_tools_runaway_search_and_failures_stop_the_thread(collect, response, rounds, error):
    run, calls, out = collect
    run(*([response] * rounds))
    assert len(calls) == rounds
    reply, = json.loads(out.read_text())[0]["replies"]
    assert reply["error"] == error and len(reply["plans"]) == rounds
    assert "private detail" not in out.read_text()


def test_one_tool_plan_only_guides_its_own_answer(collect):
    run, calls, out = collect
    search = {**_SEARCH, "args": {"query": "signals", "presentation": {
        "format": "prose", "capabilities": [],
    }}}
    run(AIMessage("", tool_calls=[search]), AIMessage("First"), AIMessage("Next"), policy="tool")
    assert len(calls) == 3
    assert "answer-ui-v1" not in calls[1][0].content
    assert "answer-ui-v1" in calls[2][0].content
    assert calls[1][-2].tool_calls[0]["args"] == {"query": "signals"}
    assert calls[2][2].tool_calls[0]["args"] == {"query": "signals"}
    first, second = json.loads(out.read_text())[0]["replies"]
    assert first["plans"][-1] == {
        "origin": "tool", "decision": "prose", "source": "agent", "reason": "accepted", "capabilities": [],
    }
    assert second["plans"][0]["decision"] == "defer"


def test_current_tool_proposal_supersedes_the_initial_plan_without_leaking_into_history(collect, monkeypatch):
    seen = []

    async def plan(messages):
        seen.append([m.text for m in messages])
        return SimpleNamespace(presentation=Presentation(format="block", capabilities=["geometry"]))

    monkeypatch.setattr(runner, "build_planner", lambda: plan)
    run, calls, out = collect
    search = {**_SEARCH, "args": {"query": "signals", "presentation": {
        "format": "prose+block", "capabilities": ["execution"],
    }}}
    run(AIMessage("", tool_calls=[search]), AIMessage("First"), AIMessage("Next"), policy="planned")
    assert len(calls) == 3
    assert seen == [["Find signals."], ["Find signals.", "", calls[1][-1].text, "First", "Why?"]]
    first, second = json.loads(out.read_text())[0]["replies"]
    assert [p["origin"] for p in first["plans"]] == ["planner", "tool"]
    assert [p["decision"] for p in first["plans"]] == ["block", "prose+block"]
    assert second["plans"][0]["origin"] == "planner"
    assert "private label" not in str(seen)


def test_extended_schema_does_not_modify_the_search_or_add_capabilities():
    def inputs(tool):
        return convert_to_openai_tool(tool)["function"]["parameters"]["properties"]

    assert set(inputs(chat.search_documents)) == {"query"}
    assert set(inputs(planned_search)) == {"query", "presentation"}
    schema = Presentation.model_json_schema()["properties"]
    catalog = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())
    assert set(schema["capabilities"]["items"]["enum"]) == {g["name"] for g in catalog["groups"]}
    assert set(schema["format"]["enum"]) == set(catalog["agentIntent"]["guidance"])


_FACTS = dict(goals=["understand"], subjects=["code"], interaction="unspecified", constraints=[])


def test_semantic_schema_cannot_select_a_format_or_a_specialist():
    from scripts.answer_ui_plans import SemanticIntent, semantic_search

    schema = SemanticIntent.model_json_schema()
    assert schema["additionalProperties"] is False
    assert set(schema["properties"]) == set(_FACTS) == set(schema["required"])
    catalog = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())["semantic"]
    for key, prop in schema["properties"].items():
        assert set(prop.get("items", prop)["enum"]) == set(catalog[key])
    inputs = convert_to_openai_tool(semantic_search)["function"]["parameters"]["properties"]
    assert set(inputs) == {"query", "intent"}


@pytest.mark.parametrize("policy", ["semantic", "semantic-tool"])
def test_only_fresh_semantics_reach_the_answer_and_search_receives_just_the_query(collect, monkeypatch, policy):
    from scripts.answer_ui_plans import SemanticIntent

    seen = []

    async def plan(messages):
        seen.append([m.text for m in messages])
        return SimpleNamespace(intent=SemanticIntent(**_FACTS))

    monkeypatch.setattr(runner, "build_planner", lambda **kwargs: plan)
    run, calls, out = collect
    updated = {**_FACTS, "subjects": ["data", "code"], "interaction": "step"}
    search = {**_SEARCH, "args": {"query": "signals", "intent": updated}}
    run(AIMessage("", tool_calls=[search]), AIMessage("First"), AIMessage("Next"), policy=policy)
    assert len(calls) == 3
    assert len(seen) == (2 if policy == "semantic" else 0)
    assert calls[1][-2].tool_calls[0]["args"] == {"query": "signals"}
    assert calls[2][2].tool_calls[0]["args"] == {"query": "signals"}
    assert all("answer-ui-v1" in call[0].content for call in calls)
    first, second = json.loads(out.read_text())[0]["replies"]
    assert first["plans"][1] == {
        "origin": "tool", "semantic": updated, "capabilities": ["execution", "records"],
        "decision": "defer", "source": "model", "reason": "accepted",
    }
    for initial in [first["plans"][0], second["plans"][0]]:
        assert initial.get("semantic") == (_FACTS if policy == "semantic" else None)
        assert initial["capabilities"] == (["execution"] if policy == "semantic" else [])


def test_explicit_interaction_preserves_the_host_vocabulary_and_search_semantics(collect, monkeypatch):
    from scripts.answer_ui_plans import ExplicitIntent, explicit_search

    schema = ExplicitIntent.model_json_schema()
    assert "interaction" in schema["required"]
    choices = schema["properties"]["interaction"]["anyOf"]
    assert {"type": "null"} in choices
    assert next(v["enum"] for v in choices if "enum" in v) == ["adjust", "step", "choose", "inspect", "static_only"]
    assert set(convert_to_openai_tool(explicit_search)["function"]["parameters"]["properties"]) == {"query", "intent"}

    async def route(messages):
        return SimpleNamespace(intent=ExplicitIntent(**{**_FACTS, "interaction": None}))

    monkeypatch.setattr(runner, "build_planner", lambda **kwargs: route)
    run, calls, out = collect
    search = {**_SEARCH, "args": {"query": "signals", "intent": {**_FACTS, "interaction": "static_only"}}}
    run(AIMessage("", tool_calls=[search]), AIMessage("First"), AIMessage("Next"), policy="semantic-explicit")
    first, second = json.loads(out.read_text())[0]["replies"]
    for plan in [first["plans"][0], second["plans"][0]]:
        assert plan["semantic"] == _FACTS and plan["decision"] == "defer"
    assert first["plans"][1]["semantic"] == {**_FACTS, "interaction": "read"}
    assert calls[1][-2].tool_calls[0]["args"] == {"query": "signals"}
    assert calls[1][0].text == calls[0][0].text.replace(
        "understand how or why", "understand how or why, read without interacting"
    )


def test_tool_cannot_inject_a_presentation_or_disagree_about_intent():
    from scripts.answer_ui_plans import semantic_search

    for other in [{**_FACTS, "format": "block"}, {**_FACTS, "subjects": ["data"]}]:
        calls = [
            {**_SEARCH, "id": str(i), "args": {"query": "signals", "intent": facts}}
            for i, facts in enumerate([_FACTS, other])
        ]
        msg = AIMessage("", tool_calls=calls)
        assert take_search_plan(msg, semantic_search) is None
        assert all(c["args"] == {"query": "signals"} for c in msg.tool_calls)


@pytest.mark.parametrize("other", [
    None, {"format": "block", "capabilities": ["unknown"]},
    {"format": "block", "capabilities": [], "turnId": "forged"},
    {"format": "prose", "capabilities": []},
])
def test_malformed_or_conflicting_search_plans_are_discarded_in_both_orders(other):
    first = {"format": "block", "capabilities": []}
    for plans in [[first, other], [other, first]]:
        calls = [
            {**_SEARCH, "id": str(i), "args": {"query": "signals", "presentation": plan}}
            for i, plan in enumerate(plans)
        ]
        msg = AIMessage(
            [{"type": "text", "text": "Checking."}, {"type": "function_call", "arguments": "private"}],
            tool_calls=calls, additional_kwargs={"tool_calls": [{"args": "private"}]},
        )
        assert take_search_plan(msg) is None
        assert all(c["args"] == {"query": "signals"} for c in msg.tool_calls)
        assert msg.content == [{"type": "text", "text": "Checking."}]
        assert "tool_calls" not in msg.additional_kwargs


def test_unavailable_planner_preserves_the_answer_and_records_no_private_diagnostics(collect, monkeypatch):
    async def broken(messages):
        raise RuntimeError("secret")

    monkeypatch.setattr(runner, "build_planner", lambda: broken)
    run, calls, out = collect
    run(AIMessage("First"), AIMessage("Next"), policy="planned")
    assert len(calls) == 2
    assert "secret" not in out.read_text()
    for reply in json.loads(out.read_text())[0]["replies"]:
        assert reply["plannerError"] == "RuntimeError"
        assert reply["plans"][0]["decision"] == "defer"


def test_failed_search_does_not_leave_a_planner_decision_for_a_nonexistent_answer(collect, monkeypatch):
    async def plan(messages):
        return SimpleNamespace(presentation=Presentation(format="block", capabilities=[]))

    async def failed(call):
        raise RuntimeError("private search failure")

    monkeypatch.setattr(runner, "build_planner", lambda: plan)
    monkeypatch.setattr(chat, "search_documents", SimpleNamespace(ainvoke=failed))
    run, calls, out = collect
    run(AIMessage("", tool_calls=[_SEARCH]), policy="planned")
    reply, = json.loads(out.read_text())[0]["replies"]
    assert len(calls) == 1
    assert reply["error"] == "tool requested"
    assert reply["toolError"] == "RuntimeError"
    assert "private search failure" not in out.read_text()


@pytest.mark.parametrize("name,reason", [
    ("request_approval", "request_approval"), ("research", "research"), ("private_name", "unsupported"),
])
def test_stop_reason_is_bounded_and_does_not_execute_an_unavailable_tool(collect, name, reason):
    run, calls, out = collect
    run(AIMessage("", tool_calls=[{"name": name, "args": {"reason": "private reason"}, "id": "c"}]))
    reply, = json.loads(out.read_text())[0]["replies"]
    assert len(calls) == 1
    assert reply["toolStop"] == reason
    assert "private reason" not in out.read_text()
    assert "private_name" not in out.read_text()
