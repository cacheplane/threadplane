"""Frozen-history checks for the interaction observation experiment."""

import json
from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from scripts import answer_ui_interaction as experiment
from scripts.answer_ui_plans import SemanticIntent

pytestmark = pytest.mark.smoke

_FACTS = dict(goals=["compare"], subjects=["data"], interaction="read", constraints=["brief"])
_THREAD = dict(id="sample", domain="programming", need="Hidden", turns=["Find signals.", "Compare again."])


@pytest.fixture
def session(monkeypatch):
    requests, answers, routes = [], [], []

    class Model:
        def __init__(self, **kwargs):
            assert kwargs["model"] == "gpt-6.2-sol"

        def bind_tools(self, *args, **kwargs):
            return self

        async def ainvoke(self, messages, config):
            requests.append(messages)
            return answers.pop(0)

    async def plan(messages):
        routes.append([message.text for message in messages])
        return SimpleNamespace(intent=SemanticIntent(**_FACTS))

    monkeypatch.setattr(experiment.chat, "ChatOpenAI", Model)
    monkeypatch.setattr(experiment, "build_planner", lambda **kwargs: plan)
    monkeypatch.setenv("ANSWER_UI_INTENT", "agent")
    return requests, answers, routes


async def test_search_history_is_shared_and_no_probe_becomes_a_predecessor(session):
    calls, answers, routes = session
    facts = {**_FACTS, "interaction": "step", "subjects": ["code"]}
    search = {"name": "search_documents", "id": "s", "args": {"query": "signals", "intent": facts}}
    answers.extend([AIMessage("", tool_calls=[search]), AIMessage("First anchor")])
    answers.extend(AIMessage(f"Probe {n}") for n in range(4))
    answers.append(AIMessage("Second anchor"))
    answers.extend(AIMessage(f"Probe {n}") for n in range(4))
    results = await experiment.collect([_THREAD])
    assert not answers and len(calls) == 11 and len(routes) == 2
    assert "First anchor" in routes[1] and "Probe" not in str(routes)
    assert isinstance(calls[1][-1], ToolMessage)
    assert calls[1][-2].tool_calls[0]["args"] == {"query": "signals"}
    for anchor in (1, 6):
        for request in calls[anchor + 1:anchor + 5]:
            assert request[1:] == calls[anchor][1:]
            assert "Hidden" not in str(request)
        prompts = [c[0].text for c in calls[anchor + 1:anchor + 5]]
        phrase = "advance through stages" if anchor == 1 else "read without interacting"
        original = calls[anchor][0].text
        assert phrase in original
        assert prompts.count(original) == prompts.count(original.replace(", " + phrase, "")) == 2
        assert prompts[0] == prompts[3] != prompts[1] == prompts[2]
    assert set(results) == {"kept1", "omitted1", "kept2", "omitted2"}
    assert len({run[0]["replies"][0]["contextDigest"] for run in results.values()}) == 1
    for key, run in results.items():
        first, second = run[0]["replies"]
        assert run[0]["diagnostic"] == "interaction-" + key[:-1]
        assert run[0]["repeat"] == int(key[-1])
        assert first["interaction"] == "step" and first["capabilities"] == ["execution"]
        assert second["interaction"] == "read" and second["capabilities"] == ["records"]
        for row, origin in [(first, "tool"), (second, "planner")]:
            assert row["rounds"] == 1
            plan, = row["plans"]
            assert plan["origin"] == origin
            assert plan["capabilities"] == row["capabilities"]
            expected = "unspecified" if key.startswith("omitted") else row["interaction"]
            assert plan["semantic"]["interaction"] == expected
        assert first["contextDigest"] != second["contextDigest"]


