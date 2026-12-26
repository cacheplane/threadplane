import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { Chat } from './index';

afterEach(cleanup);

const message = (id: string, content: string) =>
  Object.freeze({
    id,
    role: 'assistant',
    content,
    delivery: completeDelivery(id, 'success'),
  }) as unknown as Message;
const idle = (...messages: Message[]) =>
  Object.freeze({ status: 'idle', messages, toolCalls: [] }) as AgentSnapshot;

describe.each([
  ['CRLF', '```js\r\nfirst();\r\nsecond();\r\n```'],
  ['U+2028 in the opener', '```js\u2028\nfirst();\nsecond();\n```'],
  ['U+2029 in the opener', '```js\u2029\nfirst();\nsecond();\n```'],
])('fenced code in the transcript with %s', (_, content) => {
  it('renders the code block and the messages that follow it', () => {
    const block = message('a', content);
    let snapshot = idle(block);
    const listeners = new Set<() => void>();
    const session = {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      submit: async () => 'success',
      stop: async () => undefined,
      dispose: async () => undefined,
    } as unknown as AgentSession;
    const view = render(<Chat session={session} />);
    expect(view.container.querySelector('pre code')?.textContent).toBe(
      'first();\nsecond();'
    );

    act(() => {
      snapshot = idle(block, message('b', 'A later answer'));
      for (const listener of [...listeners]) listener();
    });
    expect(view.container.querySelector('pre code')).not.toBeNull();
    expect(view.container.textContent).toContain('A later answer');
  });
});

const answer = [
  'Before.',
  '',
  '```js',
  'first();',
  'second();',
  '```',
  '',
  '```threadplane-ui-v1',
  'const a = 1;',
  '',
  '<A />',
  '```',
  'After.',
].join('\n');

/** Streams the chunks as one message, then completes it. */
function stream(chunks: readonly string[], authorized: boolean, seen: (view: HTMLElement) => void) {
  const listeners = new Set<() => void>();
  let snapshot = idle();
  const publish = (content: string, streaming: boolean) =>
    act(() => {
      snapshot = Object.freeze({
        status: streaming ? 'running' : 'idle',
        messages: [
          {
            ...message('a', content),
            delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
          },
        ],
        toolCalls: [],
      }) as AgentSnapshot;
      for (const listener of [...listeners]) listener();
    });
  const session = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    submit: async () => 'success',
    stop: async () => undefined,
    dispose: async () => undefined,
  } as unknown as AgentSession;
  const { container } = render(
    <Chat
      session={session}
      generativeUi={{
        intelligentUi: {
          accepts: () => authorized,
          parts: createMessageParts,
          render: ({ part }) => (
            <output data-block={part.key} data-phase={part.phase}>{part.source}</output>
          ),
        },
      }}
    />
  );
  let content = '';
  for (const chunk of chunks) {
    publish((content += chunk), true);
    seen(container);
  }
  publish(content, false);
  return container;
}

describe.each([
  ['LF', '\n'],
  ['CRLF', '\r\n'],
  ['a lone CR', '\r'],
])('fences whose lines end in %s', (_name, eol) => {
  const text = answer.replaceAll('\n', eol);
  // Every CR ends a chunk, so each LF of a CRLF starts the next one.
  const cuts = text.split(/(?<=\r)/);
  describe.each([
    ['whole', [text]],
    ['character by character', [...text]],
    ['cut after each CR', cuts],
  ])('%s', (_cut, chunks) => {
    const code = (view: HTMLElement) =>
      [...view.querySelectorAll('pre code')].map((node) => node.textContent);

    it('shows an ordinary code block and an interactive one', () => {
      const view = stream(chunks, true, (now) => {
        // Not for one moment is the interactive block a code block.
        expect(now.querySelectorAll('pre').length).toBeLessThanOrEqual(1);
        expect(now.querySelector('pre')?.textContent ?? '').not.toContain('const a');
        expect(now.querySelectorAll('[data-block]').length).toBeLessThanOrEqual(1);
      });
      expect(code(view)).toEqual(['first();\nsecond();']);
      const blocks = view.querySelectorAll('[data-block]');
      expect(blocks).toHaveLength(1);
      expect(blocks[0].getAttribute('data-block')).toBe('0:0');
      expect(blocks[0].getAttribute('data-phase')).toBe('complete');
      expect(blocks[0].textContent).toBe('const a = 1;\n\n<A />');
      expect([...view.querySelectorAll('p')].map((node) => node.textContent)).toEqual([
        'Before.',
        'After.',
      ]);
    });

    it('shows both as code in a message that is not authorized', () => {
      const view = stream(chunks, false, () => undefined);
      expect(code(view)).toEqual(['first();\nsecond();', 'const a = 1;\n\n<A />']);
      expect(view.querySelector('[data-block]')).toBeNull();
    });
  });
});
