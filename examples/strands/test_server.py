"""Exercise a shared calendar and real Strands checkpoints without a provider."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import tempfile
import unittest
from uuid import uuid4

from ag_ui.core import RunAgentInput


class Calendar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.cwd = Path.cwd()
        os.chdir(cls.tmp.name)
        import server

        cls.server = server

    @classmethod
    def tearDownClass(cls):
        os.chdir(cls.cwd)
        cls.tmp.cleanup()

    def test_competing_threads(self):
        def submit(thread):
            return self.server.decide(thread, thread, "Tuesday 10:00", True)

        ids = [str(uuid4()), str(uuid4())]
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(submit, ids))
        self.assertCountEqual([r["status"] for r in results], ["booked", "unavailable"])
        self.assertEqual(submit(ids[0]), results[0])
        with self.assertRaises(ValueError):
            self.server.decide(ids[0], "stale", "Tuesday 10:00", True)
        with self.assertRaises(ValueError):
            self.server.decide("other", "invalid", "Tuesday 10:00", "false")

    def test_restart(self):
        import importlib

        thread = uuid4()

        async def run(reply=None):
            request = RunAgentInput(
                thread_id=str(thread),
                run_id=str(uuid4()),
                state={},
                tools=[],
                context=[],
                forwarded_props={},
                messages=[{"role": "user", "id": "start", "content": "Reserve"}],
                resume=reply,
            )
            return [
                json.loads(event.model_dump_json(by_alias=True))
                async for event in self.server.bridge.run(
                    request, invocation_state=self.server.identify(None, request)
                )
            ]

        paused = asyncio.run(run())
        (interrupt,) = paused[-1]["outcome"]["interrupts"]
        decision = interrupt["metadata"]["reason"]["decisionId"]
        importlib.reload(self.server)
        reply = [
            {
                "interruptId": interrupt["id"],
                "status": "resolved",
                "payload": {"decisionId": decision, "approved": False},
            }
        ]
        resumed = asyncio.run(run(reply))
        self.assertEqual(resumed[-1]["outcome"]["type"], "success")
        (result,) = [event for event in resumed if event["type"] == "TOOL_CALL_RESULT"]
        self.assertEqual(result["toolCallId"], decision)
        self.assertEqual(json.loads(result["content"])["status"], "declined")
        self.assertFalse(
            any(e["type"] == "TOOL_CALL_RESULT" for e in asyncio.run(run(reply)))
        )
