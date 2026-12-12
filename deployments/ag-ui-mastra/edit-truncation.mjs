// An edit replaces its turn.
//
// The client's `edit` sends the history kept before the edited message,
// followed by the edited text as a user message with a new id. Mastra memory
// stores a thread's messages itself and only adds what a run sends, so
// without this the dropped turns stay in the thread and the model still
// reads them. Stored messages carry the ids the client sends (a user
// message's own id, an assistant message's streamed id), which is what makes
// the comparison possible.
//
// Working memory is not rewound: a list the dropped turns changed stays as
// they left it.

/**
 * The ids of the stored messages an edit drops, oldest first; empty when the
 * request is not an edit. `stored` is the thread's messages, oldest first.
 *
 * An edit ends in a user message the thread has not stored, and leaves out a
 * user message the thread has. Everything stored from the first user message
 * the request leaves out is dropped. An ordinary send leaves none out.
 */
export function droppedByEdit(incoming, stored) {
  const last = incoming.at(-1);
  if (last?.role !== 'user' || typeof last.id !== 'string') return [];
  if (stored.some((message) => message.id === last.id)) return [];
  const kept = new Set(incoming.map((message) => message.id));
  const from = stored.findIndex(
    (message) => message.role === 'user' && !kept.has(message.id)
  );
  return from === -1 ? [] : stored.slice(from).map((message) => message.id);
}

/**
 * Whether the request is a run the bridge can start. Forgetting is permanent,
 * so a request that would fail anyway must not reach it.
 */
export function isRunnable(input) {
  const text = (value) => typeof value === 'string' && value !== '';
  if (!text(input?.threadId) || !text(input?.runId)) return false;
  if (!Array.isArray(input.messages) || input.messages.length === 0)
    return false;
  if (
    !input.messages.every((message) => text(message?.id) && text(message?.role))
  )
    return false;
  const { content } = input.messages.at(-1);
  return Array.isArray(content) ? content.length > 0 : text(content);
}

/** Deletes from the thread's memory the turns the request's edit dropped. */
export async function forgetEditedTurns(agent, input) {
  if (!isRunnable(input)) return [];
  const { threadId, messages: incoming } = input;
  // A resume continues a suspended run; it never edits.
  if (input.resume !== undefined || input.forwardedProps?.command !== undefined)
    return [];
  const memory = await agent.getMemory?.();
  if (!memory) return [];
  if (!(await memory.getThreadById({ threadId }))) return [];
  const { messages } = await memory.recall({
    threadId,
    resourceId: threadId,
    perPage: false,
  });
  const dropped = droppedByEdit(incoming, messages);
  if (dropped.length > 0) await memory.deleteMessages(dropped);
  return dropped;
}