async def test_failed_replay_does_not_call_tools_or_replace_the_anchor(session):
    requests, answers, routes = session
    stop = AIMessage("", tool_calls=[{"name": "research", "id": "s", "args": {}}])
    answers.extend([AIMessage("One"), stop, AIMessage("Cut", response_metadata={"finish_reason": "length"}),
                    AIMessage("Two"), AIMessage("Three"), stop])
    runs = await experiment.collect([{**_THREAD, "turns": [*_THREAD["turns"], "More?"]}])
    assert len(requests) == 6 and len(routes) == 2
    assert sorted(t[0]["replies"][0].get("error", "") for t in runs.values()) == [
        "", "", "incomplete reply", "tool requested",
    ]
    for run in runs.values():
        assert [r["error"] for r in run[0]["replies"][1:]] == ["no context", "no context"]


def test_dry_run_only_accepts_an_unchanged_open_export(tmp_path, monkeypatch, capsys):
    source, output = tmp_path / "questions.json", tmp_path / "new"
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    sample = experiment.open_questions()[0]
    source.write_text(json.dumps([sample]))
    experiment.main([str(source), str(output)])
    preview = capsys.readouterr().out
    assert "Dry run" in preview and not output.exists()
    assert f"{10 * len(sample['turns'])} model calls" in preview
    for changed in [{**sample, "turns": ["Different"]}, {**sample, "id": "reference-2"}]:
        source.write_text(json.dumps([changed]))
        with pytest.raises(SystemExit):
            experiment.main([str(source), str(output)])
    assert not output.exists()


def test_replay_budget_includes_planner_anchor_and_both_pairs(tmp_path, monkeypatch, session, capsys, recording_flags):
    calls, answers, routes = session
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    monkeypatch.setattr(experiment, "open_questions", lambda: [_THREAD])
    source, output = tmp_path / "questions.json", tmp_path / "new"
    source.write_text(json.dumps([_THREAD]))
    argv = [str(source), str(output), "--presentation", "--live", *recording_flags]
    for extra in ([], ["--max-calls", "19"]):
        with pytest.raises(SystemExit):
            experiment.main([*argv, *extra])
        assert "--max-calls" in capsys.readouterr().err
        assert not calls and not routes and not output.exists()

    answers.extend(AIMessage(f"Answer {i}") for i in range(10))
    experiment.main([*argv, "--max-calls", "20"])
    assert len(calls) == 10 and len(routes) == 2
    assert len(list(output.glob("*.json"))) == 4


@pytest.mark.parametrize(("subjects", "offered"), [
    (["code", "data"], ["execution", "records"]), (["general"], []),
    (["space"], ["geometry"]), (["data"], ["records"]),
])
async def test_group_replay_only_changes_the_specialist_sections(session, subjects, offered):
    calls, answers, routes = session
    answers.extend(AIMessage(str(i)) for i in range(5))
    runs = await experiment.collect([{**_THREAD, "turns": ["One"]}], {("sample", 1): subjects})
    assert len(routes) == 1 and len(calls) == 5
    assert set(runs) == {"inferred1", "labeled1", "inferred2", "labeled2"}
    original = calls[0][0].text
    assert all(request[1:] == calls[0][1:] for request in calls[1:])
    groups = json.loads(experiment.ANSWER_UI_CATALOG_PATH.read_bytes())["groups"]
    sections = {g["name"]: g.get("agentText", g["text"]) for g in groups}
    revised = original.replace(sections["records"] + "\n\n", "".join(sections[n] + "\n\n" for n in offered))
    assert [calls[i][0].text for i in (1, 4)] == [calls[1][0].text] * 2
    assert sorted(c[0].text for c in calls[1:]) == sorted([original, revised] * 2)
    for key, run in runs.items():
        r, = run[0]["replies"]
        assert r["subjects"] == ["data"] and r["interaction"] == "read"
        assert r["capabilities"] == (offered if key.startswith("labeled") else ["records"])
        assert r["plans"][0]["semantic"]["subjects"] == (subjects if key.startswith("labeled") else ["data"])
        assert calls[int(r["text"])][0].text == (revised if key.startswith("labeled") else original)


