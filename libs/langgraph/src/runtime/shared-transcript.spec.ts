import {
  ɵmessageReader,
  ɵrenderSnapshot,
  ɵonlyTailChanged,
  ɵsameMessageHistory,
} from '@threadplane/core';
import { describe, expect, it } from 'vitest';
import { readRange, hasArray } from './shared-transcript';
import { controlledSession } from './testing/controlled-session';
import { saved } from './testing/checkpoint-fixture';

const history = Array.from({ length: 100 }, (_, i) => ({
  id: 'h' + i,
  type: i % 2 ? 'ai' : 'human',
  content: 'saved',
}));
const chunk = (content: string, reasoning?: string) => ({
  type: 'messages' as const,
  messageMetadata: { langgraph_node: 'model' },
  messages: [{ type: 'AIMessageChunk', id: 'tail', content, reasoning }],
});

describe('shared transcripts', () => {
  it('keeps public snapshots frozen plain data for descriptor-based consumers', async () => {
    const f = controlledSession();
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('draft'));
      const draft = f.session.getSnapshot();
      expect(Object.getOwnPropertyDescriptor(draft, 'messages')).toMatchObject({
        value: draft.messages,
        writable: false,
        enumerable: true,
      });
      expect(Object.isFrozen(draft)).toBe(true);
      expect(f.session.getSnapshot()).toBe(draft);
      f.streams[0].finish();
      await run;
      const settled = f.session.getSnapshot();
      expect(Object.getOwnPropertyDescriptor(settled, 'messages')?.value).toBe(
        settled.messages
      );
      expect(settled).not.toBe(draft);
    } finally {
      f.session.dispose();
    }
  });

  it('shares decision records through closure without forcing a public messages array', async () => {
    const f = controlledSession();
    const decision = {
      id: 'd1',
      site: 'run',
      name: 'route',
      at: '2026-12-20T00:00:00.000Z',
      answers: {},
      outcome: { status: 'acted', selected: ['chat'] },
    };
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('draft'));
      const draft = ɵrenderSnapshot(f.session);
      await f.emit({
        type: 'values',
        data: {
          decisions: [decision],
          messages: [...history, { id: 'tail', type: 'ai', content: 'final' }],
        },
      });
      const terminal = ɵrenderSnapshot(f.session);
      f.streams[0].finish();
      expect(await run).toBe('success');
      const settled = ɵrenderSnapshot(f.session);
      expect(draft.decisions).toBeUndefined();
      expect(terminal.decisions).toEqual([decision]);
      expect(settled.decisions).toBe(terminal.decisions);
      expect(Object.isFrozen(settled.decisions?.[0])).toBe(true);
      expect(readRange(draft, history.length, 1)[0].content).toBe('draft');
      expect(readRange(settled, history.length, 1)[0].content).toBe('final');
      for (const version of [draft, terminal, settled])
        expect(hasArray(version)).toBe(false);
    } finally {
      f.session.dispose();
    }
  });

  it.each([false, true])(
    'keeps the prefix shared through append, updates and completion (reasoning %s)',
    async (reasoning) => {
      const f = controlledSession();
      f.getHistory.mockResolvedValue([saved('start', history)]);
      try {
        await f.session.load?.();
        const prior = ɵrenderSnapshot(f.session);
        const run = f.session.submit(null);
        await f.started();
        if (reasoning) await f.emit(chunk('', 'Plan'));
        await f.emit(chunk('a'));
        const first = ɵrenderSnapshot(f.session);
        await f.emit(chunk('b'));
        const second = ɵrenderSnapshot(f.session);
        await f.emit(chunk('c'));
        const third = ɵrenderSnapshot(f.session);
        await f.emit({
          type: 'values',
          data: {
            messages: [
              ...history,
              {
                id: 'tail',
                type: 'ai',
                content: 'ab',
                ...(reasoning ? { reasoning: 'Plan' } : {}),
              },
            ],
          },
        });
        f.streams[0].finish();
        expect(await run).toBe('success');
        const final = ɵrenderSnapshot(f.session);
        for (const [i, snap] of [first, second, third, final].entries()) {
          expect(Object.isFrozen(snap)).toBe(true);
          const view = readRange(snap, 89, 12);
          expect(view[0]).toBe(prior.messages[89]);
          expect(view.at(-1)?.content).toBe(['a', 'ab', 'abc', 'ab'][i]);
          const reader = ɵmessageReader(snap);
          if (!reader) throw new Error('Missing transcript reader');
          expect(reader.length).toBe(101);
          expect(reader.at(0)).toBe(prior.messages[0]);
          expect(reader.at(-1)).toBe(view.at(-1));
          expect(reader.at(-102)).toBeUndefined();
          expect(reader.at(101)).toBeUndefined();
          expect(ɵsameMessageHistory(ɵmessageReader(first), reader)).toBe(true);
          expect(ɵonlyTailChanged(prior.messages, reader)).toBe(true);
          expect(ɵonlyTailChanged([...prior.messages], reader)).toBe(false);
          expect(ɵsameMessageHistory(prior.messages, reader)).toBe(false);
          expect(hasArray(snap)).toBe(false);
        }
        expect(prior.messages.length).toBe(100);
        // Read out of order, including retained snapshots, after the stream.
        for (const snap of [final, first, third, second]) {
          expect(Array.isArray(snap.messages)).toBe(true);
          expect(Object.isFrozen(snap.messages)).toBe(true);
          expect(snap.messages).toBe(snap.messages);
          expect(snap.messages[0]).toBe(prior.messages[0]);
          expect(snap.messages.at(-1)).toBe(readRange(snap, 100, 1)[0]);
          expect(Object.keys(snap)).toContain('messages');
          expect({ ...snap }.messages).toBe(snap.messages);
          expect(JSON.parse(JSON.stringify(snap)).messages).toHaveLength(101);
        }
        expect(ɵsameMessageHistory(first.messages, final.messages)).toBe(true);
        expect(final.messages.at(-1)?.delivery.phase).toBe('complete');
        expect(first.messages.at(-1)?.delivery.phase).toBe('streaming');
        if (reasoning)
          expect(final.messages.at(-1)?.reasoningDurationMs).toEqual(
            expect.any(Number)
          );
      } finally {
        f.session.dispose();
      }
    }
  );
  it('reconciles corrections without changing the retained snapshot', async () => {
    const f = controlledSession();
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('draft'));
      const draft = ɵrenderSnapshot(f.session);
      const rows = [...history, { id: 'tail', type: 'ai', content: 'final' }];
      rows[2] = { ...rows[2], content: 'edited' };
      await f.emit({ type: 'values', data: { messages: rows } });
      f.streams[0].finish();
      expect(await run).toBe('success');
      const final = ɵrenderSnapshot(f.session);
      expect(draft.messages[2].content).toBe('saved');
      expect(final.messages[2].content).toBe('edited');
      expect(final.messages[3]).toBe(draft.messages[3]);
      expect(ɵsameMessageHistory(draft.messages, final.messages)).toBe(false);
    } finally {
      f.session.dispose();
    }
  });
});

