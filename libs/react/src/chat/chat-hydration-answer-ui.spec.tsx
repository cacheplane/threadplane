import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  completeDelivery,
  type AgentSession,
  type AgentSnapshot,
} from '@threadplane/core';

const snapshot: AgentSnapshot = {
  status: 'idle',
  toolCalls: [],
  messages: [
    {
      id: 'a',
      role: 'assistant',
      content: 'Before.\n\n```answer-ui-v1\nfunction Answer() {}\n```',
      delivery: completeDelivery('g', 'success'),
    },
  ],
};
const session = {
  getSnapshot: () => snapshot,
  subscribe: () => () => undefined,
} as unknown as AgentSession;
const page = async () => {
  const { Chat } = await import('./index');
  return (
    <Chat
      session={session}
      generativeUi={{ answerUi: { parts: createMessageParts } }}
    />
  );
};

it('hydrates a block the server rendered', async () => {
  // This test runner resolves `#chat-renderer` as a server does.
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = renderToString(await page());
  const button = container.querySelector(
    '.tp-chat-generative-ui__waiting button'
  );
  expect(button?.textContent).toBe('Run');

  // The same page in a browser, where the block is a file of its own.
  vi.resetModules();
  vi.doMock('#chat-renderer', () => import('./lazy-render-spec.js'));
  const onRecoverableError = vi.fn();
  const client = await page();
  const root = await act(async () =>
    hydrateRoot(container, client, { onRecoverableError })
  );
  await act(() => vi.dynamicImportSettled());
  expect(onRecoverableError).not.toHaveBeenCalled();
  // React keeps what the server sent.
  expect(
    container.querySelector('.tp-chat-generative-ui__waiting button')
  ).toBe(button);
  act(() => root.unmount());
}, 20_000);
