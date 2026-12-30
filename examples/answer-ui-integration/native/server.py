"""Run the installed LangGraph ASGI app with a fresh, in-memory local core."""

import asyncio
import hashlib
import hmac
import json
import os
import re
import socket
import sys
from collections import defaultdict
from contextlib import redirect_stdout


def candidates(data) -> set[str]:
    """Retain only fingerprints of possible eight-digit test markers."""
    return {
        hashlib.sha256(match.encode()).hexdigest()
        for match in re.findall(r"(?=([0-9]{8}))", repr(data))
    }


async def serve(listener, output):
    global graph, negative_graph
    broker = os.environ["TP_BROKER"]
    token = os.environ["TP_TOKEN"]
    if not token:
        raise ValueError("Expected a private worker token.")
    url = f"http://127.0.0.1:{listener.getsockname()[1]}"
    # These are the local 'langgraph dev' in-memory settings. No dotenv,
    # user credentials, provider configuration or remote tracing.
    graphs = {"chat": "__main__:graph", "negative": "__main__:negative_graph"}
    os.environ.clear()
    os.environ.update(
        MIGRATIONS_PATH="__inmem",
        DATABASE_URI=":memory:",
        REDIS_URI="fake",
        LANGSERVE_GRAPHS=json.dumps(graphs),
        LANGGRAPH_RUNTIME_EDITION="inmem",
        LANGSMITH_LANGGRAPH_API_VARIANT="local_dev",
        LANGGRAPH_API_URL=url,
        LANGGRAPH_DISABLE_FILE_PERSISTENCE="true",
        LANGSMITH_TRACING="false",
        N_JOBS_PER_WORKER="2",
        LOG_LEVEL="WARNING",
    )

    import uvicorn
    from langchain_core.tracers.base import BaseTracer
    from langgraph_api import _checkpointer, worker
    from langgraph_api.server import app
    from starlette.requests import Request
    from starlette.responses import JSONResponse

    from negative import build_negative_graph
    from probe_graph import build_graph, worker_parent

    queued = defaultdict(list)
    traces = defaultdict(list)

    class LocalTraceSink(BaseTracer):
        """LangChain callback sink with no external exporter."""

        run_inline = True
        raise_error = True

        def _persist_run(self, run):
            thread = str(run.metadata["thread_id"])
            traces[thread].append(candidates(run.dict()))

    graph = build_graph(broker, token).with_config(callbacks=[LocalTraceSink()])
    negative_graph = build_negative_graph().with_config(callbacks=[LocalTraceSink()])
    original_worker = worker.worker

    # Observe the actual deserialized run before LangGraph consumes it.
    # This hook and the raw saver API are specific to the pinned test host.
    async def observe_worker(run, *args, **kwargs):
        queued[str(run["thread_id"])].append(candidates(run))
        # A node's own checkpoint evolves as the graph runs. Capture the
        # effective parent requested at admission before the first graph step.
        configurable = run["kwargs"]["config"]["configurable"]
        branch = configurable.get("checkpoint_id")
        parent = None
        if branch:
            saver = await _checkpointer.get_checkpointer()
            row = await saver.aget_tuple(
                {
                    "configurable": {
                        "thread_id": str(run["thread_id"]),
                        "checkpoint_id": str(branch),
                        "checkpoint_ns": "",
                    }
                }
            )
            if row and str(row.checkpoint["id"]) == str(branch):
                parent = (str(branch), row.checkpoint["channel_values"].get("messages", []))
        token = worker_parent.set(parent)
        try:
            return await original_worker(run, *args, **kwargs)
        finally:
            worker_parent.reset(token)

    worker.worker = observe_worker

    async def audit(request):
        thread = request.url.path.removeprefix("/_audit/")
        digest = request.query_params.get("digest", "")
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            return JSONResponse({"error": "invalid digest"}, status_code=400)
        leaks = set()
        if any(digest in entry for entry in queued[thread]):
            leaks.add("queue")
        if any(digest in entry for entry in traces[thread]):
            leaks.add("trace")
        saver = await _checkpointer.get_checkpointer()
        config = {"configurable": {"thread_id": thread, "checkpoint_ns": ""}}
        checkpoints = starts = writes = 0
        async for entry in saver.alist(config):
            checkpoints += 1
            inputs = entry.checkpoint["channel_values"]
            starts += "__start__" in inputs
            writes += len(entry.pending_writes or [])
            if digest in candidates(entry):
                leaks.add("checkpoint")
            if digest in candidates(inputs.get("__start__")):
                leaks.add("__start__")
            if digest in candidates(entry.pending_writes):
                leaks.add("writes")
        return JSONResponse(
            {
                "checkpoints": checkpoints,
                "starts": starts,
                "writes": writes,
                "queued": len(queued[thread]),
                "traces": len(traces[thread]),
                "leaks": sorted(leaks),
            }
        )

    async def private_app(scope, receive, send):
        if scope["type"] != "http":
            return await app(scope, receive, send)
        request = Request(scope)
        if not hmac.compare_digest(request.headers.get("authorization", ""), f"Bearer {token}"):
            return await JSONResponse({}, status_code=401)(scope, receive, send)
        if scope["path"].startswith("/_audit/"):
            response = await audit(request)
            return await response(scope, receive, send)
        # The probe credential must never become LangGraph request metadata.
        headers = [pair for pair in scope["headers"] if pair[0] != b"authorization"]
        await app({**scope, "headers": headers}, receive, send)

    class ProbeServer(uvicorn.Server):
        async def startup(self, sockets=None):
            await super().startup(sockets)
            if self.started:
                print(json.dumps({"url": url}), file=output, flush=True)

    config = uvicorn.Config(private_app, log_level="warning", access_log=False, ws="none")
    server = ProbeServer(config)
    await server.serve(sockets=[listener])


if __name__ == "__main__":
    output = sys.stdout
    with redirect_stdout(sys.stderr), socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        asyncio.run(serve(listener, output))
