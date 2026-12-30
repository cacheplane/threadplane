"""Makes an edit, a regenerate and a stop work on a LangGraph-backed AG-UI server.

AG-UI has no edit or regenerate verb. Both arrive as a shorter history:

- An edit is the records before the edited user message, then one user message
  with the new text and a new id.
- A regenerate is the records up to the prompt of the answer to replace, under
  the ids the thread already has.

The ag-ui-langgraph bridge forks neither. It only time-travels when the last
user message keeps an id the checkpoint holds and some other record is new to
the checkpoint. An edit fails the first half, so it is appended as an ordinary
send. A regenerate fails the second half, so it is read as a continuation and
the graph runs again on top of the answer it was meant to replace. The thread
then holds the old turn and the new one, and the MESSAGES_SNAPSHOT puts the old
one back on screen.

`EditForkingAgent` recognises both requests and forks the thread: an edit from
the checkpoint before the first dropped message, a regenerate from the
checkpoint before its prompt.

The fork checkpoint can hold less than the request carries before the prompt.
An answer the user stopped mid-stream never reached a checkpoint: the client
alone holds its partial text and sends it as history with the next prompt, so
the server first stores it in the same step as that prompt. The checkpoint
before the prompt lacks it. The forked run is therefore given every record the
request carries before the prompt that the fork checkpoint lacks, then the
prompt, and not the prompt alone.

It also repairs two things the bridge does to a stopped answer:

- Stop closes the stream and does not cancel the model call. The finished
  answer then waits in the thread as a result that no checkpoint has, and the
  next input discards it. The bridge counts it as stored and leaves out the
  client's copy, so the answer would vanish from the thread and the page.
- The bridge streams reasoning under an id of its own when the provider sent
  none, as with the second part of an OpenAI summary. The client sends that
  record back as history, and OpenAI refuses a reasoning item whose id it did
  not send. The thread would keep it, so every later message would fail.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from ag_ui.core import RunAgentInput
from ag_ui_langgraph import LangGraphAgent
from ag_ui_langgraph.utils import agui_messages_to_langchain
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.runnables.config import merge_configs

# The two forms of id the bridge gives a reasoning record that came without one:
# a UUID while it streams, and `<message id>-reasoning-<n>` in a snapshot.
_MADE_UP_ID = re.compile(
    r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|.+-reasoning-\d+"
)

# Match the receiver's reserved wire names without depending on a newer
# middleware wheel. This demo has no private control channel.
_CONTROL_FIELDS = frozenset({
    "threadplane_answer_ui", "threadplaneAnswerUi", "threadplane_answer_ui_ref",
    "threadplaneAnswerUiRef", "tp_ref", "tpRef", "tp_mode", "tpMode",
    "untrusted_controls", "untrustedControls", "answer_ui_settings", "answerUiSettings",
    "answer_ui_rendered", "answerUiRendered",
})


def _without_controls(data: Any) -> Any:
    """Copy public JSON fields before the bridge handles state or forwarded props."""
    if isinstance(data, dict):
        return {k: _without_controls(v) for k, v in data.items() if k not in _CONTROL_FIELDS}
    if isinstance(data, list):
        return [_without_controls(item) for item in data]
    return data


def drop_made_up_reasoning(messages: list[Any]) -> list[Any]:
    """Return AG-UI `messages` without the reasoning records whose id the bridge
    made up. They name an item no provider knows. A record under any other id is
    kept, because the provider may need it beside its answer.
    """
    return [
        m
        for m in messages
        if m.role != "reasoning" or not _MADE_UP_ID.fullmatch(m.id)
    ]


def find_truncated_edit(
    incoming: list[BaseMessage], checkpoint: list[BaseMessage]
) -> Optional[tuple[HumanMessage, str]]:
    """Return `(new_message, dropped_id)` when `incoming` is an edit, else None.

    An edit is a history that keeps a leading part of the checkpoint, drops at
    least one user turn after it, and ends with a user message the checkpoint
    has never seen. `dropped_id` is the id of the first dropped user message:
    the thread forks from the checkpoint before it.
    """
    history = [m for m in incoming if not isinstance(m, SystemMessage)]
    if not history or not isinstance(history[-1], HumanMessage):
        return None
    new_message = history[-1]
    position = {
        m.id: index for index, m in enumerate(checkpoint) if getattr(m, "id", None)
    }
    if not new_message.id or new_message.id in position:
        # A message the checkpoint holds is a regenerate (`find_regenerate`) or
        # a same-id edit, which the bridge forks itself.
        return None

    # Tool results are left out of the comparison, as the bridge leaves them
    # out: a client may send them under ids the checkpoint does not hold.
    kept = [m for m in history[:-1] if not isinstance(m, ToolMessage)]
    if any(m.id not in position for m in kept):
        return None
    last_kept = max((position[m.id] for m in kept), default=-1)

    dropped = checkpoint[last_kept + 1 :]
    while dropped and isinstance(dropped[0], ToolMessage):
        dropped = dropped[1:]
    if not dropped:
        return None  # nothing after the kept part: an ordinary send
    first = dropped[0]
    if not isinstance(first, HumanMessage) or not getattr(first, "id", None):
        return None
    return new_message, first.id


def find_regenerate(
    incoming: list[BaseMessage], checkpoint: list[BaseMessage]
) -> Optional[HumanMessage]:
    """Return the prompt whose answer `incoming` regenerates, else None.

    A regenerate is a history that is a leading part of the checkpoint, ends
    with a user message the checkpoint holds, and leaves out what the
    checkpoint holds after that message. The thread forks from the checkpoint
    before the prompt, which is then sent again.
    """
    history = [m for m in incoming if not isinstance(m, SystemMessage)]
    if not history or not isinstance(history[-1], HumanMessage):
        return None
    prompt = history[-1]
    position = {
        m.id: index for index, m in enumerate(checkpoint) if getattr(m, "id", None)
    }
    if not prompt.id or prompt.id not in position:
        return None
    at = position[prompt.id]

    # Tool results are left out of the comparison, as in `find_truncated_edit`.
    kept = [m for m in history[:-1] if not isinstance(m, ToolMessage)]
    if any(m.id not in position or position[m.id] > at for m in kept):
        return None
    if at + 1 >= len(checkpoint):
        return None  # no answer yet: a retry, which the bridge runs as it is
    return prompt


def find_history_the_fork_lacks(
    incoming: list[BaseMessage], prompt: BaseMessage, fork: list[BaseMessage]
) -> list[BaseMessage]:
    """Return the records `incoming` carries before `prompt` that `fork`, the
    messages of the fork checkpoint, does not hold. Order and ids are kept.

    A tool result counts as held when the fork checkpoint holds a result for
    the same tool call: a client may send it under an id of its own.
    """
    held = {m.id for m in fork if getattr(m, "id", None)}
    answered = {m.tool_call_id for m in fork if isinstance(m, ToolMessage)}
    lacking: list[BaseMessage] = []
    for message in incoming:
        if message is prompt:
            break
        if isinstance(message, SystemMessage):
            continue
        if message.id and message.id in held:
            continue
        if isinstance(message, ToolMessage) and message.tool_call_id in answered:
            continue
        lacking.append(message)
    return lacking


class EditForkingAgent(LangGraphAgent):
    """LangGraphAgent that forks the thread when a request is an edit or a
    regenerate, and keeps a stopped answer usable.

    Keeps the bridge's ``__init__`` signature so ``clone()`` (called by the
    FastAPI endpoint per request) reconstructs this subclass.
    """

    # The host chooses its allowed modes and the first is its fallback. An
    # endpoint that cannot receive controls must still discard the envelope.
    allowed_ui_modes = ("markdown", "answer-ui")

    # The new message's id mapped to the dropped message it replaces. Set for
    # one request; the endpoint clones the agent per request.
    _edit_fork_points: dict[str, str]
    # The prompt of the fork under way and the history its request carries.
    _fork_request: tuple[BaseMessage, list[BaseMessage]]

    def run(self, input: RunAgentInput):
        # Sanitize before the bridge normalizes forwarded properties or
        # reads the checkpoint. Return its iterator so aclose still reaches it.
        state = _without_controls(input.state or {})
        props = _without_controls(input.forwarded_props or {})
        # Freeze the current preference before any checkpoint lookup. A
        # forwarded command may override the previous run's state document.
        if "gen_ui_mode" in self.graph.channels:
            mode = props.pop("gen_ui_mode", props.pop("genUiMode", state.get("gen_ui_mode")))
            state["gen_ui_mode"] = (
                mode if mode in self.allowed_ui_modes else self.allowed_ui_modes[0]
            )
        return super().run(input.model_copy(update={"state": state, "forwarded_props": props}))

    async def prepare_stream(
        self, input: RunAgentInput, agent_state: Any, config: RunnableConfig
    ):
        input = input.model_copy(
            update={"messages": drop_made_up_reasoning(input.messages or [])}
        )
        resuming = bool(input.resume) or bool(
            ((input.forwarded_props or {}).get("command") or {}).get("resume")
            if isinstance((input.forwarded_props or {}).get("command"), dict)
            else False
        )
        waiting = bool(self._collect_interrupts(agent_state.tasks))
        if resuming or waiting or self.active_run is None:
            return await super().prepare_stream(input, agent_state, config)

        if self.active_run.get("mode") != "continue":
            agent_state = await self._as_stored(agent_state, config)
        incoming = agui_messages_to_langchain(input.messages or [])
        checkpoint = agent_state.values.get("messages", [])
        edit = find_truncated_edit(incoming, checkpoint)
        if edit is not None:
            new_message, dropped_id = edit
            self._edit_fork_points = {new_message.id: dropped_id}
        else:
            # A regenerate forks before its own prompt, so it needs no mapping.
            new_message = find_regenerate(incoming, checkpoint)
        if new_message is None:
            return await super().prepare_stream(input, agent_state, config)

        self._fork_request = (new_message, incoming)
        # The two steps the bridge takes before its own time-travel path.
        config["configurable"]["thread_id"] = input.thread_id
        self.active_run["schema_keys"] = self.get_schema_keys(config)
        return await self.prepare_regenerate_stream(
            input=input, message_checkpoint=new_message, config=config
        )

    async def _as_stored(self, agent_state: Any, config: RunnableConfig) -> Any:
        # `aget_state` shows the results of an unfinished step as if they were
        # stored. A new input discards them, so read the checkpoint by its id,
        # which leaves them out. A resume or a continue does use them.
        if not any(task.result for task in agent_state.tasks or ()):
            return agent_state
        return await self.graph.aget_state(merge_configs(config, agent_state.config))

    def langgraph_default_merge_state(
        self, state: Any, messages: list[BaseMessage], input: RunAgentInput
    ) -> Any:
        # The bridge builds a fork's input from the fork checkpoint (`state`)
        # and the prompt alone. Put what the request carries before the prompt
        # and that checkpoint lacks in front of the prompt.
        prompt, incoming = getattr(self, "_fork_request", (None, []))
        if prompt is not None and len(messages) == 1 and messages[0] is prompt:
            lacking = find_history_the_fork_lacks(
                incoming, prompt, list(state.get("messages", []))
            )
            messages = [*lacking, prompt]
        merged = super().langgraph_default_merge_state(state, messages, input)
        # On a fork, the bridge passes the old checkpoint as `state` and
        # omits forwarded props. Restore just the authorized preference.
        if "gen_ui_mode" in self.graph.channels:
            merged["gen_ui_mode"] = input.state["gen_ui_mode"]
        return merged

    async def get_checkpoint_before_message(
        self, message_id: str, thread_id: str, config: Optional[RunnableConfig] = None
    ) -> Any:
        # The new message is in no checkpoint. Its fork point is the checkpoint
        # before the message it replaces.
        fork_points = getattr(self, "_edit_fork_points", {})
        return await super().get_checkpoint_before_message(
            fork_points.get(message_id, message_id), thread_id, config
        )
