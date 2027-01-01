"""The optional local replay is private, bounded and fails closed."""

import json
import os
import sys
import time

import pytest

from threadplane.middleware.answer_ui import create_control_replay
from threadplane.middleware.answer_ui.receiver import revision
from threadplane.middleware.langgraph import create_control_replay as graph_replay

PREVIOUS = {"id": "answer", "content": "Private 📦 example"}
CLAIM = {
    "message": PREVIOUS["id"], "revision": revision(PREVIOUS["content"]), "block": 0,
    "controls": [{"label": "Boxes", "value": 7}],
}
READINGS = {
    "controls": [dict(label="Boxes", kind="number", min=1, max=12, step=1, value=7)],
    "outputs": [{"label": "Mugs", "value": "42"}],
}


def install(tmp_path, script):
    exe = tmp_path / "answer-ui"
    exe.write_text(f"#!{sys.executable} -S\nimport json, sys, time\n" + script, encoding="utf-8")
    exe.chmod(0o700)
    return exe


def test_default_cli_uses_only_stdin_and_can_be_reused(tmp_path, monkeypatch, capfd):
    assert graph_replay is create_control_replay
    monkeypatch.setenv("PATH", str(tmp_path))
    replay = create_control_replay()
    install(tmp_path, f"""
assert sys.argv[1:] == ["replay-controls", "-"]
data = json.load(sys.stdin.buffer)
assert data == {{"previous": {PREVIOUS!r}, "claim": {CLAIM!r}}}
print(data, file=sys.stderr)
print(json.dumps({READINGS!r}))
""")
    for _ in range(2):
        assert replay(PREVIOUS, CLAIM) == READINGS
    assert capfd.readouterr() == ("", "")


@pytest.mark.parametrize("script", [
    'print("null")',
    'print("private diagnostic")',
    'print("[]")',
    'print("{}")',
    'sys.stdout.buffer.write(b"\\xff")',
    f'print(json.dumps({READINGS!r}))\nsys.exit(1)',
    f'print(json.dumps({READINGS!r}).rjust(1600))',
    f'print(json.dumps({dict(READINGS, extra="private")!r}))',
    f'print(json.dumps({READINGS!r}).replace("7", "6"))',
])
def test_failed_or_incompatible_cli_discloses_nothing(tmp_path, script, capfd):
    exe = install(tmp_path, 'print(sys.stdin.read(), file=sys.stderr)\n' + script)
    assert create_control_replay(cli=exe)(PREVIOUS, CLAIM) is None
    assert capfd.readouterr() == ("", "")


def test_missing_cli_or_timeout_returns_no_readings(tmp_path, capfd):
    assert create_control_replay(cli=tmp_path / "missing")(PREVIOUS, CLAIM) is None
    exe = install(tmp_path, "time.sleep(10)")
    started = time.monotonic()
    assert create_control_replay(cli=exe, timeout=0.05)(PREVIOUS, CLAIM) is None
    assert time.monotonic() - started < 3
    assert capfd.readouterr() == ("", "")


@pytest.mark.skipif(os.name != "posix", reason="POSIX process group")
@pytest.mark.parametrize("write_first", [True, False])
def test_deadline_includes_a_child_that_outlives_the_wrapper(tmp_path, capfd, write_first):
    # The launcher exits successfully, leaving the child holding the output pipe.
    # Even a complete reading must be discarded if EOF comes after the deadline.
    emit = f"printf '%s\\n' '{json.dumps(READINGS)}'"
    commands = f"{emit}; sleep 2" if write_first else f"sleep 2; {emit}"
    exe = tmp_path / "answer-ui"
    exe.write_text(f"#!/bin/sh\nread -r request\n({commands}) &\n", encoding="utf-8")
    exe.chmod(0o700)
    started = time.monotonic()
    assert create_control_replay(cli=exe, timeout=0.5)(PREVIOUS, CLAIM) is None
    assert time.monotonic() - started < 1.5
    assert capfd.readouterr() == ("", "")


@pytest.mark.parametrize("timeout", [0, -1, float("nan"), float("inf"), True, "5"])
def test_timeout_requires_a_positive_finite_number(timeout):
    with pytest.raises(ValueError, match="timeout"):
        create_control_replay(timeout=timeout)


def test_invalid_or_oversized_input_never_starts_the_cli(tmp_path):
    marker = tmp_path / "invoked"
    exe = install(tmp_path, f'open({str(marker)!r}, "w").close()')
    replay = create_control_replay(cli=exe)
    huge = dict(PREVIOUS, content="📦" * 32769)
    assert replay(huge, dict(CLAIM, revision=revision(huge["content"]))) is None
    assert replay(PREVIOUS, dict(CLAIM, controls=[{"label": "Boxes", "value": float("nan")}])) is None
    assert replay(PREVIOUS, dict(CLAIM, private="not a setting")) is None
    assert replay(PREVIOUS, dict(CLAIM, controls=[dict(CLAIM["controls"][0], saidSince=1)])) is None
    assert replay(PREVIOUS, dict(CLAIM, controls=[{"label": "Boxes", "value": "a" * 8192}])) is None
    assert replay(PREVIOUS, dict(CLAIM, revision="0" * 64)) is None
    assert replay(dict(PREVIOUS, id="other"), CLAIM) is None
    assert not marker.exists()
