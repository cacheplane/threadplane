import type { ThreadState } from '@langchain/langgraph-sdk';
import { describe, expect, it, vi } from 'vitest';
import type { LangGraphBranchTree } from './checkpoint-tree';
import { createSession } from './create-session';
import {
  checkpointEvent,
  fixture,
  position,
  saved,
} from './testing/checkpoint-fixture';
import { controlledTransport } from './testing/controlled-transport';
import type { LangGraphHistoryOptions, StreamEvent } from './transport.types';

const human = (id: string, content: string) => ({ id, type: 'human', content });
const ai = (id: string, content: string) => ({ id, type: 'ai', content });
const turn1 = [human('u1', 'First question'), ai('a1', 'First answer')];
const turn2 = [
  ...turn1,
  human('u2', 'Second question'),
  ai('a2', 'Second answer'),
];
const child = (
  id: string,
  parent: string | null,
  messages: unknown[]
): ThreadState =>
  saved(id, messages, {
    parent_checkpoint: parent === null ? null : position(parent),
  });

/** A thread with two finished turns, newest first, saved as a server saves
 * it: every run adds its checkpoint as the newest, under the one it ran from.
 * The history honors `limit` and `before`; without a limit it returns ten. */
function thread(
  history = [
    child('t2-done', 't2-input', turn2),
    child('t2-input', 't1-done', turn2.slice(0, 3)),
    child('t1-done', 't1-input', turn1),
    child('t1-input', 'start', turn1.slice(0, 1)),
    child('start', null, []),
  ]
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
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    transport: f.transport,
    historyState: true,
  });
  return { ...f, history, getHistory, runs, session };
}
const contents = (session: ReturnType<typeof thread>['session']) =>
  session.getSnapshot().messages.map((message) => message.content);
/** The ids at the first fork of a tree: the first checkpoint of each alternative. */
function forkIds(tree: LangGraphBranchTree | undefined): string[][] {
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

describe('checkpoint branch mode', () => {
  it('shows each regenerated answer as an alternative at the fork and regenerates from the current branch', async () => {
    const t = thread();
    await t.session.load?.();
    expect(await t.session.regenerate?.('a2')).toBe('success');
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Second question',
      'Answer 1',
    ]);
    // The page is read again for the views, with an explicit limit.
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1'],
      ])
    );
    expect(t.getHistory.mock.calls.at(-1)?.[2]).toEqual({ limit: 50 });
    expect(t.session.getSnapshot().messageCheckpoints).toMatchObject({
      'answer-run-1': 'run-1',
    });
    // The prompt on screen is the regenerated branch's. The old branch never
    // held it, so the search follows this branch back to before the prompt.
    expect(await t.session.regenerate?.('answer-run-1')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 't1-done']);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Second question',
      'Answer 2',
    ]);
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1'],
        ['run-2'],
      ])
    );
  });

  it('shows each edit as an alternative at the fork and edits the prompt on screen', async () => {
    const t = thread();
    await t.session.load?.();
    expect(await t.session.edit?.('u2', 'Changed question')).toBe('success');
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1'],
      ])
    );
    const prompt = t.session.getSnapshot().messages[2];
    expect(prompt.content).toBe('Changed question');
    expect(await t.session.edit?.(prompt.id, 'Changed again')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 't1-done']);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Changed again',
      'Answer 2',
    ]);
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1'],
        ['run-2'],
      ])
    );
  });

  it('continues the next message from the branch it made, not the thread head', async () => {
    const t = thread();
    await t.session.load?.();
    expect(await t.session.edit?.('u2', 'Changed question')).toBe('success');
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 'run-1']);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Changed question',
      'Answer 1',
      'Third question',
      'Answer 2',
    ]);
    await expect(
      t.session.submit('Elsewhere', { run: { checkpointId: 't1-done' } })
    ).rejects.toThrow(
      'A checkpoint branch starts its runs from its own checkpoint.'
    );
  });

  it('follows the branch on screen across history pages', async () => {
    const prompt = human('x', 'Question');
    // Fifty-five checkpoints of another branch are newer than this branch's
    // input checkpoint, so the search reads a second page to pass them.
    const others = Array.from({ length: 55 }, (_, index) =>
      child(`other-${index}`, index === 54 ? 'base' : `other-${index + 1}`, [
        human('o', 'Other question'),
      ])
    );
    const t = thread([
      child('b-2', 'b-1', [prompt, ai('ax', 'Answer')]),
      ...others,
      child('b-1', 'base', [prompt]),
      child('base', null, []),
    ]);
    await t.session.load?.();
    expect(contents(t.session)).toEqual(['Question', 'Answer']);
    expect(await t.session.regenerate?.('ax')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['base']);
    expect(t.getHistory.mock.calls.slice(1, 3).map((call) => call[2])).toEqual([
      { limit: 50 },
      {
        limit: 50,
        before: expect.objectContaining({ checkpoint_id: 'other-48' }),
      },
    ]);
    expect(contents(t.session)).toEqual(['Question', 'Answer 1']);
  });

  it('continues from the fork once its errored run is reconnected, and reads no page meanwhile', async () => {
    const t = thread();
    await t.session.load?.();
    const stream = t.transport.stream;
    t.transport.stream = vi.fn(async function* (_a, _t, input, _s, options) {
      options?.onRunCreated?.({ run_id: 'run-run-1', thread_id: 'thread' });
      t.runs.push({ from: options?.checkpoint?.checkpoint_id, input });
      const result = child('run-1', 't1-done', [
        ...turn1,
        ...(input as { messages: unknown[] }).messages,
        ai('answer-run-1', 'Answer 1'),
      ]);
      t.states.set('run-1', result);
      t.history.unshift(result);
      yield checkpointEvent(result);
      yield { type: 'error' as const, data: { message: 'connection failed' } };
    });
    expect(await t.session.edit?.('u2', 'Changed question')).toBe('error');
    // Edit read the page to find the prompt's checkpoint; nothing reads it after.
    const reads = t.getHistory.mock.calls.length;
    const failed = t.session.getSnapshot();
    expect(failed.retainedRun?.runId).toBe('run-run-1');
    expect(failed.inputBlocked?.reason).toBe('checkpoint');
    await expect(t.session.submit('Third question')).rejects.toThrow();
    await Promise.resolve();
    expect(t.getHistory.mock.calls.length).toBe(reads);
    t.transport.stream = stream;
    expect(await t.session.reconnect()).toBe('success');
    expect(t.session.getSnapshot().inputBlocked).toBeUndefined();
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 'run-1']);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Changed question',
      'Answer 1',
      'Third question',
      'Answer 2',
    ]);
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1', 'run-2'],
      ])
    );
  });

  it('reads no page after a forked run is stopped', async () => {
    const t = thread();
    await t.session.load?.();
    const stream = controlledTransport<StreamEvent>();
    t.transport.stream = vi.fn((_a, _t, _i, _s, options) => {
      options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
      return stream.stream;
    });
    const running = t.session.edit?.('u2', 'Changed question');
    await vi.waitFor(() => expect(t.transport.stream).toHaveBeenCalled());
    await t.session.stop();
    expect(await running).toBe('aborted');
    const reads = t.getHistory.mock.calls.length;
    expect(t.session.getSnapshot().inputBlocked?.reason).toBe('checkpoint');
    await Promise.resolve();
    expect(t.getHistory.mock.calls.length).toBe(reads);
  });
});
