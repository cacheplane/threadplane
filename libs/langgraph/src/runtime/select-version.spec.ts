import { describe, expect, it, vi } from 'vitest';
import { checkpointEvent } from './testing/checkpoint-fixture';
import {
  ai,
  checkpointThread,
  child,
  contents,
  forkIds,
  human,
  turn1,
  turn2,
  twoTurns,
} from './testing/checkpoint-thread';
import { controlledTransport } from './testing/controlled-transport';
import type { StreamEvent } from './transport.types';

const original = [
  'First question',
  'First answer',
  'Second question',
  'Second answer',
];
const edited = [
  'First question',
  'First answer',
  'Changed question',
  'Answer 1',
];

/** A loaded two-turn thread whose second prompt was edited once. Resolves
 * once the views show the edit as the newest of two versions. */
async function editedThread(
  options: Parameters<typeof checkpointThread>[1] = {}
) {
  const t = checkpointThread(twoTurns(), options);
  await t.session.load?.();
  expect(await t.session.edit?.('u2', 'Changed question')).toBe('success');
  const editedId = t.session.getSnapshot().messages[2].id;
  await vi.waitFor(() =>
    expect(t.session.getSnapshot().versions).toEqual({
      [editedId]: { index: 1, count: 2 },
    })
  );
  return { ...t, editedId };
}

