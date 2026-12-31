"""Synthetic offline tests. Workers receive a fixture key privately over stdin."""

import asyncio
import json
import os
import secrets
import shutil
import sqlite3
import sys
from contextlib import closing
from dataclasses import replace
from pathlib import Path

import pytest
from langchain_core.messages import HumanMessage

from threadplane.middleware.answer_ui.receiver import (
    SqliteControlStore,
    dequeue_controls,
    queue_controls,
    worker_controls,
)
from test_answer_ui_receiver import BINDING, OPTIONS, PREFIX, agui, native, snapshot


@pytest.fixture
def options(tmp_path):
    return dict(
        path=tmp_path / "store.db",
        worker=BINDING.worker,
        deployment=BINDING.deployment,
        key=secrets.token_bytes(32),
        capacity=1,
    )


@pytest.mark.parametrize("transport", ["native", "agui"])
def test_deferred_delivery_and_scoped_private_provider_copy(options, transport):
    async def run():
        packet = native() if transport == "native" else agui()
        carrier = "input" if transport == "native" else "forwardedProps"
        store = SqliteControlStore(**options)
        async with queue_controls(
            packet, transport=transport, deferred=True, store=store, **OPTIONS
        ) as ref:
            assert ref and packet[carrier]["tp_ref"] == ref
            assert "731" not in repr(packet).replace(ref, "")
            submitted = json.dumps(packet)
        assert "tp_ref" not in packet[carrier]
        worker = SqliteControlStore(**options)
        assert await worker.size() == 1
        received = json.loads(submitted)
        original = [HumanMessage(id="next", content="Use")]
        async with dequeue_controls(
            received, transport=transport, store=worker, **OPTIONS
        ) as controls:
            assert controls and "tp_ref" not in repr(received)
            private = controls.provider_messages(original)
            assert json.loads(private[0].content[-1]["text"]) == {"untrusted_controls": snapshot()}
            assert "731" not in repr(original)
        assert controls.provider_messages(original) is original
        assert await store.size() == 0
        async with dequeue_controls(
            json.loads(submitted), transport=transport, store=worker, **OPTIONS
        ) as replay:
            assert replay is None

    asyncio.run(run())


def test_binding_key_expiry_and_at_rest_confidentiality(options):
    async def run():
        now = [1000]
        store = SqliteControlStore(**options, clock=lambda: now[0])
        assert await store.issue(BINDING, "🎛" * 2049) is None
        payload = json.dumps(snapshot())
        reference = await store.issue(BINDING, payload)
        assert reference
        for secret in (reference.encode(), options["key"], b"Width", b"alice", b"settings"):
            assert secret not in options["path"].read_bytes()
        for field in ("principal", "deployment", "worker", "thread", "branch", "turn"):
            other = replace(BINDING, **{field: "other"})
            assert await store.redeem(other, reference) is None
            await store.revoke(other, reference)
        for change in (
            {"key": secrets.token_bytes(32)},
            {"worker": "other"},
            {"deployment": "other"},
        ):
            other = SqliteControlStore(**{**options, **change}, clock=lambda: now[0])
            assert await other.redeem(BINDING, reference) is None
            await other.revoke(BINDING, reference)
        assert await store.issue(BINDING, payload) is None
        now[0] += 60_000
        assert await store.redeem(BINDING, reference) is None
        assert await store.size() == 0
        assert await store.issue(BINDING, payload)
        now[0] += 60_000
        await store.sweep()
        assert await store.size() == 0

    asyncio.run(run())


