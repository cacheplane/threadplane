// libs/angular/chat/src/lib/compositions/chat/chat-answer-ui-default.spec.ts
//
// Interactive blocks in stock <chat>, with nothing configured: which ones run
// by themselves, which ones wait for the reader, and what is asked for when.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, ErrorHandler, input, type ComponentRef, type OnDestroy, type Type } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { injectAgent } from '@threadplane/angular';
import { injectFakeAgentSession, provideFakeAgent } from '@threadplane/angular/testing';
import type { AnswerUiPart } from '@threadplane/content/messages';
import { mockAgent } from '../../testing/mock-agent';
import { completeDelivery, streamingDelivery, type Agent, type Message } from '../../agent';
import { ChatPopupComponent } from '../chat-popup/chat-popup.component';
import { ChatSidebarComponent } from '../chat-sidebar/chat-sidebar.component';
import { ChatComponent } from './chat.component';
import type { ChatAnswerUiInputs, ChatAnswerUiRenderer } from './chat-answer-ui';

// The engine needs a worker. What it is handed, and when, is what counts here.
const engine = vi.hoisted(() => ({ requests: 0, component: undefined as unknown }));
vi.mock('@threadplane/answer-ui/angular/chat', () => ({
  answerUi: () => {
    engine.requests++;
    return { component: engine.component, options: 'built-in', withControls: (hook: unknown) => hook };
  },
}));

let running: string[] = [];
let created = 0;

@Component({
  selector: 'chat-test-program',
  standalone: true,
  template: `<button type="button" class="program">{{ place() }}|{{ part().phase }}|{{ options() }}</button>`,
})
class ProgramComponent implements OnDestroy {
  readonly part = input.required<AnswerUiPart>();
  readonly message = input.required<Message>();
  readonly options = input<unknown>();
  readonly labels = input.required<ChatAnswerUiInputs['labels']>();
  readonly place = () => `${this.message().id}/${this.part().key}`;
  constructor() { created++; queueMicrotask(() => running.push(this.place())); }
  ngOnDestroy(): void { running = running.filter(place => place !== this.place()); }
}
engine.component = ProgramComponent;

beforeEach(() => { running = []; created = 0; });

const SOURCE = 'function Answer() {\n  return (<text>Hi</text>)\n}';
const fence = (source = SOURCE) => '```answer-ui-v1\n' + source + '\n```';
const BLOCK = `Before.\n\n${fence()}\n\nAfter.`;
const ASKS = 'This interactive block has not run yet.';
const user = (id: string): Message => ({ id, role: 'user', content: 'Question', delivery: completeDelivery(id, 'success') });
const done = (id: string, content = BLOCK): Message =>
  ({ id, role: 'assistant', content, delivery: completeDelivery(id, 'success') });
const writing = (id: string, content = BLOCK): Message => ({ ...done(id, content), delivery: streamingDelivery(id) });

function viewOf(fixture: ComponentFixture<unknown>) {
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await vi.dynamicImportSettled();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  };
  return {
    fixture, root, settle,
    programs: () => [...root.querySelectorAll('.program')].map(node => node.textContent?.split('|')[0]),
    asks: () => [...root.querySelectorAll<HTMLButtonElement>('button.chat-answer-ui__run')],
    press: async (index = 0) => {
      const button = root.querySelectorAll<HTMLButtonElement>('button.chat-answer-ui__run')[index];
      button.focus();
      button.click();
      await settle();
    },
  };
}

/** A chat over a mock agent, whose snapshots a test publishes one by one. */
async function mount(messages: Message[], isRunning = false, inputs: Record<string, unknown> = {}, type: Type<unknown> = ChatComponent) {
  const agent = mockAgent({ messages, status: isRunning ? 'running' : 'idle' });
  const open = async () => {
    const fixture = TestBed.createComponent(type);
    const ref: ComponentRef<unknown> = fixture.componentRef;
    ref.setInput('agent', agent);
    for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
    const view = viewOf(fixture);
    await view.settle();
    return view;
  };
  const view = await open();
  const show = async (next: Message[], active = false) => {
    agent.fake.set({ messages: next, status: active ? 'running' : 'idle' });
    await view.settle();
  };
  return { ...view, agent, open, show };
}

