import { describe, expect, it, vi } from 'vitest';
import type { ToolCall } from '@threadplane/core';
import { initialMessageState, reduceMessages } from './message-reducer';
import { ownMessage } from './ownership';
import {
  finalizeProjection,
  projectStream,
  type StreamProjection,
} from './stream-projection';

const user = { type: 'human', id: 'user', content: 'Work' };
const call = (id: string) => ({ id, name: 'work', args: { id } });
const assistant = (id: string, ids?: string[], content = '') => ({
  type: 'ai',
  id,
  content,
  ...(ids === undefined ? {} : { tool_calls: ids.map(call) }),
});
const projection = (): StreamProjection => ({
  generation: 'run',
  userId: user.id,
  baselineIds: new Set<string>(),
  sawAssistant: false,
  terminal: false,
  paused: false,
  canonical: [],
});
function start(messages: unknown[] = [assistant('step', ['c1'])]) {
  return projectStream(initialMessageState(), projection(), {
    type: 'values',
    data: { messages: [user, ...messages] },
  });
}

describe('terminal message batches', () => {
  it('keeps the aligned prefix optimization and completes uncovered rows', () => {
    let state = initialMessageState();
    for (const id of ['row-1', 'row-2', 'row-3']) {
      state = reduceMessages(state, {
        type: 'message',
        mode: 'delta',
        message: {
          id,
          role: 'assistant',
          content: 'saved',
          delivery: { phase: 'streaming', generation: 'run' },
        },
      });
    }
    const prefix = state.messages.slice(0, 2);
    const writes = vi.spyOn(Map.prototype, 'set');
    try {
      const final = finalizeProjection(
        state,
        { ...projection(), canonical: prefix },
        'run'
      );
      expect(final.canonical).toHaveLength(2);
      expect(final.messages.every((m) => m.delivery.phase === 'complete')).toBe(
        true
      );
      expect(
        writes.mock.calls.filter(
          ([key]) => typeof key === 'string' && key.startsWith('row-')
        )
      ).toHaveLength(0);
    } finally {
      writes.mockRestore();
    }
  });

  const baseline = (id: string) =>
    ownMessage({
      id,
      role: 'assistant',
      content: 'history',
      delivery: { generation: id, phase: 'complete', outcome: 'success' },
    });

  it('does not walk history for tool results without a pending call', () => {
    let roleReads = 0;
    const saved = {
      ...baseline('saved'),
      get role() {
        roleReads++;
        return 'assistant' as const;
      },
    };
    const result = projectStream(
      { ...initialMessageState(), messages: [saved] },
      { ...projection(), baselineIds: new Set(['saved']) },
      {
        type: 'messages',
        messageMetadata: {},
        messages: [{ type: 'AIMessageChunk', id: 'tail', content: 'A' }],
      }
    );
    expect(result.state.messages.at(-1)?.content).toBe('A');
    expect(roleReads).toBe(0);
  });

  it('avoids per-ID maps for an ordered snapshot and its first replay', () => {
    const history = Array.from({ length: 32 }, (_, i) => baseline('row-' + i));
    let state = initialMessageState();
    for (const message of history)
      state = reduceMessages(state, {
        type: 'message',
        mode: 'snapshot',
        message,
      });
    const set = vi.spyOn(Map.prototype, 'set');
    try {
      const terminal = projectStream(
        state,
        { ...projection(), baselineIds: new Set(history.map((m) => m.id)) },
        {
          type: 'values',
          data: {
            messages: history.map((m, i) =>
              assistant(m.id, undefined, i === 17 ? 'corrected' : m.content)
            ),
          },
        }
      );
      const final = finalizeProjection(terminal.state, terminal.projection);
      const writes = set.mock.calls.filter(
        ([key]) => typeof key === 'string' && key.startsWith('row-')
      );
      expect(writes).toHaveLength(0);
      expect(final.messages[17].content).toBe('corrected');
      expect(final.canonical).toHaveLength(history.length);
    } finally {
      set.mockRestore();
    }
  });

  it('does not rebuild baseline membership for an aligned transcript plus a new tail', () => {
    const history = Array.from({ length: 256 }, (_, i) => baseline(String(i)));
    const baselineIds = new Set(history.map((m) => m.id));
    const iterations = vi.spyOn(baselineIds, Symbol.iterator);
    const result = projectStream(
      { ...initialMessageState(), messages: history },
      { ...projection(), baselineIds },
      {
        type: 'values',
        data: {
          messages: [
            ...history.map((m) => assistant(m.id, undefined, m.content)),
            assistant('tail', undefined, 'reply'),
          ],
        },
      }
    );
    expect(result.state.messages.at(-1)?.content).toBe('reply');
    expect(iterations).not.toHaveBeenCalled();
  });

  it('shares the owned history with terminal candidates and still locks each generation', () => {
    const history = Array.from({ length: 256 }, (_, i) => baseline(String(i)));
    const before = {
      ...initialMessageState(),
      messages: Object.freeze(history),
    };
    const terminal = projectStream(
      before,
      { ...projection(), baselineIds: new Set(history.map((m) => m.id)) },
      {
        type: 'values',
        data: {
          messages: history.map((m) => assistant(m.id, undefined, m.content)),
        },
      }
    );
    const candidates = terminal.projection.canonical;
    expect(candidates).toHaveLength(history.length);
    expect(candidates.every((message, i) => message === history[i])).toBe(true);
    const final = finalizeProjection(terminal.state, terminal.projection);
    expect(final.messages).toBe(before.messages);
    expect(final.canonical).toEqual(
      history.map(({ id }) => ({ id, generation: id }))
    );
    expect(finalizeProjection(final, terminal.projection)).toBe(final);
  });

  it('retains the first completed step and the last correction across duplicate candidates', () => {
    const first = projectStream(initialMessageState(), projection(), {
      type: 'values',
      data: { messages: [assistant('a', undefined, 'first')] },
    });
    const next = projectStream(first.state, first.projection, {
      type: 'values',
      data: {
        messages: [
          assistant('a', undefined, 'second'),
          assistant('a', undefined, 'third'),
          assistant('b', undefined, 'next'),
        ],
      },
    });
    expect(next.state.messages[0].content).toBe('second');
    expect(next.state.messages[0].delivery.phase).toBe('complete');
    const final = finalizeProjection(next.state, next.projection);
    expect(final.messages.map((m) => m.content)).toEqual(['third', 'next']);
    expect(final.canonical.map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('replays a retained candidate if a later snapshot changes the same row before EOF', () => {
    const old = baseline('old');
    const terminal = projectStream(
      { ...initialMessageState(), messages: [old] },
      { ...projection(), baselineIds: new Set([old.id]) },
      {
        type: 'values',
        data: { messages: [assistant('old', undefined, 'history')] },
      }
    );
    const later = projectStream(terminal.state, terminal.projection, {
      type: 'messages',
      messages: [assistant('old', undefined, 'updated')],
    });
    expect(later.state.messages[0].content).toBe('updated');
    expect(
      finalizeProjection(later.state, later.projection).messages[0]
    ).toEqual(old);
  });

  it('keeps same-text metadata corrections and finalized tool calls on historical rows', () => {
    const old = baseline('old');
    const terminal = projectStream(
      { ...initialMessageState(), messages: [old] },
      { ...projection(), baselineIds: new Set([old.id]) },
      {
        type: 'values',
        data: {
          messages: [
            {
              ...assistant('old', ['c1'], old.content),
              reasoning: 'revised',
              name: 'reviewer',
              additional_kwargs: { citations: [{ title: 'Source' }] },
            },
          ],
        },
      }
    );
    const final = finalizeProjection(terminal.state, terminal.projection);
    expect(final.messages[0]).toMatchObject({
      reasoning: 'revised',
      citations: [{ title: 'Source' }],
      name: 'reviewer',
      toolCallIds: ['c1'],
      delivery: old.delivery,
    });
    expect(final.toolCalls).toMatchObject([{ id: 'c1', status: 'pending' }]);
  });

  it('bounds history lookups while committing the final response and corrections', () => {
    const history = Array.from({ length: 256 }, (_, i) =>
      assistant(String(i), undefined, 'history')
    );
    let reads = 0;
    const messages = history.map(({ id, content }) => ({
      get id() {
        reads++;
        return id;
      },
      role: 'assistant' as const,
      content,
      delivery: {
        generation: id,
        phase: 'complete',
        outcome: 'success',
      } as const,
    }));
    const before = {
      ...initialMessageState(),
      messages: Object.freeze(messages),
    };
    const running = projectStream(
      before,
      {
        ...projection(),
        baselineIds: new Set(history.map((message) => message.id)),
      },
      {
        type: 'messages',
        messageMetadata: {},
        messages: [{ type: 'AIMessageChunk', id: 'tail', content: 'draft' }],
      }
    );
    reads = 0;
    const terminal = projectStream(running.state, running.projection, {
      type: 'values',
      data: {
        messages: [
          ...history,
          assistant('1', undefined, 'corrected'),
          assistant('tail', undefined, 'final'),
        ],
      },
    });
    const final = finalizeProjection(terminal.state, terminal.projection);
    expect(reads).toBeLessThan(history.length * 16);
    expect(final.messages[0]).toBe(messages[0]);
    expect(final.messages[1].content).toBe('corrected');
    expect(final.messages.at(-1)?.content).toBe('final');
    expect(running.state.messages.at(-1)?.content).toBe('draft');
    expect(messages[1].content).toBe('history');
    expect(final.canonical).toHaveLength(history.length + 1);
    expect(Object.isFrozen(final.messages)).toBe(true);
    expect(Object.isFrozen(final.canonical)).toBe(true);
    expect(finalizeProjection(final, terminal.projection).messages.at(-1)).toBe(
      final.messages.at(-1)
    );
  });
});

describe('authoritative tool ownership', () => {
  it.each(['Short', ''])(
    'commits mixed canonical text %j exactly and bars late text',
    (finalText) => {
      let current = start([
        { ...assistant('step'), content: [{ text: 'Long answer' }] },
      ]);
      current = projectStream(current.state, current.projection, {
        type: 'values',
        data: {
          messages: [
            {
              ...assistant('step'),
              content: [
                { type: 'output_text', text: finalText },
                { type: 'image', text: 'Hidden' },
              ],
              reasoning: 'Separate',
              additional_kwargs: { citations: [{ title: 'Source' }] },
            },
          ],
        },
      });
      const final = finalizeProjection(current.state, current.projection);
      expect(final.messages.at(-1)).toMatchObject({
        content: finalText,
        reasoning: 'Separate',
        citations: [{ title: 'Source' }],
      });
      const late = projectStream(final, current.projection, {
        type: 'messages',
        messageMetadata: {},
        messages: [{ type: 'AIMessageChunk', id: 'step', content: ['Late'] }],
      });
      expect(late.state.messages.at(-1)?.content).toBe(finalText);
    }
  );

  it('captures terminal citations before finalization and clears omitted canonical metadata', () => {
    const citations = [
      { id: 'source', title: 'Original', extra: { tags: ['original'] } },
    ];
    const before = start([
      { ...assistant('step'), additional_kwargs: { citations } },
    ]);
    expect(before.state.messages[1].citations?.[0].title).toBe('Original');
    citations[0].title = 'Mutated';
    citations[0].extra.tags.push('mutated');
    const final = finalizeProjection(before.state, before.projection);
    expect(final.messages[1].citations?.[0]).toEqual({
      id: 'source',
      index: 1,
      title: 'Original',
      extra: { tags: ['original'] },
    });
    const correction = projectStream(final, before.projection, {
      type: 'values',
      data: { messages: [user, assistant('step', undefined, 'Corrected')] },
    });
    expect(correction.state.messages[1].citations).toBe(
      final.messages[1].citations
    );
    expect(
      finalizeProjection(correction.state, correction.projection).messages[1]
        .citations
    ).toBeUndefined();
  });

  it('leaves pause classification to the aggregate interrupt projector without reading control getters', () => {
    const before = start();
    const next = projectStream(before.state, before.projection, {
      type: 'custom',
      data: {
        get __interrupt__() {
          throw new Error('not a control event');
        },
      },
    });
    expect(next.state).toBe(before.state);
    expect(next.projection).toBe(before.projection);
  });
  it.each([{ ids: [] }, { ids: ['c2'] }])(
    'reconciles one assistant call list to $ids',
    ({ ids }) => {
      const before = start();
      const next = projectStream(before.state, before.projection, {
        type: 'values',
        data: { messages: [user, assistant('step', ids, 'Corrected')] },
      });
      expect(next.state.toolCalls.map((entry) => entry.id)).toEqual(ids);
      expect(next.projection.toolCallIds).toEqual(ids);
      expect(
        finalizeProjection(next.state, next.projection).messages[1]
      ).toMatchObject({
        content: 'Corrected',
        toolCallIds: ids,
      });
      expect(before.state.toolCalls.map((entry) => entry.id)).toEqual(['c1']);
    }
  );

  it('keeps omitted tool metadata and ignores empty chunk defaults', () => {
    const before = start();
    for (const raw of [
      assistant('step'),
      { ...assistant('step', []), type: 'AIMessageChunk' },
    ]) {
      const next = projectStream(before.state, before.projection, {
        type: 'values',
        data: { messages: [user, raw] },
      });
      expect(next.state.toolCalls.map((entry) => entry.id)).toEqual(['c1']);
      expect(next.projection.toolCallIds).toEqual(['c1']);
      expect(next.state.messages[1].toolCallIds).toEqual(['c1']);
    }
  });

  it('preserves earlier distinct assistant steps when correcting a later step', () => {
    const before = start([
      assistant('earlier', ['c0']),
      assistant('later', ['c1']),
    ]);
    const next = projectStream(before.state, before.projection, {
      type: 'values',
      data: { messages: [user, assistant('later', ['c2'])] },
    });
    expect(next.state.toolCalls.map((entry) => entry.id)).toEqual(['c0', 'c2']);
    expect(next.projection.toolCallIds).toEqual(['c0', 'c2']);
    expect(
      next.state.messages.find((entry) => entry.id === 'earlier')?.toolCallIds
    ).toEqual(['c0']);
  });

  it('does not let partial chunks overwrite finalized call ownership before a correction', () => {
    const before = start();
    const chunk = projectStream(before.state, before.projection, {
      type: 'messages',
      messageMetadata: {},
      messages: [
        { ...assistant('step', ['fragment']), type: 'AIMessageChunk' },
      ],
    });
    expect(chunk.projection.toolCallIds).toEqual(['c1']);
    expect(chunk.state.messages[1].toolCallIds).toEqual(['c1']);
    const corrected = projectStream(chunk.state, chunk.projection, {
      type: 'values',
      data: { messages: [user, assistant('step', [])] },
    });
    expect(corrected.state.toolCalls).toEqual([]);
    expect(corrected.projection.toolCallIds).toEqual([]);
  });

  it.each(['running', 'complete', 'error'] as const)(
    'preserves a %s fact across removal and replay',
    (status) => {
      const before = start();
      const fact: ToolCall = {
        ...before.state.toolCalls[0],
        ...(status === 'complete'
          ? { status, result: { saved: true } }
          : status === 'error'
          ? { status, error: 'Saved failure' }
          : { status }),
      };
      const state = reduceMessages(before.state, {
        type: 'tool',
        toolCall: fact,
      });
      const corrected = projectStream(state, before.projection, {
        type: 'values',
        data: { messages: [user, assistant('step', [])] },
      });
      expect(corrected.state.toolCalls).toEqual([fact]);
      expect(corrected.projection.toolCallIds).toEqual([]);
      const replayed = projectStream(corrected.state, corrected.projection, {
        type: 'values',
        data: { messages: [user, assistant('step', ['c1'])] },
      });
      expect(replayed.state.toolCalls).toEqual([fact]);
    }
  );

  it('preserves server settlement evidence even after a corrected assistant in the same batch', () => {
    const before = start();
    const next = projectStream(before.state, before.projection, {
      type: 'values',
      data: {
        messages: [
          user,
          assistant('step', []),
          { type: 'tool', id: 'result', tool_call_id: 'c1', content: 'Saved' },
        ],
      },
    });
    expect(next.state.toolCalls).toMatchObject([
      { id: 'c1', status: 'complete', result: 'Saved' },
    ]);
    expect(next.projection.toolCallIds).toEqual([]);
  });
});

describe('resume projection turn ownership', () => {
  function resumed() {
    const initial = start([assistant('step', ['pending'], 'Waiting')]);
    const state = reduceMessages(
      finalizeProjection(initial.state, initial.projection),
      { type: 'complete', generation: 'run', outcome: 'paused' }
    );
    const next: StreamProjection = {
      ...projection(),
      generation: 'resume',
      baselineIds: new Set(state.messages.map((message) => message.id)),
      resume: { turnIds: ['step'] },
    };
    return { state, projection: next };
  }

  it('retains exact replay delivery but recognizes current terminal pending arguments', () => {
    const before = resumed();
    const next = projectStream(before.state, before.projection, {
      type: 'values',
      data: { messages: [user, assistant('step', ['pending'], 'Waiting')] },
    });
    expect(next.state.messages).toBe(before.state.messages);
    expect(next.projection.terminal).toBe(true);
    expect(next.projection.toolCallIds).toEqual(['pending']);
  });

  it.each(['', 'Changed'])(
    'attributes changed same-ID terminal content %j to resume',
    (content) => {
      const before = resumed();
      const next = projectStream(before.state, before.projection, {
        type: 'values',
        data: { messages: [assistant('step', [], content)] },
      });
      expect(next.state.messages.at(-1)).toMatchObject({
        content,
        delivery: { generation: 'resume', phase: 'streaming' },
      });
      expect(next.projection.sawAssistant).toBe(true);
      expect(
        finalizeProjection(next.state, next.projection).messages.at(-1)?.content
      ).toBe(content);
    }
  );

  it('treats same-ID chunks as new activity and replaces interim text with the terminal correction', () => {
    const before = resumed();
    const delta = projectStream(before.state, before.projection, {
      type: 'messages',
      messageMetadata: {},
      messages: [
        {
          type: 'AIMessageChunk',
          id: 'step',
          content: 'New streaming content',
        },
      ],
    });
    expect(delta.state.messages.at(-1)?.content).toBe('New streaming content');
    expect(delta.state.messages.at(-1)?.delivery).toMatchObject({
      generation: 'resume',
      phase: 'streaming',
    });
    expect(delta.projection.terminal).toBe(false);
    const terminal = projectStream(delta.state, delta.projection, {
      type: 'values',
      data: { messages: [assistant('step', [], 'Final')] },
    });
    expect(
      finalizeProjection(terminal.state, terminal.projection).messages.at(-1)
        ?.content
    ).toBe('Final');
  });

  it('uses captured baseline turn membership when the current user anchor is omitted', () => {
    const before = resumed();
    const withOld = reduceMessages(before.state, {
      type: 'message',
      mode: 'snapshot',
      message: {
        id: 'old',
        role: 'assistant',
        content: '',
        toolCallIds: ['old-call'],
        delivery: before.state.messages[0].delivery,
      },
    });
    const next = projectStream(
      withOld,
      {
        ...before.projection,
        baselineIds: new Set([...before.projection.baselineIds, 'old']),
      },
      {
        type: 'values',
        data: {
          messages: [
            assistant('old', ['old-call']),
            assistant('step', ['pending']),
            { ...user, id: 'next-user' },
            assistant('next', ['next-call']),
          ],
        },
      }
    );
    expect(next.projection.toolCallIds).toEqual(['pending']);
  });
});
