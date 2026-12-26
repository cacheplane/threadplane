import { expect, it, vi } from 'vitest';
import { completeDelivery } from '@threadplane/core';
import { createMessageContent } from './create-message-content.js';

// The tracker's file is not there.
vi.mock('./create-message-parts.js', () => {
  throw TypeError('Failed to fetch dynamically imported module');
});

it('says once why the blocks of authorized messages are shown as code', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const snapshot = {
    status: 'idle' as const,
    messages: [
      {
        id: 'a',
        role: 'assistant' as const,
        content: '```answer-ui-v1\nreturn 1;\n```',
        delivery: completeDelivery('g1', 'success'),
      },
    ],
    toolCalls: [],
  };
  for (let i = 0; i < 2; i++) {
    const content = createMessageContent({ answerUi: () => true });
    const settled = new Promise<void>((done) => content.subscribe?.(done));
    content.project(snapshot);
    await settled;
    const [row] = content.project(snapshot);
    expect(row.presentation.parts.map((part) => part.type)).toEqual([
      'markdown',
    ]);
    content.dispose();
  }
  expect(said).toHaveBeenCalledOnce();
  expect(said.mock.calls[0][0]).toContain('did not load');
  expect(said.mock.calls[0][1]).toBeInstanceOf(Error);
  said.mockRestore();
});
