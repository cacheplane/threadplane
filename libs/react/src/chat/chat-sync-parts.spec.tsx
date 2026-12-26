import { cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
// Imported statically and handed over. Nothing in this file awaits a load:
// each spec file has its own module graph, so the tracker is never "warm".
import { createMessageParts } from '@threadplane/content/message-parts';
import { Chat, MessageList, type MessageAnswerUi } from './index';

afterEach(cleanup);

const SOURCE = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';
const CONTENT = `Before.\n\n\`\`\`answer-ui-v1\n${SOURCE}\n\`\`\`\n\nAfter.`;
const snapshot: AgentSnapshot = {
  status: 'idle',
  messages: [
    {
      id: 'm',
      role: 'assistant',
      content: CONTENT,
      delivery: completeDelivery('g', 'success'),
    } as Message,
  ],
  toolCalls: [],
};
const session = {
  getSnapshot: () => snapshot,
  subscribe: () => () => undefined,
  submit: async () => undefined,
  stop: async () => undefined,
} as unknown as AgentSession;
const slot: MessageAnswerUi = {
  accepts: () => true,
  render: ({ part }) => <section data-block={part.key} />,
};

describe('interactive blocks without waiting for the tracker to load', () => {
  it('MessageList shows the block of rows projected once by a projector that was handed the tracker', () => {
    const content = createMessageContent({
      answerUi: () => true,
      parts: createMessageParts,
    });
    const view = render(
      <MessageList
        rows={content.project(snapshot)}
        generativeUi={{ answerUi: slot }}
      />
    );
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
    expect(view.container.querySelector('pre')).toBeNull();
    expect(view.container.textContent).not.toContain('function Answer');
  });

  it('MessageList never gets the block of rows projected once without it', async () => {
    // The trap the option exists for: one projection, nothing listening.
    const content = createMessageContent({ answerUi: () => true });
    const view = render(
      <MessageList
        rows={content.project(snapshot)}
        generativeUi={{ answerUi: slot }}
      />
    );
    await vi.dynamicImportSettled();
    expect(view.container.querySelector('[data-block]')).toBeNull();
    expect(view.container.textContent).not.toContain('function Answer');
  });

  it('Chat renders the block in its first render, on a server too, when answerUi.parts is set', () => {
    const ui = (
      <Chat
        session={session}
        generativeUi={{ answerUi: { ...slot, parts: createMessageParts } }}
      />
    );
    const html = renderToString(ui);
    expect(html).toContain('data-block="0:0"');
    expect(html).not.toContain('function Answer');
    expect(renderToString(ui)).toBe(html);
    const view = render(ui);
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
  });
});
