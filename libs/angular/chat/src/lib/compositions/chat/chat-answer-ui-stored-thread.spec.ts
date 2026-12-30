// libs/angular/chat/src/lib/compositions/chat/chat-answer-ui-stored-thread.spec.ts
//
// A stored LangGraph thread that starts with something other than a question,
// and a question sent before the thread was on screen. The run's first state
// brings the thread. Nothing of it may run by itself.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Component, input, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { injectAgent, provideAgent } from '@threadplane/angular';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only this integration spec composes the private runtime; production imports core only.
import { createSession } from '../../../../../../langgraph/src/runtime/create-session';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only this integration spec composes the private runtime; production imports core only.
import { MockAgentTransport } from '../../../../../../langgraph/src/runtime/mock-stream.transport';
import type { Agent, Message } from '../../agent';
import { ChatComponent } from './chat.component';

const engine = vi.hoisted(() => ({ component: undefined as unknown }));
vi.mock('@threadplane/answer-ui/angular/chat', () => ({
  answerUi: () => ({ component: engine.component }),
}));

@Component({
  selector: 'chat-test-program',
  standalone: true,
  template: `<i class="program">{{ message().id }}</i>`,
})
class ProgramComponent {
  readonly part = input<unknown>();
  readonly message = input.required<Message>();
  readonly options = input<unknown>();
  readonly labels = input<unknown>();
}
engine.component = ProgramComponent;

@Component({
  selector: 'chat-test-app',
  standalone: true,
  imports: [ChatComponent],
  template: `<chat [agent]="agent" />`,
})
class AppComponent {
  readonly agent = injectAgent() as unknown as Agent;
}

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
type History = MockAgentTransport['history'];
const saved = (messages: unknown[], tasks: unknown[] = []) =>
  ({
    checkpoint: { thread_id: 't', checkpoint_id: 'c', checkpoint_ns: '' },
    values: { messages },
    next: tasks.length ? ['n'] : [],
    tasks,
    metadata: {},
  }) as unknown as History[number];

afterEach(() => TestBed.resetTestingModule());

async function open(history: () => Promise<History>) {
  const transport = new MockAgentTransport();
  transport.getHistory = history;
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideAgent({
        threadId: 't',
        createSession: (context) => createSession({ ...context, assistantId: 'agent', transport }),
      }),
    ],
  });
  const fixture = TestBed.createComponent(AppComponent);
  fixture.autoDetectChanges(true);
  const settle = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise((done) => setTimeout(done, 5));
      await vi.dynamicImportSettled();
      await fixture.whenStable();
    }
  };
  await settle();
  const { agent } = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  return {
    agent,
    settle,
    ask: async (text: string) => {
      const box = root.querySelector('textarea') as HTMLTextAreaElement;
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      return agent.messages().at(-1)?.id as string;
    },
    saved: async (...messages: unknown[]) => {
      const data = { values: { messages }, metadata: { source: 'input' } };
      await transport.emit([{ type: 'checkpoints', data }]);
      await settle();
    },
    state: async (...messages: unknown[]) => {
      await transport.emit([{ type: 'values', data: { messages } }]);
      await settle();
    },
    end: async () => {
      await transport.close();
      await settle();
    },
    programs: () => [...root.querySelectorAll('.program')].map((node) => node.textContent),
    asks: () => root.querySelectorAll('button.chat-answer-ui__run').length,
    /** What is on screen of these texts, from top to bottom. */
    order: (...texts: string[]) => {
      const all = root.textContent ?? '';
      return texts
        .filter((text) => all.includes(text))
        .sort((a, b) => all.indexOf(a) - all.indexOf(b));
    },
  };
}

describe('<chat>, asked before a stored LangGraph thread was on screen', () => {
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
        const chat = await open(
          when === 'is loading'
            ? () => new Promise(() => undefined)
            : () => Promise.reject(new Error('Offline')),
        );
        expect(chat.agent.isThreadLoading()).toBe(when === 'is loading');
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
      },
    );
  });

  it('lets an answer wait that the loaded history did not have yet', async () => {
    const chat = await open(async () => [saved([human('u1')])]);
    expect(chat.agent.answerUiControls).toBeUndefined();
    const id = await chat.ask('Now?');
    await chat.state(human('u1'), answer('s1'), human(id));
    expect(chat.programs()).toEqual([]);
    expect(chat.asks()).toBe(1);
  });

  it('lets a stored paused message wait while its run is resumed', async () => {
    const paused = [human('u1'), answer('s1', { tool_calls: [{ id: 'k', name: 'look', args: {} }] })];
    const chat = await open(async () => [
      saved(paused, [{ id: 'n', name: 'n', interrupts: [{ id: 'i', value: 'Go on?' }] }]),
    ]);
    expect(chat.asks()).toBe(1);
    void chat.agent.submit({ resume: 'yes' });
    await chat.settle();
    const result = { type: 'tool', id: 'r', tool_call_id: 'k', content: 'ok' };
    await chat.state(...paused, result);
    expect(chat.programs()).toEqual([]);
    await chat.state(...paused, result, answer('new'));
    await chat.end();
    expect(chat.programs()).toEqual(['new']);
    expect(chat.asks()).toBe(1);
  });
});
