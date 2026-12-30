import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSnapshot,
  type AgentSession,
  type Message,
} from '@threadplane/core';
import { AgentProvider } from '../agent-provider';
import { Chat, type AnswerUiPartProps } from './index';

const observed = vi.hoisted(() => vi.fn());
vi.mock('@threadplane/answer-ui/react/chat', () => ({
  answerUi: () => ({
    render: ({ message, part, answerUiControls }: AnswerUiPartProps & { answerUiControls?: unknown }) => {
      observed(answerUiControls);
      return <section data-program={message.id + ':' + part.source.trim()} />;
    },
  }),
}));
afterEach(cleanup);
const code = (t: string) => `Prose.\n\n\`\`\`answer-ui-v1\n${t}\n\`\`\`\n`;
const user = (id: string): Message => ({
  id,
  role: 'user',
  content: 'Q ' + id,
  delivery: completeDelivery(id, 'success'),
});
const done = (id: string, t: string): Message => ({
  id,
  role: 'assistant',
  content: code(t),
  delivery: completeDelivery(id, 'success'),
});
const writing = (id: string, t: string): Message => ({
  id,
  role: 'assistant',
  content: code(t),
  delivery: streamingDelivery(id),
});

function sess(messages: Message[], status: 'idle' | 'running') {
  let snap = { messages, status, toolCalls: [] } as unknown as AgentSnapshot;
  const ls = new Set<() => void>();
  return {
    getSnapshot: () => snap,
    subscribe: (l: () => void) => (ls.add(l), () => ls.delete(l)),
    submit: async () => 'success' as const,
    stop: async () => undefined,
    dispose: async () => undefined,
    push(m: Message[], s: 'idle' | 'running') {
      snap = { ...snap, messages: m, status: s };
      ls.forEach((l) => l());
    },
  };
}
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
    await vi.dynamicImportSettled();
  });

it('takes control support only from the active provider session or a direct session', async () => {
  const open = (): AgentSession => Object.assign(sess([user('u1'), done('a', 'SAME')], 'idle'), {
    answerUiControls: { version: 1 as const, register: vi.fn() },
  });
  const first = open();
  const second = open();
  const make = async ({ threadId }: { threadId: string | null }) =>
    threadId === 'B' ? second : first;
  const chat = <Chat generativeUi={{ answerUi: { accepts: () => true } }} />;
  const provider = (threadId: string) =>
    <AgentProvider threadId={threadId} createSession={make}>{chat}</AgentProvider>;
  const view = render(provider('A'));
  await flush();
  expect(observed).toHaveBeenLastCalledWith(first.answerUiControls);
  view.rerender(provider('B'));
  await flush();
  expect(observed).toHaveBeenLastCalledWith(second.answerUiControls);
  view.rerender(<Chat session={first} generativeUi={{ answerUi: { accepts: () => true } }} />);
  await flush();
  expect(observed).toHaveBeenLastCalledWith(first.answerUiControls);
});

async function run(
  a: ReturnType<typeof sess>,
  b: ReturnType<typeof sess>,
  live: () => void
) {
  const make = async ({ threadId }: { threadId: string | null }) =>
    (threadId === 'B' ? b : a) as never;
  const ui = (t: string) => (
    <AgentProvider threadId={t} createSession={make}>
      <Chat />
    </AgentProvider>
  );
  const view = render(ui('A'));
  await flush();
  await act(async () => live());
  await flush();
  const programs = () =>
    [...view.container.querySelectorAll('[data-program]')].map((n) =>
      n.getAttribute('data-program')
    );
  const before = programs();
  view.rerender(ui('B'));
  await flush();
  return {
    before,
    after: programs(),
    asks: view.queryAllByRole('button', { name: 'Run' }).length,
  };
}

it('asks before a stored block of another thread that reuses a message id', async () => {
  const a = sess([user('u1')], 'running');
  const b = sess([user('u1'), done('a1', 'STORED_IN_B')], 'idle');
  const r = await run(a, b, () =>
    a.push([user('u1'), writing('a1', 'LIVE_IN_A')], 'running')
  );
  expect(r).toEqual({ before: ['a1:LIVE_IN_A'], after: [], asks: 1 });
});
it('runs the reply being written in the thread switched to while another was running', async () => {
  const a = sess([user('ua')], 'running');
  const b = sess([user('ub'), writing('ab', 'LIVE_IN_B')], 'running');
  const r = await run(a, b, () =>
    a.push([user('ua'), writing('aa', 'LIVE_IN_A')], 'running')
  );
  expect(r).toEqual({
    before: ['aa:LIVE_IN_A'],
    after: ['ab:LIVE_IN_B'],
    asks: 0,
  });
});
it('control: the same reply runs when that thread is opened first', async () => {
  const a = sess([], 'idle');
  const b = sess([user('ub'), writing('ab', 'LIVE_IN_B')], 'running');
  const r = await run(a, b, () => undefined);
  expect(r).toEqual({ before: [], after: ['ab:LIVE_IN_B'], asks: 0 });
});
it('asks again in a copy of the thread, also for a program that was known when Chat mounted', async () => {
  const stored = () => sess([user('u1'), done('a1', 'SAME')], 'idle');
  const [a, b] = [stored(), stored()];
  const make = async ({ threadId }: { threadId: string | null }) =>
    (threadId === 'B' ? b : a) as never;
  const ui = (thread: string, shown = true) => (
    <AgentProvider threadId={thread} createSession={make}>
      {shown ? <Chat /> : null}
    </AgentProvider>
  );
  const view = render(ui('A'));
  await flush();
  fireEvent.click(view.getByRole('button', { name: 'Run' }));
  await flush();
  view.rerender(ui('A', false));
  view.rerender(ui('A'));
  await flush();
  const programs = () =>
    view.container.querySelectorAll('[data-program]').length;
  expect(programs()).toBe(1);
  view.rerender(ui('B'));
  await flush();
  expect(programs()).toBe(0);
  expect(view.queryAllByRole('button', { name: 'Run' })).toHaveLength(1);
});
