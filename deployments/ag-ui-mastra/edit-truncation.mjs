// An edit or a regenerate replaces its turn.
//
// The client's `edit` sends the history kept before the edited message,
// followed by the edited text as a user message with a new id. Its
// `regenerate` sends the history up to the user message whose answer is
// regenerated, under that message's own id. Mastra memory stores a thread's
// messages itself and only adds what a run sends, so without this the dropped
// turns (or the old answer) stay in the thread and the model still reads
// them. Stored messages carry the ids the client sends (a user message's own
// id, an assistant message's streamed id), which is what makes the comparison
// possible.
//
// Working memory is rewound too. Mastra keeps one current value and no
// history, so the service records the value before every turn, keyed by the id
// of the user message that starts the turn. An edit puts back the value
// recorded for the first turn it drops, a regenerate the value recorded for
// the turn it runs again. The records live in the metadata of the Mastra
// resource row, next to the working memory itself: the row can be written
// before the thread exists (the first turn), Mastra's own working memory
// writes leave its metadata alone, and it survives a restart. Records of turns
// the thread no longer holds are discarded, so there is one small value per
// live turn. A turn with no record (stored before this existed) leaves working
// memory as it is.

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
 * The ids of the stored messages a regenerate drops, oldest first; empty when
 * the request is not one. `stored` is the thread's messages, oldest first.
 *
 * A regenerate ends in a user message the thread has stored, and the thread
 * holds messages after it: the answer being replaced and every later turn.
 * A retry of a turn that stored no answer has nothing after it.
 */
export function droppedByRegenerate(incoming, stored) {
  const last = incoming.at(-1);
  if (last?.role !== 'user' || typeof last.id !== 'string') return [];
  const at = stored.findIndex(
    (message) => message.role === 'user' && message.id === last.id
  );
  return at === -1 ? [] : stored.slice(at + 1).map((message) => message.id);
}

/**
 * What the request replaces in the thread: the stored ids it drops, oldest
 * first, and `from`, the id of the user message that starts the first turn
 * replaced (the first dropped message of an edit, the request's own last
 * message of a regenerate). `from` is undefined when nothing is dropped.
 */
export function replacedTurns(incoming, stored) {
  const edited = droppedByEdit(incoming, stored);
  if (edited.length > 0) return { dropped: edited, from: edited[0] };
  const regenerated = droppedByRegenerate(incoming, stored);
  if (regenerated.length > 0)
    return { dropped: regenerated, from: incoming.at(-1).id };
  return { dropped: [], from: undefined };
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

/** The resource metadata key holding a thread's per-turn records. */
export const snapshotKey = (threadId) => `workingMemoryBeforeTurn:${threadId}`;

/**
 * The working memory to restore for an edit that dropped `dropped` (ids,
 * oldest first): `{ value }` with the string recorded before the first
 * dropped turn (`null` when there was none), or `undefined` when nothing was
 * dropped or that turn has no record.
 */
export function rewindTarget(snapshots, dropped) {
  const first = dropped[0];
  if (first === undefined || !Object.hasOwn(snapshots ?? {}, first))
    return undefined;
  return { value: snapshots[first] ?? null };
}

/**
 * The records to store for a turn starting at user message `id` with working
 * memory `value`: those of the user messages the thread still holds (`kept`),
 * plus this turn's. A turn already recorded keeps its first record, so a
 * retry of a failed run does not record what the failed run wrote.
 */
export function nextSnapshots(snapshots, kept, id, value) {
  const next = {};
  for (const keptId of kept)
    if (Object.hasOwn(snapshots ?? {}, keptId)) next[keptId] = snapshots[keptId];
  if (!Object.hasOwn(next, id)) next[id] = value ?? null;
  return next;
}

/**
 * Working memory as the shared state object the bridge sends the client: the
 * parsed JSON object, or `{}` for anything else.
 */
export function stateFrom(workingMemory) {
  if (typeof workingMemory !== 'string') return {};
  try {
    const parsed = JSON.parse(workingMemory);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

/**
 * Prepares memory for the request's run: an edit or a regenerate forgets the
 * messages it dropped and gets working memory back as it was before the first
 * turn replaced, and every new turn records the working memory it starts from.
 *
 * Returns the dropped message ids and, when working memory was rewound, the
 * restored `state`. The caller must run with that state in place of the
 * client's: the bridge writes the request's `state` into working memory
 * before the run, and the client still holds what the dropped turns wrote.
 */
export async function beginTurn(agent, input) {
  const none = { dropped: [], state: undefined };
  if (!isRunnable(input)) return none;
  const { threadId, messages: incoming } = input;
  // A resume continues a suspended run; it never replaces or starts a turn.
  if (input.resume !== undefined || input.forwardedProps?.command !== undefined)
    return none;
  const memory = await agent.getMemory?.();
  if (!memory) return none;
  const resourceId = threadId;

  let stored = [];
  if (await memory.getThreadById({ threadId })) {
    ({ messages: stored } = await memory.recall({
      threadId,
      resourceId,
      perPage: false,
    }));
  }
  const { dropped, from } = replacedTurns(incoming, stored);
  if (dropped.length > 0) await memory.deleteMessages(dropped);

  const last = incoming.at(-1);
  if (last.role !== 'user') return { dropped, state: undefined };
  if (!memory.getMergedThreadConfig?.().workingMemory?.enabled)
    return { dropped, state: undefined };

  const store = await memory.storage.getStore('memory');
  const key = snapshotKey(threadId);
  const resource = await store.getResourceById({ resourceId });
  const snapshots = resource?.metadata?.[key] ?? {};
  let current =
    (await memory.getWorkingMemory({ threadId, resourceId })) ?? null;

  let state;
  const target = rewindTarget(snapshots, from === undefined ? [] : [from]);
  if (target) {
    if (target.value !== current) {
      // An empty string reads back as no working memory.
      await memory.updateWorkingMemory({
        threadId,
        resourceId,
        workingMemory: target.value ?? '',
      });
    }
    current = target.value;
    state = stateFrom(current);
  }

  const gone = new Set(dropped);
  const kept = stored
    .filter((message) => message.role === 'user' && !gone.has(message.id))
    .map((message) => message.id);
  await store.updateResource({
    resourceId,
    metadata: { [key]: nextSnapshots(snapshots, kept, last.id, current) },
  });
  return { dropped, state };
}
