import { describe, expect, it } from 'vitest';
import { streamingDelivery } from '@threadplane/core';
import { projectHistory } from './history-projection';
import {
  expandedLocks,
  initialMessageState,
  messageBaseline,
  reduceMessages,
  type MessageState,
} from './message-reducer';
import { finalizeProjection, projectStream } from './stream-projection';
import { saved } from './testing/checkpoint-fixture';
import { controlledSession } from './testing/controlled-session';

// Measure startup and EOF separately. Snapshot validation may inspect every
// historical row. Copying the frozen public array is a separate cost.
async function completionCost(size: number, full: boolean) {
  const f = controlledSession();
  const history = Array.from({ length: size }, (_, i) => ({
    id: 'h-' + i,
    type: i % 2 ? 'ai' : 'human',
    content: 'saved',
  }));
  f.getHistory.mockResolvedValue([saved('start', history)]);
  const freeze = Object.freeze;
  let measuring = false;
  let historyReads = 0;
  let locks = 0;
  // Observe access to delivery without replacing any array or message identity.
  Object.freeze = ((value: unknown) => {
    if (
      value &&
      typeof value === 'object' &&
      'id' in value &&
      typeof value.id === 'string'
    ) {
      if (measuring && 'generation' in value && Object.keys(value).length === 2)
        locks++;
      if (
        !measuring &&
        value.id.startsWith('h-') &&
        'delivery' in value &&
        !Object.isFrozen(value)
      ) {
        const delivery = value.delivery;
        Object.defineProperty(value, 'delivery', {
          enumerable: true,
          get() {
            if (measuring) historyReads++;
            return delivery;
          },
        });
      }
    }
    return freeze(value);
  }) as typeof Object.freeze;
  try {
    await f.session.load?.();
    measuring = true;
    const run = f.session.submit(null);
    await f.started();
    measuring = false;
    const startReads = historyReads;
    historyReads = 0;
    locks = 0;
    await f.emit({
      type: 'messages',
      messageMetadata: { langgraph_node: 'model' },
      messages: [
        { type: 'AIMessageChunk', id: 'tail', content: 'answer extended' },
      ],
    });
    const last = { type: 'ai', id: 'tail', content: 'answer' };
    await f.emit({
      type: 'values',
      data: { messages: full ? [...history, last] : [last] },
    });
    const before = f.session.getSnapshot().messages;
    measuring = true;
    // Positive control for the read probe.
    void before[0].delivery;
    if (historyReads !== 1) throw Error('history probe missing');
    historyReads = 0;
    f.streams[0].finish();
    const outcome = await run;
    measuring = false;
    const after = f.session.getSnapshot().messages;
    expect(outcome).toBe('success');
    expect(before.at(-1)?.content).toBe('answer extended');
    expect(after.at(-1)).toMatchObject({
      content: 'answer',
      delivery: { phase: 'complete', outcome: 'success' },
    });
    expect(after[0]).toBe(before[0]);
    expect(after[size - 1]).toBe(before[size - 1]);
    expect(after).toHaveLength(size + 1);
    return { startReads, historyReads, locks };
  } finally {
    Object.freeze = freeze;
    f.session.dispose();
  }
}

describe('generation completion cost', () => {
  it.each([100, 1000, 10000, 100000])(
    'bounds historical delivery reads and lock allocations over %i saved rows',
    async (size) => {
      for (const full of [true, false]) {
        const cost = await completionCost(size, full);
        expect
          .soft(cost, full ? 'full snapshot' : 'only active message')
          .toEqual({ startReads: 0, historyReads: 0, locks: 1 });
      }
    },
    30000
  );
});

const savedRows = [
  { type: 'human', id: 'user', content: 'old' },
  { type: 'ai', id: 'prior', content: 'saved' },
];
const hydrated = () =>
  projectHistory(initialMessageState(), [saved('start', savedRows)]);
function frame(
  state: MessageState,
  generation = 'turn',
  id = 'tail',
  history = savedRows
) {
  const first = projectStream(
    state,
    {
      generation,
      ...messageBaseline(state, generation),
      sawAssistant: false,
      paused: false,
      canonical: [],
      terminal: false,
    },
    {
      type: 'messages',
      messageMetadata: {},
      messages: [{ type: 'AIMessageChunk', id, content: 'answer extended' }],
    }
  );
  return projectStream(first.state, first.projection, {
    type: 'values',
    data: { messages: [...history, { id, type: 'ai', content: 'answer' }] },
  });
}
function settle(input: ReturnType<typeof frame>) {
  return finalizeProjection(
    input.state,
    input.projection,
    input.projection.generation
  );
}

