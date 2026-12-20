import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { completeDelivery } from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { MessageList } from './message-list.js';

// Exercise the browser condition in the Node test runner.
vi.mock('#chat-renderer', () => import('./lazy-render-spec.js'));

afterEach(cleanup);

it('shows the skeleton during the first import and renders the newest spec', async () => {
  const content = createMessageContent();
  const rows = (text: string) =>
    content.project({
      status: 'idle',
      toolCalls: [],
      messages: [
        {
          id: 'a',
          role: 'assistant',
          delivery: completeDelivery('g', 'success'),
          content: JSON.stringify({
            root: 'line',
            elements: { line: { type: 'Line', props: { text } } },
          }),
        },
      ],
    });
  const chat = (text: string) => (
    <MessageList
      rows={rows(text)}
      generativeUi={{
        skeletonLabel: 'Loading view',
        registry: { Line: (view) => <p>{String(view.props['text'])}</p> },
      }}
    />
  );
  const view = render(chat('Old value'));
  expect(view.getByRole('status').textContent).toBe('Loading view');
  view.rerender(chat('Updated value'));
  await view.findByText('Updated value');
  expect(view.queryByText('Old value')).toBeNull();
  expect(view.queryByRole('status')).toBeNull();
});
