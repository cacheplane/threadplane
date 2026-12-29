"""Exercise the evaluation journal with fake model clients and no network."""

import hashlib
import json
import sqlite3
from contextlib import closing

import pytest
from langchain_core.messages import AIMessage

from scripts import answer_ui_eval as evaluation
from scripts import answer_ui_interaction as interaction
from scripts import answer_ui_recordings as recordings
from src import graph as chat

pytestmark = pytest.mark.smoke

THREAD = dict(id="sample", domain="programming", need="example", turns=["Explain signals."])


@pytest.fixture
def anthropic(monkeypatch):
    calls = []

    class Model:
        schema = None

        def __init__(self, **kwargs):
            calls.append(kwargs)

        def with_structured_output(self, schema, *, include_raw):
            assert include_raw
            self.schema = schema
            return self

        def bind_tools(self, tools):
            return self

        async def ainvoke(self, messages, config=None):
            reply = AIMessage(
                [{"type": "text", "text": "Answer"}],
                response_metadata={"model_name": "claude-resolved", "stop_reason": "end_turn"},
                usage_metadata={"input_tokens": 7, "output_tokens": 2, "total_tokens": 9},
            )
            if self.schema:
                parsed = self.schema(needs_research=False, intent=dict(
                    goals=["compare"], subjects=["data"], interaction="read", constraints=[],
                ))
                return dict(raw=reply, parsed=parsed, parsing_error=None)
            return reply

    monkeypatch.setenv("THREADPLANE_CHAT_PROVIDER", "anthropic")
    monkeypatch.setenv("THREADPLANE_ANTHROPIC_MODEL", "claude-example")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-anthropic-key")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://example.invalid")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **_: pytest.fail("unexpected OpenAI request"))
    monkeypatch.setattr(chat, "ChatAnthropic", Model)
    return calls


def test_provider_settings_cover_preview_budget_and_credentials(anthropic, tmp_path, monkeypatch, capsys):
    source, output = tmp_path / "questions.json", tmp_path / "answers.json"
    source.write_text(json.dumps([THREAD]))
    args = [str(source), str(output), "--policy", "semantic"]
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    monkeypatch.setenv("OPENAI_API_KEY", "test-other-provider")
    evaluation.main(args)
    preview = capsys.readouterr().out
    assert "claude-example" in preview and "6 model calls" in preview and "gpt-" not in preview
    for limit, error in [("5", "--max-calls"), ("6", "ANTHROPIC_API_KEY")]:
        with pytest.raises(SystemExit):
            evaluation.main([*args, "--live", "--max-calls", limit])
        assert error in capsys.readouterr().err
    assert not output.exists() and not anthropic


def test_provider_change_stops_before_reserving_an_attempt(anthropic, tmp_path, monkeypatch, recording_flags):
    source, output = tmp_path / "questions.json", tmp_path / "answers.json"
    source.write_text(json.dumps([THREAD]))
    collect = evaluation._collect

    async def changed(*args):
        monkeypatch.setenv("THREADPLANE_CHAT_PROVIDER", "openai")
        return await collect(*args)

    monkeypatch.setattr(evaluation, "_collect", changed)
    with pytest.raises(SystemExit):
        evaluation.main([str(source), str(output), "--policy", "agent", "--live", "--max-calls", "5",
                         *recording_flags])
    assert not output.exists() and not anthropic
    with closing(sqlite3.connect(tmp_path / "recordings.db")) as db:
        assert db.execute("SELECT count(*) FROM attempts").fetchone() == (0,)


def test_anthropic_records_both_requests_and_replays_only_the_same_endpoint(
    anthropic, tmp_path, recording_flags, monkeypatch,
):
    requests = []
    journal = recordings._journal

    def observe(process, action, **fields):
        if action == "begin":
            requests.append(fields["request"])
        return journal(process, action, **fields)

    monkeypatch.setattr(recordings, "_journal", observe)
    source, output = tmp_path / "questions.json", tmp_path / "answers.json"
    source.write_text(json.dumps([THREAD]))
    args = [str(source), str(output), "--policy", "semantic", "--capture-instructions"]
    evaluation.main([*args, "--live", "--max-calls", "6", *recording_flags])
    original = output.read_bytes()
    row, = json.loads(original)
    assert row["requestedModel"] == "claude-example" and row["requestedEffort"] == "default"
    reply, = row["replies"]
    assert reply["model"] == "claude-resolved" and reply["text"] == "Answer" and reply["tokens"] == 2
    assert reply["plans"][0]["origin"] == "planner"
    assert reply["usage"] == dict(calls=2, inputTokens=14, outputTokens=4, costMicros=26, estimated=False)
    assert [request["kind"] for request in requests] == ["planner", "chat"]
    assert "input_schema" in requests[1]["tools"][0]
    assert "test-anthropic-key" not in json.dumps(requests)
    for request, kwargs in zip(requests, anthropic, strict=True):
        assert kwargs["model"] == "claude-example"
        assert kwargs["max_retries"] == 0 and kwargs["max_tokens"] == 1500
        assert "reasoning" not in kwargs and "reasoning_effort" not in kwargs
        assert request["endpoint"] == hashlib.sha256(b"https://example.invalid").hexdigest()
        assert request["provider"] == "anthropic"

    output.rename(tmp_path / "original.json")
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://unrelated.invalid")
    replay = [*args, "--stage", "local", "--recordings", str(tmp_path / "recordings.db")]
    evaluation.main(replay)
    assert output.read_bytes() == original
    output.rename(tmp_path / "replayed.json")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://different.invalid")
    with pytest.raises(SystemExit):
        evaluation.main(replay)
    assert not output.exists() and len(anthropic) == 2
    digest = row["instructionDigest"]
    monkeypatch.setenv("THREADPLANE_ANTHROPIC_MODEL", "claude-other")
    assert digest != evaluation.instruction_digest("semantic")
    monkeypatch.setenv("THREADPLANE_CHAT_PROVIDER", "openai")
    assert digest != evaluation.instruction_digest("semantic")


def test_frozen_interaction_uses_one_selected_model_and_budget(anthropic, tmp_path, monkeypatch, recording_flags):
    source, output = tmp_path / "questions.json", tmp_path / "results"
    source.write_text(json.dumps([THREAD]))
    monkeypatch.setattr(interaction, "open_questions", lambda: [THREAD])
    interaction.main([str(source), str(output), "--live", "--max-calls", "10", *recording_flags])
    assert len(anthropic) == 6
    assert all(call["model"] == "claude-example" for call in anthropic)
    with closing(sqlite3.connect(tmp_path / "recordings.db")) as db:
        assert db.execute("SELECT count(*), sum(input), sum(output) FROM attempts").fetchone() == (6, 42, 12)
    files = list(output.glob("*.json"))
    assert len(files) == 4
    for file in files:
        row, = json.loads(file.read_bytes())
        assert row["requestedModel"] == "claude-example" and row["requestedEffort"] == "default"
        assert row["replies"][0]["usage"]["calls"] == 1
