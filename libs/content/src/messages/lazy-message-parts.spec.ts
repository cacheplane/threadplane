import { describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
// Nothing here may import the tracker: this file pins what a projection is
// before it has loaded. Each spec file has its own module graph.
import { createMessageContent } from './create-message-content.js';
import { loadMessageParts } from './load-message-parts.js';

// Counts how often the tracker module is evaluated: once, when it is loaded.
const tracker = vi.hoisted(() => ({ loads: 0 }));
vi.mock('./create-message-parts.js', async (original) => {
  tracker.loads++;
  return original();
});

const fence = (source: string, close = true) =>
  '```answer-ui-v1\n' + source + (close ? '\n```' : '');
const message = (
  id: string,
  content: string,
  extra: Partial<Message> = {}
): Message =>
  Object.freeze({
    id,
    role: 'assistant',
    content,
    delivery: streamingDelivery('g1'),
    ...extra,
  });
const snapshot = (messages: readonly Message[]): AgentSnapshot =>
  Object.freeze({
    status: 'idle',
    messages: Object.freeze([...messages]),
    toolCalls: Object.freeze([]),
  });
const shape = (row: { presentation: { parts: readonly { key: string }[] } }) =>
  row.presentation.parts.map((part) => part.key);
const blocks = (row: ReturnType<ReturnType<typeof createMessageContent>['project']>[number]) =>
  row.presentation.parts.flatMap((part) =>
    part.type === 'markdown'
      ? (part.markdown.root?.children ?? []).map((child) =>
          child.type === 'code-block' ? `code:${child.language}` : child.type
        )
      : [part.key]
  );

describe('the parts tracker loads on first use', () => {
  // One test: the order of its steps is the lifecycle of the module state.
  it('withholds the fences of an authorized message until the tracker arrives, then projects its parts', async () => {
    const done = completeDelivery('g1', 'success');
    const text = `Before\n\n${fence('return 1;')}\n\nAfter`;

    // Markdown-only and unauthorized transcripts never ask for the tracker.
    const plain = createMessageContent({ answerUi: () => false });
    const listener = vi.fn();
    plain.subscribe?.(listener);
    const [code] = plain.project(snapshot([message('a', text, { delivery: done })]));
    expect(blocks(code)).toEqual(['paragraph', 'code:answer-ui-v1', 'paragraph']);
    createMessageContent().project(snapshot([message('a', text, { delivery: done })]));
    await vi.dynamicImportSettled();
    expect(tracker.loads).toBe(0);

    // A last line that may become the fence is withheld without the tracker.
    const content = createMessageContent({ answerUi: () => true });
    const arrived = vi.fn();
    const unsubscribe = content.subscribe?.(arrived);
    for (const tail of ['Before\n\n```', 'Before\n\n```answer']) {
      const [row] = content.project(snapshot([message('a', tail)]));
      expect(blocks(row)).toEqual(['paragraph']);
    }
    await vi.dynamicImportSettled();
    expect(tracker.loads).toBe(0);

    // The first authorized, tagged message starts the load. Its row is its
    // Markdown, with the program source withheld and raw content for Copy.
    const streaming = snapshot([message('a', `Before\n\n${fence('return 1;', false)}`)]);
    vi.useFakeTimers();
    const [waiting] = content.project(streaming);
    try {
      expect(shape(waiting)).toEqual(['md:0']);
      expect(blocks(waiting)).toEqual(['paragraph']);
      expect(waiting.markdown.root?.children).toHaveLength(2);
      expect(waiting.presentation.copyText).toBe(waiting.message.content);
      // Idempotent while nothing changed.
      expect(content.project(streaming)).toBe(content.project(streaming));
      const removed = createMessageContent({ answerUi: () => true });
      removed.project(streaming);
      removed.dispose();
      // Keep the import pending by advancing the clock before the next microtask.
      vi.advanceTimersByTime(29_999);
      expect(arrived).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(1);
      expect(arrived).toHaveBeenCalledOnce();
      expect(blocks(content.project(streaming)[0])).toEqual(['paragraph', 'code:answer-ui-v1']);
    } finally {
      vi.useRealTimers();
    }

    await loadMessageParts();
    expect(arrived).toHaveBeenCalledTimes(2);
    expect(listener).not.toHaveBeenCalled();

    // The same snapshot now projects the block, and the prose kept its key.
    const [tracked] = content.project(streaming);
    expect(shape(tracked)).toEqual(['md:0', '0:0']);
    expect(tracked).not.toBe(waiting);
    const [finished] = content.project(snapshot([message('a', text, { delivery: done })]));
    expect(shape(finished)).toEqual(['md:0', '0:0', 'md:1']);
    expect(finished.presentation.copyText).toBe('Before\n\nAfter');

    // A projection depends on its projector alone, never on what the process
    // has loaded: a new projector starts as the first one did, so a server
    // that has rendered before and a browser that has not agree.
    const later = createMessageContent({ answerUi: () => true });
    const again = vi.fn();
    later.subscribe?.(again);
    const whole = snapshot([message('b', text, { delivery: done })]);
    const [first] = later.project(whole);
    expect(shape(first)).toEqual(['md:0']);
    expect(blocks(first)).toEqual(['paragraph', 'paragraph']);
    expect(first.presentation.copyText).toBe(text);
    await loadMessageParts();
    await Promise.resolve();
    expect(again).toHaveBeenCalledTimes(1);
    expect(shape(later.project(whole)[0])).toEqual(['md:0', '0:0', 'md:1']);
    expect(tracker.loads).toBe(1);

    // Handed the loaded tracker, a projector has its parts at once.
    const handed = createMessageContent({
      answerUi: () => true,
      parts: await loadMessageParts(),
    });
    expect(shape(handed.project(whole)[0])).toEqual(['md:0', '0:0', 'md:1']);
    // A reply saved before the block language had its present name.
    const saved = text.replace('answer-ui-v1', 'threadplane-ui-v1');
    const [old] = handed.project(snapshot([message('c', saved, { delivery: done })]));
    expect(shape(old)).toEqual(['md:0', '0:0', 'md:1']);
    expect(old.presentation.copyText).toBe('Before\n\nAfter');
    handed.dispose();

    unsubscribe?.();
    content.dispose();
    later.dispose();
    plain.dispose();
  });
});