describe('LangGraph message versions', () => {
  it('publishes the edited turn as the newest of two versions, with no branch', async () => {
    const t = await editedThread();
    expect(contents(t.session)).toEqual(edited);
    expect(t.session.getSnapshot().branch).toBeUndefined();
  });

  it('shows an older version without starting a run', async () => {
    const t = await editedThread();
    const streams = vi.mocked(t.transport.stream).mock.calls.length;
    await t.session.selectVersion?.(t.editedId, 0);
    const snapshot = t.session.getSnapshot();
    expect(contents(t.session)).toEqual(original);
    expect(snapshot.branch).toBe('t2-input');
    expect(snapshot.versions).toEqual({ u2: { index: 0, count: 2 } });
    expect(snapshot.status).toBe('idle');
    expect(snapshot.inputBlocked).toBeUndefined();
    expect(vi.mocked(t.transport.stream).mock.calls.length).toBe(streams);
  });

  it('submit after selectVersion forks from the selected leaf', async () => {
    const t = await editedThread();
    await t.session.selectVersion?.(t.editedId, 0);
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 't2-done']);
    expect(contents(t.session)).toEqual([
      ...original,
      'Third question',
      'Answer 2',
    ]);
    await vi.waitFor(() =>
      expect(t.getHistory.mock.calls.at(-1)?.[2]).toEqual({ limit: 50 })
    );
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().branchTree).toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({ type: 'fork' }),
        ]),
      })
    );
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().messageCheckpoints?.['answer-run-2']).toBe(
        'run-2'
      )
    );
    const snapshot = t.session.getSnapshot();
    expect(snapshot.versions).toEqual({ u2: { index: 0, count: 2 } });
    // The run made the older version's continuation the thread head, which
    // a session with no branch shows.
    expect(snapshot.branch).toBeUndefined();
  });

  it('selecting the newest index shows the head transcript and the next submit continues from the head leaf', async () => {
    const t = await editedThread();
    await t.session.selectVersion?.(t.editedId, 0);
    await t.session.selectVersion?.('u2', 1);
    const snapshot = t.session.getSnapshot();
    expect(contents(t.session)).toEqual(edited);
    expect(snapshot.branch).toBeUndefined();
    expect(snapshot.versions).toEqual({ [t.editedId]: { index: 1, count: 2 } });
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.map((run) => run.from)).toEqual(['t1-done', 'run-1']);
  });

  it('versions follow a second edit made from an older version', async () => {
    const t = await editedThread();
    await t.session.selectVersion?.(t.editedId, 0);
    expect(await t.session.edit?.('u2', 'Changed again')).toBe('success');
    const again = t.session.getSnapshot().messages[2].id;
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().versions).toEqual({
        [again]: { index: 2, count: 3 },
      })
    );
    expect(t.session.getSnapshot().branch).toBeUndefined();
  });

  it('keeps the views current when a version is selected while the page is read after a run', async () => {
    const t = await editedThread();
    const read = t.getHistory.getMockImplementation();
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    // Hold only the read that follows the second edit's run.
    t.getHistory.mockImplementation(async (...args) => {
      if (t.runs.length >= 2) await held;
      return read!(...args);
    });
    expect(await t.session.edit?.(t.editedId, 'Changed again')).toBe('success');
    await t.session.selectVersion?.(t.editedId, 0);
    expect(contents(t.session)).toEqual(original);
    release();
    await vi.waitFor(() =>
      expect(forkIds(t.session.getSnapshot().branchTree)).toEqual([
        ['t2-input', 't2-done'],
        ['run-1'],
        ['run-2'],
      ])
    );
    expect(t.session.getSnapshot().versions).toEqual({
      u2: { index: 0, count: 3 },
    });
  });

  describe('rejects without changing the transcript or starting a run', () => {
    it.each([
      ['an unknown id', 'nope', 0, 'No versions are known for that message.'],
      ['a negative index', 'edited', -1, 'That version does not exist.'],
      ['an index of count', 'edited', 2, 'That version does not exist.'],
      ['a fractional index', 'edited', 0.5, 'That version does not exist.'],
    ])('for %s', async (_, id, index, message) => {
      const t = await editedThread();
      const before = t.session.getSnapshot();
      const streams = vi.mocked(t.transport.stream).mock.calls.length;
      await expect(
        t.session.selectVersion?.(id === 'edited' ? t.editedId : id, index)
      ).rejects.toThrow(message);
      expect(t.session.getSnapshot()).toBe(before);
      expect(vi.mocked(t.transport.stream).mock.calls.length).toBe(streams);
    });

    it('during a run', async () => {
      const t = await editedThread();
      const held = controlledTransport<StreamEvent>();
      t.transport.stream = vi.fn((_a, _t, _i, _s, options) => {
        options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
        return held.stream;
      });
      const running = t.session.submit('Third question');
      await vi.waitFor(() =>
        expect(t.session.getSnapshot().status).toBe('running')
      );
      const shown = contents(t.session);
      await expect(t.session.selectVersion?.(t.editedId, 0)).rejects.toThrow(
        'Cannot select a version while a response is running.'
      );
      expect(contents(t.session)).toEqual(shown);
      await t.session.stop();
      await running;
    });

    it('while a decision is waiting', async () => {
      const paused = {
        next: ['approval'],
        tasks: [
          {
            id: 'task',
            name: 'approval',
            error: null,
            checkpoint: null,
            state: null,
            interrupts: [{ id: 'approve', value: 'Approve?' }],
          },
        ],
      };
      const rest = twoTurns().slice(1);
      const t = checkpointThread([
        child('t2-done', 't2-input', turn2, paused),
        ...rest.slice(0, 1),
        child('e2', 't1-done', [
          ...turn1,
          human('e', 'Edited question'),
          ai('ea', 'Edited answer'),
        ]),
        ...rest.slice(1),
      ]);
      await t.session.load?.();
      expect(t.session.getSnapshot().interrupts).toHaveLength(1);
      expect(t.session.getSnapshot().versions).toEqual({
        u2: { index: 1, count: 2 },
      });
      await expect(t.session.selectVersion?.('u2', 0)).rejects.toThrow(
        'Cannot select a version while a decision is waiting.'
      );
      expect(contents(t.session)).toEqual(original);
    });
  });

  describe('a version a stopped run left', () => {
    /** Graph work a stopped run leaves at its newest checkpoint. */
    const left = (node: string) => ({
      next: [node],
      tasks: [
        {
          id: `task-${node}`,
          name: node,
          error: null,
          checkpoint: null,
          state: null,
          interrupts: [],
        },
      ],
    });
    const asked = [...turn1, human('e', 'Edited question')];
    /** Turn two as the newest of two versions; the older one was stopped and
     * ends at `leaf`. */
    async function stoppedVersion(
      leaf: Parameters<typeof child>,
      options: Parameters<typeof checkpointThread>[1] = {}
    ) {
      const rest = twoTurns();
      const t = checkpointThread(
        [
          ...rest.slice(0, 2),
          child(...leaf),
          child('e-input', 't1-done', asked, left('generate')),
          ...rest.slice(2),
        ],
        options
      );
      await t.session.load?.();
      if (options.branch) return t;
      expect(t.session.getSnapshot().versions).toEqual({
        u2: { index: 1, count: 2 },
      });
      return t;
    }

    it('shows the answer the stop kept, and a new message continues from it', async () => {
      const t = await stoppedVersion([
        'e-kept',
        'e-input',
        [...asked, ai('ea', 'Partial answer')],
        left('generate'),
      ]);
      await t.session.selectVersion?.('u2', 0);
      expect(contents(t.session)).toEqual([
        'First question',
        'First answer',
        'Edited question',
        'Partial answer',
      ]);
      expect(t.session.getSnapshot().versions).toEqual({
        e: { index: 0, count: 2 },
      });
      expect(await t.session.submit('Third question')).toBe('success');
      expect(t.runs.map((run) => run.from)).toEqual(['e-kept']);
    });

    it('shows the prompt alone when the stop left a tool call with no result', async () => {
      const t = await stoppedVersion([
        'e-tool',
        'e-input',
        [
          ...asked,
          {
            ...ai('ea', 'Looking that up.'),
            tool_calls: [{ id: 'call', name: 'search', args: {} }],
          },
        ],
        left('tools'),
      ]);
      await t.session.selectVersion?.('u2', 0);
      expect(contents(t.session)).toEqual([
        'First question',
        'First answer',
        'Edited question',
      ]);
      expect(t.session.getSnapshot().versions).toEqual({
        e: { index: 0, count: 2 },
      });
      expect(await t.session.submit('Third question')).toBe('success');
      expect(t.runs.map((run) => run.from)).toEqual(['e-input']);
    });

    it('a session created with that version\'s branch shows it again', async () => {
      const leaf: Parameters<typeof child> = [
        'e-tool',
        'e-input',
        [
          ...asked,
          {
            ...ai('ea', 'Looking that up.'),
            tool_calls: [{ id: 'call', name: 'search', args: {} }],
          },
        ],
        left('tools'),
      ];
      const first = await stoppedVersion(leaf);
      await first.session.selectVersion?.('u2', 0);
      const branch = first.session.getSnapshot().branch;
      expect(branch).toBeTruthy();
      const t = await stoppedVersion(leaf, { branch });
      expect(contents(t.session)).toEqual([
        'First question',
        'First answer',
        'Edited question',
      ]);
      expect(t.session.getSnapshot().branch).toBe(branch);
      expect(t.session.getSnapshot().versions).toEqual({
        e: { index: 0, count: 2 },
      });
      expect(await t.session.submit('Third question')).toBe('success');
      expect(t.runs.map((run) => run.from)).toEqual(['e-input']);
    });

    it('still rejects a version that waits on a decision', async () => {
      const waiting = left('approval');
      const t = await stoppedVersion([
        'e-paused',
        'e-input',
        [...asked, ai('ea', 'Approve?')],
        {
          ...waiting,
          tasks: [
            { ...waiting.tasks[0], interrupts: [{ id: 'ok', value: 'Go?' }] },
          ],
        },
      ]);
      const before = t.session.getSnapshot();
      await expect(t.session.selectVersion?.('u2', 0)).rejects.toThrow();
      expect(t.session.getSnapshot()).toBe(before);
    });
  });

  it('rejects edit before searching when the branch position is uncertain', async () => {
    const t = checkpointThread();
    await t.session.load?.();
    t.transport.stream = vi.fn(async function* (_a, _t, input, _s, options) {
      options?.onRunCreated?.({ run_id: 'run-run-1', thread_id: 'thread' });
      t.runs.push({ from: options?.checkpoint?.checkpoint_id, input });
      yield checkpointEvent(
        child('run-1', 't1-done', [
          ...turn1,
          ...(input as { messages: unknown[] }).messages,
        ])
      );
      yield { type: 'error' as const, data: { message: 'connection failed' } };
    });
    expect(await t.session.edit?.('u2', 'Changed question')).toBe('error');
    const reads = t.getHistory.mock.calls.length;
    const prompt = t.session.getSnapshot().messages[2];
    await expect(t.session.edit?.(prompt.id, 'Again')).rejects.toThrow(
      'Checkpoint execution authority is unavailable.'
    );
    expect(t.getHistory.mock.calls.length).toBe(reads);
  });

  describe('branch option', () => {
    /** A thread whose second turn was edited before this session loaded it. */
    const forked = () => [
      child('e2', 't1-done', [
        ...turn1,
        human('e', 'Edited question'),
        ai('ea', 'Edited answer'),
      ]),
      ...twoTurns(),
    ];

    it('shows the branch it names after the first load', async () => {
      const t = checkpointThread(forked(), { branch: 't2-input' });
      await t.session.load?.();
      const snapshot = t.session.getSnapshot();
      expect(contents(t.session)).toEqual(original);
      expect(snapshot.branch).toBe('t2-input');
      expect(snapshot.versions).toEqual({ u2: { index: 0, count: 2 } });
      expect(await t.session.submit('Third question')).toBe('success');
      expect(t.runs.map((run) => run.from)).toEqual(['t2-done']);
    });

    /** The same thread after a later run continued the older version: the
     * head is on the first alternative, not the newest. */
    const continuedOlder = () => [
      child('t3', 't2-done', [
        ...turn2,
        human('u3', 'Third question'),
        ai('a3', 'Third answer'),
      ]),
      ...forked(),
    ];

    it('without a branch, follows the versions of the head it shows', async () => {
      const t = checkpointThread(continuedOlder());
      await t.session.load?.();
      const snapshot = t.session.getSnapshot();
      expect(contents(t.session)).toEqual([
        ...original,
        'Third question',
        'Third answer',
      ]);
      expect(snapshot.branch).toBeUndefined();
      expect(snapshot.versions).toEqual({ u2: { index: 0, count: 2 } });
    });

    it('names the newest version when the head is on another, and a new session restores it', async () => {
      const t = checkpointThread(continuedOlder());
      await t.session.load?.();
      await t.session.selectVersion?.('u2', 1);
      const branch = t.session.getSnapshot().branch;
      expect(branch).toBe('e2');
      expect(contents(t.session)).toEqual([
        'First question',
        'First answer',
        'Edited question',
        'Edited answer',
      ]);
      const next = checkpointThread(continuedOlder(), { branch });
      await next.session.load?.();
      expect(contents(next.session)).toEqual(contents(t.session));
      expect(next.session.getSnapshot().branch).toBe('e2');
      expect(next.session.getSnapshot().versions).toEqual({
        e: { index: 1, count: 2 },
      });
    });

    it('an unresolvable branch follows the versions of the head it falls back to', async () => {
      const t = checkpointThread(continuedOlder(), { branch: 'missing' });
      await t.session.load?.();
      const snapshot = t.session.getSnapshot();
      expect(snapshot.branch).toBeUndefined();
      expect(snapshot.versions).toEqual({ u2: { index: 0, count: 2 } });
    });

    it('unresolvable branch falls back to head', async () => {
      const t = checkpointThread(forked(), { branch: 'missing' });
      await t.session.load?.();
      const snapshot = t.session.getSnapshot();
      expect(contents(t.session)).toEqual([
        'First question',
        'First answer',
        'Edited question',
        'Edited answer',
      ]);
      expect(snapshot.branch).toBeUndefined();
      expect(snapshot.versions).toEqual({ e: { index: 1, count: 2 } });
      expect(await t.session.submit('Third question')).toBe('success');
      expect(t.runs.map((run) => run.from)).toEqual([undefined]);
    });
  });

  it('reads 50 checkpoints per history page by default, and versionWindow of them when given', async () => {
    const t = checkpointThread();
    await t.session.load?.();
    expect(t.getHistory.mock.calls.at(-1)?.[2]).toEqual({ limit: 50 });
    const small = checkpointThread(twoTurns(), { versionWindow: 20 });
    await small.session.load?.();
    expect(small.getHistory.mock.calls.at(-1)?.[2]).toEqual({ limit: 20 });
    expect(await small.session.edit?.('u2', 'Changed question')).toBe(
      'success'
    );
    await vi.waitFor(() =>
      expect(small.session.getSnapshot().versions).toBeDefined()
    );
    for (const call of small.getHistory.mock.calls)
      expect(call[2]).toMatchObject({ limit: 20 });
  });

  it('rejects a versionWindow that is not a positive integer', () => {
    for (const versionWindow of [0, -1, 1.5, Number.NaN])
      expect(() => checkpointThread(twoTurns(), { versionWindow })).toThrow(
        'versionWindow must be a positive integer.'
      );
  });

  it('without historyState, selectVersion and versions are absent', async () => {
    const t = checkpointThread(twoTurns(), { historyState: false });
    await t.session.load?.();
    expect(await t.session.edit?.('u2', 'Changed question')).toBe('success');
    expect(t.session.selectVersion).toBeUndefined();
    expect(t.session.getSnapshot().versions).toBeUndefined();
  });
});

