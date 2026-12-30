"""Offline AG-UI checks. Use --serve to run the SDK probe's loopback worker."""

import argparse
import asyncio
import json
import os
from importlib.metadata import version
from unittest import TestCase

if __name__ == "__main__":
    # Do this before importing LangChain. Never activate tracing or inherit
    # provider credentials from the shell.
    for key in tuple(os.environ):
        if key not in {"TP_BROKER", "TP_TOKEN", "PATH"}:
            del os.environ[key]

import httpx

from proof_controls import SLIDER
from worker import Probe, current, fingerprint, serve


class TestBroker:
    """In-process provider observer. The SDK runner exercises the HTTP broker."""

    def __init__(self):
        self.observed = []
        self.entered = asyncio.Event()
        self.release = asyncio.Event()

    async def post(self, path, *, json):
        assert path == "/observed"
        self.observed.append(json)
        if json["thread"] == "paused" and json["digest"]:
            self.paused = current.get()
            self.entered.set()
            await self.release.wait()
        if json["thread"] == "failed" and json["digest"]:
            self.failed = current.get()
            raise RuntimeError("scripted failure")
        return httpx.Response(204)


def user(prompt):
    return {"id": prompt, "role": "user", "content": prompt}


async def exercise(unsafe):
    broker = TestBroker()
    probe = Probe(broker, "test", unsafe=unsafe, in_process=True)
    headers = {"accept": "text/event-stream", "authorization": "Bearer test"}
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=probe),
        base_url="http://127.0.0.1",
        headers=headers,
        trust_env=False,
    ) as client:

        async def run(
            thread,
            run_id,
            prompt,
            mode,
            marker=None,
            prefix=(),
            injected=None,
            forged=False,
        ):
            props = {"gen_ui_mode": mode} if unsafe else {"tp_mode": mode}
            state = {}
            if injected:
                props["threadplane_answer_ui"] = {"version": 99, "value": injected}
                state = {"gen_ui_mode": "answer-ui", "answer_ui_settings": [injected]}
            if marker is not None:
                if unsafe:
                    props["threadplane_answer_ui"] = {"value": marker}
                else:
                    source = {"message": prefix[-1]["id"], "revision": fingerprint(SLIDER)}
                    props["threadplane_answer_ui"] = {
                        "version": 1,
                        "settings": [
                            {
                                **source,
                                "block": 0,
                                "controls": [{"label": "Samples", "value": marker, "saidSince": 0}],
                            }
                        ],
                    }
            response = await client.post(
                "/agent",
                json={
                    "threadId": thread,
                    "runId": run_id,
                    "forwardedProps": props,
                    "messages": [*prefix, user(prompt)],
                    "state": state,
                    "tools": [],
                    "context": [],
                },
            )
            response.raise_for_status()
            events = [
                json.loads(line[6:])
                for line in response.text.splitlines()
                if line.startswith("data: ")
            ]
            assert events[0]["type"] == "RUN_STARTED"
            assert current.get() is None
            if thread == "failed" and marker:
                assert events[-1]["type"] == "RUN_ERROR"
                assert events[-1]["message"] == "scripted failure"
                return
            assert events[-1]["type"] == "RUN_FINISHED"
            snapshot = [e["messages"] for e in events if e["type"] == "MESSAGES_SNAPSHOT"][-1]
            assert [m["id"] for m in snapshot[:-1]] == [m["id"] for m in prefix] + [prompt]
            expected = SLIDER if prompt == "Show slider" else "Plain."
            assert snapshot[-1]["content"] == ("Applied." if marker and not forged else expected)
            streamed = [e for e in events if e["type"] == "TEXT_MESSAGE_CONTENT"]
            assert len(streamed) >= 2
            assert {e["messageId"] for e in streamed} == {snapshot[-1]["id"]}
            assert "".join(e["delta"] for e in streamed) == snapshot[-1]["content"]
            return snapshot

        async def audit(thread, marker):
            response = await client.get(f"/_audit/{thread}", params={"digest": fingerprint(marker)})
            response.raise_for_status()
            result = response.json()
            assert result["checkpoints"] > 0 and result["starts"] > 0 and result["writes"] > 0
            return set(result["leaks"])

        marker = 85713642
        await run("fork", "submit", "original", "answer-ui", marker if unsafe else None)
        await run("fork", "regenerate", "original", "markdown")
        await run("fork", "edit", "replacement", "markdown")
        modes = [item["mode"] for item in broker.observed]
        leaked = await audit("fork", marker)
        if unsafe:
            assert {
                "__start__",
                "checkpoint",
                "blobs",
                "writer",
                "callbacks",
                "trace",
            } <= leaked
            assert modes == ["answer-ui", "markdown", "markdown"]
            return sorted(leaked)
        assert modes == ["answer-ui", "markdown", "markdown"]
        assert not any(o["digest"] for o in broker.observed)
        assert not leaked

        assert (
            await client.get("/_head/valid", headers={"authorization": "wrong"})
        ).status_code == 401
        assert (await client.get("/_head/valid")).json() == {
            "branch": "root",
            "id": None,
            "revision": None,
        }
        history = await run("valid", "seed", "Show slider", "answer-ui")
        head = (await client.get("/_head/valid")).json()
        assert head["branch"] != "root" and head["id"] == history[-1]["id"]
        assert head["revision"] == fingerprint(history[-1]["content"])
        history = await run(
            "valid",
            "append",
            "second",
            "answer-ui",
            81596243,
            history,
        )
        assert broker.observed[-1]["digest"] == fingerprint(81596243)
        next_head = (await client.get("/_head/valid")).json()
        assert next_head["branch"] != head["branch"]
        # Same current checkpoint and IDs, but the client changed earlier content.
        history = await run("forgery", "seed", "Show slider", "answer-ui")
        history[1]["content"] = "forged"
        await run(
            "forgery",
            "attempt",
            "third",
            "answer-ui",
            62935741,
            history,
            forged=True,
        )
        assert broker.observed[-1]["digest"] is None
        assert not await audit("valid", 81596243)
        assert not await audit("forgery", 62935741)

        # Reverse the switch and keep a real checkpoint prefix for both forks.
        history = await run("reverse", "send", "previous", "markdown")
        await run("reverse", "next", "second", "markdown", prefix=history)
        await run("reverse", "regenerate", "second", "answer-ui", prefix=history)
        await run("reverse", "edit", "updated", "answer-ui", prefix=history)
        assert [o["mode"] for o in broker.observed[-4:]] == [
            "markdown",
            "markdown",
            "answer-ui",
            "answer-ui",
        ]
        assert all(o["digest"] is None for o in broker.observed[-4:])

        await run("disabled", "injected", "u", "markdown", injected=79521643)
        assert broker.observed[-1]["digest"] is None and broker.observed[-1]["mode"] == "markdown"
        assert not await audit("disabled", 79521643)

        history = await run("failed", "seed", "Show slider", "answer-ui")
        with TestCase().assertLogs("ag_ui_langgraph", level="ERROR") as logs:
            await run("failed", "error", "u", "answer-ui", 41587293, history)
        probe.evidence.inspect("logs", logs.output)
        assert not broker.failed.active and broker.failed.controls is None
        assert not await audit("failed", 41587293)

        # Keep the first provider suspended while the other request completes.
        first = await run("paused", "seed", "Show slider", "answer-ui")
        second = await run("parallel", "seed", "Show slider", "answer-ui")
        paused = asyncio.create_task(run("paused", "wait", "a", "answer-ui", 73184592, first))
        await asyncio.wait_for(broker.entered.wait(), timeout=5)
        waiting_head = asyncio.create_task(client.get("/_head/paused"))
        await run("parallel", "finish", "b", "answer-ui", 53729618, second)
        assert not waiting_head.done()
        assert broker.paused.active and broker.paused.controls is not None
        assert [o["digest"] for o in broker.observed[-2:]] == [
            fingerprint(73184592),
            fingerprint(53729618),
        ]
        paused.cancel()
        try:
            await paused
        except asyncio.CancelledError:
            pass
        else:
            raise AssertionError("stream survived cancellation")
        finally:
            broker.release.set()
        assert not broker.paused.active and broker.paused.controls is None
        assert (await asyncio.wait_for(waiting_head, timeout=5)).status_code == 200
        assert not await audit("paused", 73184592)
        assert not await audit("parallel", 53729618)
        assert {
            "result",
            "events",
            "history",
            "callbacks",
            "model callbacks",
            "trace",
            "errors",
            "logs",
        } <= probe.evidence.surfaces.keys()


async def self_test():
    unsafe_leaks = await exercise(True)
    await exercise(False)
    packages = [
        "ag-ui-langgraph",
        "ag-ui-protocol",
        "langgraph",
        "langgraph-checkpoint",
    ]
    print(
        json.dumps(
            {
                "versions": {name: version(name) for name in packages},
                "negativeControl": unsafe_leaks,
                "forks": True,
                "verifiedPrefix": True,
                "failedRun": True,
                "interleavedCancellation": True,
                "leaks": [],
            }
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true")
    asyncio.run(serve() if parser.parse_args().serve else self_test())