it('bounds ranges and preserves observable array behavior for subscribers', async () => {
  const f = controlledSession();
  f.getHistory.mockResolvedValue([saved('start', history)]);
  const snapshots: ReturnType<typeof f.session.getSnapshot>[] = [];
  const unsubscribe = f.session.subscribe(() =>
    snapshots.push(ɵrenderSnapshot(f.session))
  );
  try {
    await f.session.load?.();
    const run = f.session.submit(null);
    await f.started();
    await f.emit(chunk('one'));
    const one = ɵrenderSnapshot(f.session);
    expect(readRange(one, 99, 100)).toHaveLength(2);
    expect(readRange(one, 101, 1)).toEqual([]);
    expect(readRange(one, 1, 0)).toEqual([]);
    for (const i of [-1, 0.1, Infinity, NaN])
      expect(() => readRange(one, i, 1)).toThrow(RangeError);
    expect(Object.isFrozen(readRange(one, 0, 1))).toBe(true);
    expect(hasArray(one)).toBe(false);
    const array = one.messages;
    expect(Object.getPrototypeOf(array)).toBe(Array.prototype);
    expect(Reflect.set(array, 0, array[1])).toBe(false);
    expect(array.map((m) => m.id)).toEqual([
      ...history.map((m) => m.id),
      'tail',
    ]);
    await f.emit(chunk(' two'));
    const next = ɵrenderSnapshot(f.session);
    expect(hasArray(next)).toBe(false);
    expect(next.messages.at(-1)?.content).toBe('one two');
    expect(one.messages).toBe(array);
    expect(one.messages.at(-1)?.content).toBe('one');
    expect(snapshots.includes(one)).toBe(true);
    expect(snapshots.includes(next)).toBe(true);
    f.streams[0].finish();
    await run;
  } finally {
    unsubscribe();
    f.session.dispose();
  }
});

it('keeps 200 range reads independent of the 10,000-row prefix', async () => {
  const rows = Array.from({ length: 10000 }, (_, i) => ({
    ...history[i % 2],
    id: 'row-' + i,
  }));
  const f = controlledSession();
  f.getHistory.mockResolvedValue([saved('start', rows)]);
  try {
    await f.session.load?.();
    const run = f.session.submit(null);
    await f.started();
    await f.emit(chunk(''));
    const first = ɵrenderSnapshot(f.session);
    let exposed = 0,
      refs = 0;
    for (let i = 0; i < 200; i++) {
      await f.emit(chunk('x'));
      const version = ɵrenderSnapshot(f.session);
      const range = readRange(version, 9989, 12);
      refs += range.length;
      if (hasArray(version)) exposed++;
      expect(range.at(-1)?.content.length).toBe(i + 1);
    }
    await f.emit({
      type: 'values',
      data: {
        messages: [
          ...rows,
          { id: 'tail', type: 'ai', content: 'x'.repeat(200) },
        ],
      },
    });
    f.streams[0].finish();
    expect(await run).toBe('success');
    const last = ɵrenderSnapshot(f.session);
    expect({ refs, exposed }).toEqual({ refs: 2400, exposed: 0 });
    expect(hasArray(first)).toBe(false);
    expect(hasArray(last)).toBe(false);
    expect(readRange(first, 10000, 1)[0].content).toBe('');
    expect(readRange(last, 10000, 1)[0].delivery.phase).toBe('complete');
    expect(Object.keys(last).slice(0, 4)).toEqual([
      'status',
      'messages',
      'toolCalls',
      'error',
    ]);
  } finally {
    f.session.dispose();
  }
}, 30000);
