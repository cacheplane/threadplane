import type { ThreadState } from '@langchain/langgraph-sdk';
import { vi } from 'vitest';
import type { LangGraphBranchTree } from '../checkpoint-tree';
import { createSession, type SessionOptions } from '../create-session';
import type { LangGraphHistoryOptions } from '../transport.types';
import {
  checkpointEvent,
  fixture,
  position,
  saved,
} from './checkpoint-fixture';

export const human = (id: string, content: string) => ({
  id,
  type: 'human',
  content,
});
export const ai = (id: string, content: string) => ({
  id,
  type: 'ai',
  content,
});
export const turn1 = [human('u1', 'First question'), ai('a1', 'First answer')];
export const turn2 = [
  ...turn1,
  human('u2', 'Second question'),
  ai('a2', 'Second answer'),
];
/** A saved checkpoint under `parent`, or a root one for `null`. */
export const child = (
  id: string,
  parent: string | null,
  messages: unknown[],
  changes: Record<string, unknown> = {}
): ThreadState =>
  saved(id, messages, {
    parent_checkpoint: parent === null ? null : position(parent),
    ...changes,
  });

/** A thread with two finished turns, newest first. */
export const twoTurns = () => [
  child('t2-done', 't2-input', turn2),
  child('t2-input', 't1-done', turn2.slice(0, 3)),
  child('t1-done', 't1-input', turn1),
  child('t1-input', 'start', turn1.slice(0, 1)),
  child('start', null, []),
];

/** A thread saved as a server saves it, newest first: every run adds its
 * checkpoint as the newest, under the one it ran from. The history honors
 * `limit` and `before`; without a limit it returns ten. The session keeps
 * history state; `options` adds to or replaces its options. */
export function checkpointThread(
  history: ThreadState[] = twoTurns(),
  options: Partial<SessionOptions> = {}
) {
  const f = fixture();
  f.states.clear();
  for (const state of history)
    f.states.set(String(state.checkpoint.checkpoint_id), state);
  const getHistory = vi.fn(
    async (
      _thread: string,
      _signal: AbortSignal,
      options?: LangGraphHistoryOptions
    ) => {
      const before = options?.before?.checkpoint_id;
      const start = before
        ? history.findIndex((s) => s.checkpoint.checkpoint_id === before) + 1
        : 0;
      return history.slice(start, start + (options?.limit ?? 10));
    }
  );
  f.transport.getHistory = getHistory;
  /** Where each run started: a checkpoint id, or the thread head. */
  const runs: { from: string | undefined; input: unknown }[] = [];
  f.transport.stream = vi.fn(async function* (_a, _t, input, _s, options) {
    const named = options?.checkpoint?.checkpoint_id ?? options?.checkpointId;
    runs.push({ from: named, input });
    const from = named ?? String(history[0].checkpoint.checkpoint_id);
    const id = `run-${runs.length}`;
    options?.onRunCreated?.({ run_id: `run-${id}`, thread_id: 'thread' });
    const base = (f.states.get(from)?.values as { messages: unknown[] })
      .messages;
    const result = child(id, from, [
      ...base,
      ...((input as { messages?: unknown[] } | null)?.messages ?? []),
      ai(`answer-${id}`, `Answer ${runs.length}`),
    ]);
    f.states.set(id, result);
    history.unshift(result);
    yield checkpointEvent(result);
  });
  const cancelRun = vi.fn(async () => undefined);
  f.transport.cancelRun = cancelRun;
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    transport: f.transport,
    historyState: true,
    ...options,
  });
  return { ...f, history, getHistory, runs, session, cancelRun };
}

export const contents = (
  session: ReturnType<typeof checkpointThread>['session']
) => session.getSnapshot().messages.map((message) => message.content);

/** The ids at the first fork of a tree: the first checkpoint of each alternative. */
export function forkIds(tree: LangGraphBranchTree | undefined): string[][] {
  for (const item of tree?.items ?? []) {
    if (item.type !== 'fork') continue;
    return item.items.map((sequence) =>
      sequence.items.flatMap((entry) =>
        entry.type === 'node' ? [String(entry.value.id)] : []
      )
    );
  }
  return [];
}