def test_concurrent_separate_worker_processes(options):
    async def run():
        store = SqliteControlStore(**options)
        reference = await store.issue(BINDING, json.dumps(snapshot()))
        code = """
import asyncio, json, sys
from threadplane.middleware.answer_ui.receiver import Binding, SqliteControlStore
key, reference = json.loads(sys.stdin.readline())
store = SqliteControlStore(sys.argv[1], key=bytes.fromhex(key), worker="worker", deployment="dev")
binding = Binding("alice", "dev", "worker", "thread", "head", "next")
print("ready", flush=True)
sys.stdin.readline()
data = asyncio.run(store.redeem(binding, reference))
print("used" if data and data["settings"][0]["controls"][0]["value"] == 731 else "absent")
"""
        workers = []
        try:
            for _ in range(2):
                child = await asyncio.create_subprocess_exec(
                    sys.executable,
                    "-c",
                    code,
                    str(options["path"]),
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                workers.append(child)
                child.stdin.write(json.dumps([options["key"].hex(), reference]).encode() + b"\n")
            for child in workers:
                assert await asyncio.wait_for(child.stdout.readline(), 10) == b"ready\n"
            outcomes = await asyncio.wait_for(
                asyncio.gather(*(child.communicate(b"go\n") for child in workers)), 10
            )
            assert sorted(outcomes) == [(b"absent\n", b""), (b"used\n", b"")]
            assert all(child.returncode == 0 for child in workers)
            assert await store.redeem(BINDING, reference) is None
        finally:
            for child in workers:
                if child.returncode is None:
                    child.kill()
                    await child.wait()

    asyncio.run(run())


def test_tampering_dispatch_failures_and_database_outage(options):
    async def run():
        store = SqliteControlStore(**options)
        async with queue_controls(native(), store=store, **OPTIONS) as ref:
            with closing(sqlite3.connect(options["path"])) as db, db:
                db.execute("UPDATE answer_ui_controls_v1 SET expires=expires-1")
            assert await store.redeem(BINDING, ref) is None
            with closing(sqlite3.connect(options["path"])) as db, db:
                db.execute("UPDATE answer_ui_controls_v1 SET expires=expires+1")
        for error in (asyncio.CancelledError, RuntimeError):
            packet = agui()
            with pytest.raises(error):
                async with queue_controls(
                    packet, transport="agui", deferred=True, store=store, **OPTIONS
                ) as ref:
                    assert ref
                    raise error()
            assert "tp_ref" not in repr(packet)
            assert await store.size() == 0
        broken = SqliteControlStore(**{**options, "path": options["path"] / "missing"})
        packet = native()
        async with queue_controls(packet, store=broken, **OPTIONS) as missing:
            assert missing is None and "731" not in repr(packet)
        async with worker_controls(ref, store=broken, **OPTIONS) as controls:
            assert controls is None

    asyncio.run(run())


@pytest.mark.parametrize("transport", ["native", "agui"])
def test_worker_rechecks_the_dequeued_packet(options, transport):
    async def run():
        store = SqliteControlStore(**options)
        packet = native() if transport == "native" else agui()
        async with queue_controls(packet, transport=transport, store=store, **OPTIONS) as ref:
            assert ref
            for patch in (
                {"config": {"tp_ref": ref, "threadplane_answer_ui": snapshot()}},
                {"command": {"resume": True}},
                {"checkpoint": {"checkpoint_id": "sibling"}}
                if transport == "native"
                else {"messages": agui()["messages"][1:]},
            ):
                queued = {**json.loads(json.dumps(packet)), **patch}
                async with dequeue_controls(
                    queued, transport=transport, store=store, **OPTIONS
                ) as controls:
                    assert controls is None
                    assert "tp_ref" not in repr(queued) and "731" not in repr(queued)
            changed = replace(PREFIX, sources=())
            async with dequeue_controls(
                json.loads(json.dumps(packet)),
                transport=transport,
                store=store,
                prefix=changed,
                mode="answer-ui",
                enabled=True,
            ) as controls:
                assert controls is None
            assert await store.size() == 0

    asyncio.run(run())


@pytest.mark.skipif(
    os.environ.get("TP_REQUIRE_SQLITE_INTEROP") != "1"
    and (
        not shutil.which("node")
        or not (Path(__file__).resolve().parents[3] / "node_modules/tsx").exists()
    ),
    reason="Cross-language handoff requires the root npm dependencies",
)
def test_python_to_node_then_node_to_python(options):
    async def run():
        store = SqliteControlStore(**options)
        binding = replace(BINDING, thread="thread-🎛")
        source = PREFIX.sources[0]
        origin = replace(source, binding=replace(source.binding, thread=binding.thread))
        prefix = replace(PREFIX, binding=binding, sources=(origin,))
        setup = {**OPTIONS, "prefix": prefix, "store": store}
        packet = native()
        async with queue_controls(packet, deferred=True, **setup) as reference:
            assert reference
            request = json.dumps(
                {"path": str(options["path"]), "key": options["key"].hex(), "packet": packet}
            ).encode()

        async def worker():
            child = await asyncio.create_subprocess_exec(
                "node",
                "--import",
                "tsx",
                str(Path(__file__).with_name("receiver_worker.mjs")),
                cwd=Path(__file__).resolve().parents[3],
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                output, errors = await asyncio.wait_for(child.communicate(request), 30)
            finally:
                if child.returncode is None:
                    child.kill()
                    await child.wait()
            assert child.returncode == 0, errors.decode()
            for secret in (
                b"threadplane_answer_ui",
                b"untrusted_controls",
                options["key"].hex().encode(),
            ):
                assert secret not in output + errors
            return json.loads(output)

        results = await asyncio.gather(worker(), worker())
        assert results.count(None) == 1
        queued = next(item for item in results if item)
        async with dequeue_controls(queued, transport="agui", **setup) as controls:
            messages = controls.provider_messages([HumanMessage(id="next", content="Use")])
            assert json.loads(messages[0].content[-1]["text"]) == {"untrusted_controls": snapshot()}
        assert await store.size() == 0

    asyncio.run(run())
