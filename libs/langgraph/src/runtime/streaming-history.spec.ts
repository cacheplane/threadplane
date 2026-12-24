import { ɵsameMessageHistory } from '@threadplane/core';
import { describe, expect, it, vi } from 'vitest';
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

// Count operations on large transcript and tool arrays during a single delta.
async function scansDuring(emit: () => Promise<void>) {
  const scans: string[] = [];
  const methods = [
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
