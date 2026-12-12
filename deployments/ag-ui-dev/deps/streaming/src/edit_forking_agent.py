"""Makes an edit replace the turn it edits on a LangGraph-backed AG-UI server.

AG-UI has no edit verb. An edit arrives as a shorter history: the records
before the edited user message, then one user message with the new text and a
new id. The ag-ui-langgraph bridge only time-travels when the last user message
keeps an id the checkpoint already holds, so it treats this request as an
ordinary send and appends it. The thread then holds the old turn and the new
one, and the MESSAGES_SNAPSHOT puts the old turn back on screen.

`EditForkingAgent` recognises that request and forks the thread from the
checkpoint before the first dropped message, which is what the bridge already
does for a regenerate.
"""
from __future__ import annotations

from typing import Any, Optional

from ag_ui.core import RunAgentInput
from ag_ui_langgraph import LangGraphAgent
from ag_ui_langgraph.utils import agui_messages_to_langchain
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig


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
        # A message the checkpoint holds is a regenerate or a same-id edit; the
        # bridge handles both.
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


class EditForkingAgent(LangGraphAgent):
    """LangGraphAgent that forks the thread when a request is an edit.

    Keeps the bridge's ``__init__`` signature so ``clone()`` (called by the
    FastAPI endpoint per request) reconstructs this subclass.
    """

    # The new message's id mapped to the dropped message it replaces. Set for
    # one request; the endpoint clones the agent per request.
    _edit_fork_points: dict[str, str]

    async def prepare_stream(
        self, input: RunAgentInput, agent_state: Any, config: RunnableConfig
    ):
        resuming = bool(input.resume) or bool(
            ((input.forwarded_props or {}).get("command") or {}).get("resume")
            if isinstance((input.forwarded_props or {}).get("command"), dict)
            else False
        )
        waiting = bool(self._collect_interrupts(agent_state.tasks))
        edit = (
            None
            if resuming or waiting or self.active_run is None
            else find_truncated_edit(
                agui_messages_to_langchain(input.messages or []),
                agent_state.values.get("messages", []),
            )
        )
        if edit is None:
            return await super().prepare_stream(input, agent_state, config)

        new_message, dropped_id = edit
        self._edit_fork_points = {new_message.id: dropped_id}
        # The two steps the bridge takes before its own time-travel path.
        config["configurable"]["thread_id"] = input.thread_id
        self.active_run["schema_keys"] = self.get_schema_keys(config)
        return await self.prepare_regenerate_stream(
            input=input, message_checkpoint=new_message, config=config
        )

    async def get_checkpoint_before_message(
        self, message_id: str, thread_id: str, config: Optional[RunnableConfig] = None
    ) -> Any:
        # The new message is in no checkpoint. Its fork point is the checkpoint
        # before the message it replaces.
        fork_points = getattr(self, "_edit_fork_points", {})
        return await super().get_checkpoint_before_message(
            fork_points.get(message_id, message_id), thread_id, config
        )
