import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  completeDelivery,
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