describe('<chat> with no answerUi configuration', () => {
  it('shows a quoted program as code and runs only the next root block', async () => {
    const view = await mount([user('u1')], true);
    const example = '````md\n' + fence() + '\n````';
    await view.show([user('u1'), writing('a1', example.slice(0, -5))], true);
    expect(created).toBe(0);
    expect(view.root.querySelector('pre')?.textContent).toContain('function Answer');
    await view.show([user('u1'), done('a1', example + '\n\n' + fence())]);
    expect(view.programs()).toEqual(['a1/0:0']);
    expect(view.asks()).toHaveLength(0);
    expect(view.root.querySelector('pre')?.textContent).toContain('function Answer');
    const chat = view.fixture.componentInstance as unknown as { ownedMarkdownPresentationFor(id: string): { copyText: string } };
    expect(chat.ownedMarkdownPresentationFor('a1').copyText).toBe(example);
  });

  it('runs the block of a reply that streams in, with the built-in renderer, and keeps it', async () => {
    const view = await mount([user('u1')], true);
    await view.show([user('u1'), writing('a1', 'Before.\n\n' + fence().slice(0, 40))], true);
    expect(view.programs()).toEqual(['a1/0:0']);
    expect(view.root.querySelector('.program')!.textContent).toBe('a1/0:0|streaming|built-in');
    expect(view.root.querySelector('pre')).toBeNull();
    await view.show([user('u1'), done('a1')]);
    expect(view.root.querySelector('.program')!.textContent).toBe('a1/0:0|complete|built-in');
    expect(created).toBe(1);
    expect(view.asks()).toHaveLength(0);
    expect(view.root.textContent).toContain('After.');
  });

  it('runs a reply a server sends whole', async () => {
    const view = await mount([user('u1')], true);
    await view.show([user('u1'), done('a1')]);
    expect(view.programs()).toEqual(['a1/0:0']);
  });

  it('notices that a run began although the messages did not change', async () => {
    const view = await mount([user('u1')]);
    view.agent.status.set('running');
    await view.settle();
    await view.show([user('u1'), done('a1')]);
    expect(view.programs()).toEqual(['a1/0:0']);
  });

  it('asks before it runs a block of a restored conversation, and keeps the focus', async () => {
    const view = await mount([user('u1'), done('a1')]);
    expect(view.root.textContent).toContain('Before.');
    expect(view.root.textContent).toContain('After.');
    expect(view.root.textContent).not.toContain('function Answer');
    expect(created).toBe(0);
    const [run] = view.asks();
    expect(run.textContent?.trim()).toBe('Run');
    // The only one of its answer needs no number.
    expect(run.getAttribute('aria-label')).toBeNull();
    expect(run.type).toBe('button');
    expect(document.getElementById(run.getAttribute('aria-describedby')!)!.textContent).toBe(ASKS);

    await view.press();
    expect(view.programs()).toEqual(['a1/0:0']);
    expect(view.asks()).toHaveLength(0);
    expect(view.root.textContent).not.toContain(ASKS);
    // Focus stays where the block is, and its own controls come next.
    const focused = document.activeElement as HTMLElement;
    expect(focused.classList).toContain('chat-answer-ui__start');
    expect(focused.compareDocumentPosition(view.root.querySelector('.program')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('asks for each block of a restored answer on its own', async () => {
    const view = await mount([user('u1'), done('a1', [fence('one'), 'and', fence('two')].join('\n\n'))]);
    expect(view.asks().map(run => run.getAttribute('aria-label'))).toEqual(['Run 1', 'Run 2']);
    expect(view.asks().map(run => run.textContent)).toEqual(['Run', 'Run']);
    await view.press(1);
    expect(view.programs()).toEqual(['a1/1:0']);
    expect(view.asks().map(run => run.getAttribute('aria-label'))).toEqual(['Run 1']);
  });

  it('asks for history that arrives late, whatever it says of itself', async () => {
    const view = await mount([]);
    await view.show([user('u1'), { ...done('a1'), extra: { status: 'running', new: true } } as Message]);
    expect(view.asks()).toHaveLength(1);
    // Then a new reply, below it.
    await view.show([user('u1'), done('a1'), user('u2')], true);
    await view.show([user('u1'), done('a1'), user('u2'), writing('a2')], true);
    expect(view.programs()).toEqual(['a2/0:0']);
    expect(view.asks()).toHaveLength(1);
  });

  it('keeps a paused message waiting when it is continued, and keeps it running once it was run', async () => {
    const open = 'Before.\n\n' + fence().slice(0, 40);
    const run = streamingDelivery('run-2');
    const view = await mount([user('u1'), { ...done('a1', open), delivery: completeDelivery('run-1', 'paused') }]);
    await view.show([user('u1'), { ...done('a1', open), delivery: run }], true);
    expect(view.asks()).toHaveLength(1);
    expect(created).toBe(0);
    await view.press();
    await view.show([user('u1'), { ...done('a1', open + ' more'), delivery: run }], true);
    const whole = { ...done('a1', open + ' more\n```'), delivery: completeDelivery('run-2', 'success') };
    await view.show([user('u1'), whole]);
    expect(view.programs()).toEqual([expect.stringMatching(/^a1\/0:/)]);
    expect(created).toBe(1);
    // Shown again, it is still the program that was run.
    view.fixture.destroy();
    const again = await view.open();
    expect(again.programs()).toEqual(['a1/0:0']);
  });

  it('remembers new replies and what was run when the chat is shown again', async () => {
    const view = await mount([user('u1'), done('a1'), user('u2')], true);
    const other = BLOCK.replace('Hi', 'Other');
    await view.show([user('u1'), done('a1'), user('u2'), writing('a2', other)], true);
    await view.show([user('u1'), done('a1'), user('u2'), done('a2', other)]);
    view.fixture.destroy();
    const again = await view.open();
    expect(again.programs()).toEqual(['a2/0:0']);
    await again.press();
    again.fixture.destroy();
    const third = await view.open();
    expect(third.programs()).toEqual(['a1/0:0', 'a2/0:0']);
    expect(third.asks()).toHaveLength(0);
  });

  it('asks again when other code takes the place of a block that was run', async () => {
    const view = await mount([user('u1'), done('a1')]);
    await view.press();
    await view.show([user('u1'), { ...done('a1', BLOCK.replace('Hi', 'Other')), delivery: completeDelivery('again', 'success') }]);
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);
  });

  it('asks again when a finished block grows in place', async () => {
    const view = await mount([user('u1'), done('a1')]);
    await view.press();
    const changed = { ...done('a1', fence(SOURCE + ' // changed')), delivery: completeDelivery('again', 'success') };
    await view.show([user('u1'), changed]);
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);
  });

  it('waits for the closing fence when replaying a completed program in the same epoch', async () => {
    const view = await mount([user('u1'), done('a1')]);
    await view.press();
    for (const prefix of [SOURCE.slice(0, 15), SOURCE]) {
      const replay = { ...done('a1', 'Before.\n\n```answer-ui-v1\n' + prefix), delivery: streamingDelivery('replay') };
      await view.show([user('u1'), replay], true);
      expect(view.programs()).toEqual([]);
      expect(view.asks()).toHaveLength(1);
    }
    await view.show([user('u1'), { ...done('a1'), delivery: completeDelivery('replay', 'success') }]);
    expect(view.programs()).toEqual(['a1/0:0']);
  });

  it('asks again when a block closes without whole lines of the approved stream', async () => {
    const view = await mount([user('u1'), done('a1', 'Before.')]);
    const open = '```answer-ui-v1\n' + SOURCE + '\n// note\n// second';
    await view.show([user('u1'), { ...done('a1', open), delivery: streamingDelivery('continued') }], true);
    await view.press();
    expect(view.programs()).toEqual(['a1/0:0']);
    await view.show([user('u1'), done('a1', fence())]);
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);
    await view.show([user('u1'), done('renamed', fence())]);
    expect(view.programs()).toEqual([]);
    expect(created).toBe(1);
  });

  it.each(['finished', 'interrupted', 'removed'])(
    'does not remember a streaming fragment after its block is %s',
    async (how) => {
      const view = await mount([user('u1'), done('a1', 'Before.')]);
      const open = fence().slice(0, -4);
      await view.show([user('u1'), { ...done('a1', open), delivery: streamingDelivery('continued') }], true);
      await view.press();
      expect(view.programs()).toHaveLength(1);
      if (how === 'finished') {
        const whole = { ...done('a1', fence(SOURCE + ' // finished')), delivery: completeDelivery('continued', 'success') };
        await view.show([user('u1'), whole]);
        expect(view.programs()).toHaveLength(1);
        expect(created).toBe(1);
      } else {
        const stopped = { ...done('a1', how === 'interrupted' ? open : 'Before.'), delivery: completeDelivery('stopped', 'aborted') };
        await view.show([user('u1'), stopped]);
        expect(view.programs()).toEqual([]);
      }
      await view.show([user('u1'), { ...done('a1'), delivery: completeDelivery('again', 'success') }]);
      expect(view.programs()).toEqual([]);
      expect(view.asks()).toHaveLength(1);
    },
  );

  it('keeps every block running when a snapshot renames all messages after each turn', async () => {
    const other = BLOCK.replace('Hi', 'Other');
    const view = await mount([user('u1')], true);
    await view.show([user('u1'), writing('a1')], true);
    await view.show([user('s1'), done('b1')]);
    expect(view.programs()).toEqual(['b1/0:0']);
    await view.show([user('s1'), done('b1'), user('u2')], true);
    await view.show([user('s1'), done('b1'), user('u2'), writing('a2', other)], true);
    await view.show([user('t1'), done('c1'), user('t2'), done('c2', other)]);
    expect(view.programs()).toEqual(['c1/0:0', 'c2/0:0']);
    expect(view.asks()).toHaveLength(0);
  });

  it('does not ask about a renamed block that was run by hand', async () => {
    const view = await mount([user('u1'), done('a1')]);
    await view.press();
    await view.show([user('s1'), done('b1')]);
    expect(view.programs()).toEqual(['b1/0:0']);
    expect(view.asks()).toHaveLength(0);
  });

  it('asks about another program under a new id, and about a renamed one it saw only part of', async () => {
    const view = await mount([user('u1')], true);
    await view.show([user('u1'), writing('a1')], true);
    await view.show([user('s1'), done('b1', BLOCK.replace('Hi', 'Other'))]);
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);

    const part = 'Before.\n\n' + fence().slice(0, 40);
    const cut = await mount([user('u1')], true);
    await cut.show([user('u1'), writing('a1', part)], true);
    expect(cut.programs()).toEqual(['a1/0:0']);
    // What had arrived is a whole program now, and then one still arriving.
    await cut.show([user('s1'), done('b1', part + '\n```')]);
    expect(cut.programs()).toEqual([]);
    expect(cut.asks()).toHaveLength(1);
    await cut.press();
    await cut.show([user('s2'), done('b2', part), user('u3')], true);
    await cut.show([user('s2'), { ...done('b2', part), delivery: streamingDelivery('more') }, user('u3')], true);
    expect(cut.programs()).toEqual([]);
    expect(cut.asks()).toHaveLength(1);
  });

  it('shows a restored block that did not finish as such, with nothing to run', async () => {
    const view = await mount([user('u1'), done('a1', 'Before.\n\n```answer-ui-v1\nfunction')]);
    expect(view.asks()).toHaveLength(0);
    expect(view.root.querySelector('[data-state="incomplete"]')).not.toBeNull();
  });

  it('copies the prose of a restored answer without the source', async () => {
    const view = await mount([user('u1'), done('a1')]);
    const chat = view.fixture.componentInstance as unknown as { ownedMarkdownPresentationFor(id: string): { copyText: string } };
    expect(chat.ownedMarkdownPresentationFor('a1').copyText).toBe('Before.\n\nAfter.');
  });

  it('takes the strings of the card from [answerUiLabels] and from the renderer', async () => {
    const view = await mount([user('u1'), done('a1')], false, {
      answerUi: { component: ProgramComponent, labels: { waiting: 'Von früher.', run: 'Starten' } } satisfies ChatAnswerUiRenderer,
      answerUiLabels: { run: 'Lancer' },
    });
    const [run] = view.asks();
    expect(run.textContent?.trim()).toBe('Lancer');
    expect(view.root.querySelector('[data-state="waiting"]')!.textContent).toBe('Von früher.');
  });

  it('gates the renderer of an application that gave no accepts, and uses it', async () => {
    const before = engine.requests;
    const view = await mount([user('u1'), done('a1'), user('u2')], true, {
      answerUi: { component: ProgramComponent, options: 'own' } satisfies ChatAnswerUiRenderer,
    });
    await view.show([user('u1'), done('a1'), user('u2'), writing('a2')], true);
    expect(view.asks()).toHaveLength(1);
    expect(view.root.querySelector('.program')!.textContent).toContain('a2/0:0|closed|own');
    expect(engine.requests).toBe(before);
  });

  it('leaves the decision to accepts when there is one: no click, and code for the rest', async () => {
    const view = await mount([user('u1'), done('a1'), done('a2')], false, {
      answerUi: { component: ProgramComponent, accepts: (message) => message.id === 'a1' } satisfies ChatAnswerUiRenderer,
    });
    expect(view.programs()).toEqual(['a1/0:0']);
    expect(view.asks()).toHaveLength(0);
    expect(view.root.querySelectorAll('pre')).toHaveLength(1);
  });

  it('shows code and hosts nothing when answerUi is false, and can be turned on', async () => {
    const view = await mount([user('u1'), done('a1'), user('u2')], true, { answerUi: false });
    await view.show([user('u1'), done('a1'), user('u2'), writing('a2')], true);
    expect(view.root.querySelectorAll('pre')).toHaveLength(2);
    expect(view.root.textContent).toContain('function Answer');
    expect(view.root.querySelector('chat-answer-ui-part')).toBeNull();
    view.fixture.componentRef.setInput('answerUi', undefined);
    await view.settle();
    expect(view.asks()).toHaveLength(1);
    expect(view.programs()).toEqual(['a2/0:0']);
  });

  it('tears down live and manually run history on rollback and leaves late chunks as code', async () => {
    const history = [user('u1'), done('a1'), user('u2')];
    const view = await mount(history, true);
    await view.press();
    await view.show([...history, writing('a2', BLOCK.slice(0, 40))], true);
    expect(running).toHaveLength(2);
    view.fixture.componentRef.setInput('answerUi', false);
    await view.settle();
    expect(running).toEqual([]);
    await view.show([...history, done('a2')]);
    expect(view.root.querySelectorAll('pre')).toHaveLength(2);
    expect(view.root.textContent).toContain('After.');
    expect(view.asks()).toHaveLength(0);
    expect(created).toBe(2);
    view.fixture.destroy();
    const restored = await mount([...history, done('a2')]);
    expect(restored.asks()).toHaveLength(2);
    expect(running).toEqual([]);
  });

  it('leaves an unsupported fence inert beside a supported one', async () => {
    const message = BLOCK.replace('answer-ui-v1', 'answer-ui-v2') + '\n\n' + fence();
    const view = await mount([user('u1'), writing('a1', message)], true);
    expect(view.programs()).toHaveLength(1);
    expect(view.root.querySelector('pre')?.textContent).toContain('function Answer');
  });

  it('is on in the popup and the sidebar, and off with false', async () => {
    for (const shell of [ChatPopupComponent, ChatSidebarComponent]) {
      const on = await mount([user('u1'), done('a1')], false, { open: true }, shell);
      expect(on.asks()).toHaveLength(1);
      const off = await mount([user('u1'), done('a1')], false, { open: true, answerUi: false }, shell);
      expect(off.asks()).toHaveLength(0);
      expect(off.root.querySelectorAll('pre')).toHaveLength(1);
    }
  });

  it('passes only the mounted agent receiver in Chat, a popup and a sidebar', async () => {
    for (const shell of [ChatComponent, ChatPopupComponent, ChatSidebarComponent]) {
      const view = await mount([user('u1')], true, shell === ChatComponent ? {} : { open: true }, shell);
      const receiver = { version: 1 as const, register: vi.fn(), toString: () => 'mounted' };
      Object.assign(view.agent, { answerUiControls: receiver });
      await view.show([user('u1'), done('a1')]);
      expect(view.root.querySelector('.program')?.textContent).toContain('|mounted');
      view.fixture.destroy();
    }
  });
});

