import { ɵrenderSnapshot, ɵsameMessageHistory } from '@threadplane/core';
import { describe, expect, it, vi } from 'vitest';
import * as transcript from './shared-transcript';
import { saved } from './testing/checkpoint-fixture';
import { controlledSession } from './testing/controlled-session';
import type { StreamEvent } from './transport.types';

const size = 256;
const history = Array.from({ length: size }, (_, i) => ({
  type: i % 2 ? 'ai' : 'human',
  id: 'history-' + i,
  content: 'saved',
}));

function chunk(id: string, content: string, reasoning?: string): StreamEvent {
  return {
    type: 'messages',
    messageMetadata: { langgraph_node: 'model' },
    messages: [{ type: 'AIMessageChunk', id, content, reasoning }],
  };
}

// Count operations on large transcript and tool arrays in the measured phase.
async function scansDuring(emit: () => Promise<void>) {
  const scans: string[] = [];
  const methods = [
    'every',
    'findIndex',
    'includes',
    'some',
    'map',
    'filter',
    'find',
  ] as const;
  const spies = methods.map((method) => vi.spyOn(Array.prototype, method));
  try {
    await emit();
  } finally {
    spies.forEach((spy, index) => {
      for (const target of spy.mock.contexts)
        if (Array.isArray(target) && target.length >= size)
          scans.push(methods[index]);
      spy.mockRestore();
    });
  }
  return scans;
}