async def test_missing_observation_does_not_invent_facts(session, monkeypatch):
    calls, answers, _ = session
    answers.extend(AIMessage(str(i)) for i in range(5))

    async def failed(messages):
        raise ValueError

    monkeypatch.setattr(experiment, "build_planner", lambda **kwargs: failed)
    runs = await experiment.collect([{**_THREAD, "turns": ["One"]}], {("sample", 1): ["code"]})
    for key, run in runs.items():
        r, = run[0]["replies"]
        assert r["subjects"] is None and r["interaction"] is None
        assert r["capabilities"] == (["execution"] if key.startswith("labeled") else [])
    assert all("Inferred user needs" not in c[0].text for c in calls)


async def test_presentation_replaces_only_the_final_directive_even_for_plain_after_search(session):
    calls, answers, routes = session
    catalog = json.loads(experiment.ANSWER_UI_CATALOG_PATH.read_bytes())
    guidance = catalog["agentIntent"]["guidance"]["defer"]
    modes = {mode["name"]: mode["text"] for mode in catalog["modes"]}
    block = "```answer-ui-v1\nfunction Answer(){return <metric value={4} />}\n```"
    search = {"name": "search_documents", "id": "s", "args": {"query": "signals", "intent": _FACTS}}
    answers.extend([AIMessage(block), *(AIMessage(str(i)) for i in range(1, 5))])
    answers.extend([AIMessage("", tool_calls=[search]), AIMessage("Second")])
    answers.extend(AIMessage(str(i)) for i in range(7, 11))
    thread = {**_THREAD, "turns": ["Why does the total change?", "Just the number."]}
    runs = await experiment.collect([thread], presentation=True)
    assert set(runs) == {"free1", "routed1", "free2", "routed2"}
    assert len(routes) == 2 and block in routes[1]
    assert len(calls) == 11 and isinstance(calls[6][-1], ToolMessage)
    for key, run in runs.items():
        assert run[0]["diagnostic"] == "presentation-" + key[:-1]
        for index, r in enumerate(run[0]["replies"]):
            anchor = calls[6 if index else 0]
            first = anchor[0].text
            assert first.endswith(guidance) and "distribution: {" in first
            assert r["previousBlock"] is bool(index)
            assert r["capabilities"] == ["records"] and r["interaction"] == "read"
            if index:
                assert r["ruleMode"] == "plain"
            assert r["plans"][0].get("ruleMode") == (r["ruleMode"] if key.startswith("routed") else None)
            probe = calls[int(r["text"])]
            assert probe[1:] == anchor[1:]
            expected = modes[r["ruleMode"]] if key.startswith("routed") else guidance
            assert probe[0].text == first.removesuffix(guidance) + expected
    for n in (1, 7):
        prompts = [r[0].text for r in calls[n:n+4]]
        assert prompts[0] == prompts[3] != prompts[1] == prompts[2]


async def test_presentation_marks_an_unavailable_context_without_running_replays(session):
    calls, answers, _ = session
    answers.append(AIMessage("", tool_calls=[{"name": "research", "id": "q", "args": {}}]))
    runs = await experiment.collect([_THREAD], presentation=True)
    assert len(calls) == 1
    for run in runs.values():
        for row in run[0]["replies"]:
            assert row["error"] == "no context"
            assert row["ruleMode"] is None and row["previousBlock"] is None


def test_group_labels_are_required_before_collection():
    with pytest.raises(ValueError, match="subject"):
        experiment.subjects_for([_THREAD])


def test_group_labels_are_unique_and_only_use_catalog_keys(tmp_path, monkeypatch):
    monkeypatch.setattr(experiment, "EVAL", tmp_path)
    for name in ["semantic", "interaction"]:
        (tmp_path / f"{name}-labels.json").write_text("[]")
    path = tmp_path / "capability-labels.json"
    rows = [dict(id="sample", turn=i, subjects=["code"], interaction="read") for i in [1, 2]]
    path.write_text(json.dumps(rows))
    assert experiment.subjects_for([_THREAD]) == {("sample", 1): ["code"], ("sample", 2): ["code"]}
    for invalid in [rows + rows, [rows[0], {**rows[1], "subjects": ["unknown"]}],
                    [rows[0], {**rows[1], "subjects": ["data", "data"]}]]:
        path.write_text(json.dumps(invalid))
        with pytest.raises(ValueError, match="subject"):
            experiment.subjects_for([_THREAD])