describe('generation boundaries', () => {
  it('keeps late snapshots locked and allows an authoritative correction, including the next turn', () => {
    const first = settle(frame(hydrated()));
    expect(first.canonical).toHaveLength(1);
    const next = settle(
      frame(first, 'turn-2', 'second', [
        ...savedRows,
        { type: 'ai', id: 'tail', content: 'answer' },
      ])
    );
    expect(next.canonical).toHaveLength(2);
    expect(expandedLocks(next).map((l) => l.id)).toEqual([
      'user',
      'prior',
      'tail',
      'second',
    ]);
    for (const i of [1, 2, 3]) {
      const message = { ...next.messages[i], content: 'late' };
      for (const mode of ['snapshot', 'delta'] as const)
        expect(
          reduceMessages(next, { type: 'message', mode, message }).messages[i]
            .content
        ).toBe(next.messages[i].content);
      const fixed = reduceMessages(next, {
        type: 'message',
        mode: 'canonical',
        message,
      });
      expect(fixed.messages[i].content).toBe('late');
      expect(expandedLocks(fixed)).toEqual(expandedLocks(next));
    }
    const restored = projectHistory(next, [saved('restart', savedRows)]);
    expect(expandedLocks(restored)).toEqual([]);
  });

  it('only locks the suffix for partial frames and still accepts earlier snapshots', () => {
    const result = settle(frame(hydrated(), 'turn', 'tail', []));
    expect(expandedLocks(result).map((m) => m.id)).toEqual(['tail']);
    const corrected = reduceMessages(result, {
      type: 'message',
      mode: 'snapshot',
      message: { ...result.messages[1], content: 'edited' },
    });
    expect(corrected.messages[1].content).toBe('edited');
  });

  it('retires historical locks during identity reconciliation', () => {
    const state = settle(frame(hydrated()));
    const after = reduceMessages(state, {
      type: 'reconcile-message',
      provisionalId: 'prior',
      message: { ...state.messages[1], id: 'final' },
    });
    expect(expandedLocks(after).map((m) => m.id)).toEqual(['user', 'tail']);
  });

  it('rechecks a late edit before replaying the exact canonical history', () => {
    const input = frame(hydrated());
    const changed = reduceMessages(input.state, {
      type: 'message',
      mode: 'snapshot',
      message: { ...input.state.messages[1], content: 'changed' },
    });
    expect(changed.messages[1].content).toBe('changed');
    const result = finalizeProjection(changed, input.projection, 'turn');
    expect(result.messages[1].content).toBe('saved');
    expect(result.messages[2].content).toBe('answer');
    expect(expandedLocks(result)).toHaveLength(3);
  });

  it('keeps a shorter historical correction and rejects a late duplicate as proof', () => {
    const corrected = { ...savedRows[1], content: 'sa' };
    for (const history of [
      [savedRows[0], corrected],
      [...savedRows, corrected],
      [corrected, savedRows[0]],
    ]) {
      const result = settle(frame(hydrated(), 'turn', 'tail', history));
      expect(result.messages[1].content).toBe('sa');
      expect(result.canonicalHistory).toBeUndefined();
    }
  });

  it('finishes all active deliveries on abort and preserves old snapshots', () => {
    let state = hydrated();
    messageBaseline(state, 'turn');
    for (const [id, generation] of [
      ['a', 'turn'],
      ['b', 'other'],
      ['c', 'turn'],
    ]) {
      state = reduceMessages(state, {
        type: 'message',
        mode: 'delta',
        message: {
          id,
          role: 'assistant',
          content: id,
          delivery: streamingDelivery(generation),
        },
      });
    }
    const done = reduceMessages(state, {
      type: 'complete',
      generation: 'turn',
      outcome: 'aborted',
    });
    expect(done.messages.slice(2).map((m) => m.delivery.phase)).toEqual([
      'complete',
      'streaming',
      'complete',
    ]);
    expect(done.messages[2].delivery).toMatchObject({ outcome: 'aborted' });
    expect(state.messages[2].delivery.phase).toBe('streaming');
    expect(done.messages[0]).toBe(state.messages[0]);
  });
});