describe('<chat> when the agent switches threads', () => {
  @Component({
    selector: 'chat-test-app',
    standalone: true,
    imports: [ChatComponent],
    template: `<chat [agent]="agent" />`,
  })
  class AppComponent {
    readonly agent = injectAgent() as unknown as Agent;
    readonly fake = injectFakeAgentSession();
  }

  it('asks in the restored thread of the same agent object, and leaks no id of another', async () => {
    TestBed.configureTestingModule({
      providers: [provideFakeAgent({ threadId: 't1', session: { onSubmit: () => new Promise(() => undefined) } })],
    });
    const fixture = TestBed.createComponent(AppComponent);
    const { agent, fake } = fixture.componentInstance;
    const view = viewOf(fixture);
    await view.settle();
    // The same ids in both threads, and the same code.
    const publish = async (messages: Message[], active = false) => {
      fake().set({ messages, status: active ? 'running' : 'idle' });
      await view.settle();
    };
    await publish([user('u1')], true);
    await publish([user('u1'), writing('a1')], true);
    await publish([user('u1'), done('a1')]);
    expect(view.programs()).toEqual(['a1/0:0']);

    agent.switchThread('t2');
    await publish([user('u1'), done('a1')]);
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);
    await view.press();
    expect(view.programs()).toEqual(['a1/0:0']);

    // Back in the first thread, which is restored now.
    agent.switchThread('t1');
    await view.settle();
    expect(view.programs()).toEqual([]);
    expect(view.asks()).toHaveLength(1);
  });

  it('keeps the memory when the session names the thread it created', async () => {
    TestBed.configureTestingModule({
      providers: [provideFakeAgent({ delayMs: 1, tokens: BLOCK.match(/[^]{1,20}/g)! })],
    });
    const fixture = TestBed.createComponent(AppComponent);
    const { agent } = fixture.componentInstance;
    const view = viewOf(fixture);
    await view.settle();
    expect(agent.threadId()).toBeNull();
    await agent.submit({ message: 'Show me' });
    await view.settle();
    expect(agent.threadId()).not.toBeNull();
    expect(view.programs()).toHaveLength(1);
    expect(view.asks()).toHaveLength(0);
  });
});