describe('streaming over saved history', () => {
  it('keeps the first occurrence when a resumed step repeats a verified ID', async () => {
    const f = controlledSession();
    const savedRows = history.slice(0, 4);
    f.getHistory.mockResolvedValue([saved('start', savedRows)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('tail', 'draft'));
      await f.emit({
        type: 'values',
        data: {
          messages: [
            ...savedRows.slice(0, 3),
            { ...savedRows[1], content: 'duplicate' },
            { type: 'ai', id: 'tail', content: 'done' },
          ],
        },
      });
      expect(f.session.getSnapshot().messages[1].content).toBe('saved');
      f.streams[0].finish();
      expect(await run).toBe('success');
      expect(f.session.getSnapshot().messages.at(-1)?.content).toBe('done');
    } finally {
      f.session.dispose();
    }
  });

  it.each([size, 10_000])(
    'validates %i history rows once and replays only the tail',
    async (count) => {
      const f = controlledSession();
      const baseline = Array.from({ length: count }, (_, i) => ({
        ...history[i % size],
        id: 'history-' + i,
      }));
      f.getHistory.mockResolvedValue([saved('start', baseline)]);
      const lookup = vi.spyOn(transcript, 'rowAt');
      const copies = vi.spyOn(transcript, 'copyRows');
      try {
        await f.session.load?.();
        const run = f.session.submit(null);
        await f.started();
        await f.emit(chunk('tail', 'draft'));
        let ids = 0;
        let contents = 0;
        const rows = baseline.map((row) => ({
          type: row.type,
          get id() {
            ids++;
            return row.id;
          },
          get content() {
            contents++;
            return row.content;
          },
        }));
        let historyReads = 0;
        let tailReads = 0;
        const messages = new Proxy(
          [...rows, { type: 'ai', id: 'tail', content: 'final' }],
          {
            get(target, key, receiver) {
              if (key === String(count)) tailReads++;
              else if (typeof key === 'string' && /^\d+$/.test(key))
                historyReads++;
              return Reflect.get(target, key, receiver);
            },
          }
        );
        lookup.mockClear();
        copies.mockClear();
        await f.emit({ type: 'values', data: { messages } });
        expect(historyReads).toBe(count);
        // Response identity and usage accounting both inspect the live row.
        expect(tailReads).toBeLessThanOrEqual(2);
        expect({ ids, contents }).toEqual({ ids: count, contents: count });
        expect(lookup.mock.calls.filter(([, i]) => i < count)).toHaveLength(
          count
        );
        lookup.mockClear();
        f.streams[0].finish();
        expect(await run).toBe('success');
        expect(lookup.mock.calls.some(([, i]) => i < count)).toBe(false);
        expect(copies).not.toHaveBeenCalled();
        expect(transcript.hasArray(ɵrenderSnapshot(f.session))).toBe(false);
        expect(f.session.getSnapshot().messages.at(-1)?.content).toBe('final');
      } finally {
        lookup.mockRestore();
        copies.mockRestore();
        f.session.dispose();
      }
    }
  );

  it.each([0, size / 2, size - 1])(
    'retains a correction at %i through a later partial terminal frame',
    async (position) => {
      const f = controlledSession();
      f.getHistory.mockResolvedValue([saved('start', history)]);
      try {
        await f.session.load?.();
        const before = f.session.getSnapshot().messages;
        const run = f.session.submit(null);
        await f.started();
        await f.emit(chunk('tail', 'draft'));
        const rows = history.map((row) => ({ ...row }));
        rows[position].content = 's';
        const tail = { type: 'ai', id: 'tail', content: 'draft' };
        await f.emit({ type: 'values', data: { messages: [...rows, tail] } });
        await f.emit({
          type: 'values',
          data: { messages: [{ ...tail, content: 'done' }] },
        });
        f.streams[0].finish();
        expect(await run).toBe('success');
        const after = f.session.getSnapshot().messages;
        expect(after[position].content).toBe('s');
        expect(after.at(-1)?.content).toBe('done');
        expect(before[position].content).toBe('saved');
        expect(before.filter((row, i) => row === after[i])).toHaveLength(
          size - 1
        );
      } finally {
        f.session.dispose();
      }
    }
  );

  it('excludes usage on edited baseline rows and counts the live tail once', async () => {
    const f = controlledSession();
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('tail', 'draft'));
      const rows = history.map((row) => ({
        ...row,
        usage_metadata: { total_tokens: 500 },
      }));
      rows[1].content = 'revised';
      await f.emit({
        type: 'values',
        data: {
          messages: [
            ...rows,
            {
              id: 'tail',
              type: 'ai',
              content: 'done',
              usage_metadata: { total_tokens: 7 },
            },
          ],
        },
      });
      f.streams[0].finish();
      expect(await run).toBe('success');
      const { messages, usage } = f.session.getSnapshot();
      expect(messages[1].content).toBe('revised');
      expect(usage?.entries).toEqual([{ totalTokens: 7 }]);
    } finally {
      f.session.dispose();
    }
  });

  it.each([false, true])(
    'only probes the baseline set for out-of-position IDs (reordered %s)',
    async (reordered) => {
      const f = controlledSession();
      f.getHistory.mockResolvedValue([saved('start', history)]);
      try {
        await f.session.load?.();
        const run = f.session.submit(null);
        await f.started();
        await f.emit(chunk('tail', 'draft'));
        const rows = [...history];
        if (reordered) [rows[1], rows[3]] = [rows[3], rows[1]];
        const has = vi.spyOn(Set.prototype, 'has');
        const probes = new Set<string>();
        try {
          await f.emit({
            type: 'values',
            data: {
              messages: [...rows, { type: 'ai', id: 'tail', content: 'final' }],
            },
          });
          has.mock.calls.forEach(([id], i) => {
            const target = has.mock.contexts[i];
            if (
              target instanceof Set &&
              target.size === size &&
              typeof id === 'string' &&
              id.startsWith('history-')
            )
              probes.add(id);
          });
        } finally {
          has.mockRestore();
        }
        f.streams[0].finish();
        expect(await run).toBe('success');
        expect(f.session.getSnapshot().messages.at(-1)?.content).toBe('final');
        expect([...probes].sort()).toEqual(
          reordered ? ['history-1', 'history-3'] : []
        );
      } finally {
        f.session.dispose();
      }
    }
  );

  it('finishes an ordered response without rescanning history after locking', async () => {
    const f = controlledSession();
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const run = f.session.submit(null);
      await f.started();
      await f.emit(chunk('tail', 'draft response'));
      const terminal = await scansDuring(() =>
        f.emit({
          type: 'values',
          data: {
            messages: [
              ...history,
              { type: 'ai', id: 'tail', content: 'draft' },
            ],
          },
        })
      );
      expect(terminal).toEqual([]);
      const before = f.session.getSnapshot().messages;
      const scans = await scansDuring(async () => {
        f.streams[0].finish();
        expect(await run).toBe('success');
      });
      const after = f.session.getSnapshot().messages;
      expect(before.at(-1)?.content).toBe('draft response');
      expect(after.at(-1)).toMatchObject({
        content: 'draft',
        delivery: { phase: 'complete', outcome: 'success' },
      });
      expect(after[0]).toBe(before[0]);
      expect(ɵsameMessageHistory(before, after)).toBe(true);
      expect(scans).toEqual([]);
    } finally {
      f.session.dispose();
    }
  });

  it.each([false, true])(
    'reuses checked tool history (missing result %s)',
    async (missing) => {
      const f = controlledSession();
      const messages = history.flatMap((_, index) => {
        const id = 'call-' + index;
        return [
          {
            type: 'ai',
            id: 'request-' + index,
            content: '',
            tool_calls: [{ id, name: 'search', args: {} }],
          },
          {
            type: 'tool',
            id: 'result-' + index,
            tool_call_id: id,
            content: 'ok',
          },
        ];
      });
      if (missing) messages.pop();
      f.getHistory.mockResolvedValue([saved('start', messages)]);
      try {
        await f.session.load?.();
        const result = f.session.submit(null);
        await f.started();
        await f.emit(chunk('tail', 'A'));
        const before = f.session.getSnapshot().toolCalls;
        expect(before).toHaveLength(size);
        expect(before.at(-1)?.status).toBe(missing ? 'pending' : 'complete');
        const scans = await scansDuring(() => f.emit(chunk('tail', 'B')));
        expect(f.session.getSnapshot().toolCalls).toBe(before);
        expect(scans).toEqual([]);
        await f.emit({
          type: 'values',
          data: {
            messages: [
              { type: 'ai', id: 'tail', content: 'AB' },
              {
                type: 'tool',
                id: 'result-' + (size - 1),
                tool_call_id: 'call-' + (size - 1),
                content: 'ok',
              },
            ],
          },
        });
        expect(f.session.getSnapshot().toolCalls.at(-1)?.status).toBe(
          'complete'
        );
        f.streams[0].finish();
        expect(await result).toBe('success');
      } finally {
        f.session.dispose();
      }
    }
  );

  it('invalidates history sharing when a frame changes an earlier row and the tail', async () => {
    const f = controlledSession();
    f.getHistory.mockResolvedValue([saved('start', history)]);
    try {
      await f.session.load?.();
      const result = f.session.submit(null);
      await f.started();
      await f.emit(chunk('tail', 'A'));
      await f.emit(chunk('tail', 'B'));
      const before = f.session.getSnapshot().messages;
      await f.emit({
        type: 'values',
        data: {
          messages: [
            ...history.map((item, index) =>
              index === 3 ? { ...item, name: 'reviewer' } : item
            ),
            { type: 'ai', id: 'tail', content: 'ABC' },
          ],
        },
      });
      const after = f.session.getSnapshot().messages;
      expect(ɵsameMessageHistory(before, after)).toBe(false);
      expect(after[3].name).toBe('reviewer');
      expect(before[3].name).toBeUndefined();
      expect(after.at(-1)?.content).toBe('ABC');
      f.streams[0].finish();
      expect(await result).toBe('success');
    } finally {
      f.session.dispose();
    }
  });

  it.each([false, true])(
    'avoids repeated history scans across turns (reasoning %s)',
    async (reasoning) => {
      const f = controlledSession();
      f.getHistory.mockResolvedValue([saved('start', history)]);
      try {
        await f.session.load?.();
        const rows = [...history];
        for (const turn of [0, 1]) {
          const id = 'tail-' + turn;
          const result = f.session.submit(null);
          await f.started(turn);
          if (reasoning) await f.emit(chunk(id, '', 'Plan'), turn);
          // A metadata-only frame can publish the same transcript twice.
          await f.emit(chunk(id, ''), turn);
          const first = await scansDuring(() => f.emit(chunk(id, 'A'), turn));
          expect(first).toEqual([]);
          const before = f.session.getSnapshot().messages;
          const scans = await scansDuring(() => f.emit(chunk(id, 'B'), turn));
          const after = f.session.getSnapshot().messages;
          expect(before.at(-1)?.content).toBe('A');
          expect(after.at(-1)?.content).toBe('AB');
          expect(after[0]).toBe(before[0]);
          expect(ɵsameMessageHistory(before, after)).toBe(true);
          if (reasoning) {
            expect(after.at(-1)?.reasoningDurationMs).toEqual(
              expect.any(Number)
            );
            expect(after.at(-1)?.reasoningDurationMs).toBe(
              before.at(-1)?.reasoningDurationMs
            );
          }
          expect(scans).toEqual([]);
          rows.push({
            type: 'ai',
            id,
            content: 'AB',
            ...(reasoning ? { reasoning: 'Plan' } : {}),
          });
          await f.emit({ type: 'values', data: { messages: rows } }, turn);
          f.streams[turn].finish();
          expect(await result).toBe('success');
        }
      } finally {
        f.session.dispose();
      }
    }
  );
});
