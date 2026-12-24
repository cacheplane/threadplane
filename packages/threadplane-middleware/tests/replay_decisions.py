"""Run the shared decision cases through ``decide`` and ``adecide`` with a real
``TypeSafeClassifier``.

Not a pytest module: ``scripts/react-parity/verify-middleware-decisions.ts``
runs it against the mock server and compares its output with the JavaScript
runner's. The classifier reads ``TYPESAFE_API_KEY`` and ``TYPESAFE_BASE_URL``
from the environment.

Prints one JSON line per case of ``fixtures/decisions/records.json``::

    {"case", "record", "asyncRecord"}

A failed outcome is data for the caller to judge; this exits non-zero only
when it cannot run at all.

Usage: ``python tests/replay_decisions.py [records.json]``
"""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from langchain_typesafe import TypeSafeClassifier

from threadplane.middleware.langgraph import adecide, decide

# Generous, so a cold call on a loaded machine cannot turn a miss into a timeout.
_TIMEOUT_MS = 30_000
_RECORDS = Path(__file__).resolve().parents[3] / "fixtures" / "decisions" / "records.json"


def _classifier() -> TypeSafeClassifier:
    return TypeSafeClassifier(model="jev-1.16.0")


async def _main(records_path: Path) -> None:
    cases = json.loads(records_path.read_text(encoding="utf-8"))["cases"]
    for case in cases:
        definition = case["definition"]
        record = decide(
            definition, input=case["input"], model=_classifier, timeout_ms=_TIMEOUT_MS
        )["record"]
        async_record = (
            await adecide(
                definition, input=case["input"], model=_classifier, timeout_ms=_TIMEOUT_MS
            )
        )["record"]
        line = {
            "case": case["name"],
            "record": record,
            "asyncRecord": async_record,
        }
        print(json.dumps(line, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    asyncio.run(_main(Path(sys.argv[1]) if len(sys.argv) > 1 else _RECORDS))
