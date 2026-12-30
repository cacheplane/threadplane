"""Exercise the graph from verify-providers.ts, including the actual streaming clients."""
import asyncio
import os
import sys
from urllib.parse import urlparse

from langchain_core.messages import AIMessageChunk, HumanMessage, ToolMessage

from src.graph import graph
from src.generative_ui import marked_answer_ui


def local_only(event, args):
    if event == "socket.connect" and args[1][0] not in {"127.0.0.1", "::1"}:
        raise RuntimeError("Provider replay must stay on loopback")


async def replay():
    for key in ("OPENAI_BASE_URL", "ANTHROPIC_BASE_URL"):
        if urlparse(os.environ[key]).hostname not in ("127.0.0.1", "localhost", "::1"):
            raise RuntimeError("Use the local aimock runner")
    sys.addaudithook(local_only)
    initial = HumanMessage("Give me two quick road trip calculators: fuel cost and drive time.")
    state = {"messages": [initial], "gen_ui_mode": "answer-ui"}
    streamed = []
    async for kind, data in graph.astream(state, stream_mode=["messages", "values"]):
        if kind == "messages" and isinstance(data[0], AIMessageChunk):
            streamed.append(data[0].text)
        if kind == "values":
            history = data["messages"]
    answer = history[-1]
    assert marked_answer_ui(answer)
    assert answer.text.count("```answer-ui-v1") == 2
    assert "".join(streamed) == answer.text

    # This endpoint has no control receiver. Only an explicit user message
    # supplies the distance and the same text must appear in history.
    question = "At 450 miles, what is the fuel cost?"
    result = await graph.ainvoke({
        "messages": [*history, HumanMessage(question)],
        "gen_ui_mode": "answer-ui",
    })
    assert result["messages"][-2].text == question
    assert marked_answer_ui(result["messages"][-1])
    assert result["messages"][-1].text == "$60."

    result = await graph.ainvoke({
        "messages": [HumanMessage("cite your sources on angular signals")],
        "gen_ui_mode": "markdown",
    })
    call, tool, reply = result["messages"][-3:]
    assert isinstance(tool, ToolMessage) and tool.name == "search_documents"
    assert tool.tool_call_id == call.tool_calls[0]["id"]
    assert "ng-signals-overview" in reply.text and reply.additional_kwargs["citations"]


if __name__ == "__main__":
    asyncio.run(replay())
