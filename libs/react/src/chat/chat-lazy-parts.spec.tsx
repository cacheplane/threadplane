import { act, cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
// Nothing here may load the parts tracker up front: this file pins what Chat
// shows before it arrives. Each spec file has its own module graph.
import { Chat } from './index';

afterEach(cleanup);

const SOURCE = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';
const CONTENT = `Before.\n\n\`\`\`threadplane-ui-v1\n${SOURCE}\n\`\`\`\n\nAfter.`;

function session(messages: readonly Message[]): AgentSession {
  const current: AgentSnapshot = { status: 'idle', messages, toolCalls: [] };
  return {
    getSnapshot: () => current,
    subscribe: () => () => undefined,
    submit: async () => undefined,
    stop: async () => undefined,
  } as unknown as AgentSession;
}
const assistant = (content: string, streaming = false): Message => ({
  id: 'm',
  role: 'assistant',
  content,
  delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
});

describe('Chat before the parts tracker has loaded', () => {
  // One test: the tracker loads once for the module graph of this file.
  it('withholds the fence, never shows program source, then renders the block with no new snapshot', async () => {
    const load = vi.fn();
    // A last line that may become the fence is withheld without the tracker.
    const bare = render(
      <Chat
        session={session([assistant('Before.\n\n```', true)])}
        generativeUi={{
          intelligentUi: { accepts: () => true, render: () => <section data-block="" /> },
        }}
      />
    );
    expect(bare.container.querySelector('pre')).toBeNull();
    expect(bare.container.textContent).toContain('Before.');
    cleanup();

    const ui = (
      <Chat
        session={session([assistant(CONTENT)])}
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            render: ({ part }) => {
              load();
              return <section data-block={part.key} />;
            },
          },
        }}
      />
    );
    // What a server sends before this process has ever loaded the tracker.
    const cold = renderToString(ui);
    expect(cold).toContain('Before.');
    expect(cold).not.toContain('data-block');
    expect(cold).not.toContain('function Answer');
    load.mockClear();
    const view = render(ui);
    // First paint: the prose on both sides, no code block, no block yet.
    expect(view.container.textContent).toContain('Before.');
    expect(view.container.textContent).toContain('After.');
    expect(view.container.textContent).not.toContain('function Answer');
    expect(view.container.querySelector('pre')).toBeNull();
    expect(view.container.querySelector('[data-block]')).toBeNull();
    expect(load).not.toHaveBeenCalled();

    // The tracker arrives. The session publishes nothing new.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
    expect(view.container.textContent).not.toContain('function Answer');
    expect(view.container.querySelector('pre')).toBeNull();
    const body = view.container.querySelector('.tp-chat-message__body');
    expect(
      [...(body?.children ?? [])].map((node) =>
        node.matches('.tp-markdown') ? 'markdown' : node.getAttribute('data-kind')
      )
    ).toEqual(['markdown', 'intelligent-ui', 'markdown']);

    // A first render is the same once the process has loaded the tracker: a
    // server that has rendered before and a browser that has not agree, so
    // hydration finds the markup it expects.
    expect(renderToString(ui)).toBe(cold);
    cleanup();
    const warm = render(ui);
    expect(warm.container.querySelector('[data-block]')).toBeNull();
    expect(warm.container.textContent).not.toContain('function Answer');
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(warm.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
  });
});
