import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import { createSession } from '../../../langgraph/src/runtime/create-session';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import { MockAgentTransport } from '../../../langgraph/src/runtime/mock-stream.transport';
import { Chat, type AnswerUiPartProps } from './index';

// A stored thread that starts with something other than a question, and a
// question sent before the thread was on screen. The run's first state brings
// the thread. Nothing of it may run by itself.

vi.mock('@threadplane/answer-ui/react/chat', () => ({
  answerUi: () => ({
    render: ({ message }: AnswerUiPartProps) => (
      <section data-program={message.id} />
    ),
  }),
}));
afterEach(cleanup);

const human = (id: string) => ({ type: 'human', id, content: `Ask ${id}.` });
const answer = (id: string, more = {}) => ({
  type: 'ai',
  id,
  content: `Prose ${id}.\n\n\`\`\`answer-ui-v1\nfunction Answer() {\n  return (<text>Hi</text>)\n}\n\`\`\``,
  ...more,
});
const system = { type: 'system', id: 'rules', content: 'Be kind.' };
const tool = { type: 'tool', id: 't0', tool_call_id: 'c0', content: 'Found.' };
const rest = [human('u1'), answer('s1')];
const threads: [string, Record<string, unknown>[]][] = [
  ['an assistant message', [answer('s0'), ...rest]],
  ['a system message', [system, answer('s0'), ...rest]],
  ['a tool message', [tool, answer('s0'), ...rest]],
  ['nothing but a greeting', [answer('s0')]],
];
const saved = (messages: unknown[], tasks: unknown[] = []) =>
  ({
    checkpoint: { thread_id: 't', checkpoint_id: 'c', checkpoint_ns: '' },
    values: { messages },
    next: tasks.length ? ['n'] : [],
    tasks,
    metadata: {},
  } as unknown as MockAgentTransport['history'][number]);

function open(history: () => Promise<MockAgentTransport['history']>) {
  const transport = new MockAgentTransport();
  transport.getHistory = history;
  const session = createSession({
    assistantId: 'agent',
    threadId: 't',
    transport,
    autoLoad: true,
  });
  const view = render(<Chat session={session} />);
  const settle = () =>
    act(async () => {
      await new Promise((done) => setTimeout(done, 5));
      await vi.dynamicImportSettled();
    });
  return {
    session,
    settle,
    ask: async (text: string) => {
      const box = view.getByRole('textbox', { name: 'Message' });
      fireEvent.change(box, { target: { value: text } });
      fireEvent.keyDown(box, { key: 'Enter' });
      await settle();
      return session.getSnapshot().messages.at(-1)?.id as string;
    },
    saved: async (...messages: unknown[]) => {
      const data = { values: { messages }, metadata: { source: 'input' } };
      await act(() => transport.emit([{ type: 'checkpoints', data }]));
      await settle();
    },
    state: async (...messages: unknown[]) => {
      await act(() => transport.emit([{ type: 'values', data: { messages } }]));
      await settle();
    },
    end: async () => {
      await act(() => transport.close());
      await settle();
    },
    programs: () =>
      [...view.container.querySelectorAll('[data-program]')].map((node) =>
        node.getAttribute('data-program')
      ),
    asks: () => view.queryAllByRole('button', { name: 'Run' }).length,
    /** What is on screen of these texts, from top to bottom. */
    order: (...texts: string[]) => {
      const all = view.container.textContent ?? '';
      return texts
        .filter((text) => all.includes(text))
        .sort((a, b) => all.indexOf(a) - all.indexOf(b));
    },
  };
}

describe('Chat, asked before a stored LangGraph thread was on screen', () => {
  describe.each(threads)('that starts with %s', (_name, stored) => {
    const answers = stored.filter(({ type }) => type === 'ai').length;
    it.each([
      ['is loading', 'before'],
      ['is loading', 'with'],
      ['could not be read', 'before'],
      ['could not be read', 'with'],
    ])(
      'lets it wait when the history %s and the first state is from %s the question, and runs the reply',
      async (when, first) => {
        const chat = open(
          when === 'is loading'
            ? () => new Promise(() => undefined)
            : () => Promise.reject(new Error('Offline'))
        );
        await chat.settle();
        expect(!!chat.session.getSnapshot().loading).toBe(
          when === 'is loading'
        );
        const question = { type: 'human', content: 'Now?' };
        const id = await chat.ask('Now?');
        // A server saves the thread before it adds the question to it.
        if (first === 'before') {
          await chat.saved(...stored);
          expect(chat.programs()).toEqual([]);
        }
        await chat.state(...stored, { ...question, id });
        expect(chat.programs()).toEqual([]);
        expect(chat.asks()).toBe(answers);
        await chat.state(...stored, { ...question, id }, answer('new'));
        await chat.end();
        expect(chat.programs()).toEqual(['new']);
        expect(chat.asks()).toBe(answers);
        const texts = ['Prose s0.', 'Now?', 'Prose new.'];
        expect(chat.order(...texts)).toEqual(texts);
        await chat.session.dispose();
      }
    );
  });

  it('lets an answer wait that the loaded history did not have yet', async () => {
    const chat = open(async () => [saved([human('u1')])]);
    await chat.settle();
    const id = await chat.ask('Now?');
    await chat.state(human('u1'), answer('s1'), { ...human(id) });
    expect(chat.programs()).toEqual([]);
    expect(chat.asks()).toBe(1);
    await chat.session.dispose();
  });

  it('lets a stored paused message wait while its run is resumed', async () => {
    const call = { tool_calls: [{ id: 'k', name: 'look', args: {} }] };
    const paused = [human('u1'), answer('s1', call)];
    const chat = open(async () => [
      saved(paused, [
        { id: 'n', name: 'n', interrupts: [{ id: 'i', value: 'Go on?' }] },
      ]),
    ]);
    await chat.settle();
    expect(chat.asks()).toBe(1);
    await act(async () => {
      void chat.session.resume?.([
        { interruptId: 'i', status: 'resolved', value: 'yes' },
      ]);
    });
    await chat.settle();
    const result = { type: 'tool', id: 'r', tool_call_id: 'k', content: 'ok' };
    await chat.state(...paused, result);
    expect(chat.programs()).toEqual([]);
    await chat.state(...paused, result, answer('new'));
    await chat.end();
    expect(chat.programs()).toEqual(['new']);
    expect(chat.asks()).toBe(1);
    await chat.session.dispose();
  });
});
