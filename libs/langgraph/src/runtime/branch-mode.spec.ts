import { describe, expect, it, vi } from 'vitest';
import { checkpointEvent } from './testing/checkpoint-fixture';
import {
  ai,
  checkpointThread as thread,
  child,
  contents,
  forkIds,
  human,
  turn1,
} from './testing/checkpoint-thread';
import { controlledTransport } from './testing/controlled-transport';
import type { StreamEvent } from './transport.types';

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

  it('reads the branch again after a forked run is stopped', async () => {
    const t = thread();
    await t.session.load?.();
    const stream = controlledTransport<StreamEvent>();
    t.transport.stream = vi.fn((_a, _t, _i, _s, options) => {
      options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
      return stream.stream;
    });
    const running = t.session.edit?.('u2', 'Changed question');
    await vi.waitFor(() => expect(t.transport.stream).toHaveBeenCalled());
    const reads = t.getHistory.mock.calls.length;
    await t.session.stop();
    expect(await running).toBe('aborted');
    // The stopped edit saved nothing: once the page is read again, the turn
    // it would have replaced is on screen and a message is accepted.
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().inputBlocked).toBeUndefined()
    );
    expect(t.getHistory.mock.calls.length).toBe(reads + 1);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Second question',
      'Second answer',
    ]);
  });
});