describe('<chat> while the built-in renderer is not there', () => {
  // The renderer is one for the page, so each of these needs a page of its own.
  async function host(load: () => Promise<ChatAnswerUiRenderer>, inputs: Record<string, unknown> = {}) {
    vi.resetModules();
    const { ChatAnswerUiPartComponent } = await import('../../../../answer-ui/src/part.component');
    const handleError = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError } }] });
    const open = async () => {
      const fixture = TestBed.createComponent(ChatAnswerUiPartComponent);
      const part = { type: 'answer-ui', key: '0:0', epoch: 0, index: 0, position: 0, source: SOURCE, phase: 'complete' } as unknown as AnswerUiPart;
      for (const [name, value] of Object.entries({
        part, message: done('a1'), ran: new Map(), asks: true, load,
        labels: { incomplete: '', unavailable: 'Unavailable.', retry: 'Retry' }, ...inputs,
      })) fixture.componentRef.setInput(name, value);
      const view = viewOf(fixture);
      await view.settle();
      return { ...view, state: () => view.root.querySelector('[data-state]') };
    };
    return { ...(await open()), open, handleError };
  }

  it('says that it loads as soon as the block is run', async () => {
    let arrive!: (renderer: ChatAnswerUiRenderer) => void;
    const view = await host(() => new Promise(resolve => { arrive = resolve; }));
    await view.press();
    expect(view.state()!.textContent).toBe('Loading interactive block');
    expect(view.state()!.getAttribute('role')).toBe('status');
    expect(view.root.querySelector('button')).toBeNull();
    expect((document.activeElement as HTMLElement).classList).toContain('chat-answer-ui__start');
    arrive({ component: ProgramComponent });
    await view.settle();
    expect(view.state()).toBeNull();
    expect(created).toBe(1);
  });

  it('bounds the wait for the registration without restarting it on updates or Retry', async () => {
    let arrive!: (renderer: ChatAnswerUiRenderer) => void;
    const load = vi.fn(() => new Promise<ChatAnswerUiRenderer>(resolve => { arrive = resolve; }));
    const view = await host(load);
    expect(load).not.toHaveBeenCalled();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      view.asks()[0].click();
      view.fixture.detectChanges();
      vi.advanceTimersByTime(29_999);
      view.fixture.componentRef.setInput('message', done('a1'));
      view.fixture.detectChanges();
      expect(view.state()!.getAttribute('data-state')).toBe('loading');
      vi.advanceTimersByTime(1);
      view.fixture.detectChanges();
      expect(view.state()!.getAttribute('data-state')).toBe('unavailable');
      const retry = view.root.querySelector('button')!;
      expect(retry.textContent).toBe('Retry');
      retry.focus();
      retry.click();
      view.fixture.detectChanges();
      expect(view.state()!.getAttribute('data-state')).toBe('loading');
      const start = view.root.querySelector('.chat-answer-ui__start');
      expect(document.activeElement).toBe(start);
      vi.advanceTimersByTime(30_000);
      view.fixture.detectChanges();
      view.root.querySelector('button')!.focus();
      arrive({ component: ProgramComponent });
      await Promise.resolve();
      view.fixture.detectChanges();
      expect(created).toBe(1);
      expect(document.activeElement).toBe(start);
      expect(load).toHaveBeenCalledOnce();
      expect(view.handleError).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps focus at an automatic block when the registration fails with Retry focused', async () => {
    let fail!: (cause: Error) => void;
    const view = await host(() => new Promise((_, reject) => { fail = reject; }));
    view.fixture.componentRef.setInput('asks', false);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      view.fixture.detectChanges();
      vi.advanceTimersByTime(30_000);
      view.fixture.detectChanges();
      view.root.querySelector('button')!.focus();
      fail(new Error('gone'));
      await Promise.resolve();
      view.fixture.detectChanges();
      expect(view.state()!.getAttribute('data-state')).toBe('unloaded');
      expect(document.activeElement).toBe(view.root.querySelector('.chat-answer-ui__start'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers a new page when a file is gone, since the browser does not ask for it again', async () => {
    const cause = new TypeError('Failed to fetch dynamically imported module');
    const load = vi.fn(() => Promise.reject(cause));
    const view = await host(load);
    await view.press();
    expect(view.state()!.getAttribute('data-state')).toBe('unloaded');
    expect(view.state()!.textContent).toBe('Part of this page did not load. Reload the page to use this interactive block.');
    expect(document.activeElement).not.toBe(document.body);
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    try {
      const button = view.root.querySelector('button')!;
      expect(button.textContent).toBe('Reload page');
      button.click();
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }

    // Every other block of the page says the same, and nothing is asked for or reported twice.
    const next = await view.open();
    expect(next.state()!.getAttribute('data-state')).toBe('waiting');
    await next.press();
    expect(next.state()!.getAttribute('data-state')).toBe('unloaded');
    expect(load).toHaveBeenCalledOnce();
    expect(view.handleError).toHaveBeenCalledOnce();
    const [error] = view.handleError.mock.calls[0];
    expect(error.message).toContain('did not load');
    expect(error.cause).toBe(cause);
  });

  it('takes the strings of both from the labels', async () => {
    const labels = { incomplete: '', unavailable: '', retry: '', loading: 'Lädt.', unloaded: 'Fehlt.', reload: 'Neu laden' };
    let fail!: (reason: unknown) => void;
    const view = await host(() => new Promise((_, reject) => { fail = reject; }), { labels, asks: false });
    expect(view.state()!.textContent).toBe('Lädt.');
    fail(new Error('gone'));
    await view.settle();
    expect(view.state()!.textContent).toBe('Fehlt.');
    expect(view.root.querySelector('button')!.textContent).toBe('Neu laden');
  });
});
