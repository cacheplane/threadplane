"""Verify native leak detection on throwaway threads using synthetic data."""

import hashlib
import json
import os
import re
import sys
from uuid import uuid4

import httpx


def build_negative_graph():
    """A deliberately unsafe graph, isolated from the broker and writer."""
    from langchain_core.messages import AIMessage
    from langgraph.graph import END, START, StateGraph

    from probe_graph import State

    def generate(state: State):
        return {"messages": [AIMessage(content="Plain.")]}

    builder = StateGraph(State)
    builder.add_node("generate", generate)
    builder.add_edge(START, "generate")
    builder.add_edge("generate", END)
    return builder.compile()


def check(client, marker, *, untracked):
    thread = str(uuid4())
    path = f"/threads/{thread}"
    client.post("/threads", json={"thread_id": thread}).raise_for_status()
    message = {"role": "user", "content": "Negative control" if untracked else marker}
    data = {"messages": [message]}
    if untracked:
        # Deliberately put the marker where a one-use opaque ID belongs.
        data["tp_ref"] = marker
    result = client.post(
        path + "/runs/wait", json={"assistant_id": "negative", "input": data}
    ).raise_for_status()
    digest = hashlib.sha256(marker.encode()).hexdigest()
    audit = client.get(f"/_audit/{thread}", params={"digest": digest})
    report = audit.raise_for_status().json()
    expected = {"queue", "trace", "checkpoint", "__start__"}
    if not untracked:
        expected.add("writes")
    report["output"] = marker in result.text
    if not expected.issubset(report["leaks"]) or not report["output"]:
        raise AssertionError("The native audit missed a seeded leak")
    return report


def main(url: str):
    if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", url):
        raise ValueError("Expected the loopback probe address.")
    with httpx.Client(
        base_url=url,
        headers={"Authorization": f"Bearer {os.environ['TP_TOKEN']}"},
        trust_env=False,
        follow_redirects=False,
        timeout=10,
    ) as client:
        reports = {
            "untracked": check(client, "71936942", untracked=True),
            "message": check(client, "81639742", untracked=False),
        }
        thread = str(uuid4())
        ref = str(uuid4())
        client.post("/threads", json={"thread_id": thread}).raise_for_status()
        response = client.post(
            f"/threads/{thread}/runs/stream",
            json={
                "assistant_id": "negative",
                "stream_mode": ["values", "messages", "updates"],
                "input": {
                    "messages": [{"role": "user", "content": "Unfiltered stream"}],
                    "tp_ref": ref,
                },
            },
        ).raise_for_status()
        if ref not in response.text:
            raise AssertionError("Expected the unfiltered reference in the stream")
        reports["unfilteredReferenceInStream"] = True
        print(json.dumps(reports))


if __name__ == "__main__":
    main(sys.argv[1])