describe('LangGraph stop during a fork', () => {
  it('cancels the run, then accepts a message on the version on screen', async () => {
    const t = await editedThread();
    await t.session.selectVersion?.(t.editedId, 0);
    const stream = t.transport.stream;
    t.transport.stream = vi.fn(async function* (_a, _t, _i, signal, options) {
      options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve())
      );
      yield* [];
    });
    vi.mocked(t.transport.getRunStatus!).mockResolvedValue('running');
    const running = t.session.submit('Third question');
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().status).toBe('running')
    );
    await t.session.stop();
    expect(await running).toBe('aborted');
    await vi.waitFor(() =>
      expect(t.cancelRun).toHaveBeenCalledWith(
        'thread',
        'run-held',
        expect.anything()
      )
    );
    // The stopped run saved nothing: the version on screen is the one it
    // started from, and a new message continues it.
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().inputBlocked).toBeUndefined()
    );
    expect(contents(t.session)).toEqual(original);
    expect(t.session.getSnapshot().versions).toEqual({
      u2: { index: 0, count: 2 },
    });
    t.transport.stream = stream;
    vi.mocked(t.transport.getRunStatus!).mockResolvedValue('success');
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.at(-1)?.from).toBe('t2-done');
  });

  it('shows what a stopped regenerate saved, and continues from it', async () => {
    const t = checkpointThread(twoTurns());
    await t.session.load?.();
    t.transport.stream = vi.fn(async function* (_a, _t, input, signal, options) {
      const from = String(options?.checkpoint?.checkpoint_id);
      options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
      const base = (t.states.get(from)?.values as { messages: unknown[] })
        .messages;
      // The run saves a finished answer, then is stopped before it ends.
      const partial = child('partial', from, [
        ...base,
        ...((input as { messages?: unknown[] } | null)?.messages ?? []),
        ai('answer-partial', 'Partial answer'),
      ]);
      t.states.set('partial', partial);
      t.history.unshift(partial);
      yield checkpointEvent(partial);
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve())
      );
    });
    vi.mocked(t.transport.getRunStatus!).mockResolvedValue('running');
    const running = t.session.regenerate?.('a2');
    await vi.waitFor(() =>
      expect(contents(t.session).at(-1)).toBe('Partial answer')
    );
    await t.session.stop();
    expect(await running).toBe('aborted');
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().inputBlocked).toBeUndefined()
    );
    expect(contents(t.session)).toEqual([...original.slice(0, 3), 'Partial answer']);
    vi.mocked(t.transport.getRunStatus!).mockResolvedValue('success');
    t.transport.stream = vi.fn(async function* (_a, _t, input, _s, options) {
      const from = String(options?.checkpoint?.checkpoint_id ?? 'head');
      t.runs.push({ from, input });
      options?.onRunCreated?.({ run_id: 'run-next', thread_id: 'thread' });
      const base = (t.states.get(from)?.values as { messages: unknown[] })
        .messages;
      const next = child('next', from, [
        ...base,
        ...((input as { messages?: unknown[] } | null)?.messages ?? []),
        ai('answer-next', 'Next answer'),
      ]);
      t.states.set('next', next);
      t.history.unshift(next);
      yield checkpointEvent(next);
    });
    expect(await t.session.submit('Third question')).toBe('success');
    expect(t.runs.at(-1)?.from).toBe('partial');
  });
});
