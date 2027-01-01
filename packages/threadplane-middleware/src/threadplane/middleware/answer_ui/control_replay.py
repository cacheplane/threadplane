"""Optional local renderer for claims from a verified Answer UI receiver."""

import json
import math
import os
import signal
import subprocess
import threading
import time
from collections.abc import Callable
from pathlib import Path

from .receiver.validation import MAX_BYTES, _text, revision

Replay = Callable[[dict, dict], dict | None]
_MAX_MESSAGE_UNITS = 65536  # UTF-16 units, matching answerUiLimits().messageUnits
_MAX_READINGS = 1536  # UTF-8 bytes, matching createControlReplay()


def _valid_field(field: dict) -> bool:
    keys = {"kind", "label", "value"}
    kind, value = field["kind"], field["value"]
    if not _text(field["label"], 48):
        return False
    if kind == "number":
        return (
            set(field) == keys | {"min", "max", "step"}
            and all(type(x) in (int, float) and math.isfinite(x)
                    for x in (field["min"], field["max"], field["step"], value))
            and field["min"] < field["max"] and field["min"] <= value <= field["max"]
            and field["step"] > 0
        )
    if kind == "choice":
        options = field["options"]
        return (
            set(field) == keys | {"options"} and type(options) is list
            and 1 <= len(options) <= 8 and all(_text(item, 48) for item in options)
            and value in options
        )
    return kind == "toggle" and set(field) == keys and type(value) is bool


def _matches(evidence: dict, claim: dict, rendered: dict | None = None) -> bool:
    """Replay owns renderer validity. Check its bounded result against the receiver."""
    fields, outputs = evidence["controls"], evidence["outputs"]
    if (
        set(evidence) - {"controls", "outputs", "otherInteractions"}
        or type(fields) is not list or not 1 <= len(fields) <= 4
        or type(outputs) is not list or len(outputs) > 6
        or ("otherInteractions" in evidence and (evidence["otherInteractions"] is not True or outputs))
        or not all(type(f) is dict and _valid_field(f) for f in fields)
        or not all(type(o) is dict and set(o) == {"label", "value"}
                   and _text(o["label"], 48) and _text(o["value"], 48) for o in outputs)
    ):
        return False
    if rendered is not None:
        kinds = {field["kind"] for field in fields}
        reported = set(rendered["controls"])
        extra = {"action", "drag", "scrub"} if evidence.get("otherInteractions") else set()
        if not kinds <= reported <= kinds | extra:
            return False
    values = {field["label"]: field["value"] for field in fields}
    edits = claim["controls"]
    if len(values) != len(fields) or (edits and len(edits) != len(fields)):
        return False
    for item in edits:
        expected, actual = item["value"], values.pop(item["label"])
        # JSON numbers can be either int or float. A Python bool must never equal 0 or 1.
        if expected != actual or isinstance(expected, bool) != isinstance(actual, bool):
            return False
    return True


def _request(previous: dict, claim: dict) -> bytes | None:
    content = previous["content"]
    if (
        set(previous) != {"id", "content"} or not _text(previous["id"], 256)
        or type(content) is not str or len(content) > _MAX_MESSAGE_UNITS
        or len(content.encode("utf-16-le")) > 2 * _MAX_MESSAGE_UNITS
        or set(claim) != {"message", "revision", "block", "controls"}
        or claim["message"] != previous["id"] or claim["revision"] != revision(content)
        or type(claim["block"]) is not int or claim["block"] != 0
        or type(claim["controls"]) is not list or len(claim["controls"]) > 4
    ):
        return None
    for edit in claim["controls"]:
        if (
            type(edit) is not dict or set(edit) - {"label", "value", "saidSince"}
            or not _text(edit["label"], 48)
            or type(edit.get("saidSince", 0)) is not int or edit.get("saidSince", 0) != 0
            or (type(edit["value"]) not in (int, float, bool) and not _text(edit["value"], 48))
        ):
            return None
    settings = json.dumps(claim, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(settings) > MAX_BYTES:
        return None
    message = json.dumps(previous, ensure_ascii=False, separators=(",", ":")).encode()
    return b'{"previous":' + message + b',"claim":' + settings + b'}'


def _invoke(cli: str | Path, request: bytes, timeout: float) -> bytes | None:
    # Bound both pipes. A hung child may block even the initial stdin write.
    isolated = os.name == "posix"
    deadline = time.monotonic() + timeout
    with subprocess.Popen(
        [cli, "replay-controls", "-"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, start_new_session=isolated,
    ) as process:
        def stop() -> None:
            # A launcher can exit before a child closes its inherited pipes.
            try:
                if isolated:
                    os.killpg(process.pid, signal.SIGKILL)
                else:
                    process.kill()
            except ProcessLookupError:
                pass

        timer = threading.Timer(deadline - time.monotonic(), stop)
        try:
            timer.start()
            with process.stdin as stream:
                stream.write(request)
            # The CLI writes one line of JSON followed by a newline.
            data = process.stdout.read(_MAX_READINGS + 2)
            if (len(data.removesuffix(b"\n")) <= _MAX_READINGS
                    and process.wait() == 0 and time.monotonic() < deadline):
                return data
        finally:
            timer.cancel()
            if process.returncode is None:
                stop()
    return None


def create_control_replay(*, cli: str | Path = "answer-ui", timeout: float = 5.0) -> Replay:
    """Create a synchronous replay for create_control_agent using a trusted local CLI.

    The receiver must verify consent, thread and lineage before replay. Pass
    a server-configured executable and timeout in seconds. The adapter starts
    a fresh process per replay and returns None on failure without logging.
    """
    if type(timeout) not in (int, float) or not 0 < timeout <= threading.TIMEOUT_MAX:
        raise ValueError("Expected a positive finite replay timeout in seconds")

    def replay(previous: dict, claim: dict) -> dict | None:
        try:
            request = _request(previous, claim)
            if request is None:
                return None
            data = _invoke(cli, request, timeout)
            if data:
                readings = json.loads(data.decode("utf-8"))
                if type(readings) is dict and _matches(readings, claim):
                    return readings
        except (OSError, ValueError, TypeError, KeyError, OverflowError, RuntimeError):
            # Never surface private input, renderer output, or subprocess details.
            pass
        return None

    return replay
