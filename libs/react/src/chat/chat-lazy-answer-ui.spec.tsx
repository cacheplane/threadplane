import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  type AgentSession,
  type AgentSnapshot,
} from '@threadplane/core';
import { Chat, type ChatProps } from './index';

// Exercise the browser condition in the Node test runner.
vi.mock('#chat-renderer', () => import('./lazy-render-spec.js'));
// The module that brings the built-in renderer is asked for with the block.
const loaded = vi.hoisted(() => vi.fn());
vi.mock('@threadplane/answer-ui/react/chat', () => {
  loaded();
  return { answerUi: () => ({ render: () => <section>Program</section> }) };
});

afterEach(cleanup);
const register = vi.fn();

const show = async (content: string, props: Partial<ChatProps> = {}) => {
  const snapshot: AgentSnapshot = {
    status: 'idle',
    toolCalls: [],
    messages: [
      {
        id: 'a',
        role: 'assistant',
        content,
        delivery: completeDelivery('g', 'success'),
      },
    ],
  };
  const session = {
    answerUiControls: { version: 1, register },
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
  } as unknown as AgentSession;
  const view = render(<Chat session={session} {...props} />);
  await act(() => vi.dynamicImportSettled());
  return view;
};
const BLOCK = 'Before.\n\n```answer-ui-v1\nfunction Answer() {}\n```';

it('loads the block code with the first block and not for other messages', async () => {
  await show('Text.\n\n```ts\nconst a = 1;\n```');
  const off = await show(BLOCK, { generativeUi: { answerUi: false } });
  expect(off.container.querySelector('pre')?.textContent).toContain('Answer');
  expect(loaded).not.toHaveBeenCalled();
  expect(register).not.toHaveBeenCalled();
  cleanup();

  const view = await show(BLOCK);
  // Real modules load here, which a busy machine does slowly.
  await view.findByRole('button', { name: 'Run' }, { timeout: 15_000 });
  expect(loaded).toHaveBeenCalledTimes(1);
  expect(register).not.toHaveBeenCalled();
  expect(view.container.textContent).toContain('Before.');
  expect(view.container.textContent).not.toContain('Program');
}, 20_000);
