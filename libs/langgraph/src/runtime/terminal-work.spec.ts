import { describe, expect, it } from 'vitest';
import { saved } from './testing/checkpoint-fixture';
import { controlledSession } from './testing/controlled-session';
import { measureTranscriptWork } from './testing/transcript-work';

type Case =
  | 'full'
  | 'shorter'
  | 'replacement'
  | 'correction'
  | 'tail'
  | 'tail replacement';

async function complete(size: number, kind: Case) {
  const f = controlledSession();
  const history = Array.from({ length: size }, (_, i) => ({
    id: 'history-' + i,
    type: i % 2 ? 'human' : 'ai',
    content: 'saved ' + i,
  }));
  const tail = { id: 'tail', type: 'ai', content: 'answer' };
  const rows = kind.startsWith('tail') ? [tail] : [...history, tail];
  if (kind === 'correction') rows[3] = { ...rows[3], content: 'corrected' };
  f.getHistory.mockResolvedValue([saved('start', history)]);
  try {
    await f.session.load?.();
    const run = f.session.submit(null);
    await f.started();
    await f.emit({
      type: 'messages',
      messageMetadata: { langgraph_node: 'model' },
      messages: [
        {
          id: tail.id,
          type: 'AIMessageChunk',
          content:
            kind === 'shorter'
              ? 'answer plus extra'
              : kind.endsWith('replacement')
              ? 'draft'
              : tail.content,
        },
      ],
    });
    const before = f.session.getSnapshot().messages;
    // Indexed loops over the wire frame bypass the array method probes.
    // Bound them independently, including when only the tail is supplied.
    let wireReads = 0;
    const messages = new Proxy(rows, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) wireReads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const values = await measureTranscriptWork(size, () =>
      f.emit({ type: 'values', data: { messages } })
    );
    const eof = await measureTranscriptWork(size, async () => {
      f.streams[0].finish();
      return run;
    });
    expect(eof.result).toBe('success');
    const after = f.session.getSnapshot().messages;
    expect(after).toHaveLength(size + 1);
    expect(after.at(-1)).toMatchObject({
      id: tail.id,
      content: tail.content,
      delivery: { phase: 'complete', outcome: 'success' },
    });
    for (let i = 0; i < size; i++) {
      if (kind === 'correction' && i === 3) {
        expect(after[i]).toMatchObject({
          id: history[i].id,
          content: 'corrected',
        });
      } else if (after[i] !== before[i]) {
        throw new Error('Replaced unchanged message at index ' + i);
      }
    }
    return { values, eof, wireReads };
  } finally {
    f.session.dispose();
  }
}

describe.sequential('terminal transcript work', () => {
  it('counts short circuits, copies and locks, then restores the probes on error', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: 'history-' + i }));
    const original = Array.prototype.map;
    const freeze = Object.freeze;
    const work = await measureTranscriptWork(10, async () => {
      rows.findIndex((row) => row.id === 'history-1');
      const copy = [...rows];
      Object.freeze({ id: 'tail', generation: 'run' });
      return copy;
    });
    expect(work.visits).toBe(12);
    expect(work.locks).toBe(1);
    expect(work.result).toEqual(rows);
    await expect(
      measureTranscriptWork(10, async () => {
        throw new Error('aborted');
      })
    ).rejects.toThrow('aborted');
    expect(Array.prototype.map).toBe(original);
    expect(Object.freeze).toBe(freeze);
  });

  for (const size of [100, 1_000, 10_000]) {
    for (const kind of [
      'full',
      'shorter',
      'replacement',
      'correction',
      'tail',
      'tail replacement',
    ] as const) {
      it(`bounds ${kind} completion with ${size} prior messages`, async () => {
        const { values, eof, wireReads } = await complete(size, kind);
        const length = size + 1;
        // Frame normalization and token usage each read the wire rows once.
        expect(wireReads).toBeLessThanOrEqual(
          2 * (kind.startsWith('tail') ? 1 : length)
        );
        // One large projection iterator. A correction may also copy, check
        // reasoning and republish the rows. Numeric loops are separate.
        const valuesLimit = kind.startsWith('tail')
          ? 0
          : kind === 'correction'
          ? 4 * length
          : length;
        expect(values.visits).toBeLessThanOrEqual(valuesLimit);
        expect(eof.visits).toBe(0);
        expect(values.locks + eof.locks).toBeLessThanOrEqual(
          kind === 'correction' ? length : 1
        );
      });
    }
  }
});
