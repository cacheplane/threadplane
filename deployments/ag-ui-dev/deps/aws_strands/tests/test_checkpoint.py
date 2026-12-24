"""Exercise the actual SDK checkpoint, with a scripted model and no network."""

import json

import pytest
from ag_ui.core import RunAgentInput
from ag_ui_strands import StrandsAgent, StrandsAgentConfig
from strands import Agent, tool
from strands.models.model import Model
from strands.session.file_session_manager import FileSessionManager
from strands.types.tools import ToolContext


class ScriptedModel(Model):
    def get_config(self):
        return {"model_id": "local"}

    def update_config(self, **kwargs):
        pass

    def structured_output(self, *args, **kwargs):
        raise NotImplementedError

    async def stream(self, messages, *args, **kwargs):
        yield {"messageStart": {"role": "assistant"}}
        if "toolResult" in messages[-1]["content"][0]:
            delta, stop = {"text": "Done"}, "end_turn"
        else:
            yield {
                "contentBlockStart": {
                    "contentBlockIndex": 0,
                    "start": {"toolUse": {"toolUseId": "call-1", "name": "reserve"}},
                }
            }
            delta, stop = {"toolUse": {"input": "{}"}}, "tool_use"
        yield {"contentBlockDelta": {"contentBlockIndex": 0, "delta": delta}}
        yield {"contentBlockStop": {"contentBlockIndex": 0}}
        yield {"messageStop": {"stopReason": stop}}


def bridge(directory, writes):
    @tool(context=True)
    def reserve(tool_context: ToolContext) -> str:
        """Ask before reserving."""
        answer = tool_context.interrupt("reserve", reason={"slot": "Tuesday"})
        if answer["response"]["approved"] is True:
            writes.append("Tuesday")
        return "processed"

    return StrandsAgent(
        Agent(model=ScriptedModel(), tools=[reserve], callback_handler=None),
        name="checkpoint",
        config=StrandsAgentConfig(
            session_manager_provider=lambda request: FileSessionManager(
                session_id=request.thread_id, storage_dir=str(directory)
            )
        ),
    )


async def run(agent, thread, run_id, resume=None):
    request = RunAgentInput(
        thread_id=thread,
        run_id=run_id,
        state={},
        tools=[],
        context=[],
        forwarded_props={},
        messages=[{"role": "user", "id": "u", "content": "Reserve"}],
        resume=resume,
    )
    return [
        json.loads(event.model_dump_json(by_alias=True, exclude_none=True))
        async for event in agent.run(request)
    ]


@pytest.mark.asyncio
async def test_resume_after_restart_and_idempotent_replay(tmp_path):
    writes = []
    paused = await run(bridge(tmp_path, writes), "alice", "first")
    assert paused[-1]["type"] == "RUN_FINISHED", paused
    (interrupt,) = paused[-1]["outcome"]["interrupts"]
    reply = [
        {
            "interruptId": interrupt["id"],
            "status": "resolved",
            "payload": {"approved": True},
        }
    ]
    wrong = await run(bridge(tmp_path, writes), "bob", "wrong", reply)
    assert wrong[-1]["type"] == "RUN_ERROR"
    assert not writes
    resumed = await run(bridge(tmp_path, writes), "alice", "second", reply)
    assert resumed[-1]["type"] == "RUN_FINISHED", resumed
    assert [e["toolCallId"] for e in resumed if e["type"] == "TOOL_CALL_RESULT"] == [
        "call-1"
    ]
    duplicate = await run(bridge(tmp_path, writes), "alice", "third", reply)
    # An identical retry can finish successfully without executing the tool.
    assert [e["type"] for e in duplicate] == ["RUN_STARTED", "RUN_FINISHED"]
    stale = await run(
        bridge(tmp_path, writes),
        "alice",
        "stale",
        [{**reply[0], "payload": {"approved": False}}],
    )
    assert stale[-1]["type"] == "RUN_ERROR", stale
    assert writes == ["Tuesday"]
