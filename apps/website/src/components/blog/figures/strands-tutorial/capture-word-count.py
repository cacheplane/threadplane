"""Capture `word-count.sse`, the stream Figure 1 steps through.

It runs the post's `server.py` in process with a scripted model in place of
Bedrock: the model calls `word_count` once, then answers with its result. The
request is the post's `curl` request, sent the way the Angular app sends it.

Usage, from a virtual environment with the post's pins installed:

    python capture-word-count.py path/to/folder-with-server.py

It writes `word-count.sse` beside this script. The tool call ID is random, so
a new capture differs in its IDs only; `scenario.spec.ts` replays the file and
checks every step the figure shows.
"""

import json
import sys
from pathlib import Path
from uuid import uuid4

from strands.models.model import Model

SENTENCE = "Angular agents need a clear protocol boundary."


class Scripted(Model):
    """One `word_count` call, then a reply that uses its result."""

    def get_config(self):
        return {"model_id": "local"}

    def update_config(self, **kwargs):
        pass

    def structured_output(self, *args, **kwargs):
        raise NotImplementedError

    async def stream(self, messages, *args, **kwargs):
        yield {"messageStart": {"role": "assistant"}}
        content = messages[-1]["content"][0]
        if "toolResult" in content:
            result = content["toolResult"]["content"][0]["text"]
            delta, stop = {"text": f"That sentence has {result} words."}, "end_turn"
        else:
            start = {"toolUse": {"toolUseId": str(uuid4()), "name": "word_count"}}
            yield {"contentBlockStart": {"contentBlockIndex": 0, "start": start}}
            delta = {"toolUse": {"input": json.dumps({"text": SENTENCE})}}
            stop = "tool_use"
        yield {"contentBlockDelta": {"contentBlockIndex": 0, "delta": delta}}
        yield {"contentBlockStop": {"contentBlockIndex": 0}}
        yield {"messageStop": {"stopReason": stop}}


def main(server_dir: str) -> None:
    # The post's Agent() picks Bedrock by default; hand it the scripted model.
    import strands.agent.agent as strands_agent

    strands_agent.BedrockModel = lambda *args, **kwargs: Scripted()
    sys.path.insert(0, server_dir)
    import server  # the post's server.py
    from fastapi.testclient import TestClient

    client = TestClient(server.app)
    assert client.get("/ping").json()["status"] == "healthy"
    body = {
        "threadId": "local-thread-1",
        "runId": "local-run-1",
        "state": {},
        "messages": [
            {"id": "message-1", "role": "user", "content": f"Count the words in: {SENTENCE}"}
        ],
        "tools": [],
        "context": [],
        "forwardedProps": {},
    }
    response = client.post(
        "/invocations",
        json=body,
        headers={"Accept": "text/event-stream", "Origin": "http://localhost:4200"},
    )
    response.raise_for_status()
    events = [chunk for chunk in response.text.split("\n\n") if chunk.startswith("data: ")]
    out = Path(__file__).with_name("word-count.sse")
    out.write_text("".join(f"{event}\n\n" for event in events))
    print(f"wrote {len(events)} events to {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
