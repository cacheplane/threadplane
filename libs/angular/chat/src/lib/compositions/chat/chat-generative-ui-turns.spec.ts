// libs/angular/chat/src/lib/compositions/chat/chat-generative-ui-turns.spec.ts
//
// What stock <chat> renders for the recorded turns that content and React chat
// assert too, and how it owns interactive blocks inside a Markdown answer.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, ErrorHandler, input, signal, type OnDestroy, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { AnswerUiPart } from '@threadplane/content/messages';
import { loadAnswerUi } from '../../markdown/answer-ui-runtime';
import { views } from '@threadplane/angular/render/registry';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { mockAgent } from '../../testing/mock-agent';
import { completeDelivery, streamingDelivery, type Message } from '../../agent';
import { STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY } from '../../streaming/streaming-markdown.component';
import { ChatMessageActionsComponent } from '../../primitives/chat-message-actions/chat-message-actions.component';
import { ChatPopupComponent } from '../chat-popup/chat-popup.component';
import { ChatSidebarComponent } from '../chat-sidebar/chat-sidebar.component';
import { ChatComponent } from './chat.component';
import type { ChatAnswerUiInputs, ChatAnswerUiRenderer } from './chat-answer-ui';

interface Turn {
  readonly name: string;
  readonly role: Message['role'];
  readonly content: string;
  readonly phase: 'streaming' | 'complete';
  readonly outcome?: 'success' | 'error' | 'aborted' | 'paused';
  readonly authorized: boolean;
  readonly toolCallIds?: readonly string[];
  readonly expect: {
    readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
    readonly surface: boolean;
    readonly parts: readonly string[];
    readonly phases?: readonly AnswerUiPart['phase'][];
    readonly reasons?: readonly string[];
    readonly copyText?: string;
  };
}

function workspaceRoot(): string {
  let directory = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(directory, 'nx.json'))) directory = dirname(directory);
  return directory;
}
const { turns } = JSON.parse(
  readFileSync(join(workspaceRoot(), 'fixtures/generative-ui/turns.json'), 'utf8'),
) as { turns: readonly Turn[] };

/** Every block renderer created since the last test, in creation order. */
let blocks: BlockComponent[] = [];
let destroyed: BlockComponent[] = [];

@Component({
  selector: 'chat-test-block',
  standalone: true,
  template: `<span class="chat-test-block">{{ part().key }}|{{ part().phase }}|{{ labels().retry }}</span>`,
})
class BlockComponent implements OnDestroy {
  readonly part = input.required<AnswerUiPart>();
  readonly message = input.required<Message>();
  readonly options = input<unknown>();
  readonly labels = input.required<ChatAnswerUiInputs['labels']>();
  constructor() { blocks.push(this); }
  ngOnDestroy(): void { destroyed.push(this); }
}

@Component({ selector: 'chat-test-a2ui', standalone: true, template: `<span class="chat-test-a2ui">{{ source() }}</span>` })
class A2uiStubComponent {
  readonly source = input.required<string>();
  readonly streaming = input<boolean>();
  readonly options = input<unknown>();
  readonly handlers = input<unknown>();
  readonly messageIndex = input<number>();
  readonly submitAction = input<unknown>();
  readonly emitEvent = input<unknown>();
}

@Component({ selector: 'chat-test-card', standalone: true, template: `<span class="chat-test-card">Card</span>` })
class CardComponent {}

const fence = (body: string, closed = true) =>
  '```answer-ui-v1\n' + body + (closed ? '\n```' : '');
const assistant = (id: string, content: string, delivery: Message['delivery'], extra: Partial<Message> = {}): Message =>
  ({ id, role: 'assistant', content, delivery, ...extra }) as Message;
const renderer = (
  accepts: ChatAnswerUiRenderer['accepts'] = () => true,
  component: Type<unknown> = BlockComponent,
): ChatAnswerUiRenderer => ({ component, accepts, options: { theme: 'test' } });

async function mount(messages: Message[], inputs: Record<string, unknown> = {}) {
  const agent = rawMessagesAgent({ messages });
  const fixture = TestBed.createComponent(ChatComponent);
  fixture.componentRef.setInput('agent', agent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const row = (id: string) => root.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
  const publish = async (next: Message[]) => { agent.messages.set(next); await settle(); };
  const copyText = (id: string): string | undefined =>
    fixture.debugElement.queryAll(By.directive(ChatMessageActionsComponent))
      .find(actions => row(id)?.contains(actions.nativeElement))?.componentInstance.content();
  return { agent, fixture, root, row, settle, publish, copyText };
}

/** The row's own decision, which the transcript template reads. */
function presentationOf(view: { fixture: { componentInstance: unknown } }, id: string): { type: string; copyText: string } {
  return (view.fixture.componentInstance as { ownedMarkdownPresentationFor(id: string): { type: string; copyText: string } })
    .ownedMarkdownPresentationFor(id);
}

/** The ordered part types a row shows, in the fixture's vocabulary. */
function partsOf(row: HTMLElement, type: string): string[] {
  const body = row.querySelector('chat-streaming-md chat-md-children');
  if (!body) return type === 'a2ui' || type === 'json-render' ? [type] : [];
  const parts: string[] = [];
  for (const child of body.children) {
    // The renderer is its host's next sibling and belongs to the same part.
    if (child.tagName === 'CHAT-TEST-BLOCK') continue;
    const part = child.tagName === 'CHAT-ANSWER-UI-PART' ? 'answer-ui' : 'markdown';
    if (part === 'answer-ui' || parts[parts.length - 1] !== 'markdown') parts.push(part);
  }
  return parts;
}

// What finds and hosts interactive blocks loads on first use. Loaded up
// front, a row has its blocks the first time it is rendered.
beforeAll(async () => { await loadAnswerUi(); });

// TestBed destroys the last fixture after a test's own afterEach hooks.
beforeEach(() => { blocks = []; destroyed = []; });

describe('ChatComponent recorded generative UI turns', () => {
  it('reads the shared fixture', () => {
    expect(turns.length).toBeGreaterThanOrEqual(19);
  });

  it.each(turns.map(turn => [turn.name, turn] as const))('%s', async (_name, turn) => {
    const load = vi.fn(async () => ({ views: { Card: CardComponent } }));
    const message = {
      id: 'turn', role: turn.role, content: turn.content,
      delivery: turn.phase === 'streaming' ? streamingDelivery('run') : completeDelivery('run', turn.outcome ?? 'success'),
      ...(turn.toolCallIds && { toolCallIds: turn.toolCallIds }),
      ...(turn.role === 'tool' && { toolCallId: 'call_0' }),
    } as Message;
    const view = await mount([message], {
      views: views({ Card: CardComponent }),
      loadRender: load,
      a2ui: { component: A2uiStubComponent },
      answerUi: renderer(() => turn.authorized),
    });
    const row = view.row('turn');
    const expected = turn.expect;

    if (turn.role === 'tool') {
      // Tool results never get a transcript row of their own.
      expect(row).toBeNull();
      expect(view.root.querySelector('chat-generative-ui, chat-test-a2ui, chat-streaming-md, chat-test-block')).toBeNull();
      expect(load).not.toHaveBeenCalled();
      return;
    }
    expect(row).not.toBeNull();
    if (turn.role !== 'assistant') {
      // Shown as the text it is: no Markdown, no surface, no block.
      expect(row!.querySelector('chat-generative-ui, chat-test-a2ui, chat-streaming-md, chat-test-block')).toBeNull();
      expect(row!.textContent).toContain(turn.content.split('\n')[0]);
      expect(load).not.toHaveBeenCalled();
      expect(blocks).toHaveLength(0);
      return;
    }

    // What the row decided, against the fixture's own record.
    const shown = presentationOf(view, 'turn');
    expect(shown.type).toBe(expected.format);
    // Angular has no surface flag: a surface is a row that shows no prose.
    expect(shown.type === 'a2ui' || shown.type === 'json-render').toBe(expected.surface);
    expect(!!row!.querySelector('chat-streaming-md')).toBe(expected.format === 'markdown');
    expect(row!.querySelector('chat-streaming-md') === null && expected.format !== 'pending').toBe(expected.surface);

    // The parts, in the order the fixture records them.
    expect(partsOf(row!, shown.type)).toEqual(expected.parts);

    // JSON Render: the fixture's completed spec renders; its streaming
    // candidate has no typed root yet, so nothing is asked of the renderer.
    const renders = expected.format === 'json-render' && turn.phase === 'complete';
    expect(!!row!.querySelector('chat-generative-ui')).toBe(renders);
    expect(load.mock.calls.length).toBe(renders ? 1 : 0);
    if (renders) await vi.waitFor(() => expect(row!.querySelector('.chat-test-card')).not.toBeNull());

    // A2UI.
    const surface = row!.querySelector('.chat-test-a2ui');
    expect(!!surface).toBe(expected.format === 'a2ui');
    if (surface) expect(turn.content.endsWith(surface.textContent ?? '\u0000')).toBe(true);

    // Interactive blocks, in order, with their keys.
    const phases = expected.phases ?? [];
    expect(phases).toHaveLength(expected.parts.filter(type => type === 'answer-ui').length);
    const live = phases.flatMap((phase, index) => (phase === 'incomplete' ? [] : [`${index}:0`]));
    expect(blocks.map(block => block.part().key)).toEqual(live);
    expect([...row!.querySelectorAll('.chat-test-block')].map(element => element.textContent?.split('|')[0])).toEqual(live);
    blocks.forEach(block => {
      expect(block.part().phase).toBe(phases[block.part().index]);
      expect(block.message()).toBe(message);
      expect(block.options()).toEqual({ theme: 'test' });
    });
    const hosts = [...row!.querySelectorAll('chat-answer-ui-part')];
    expect(hosts).toHaveLength(phases.length);
    // Each block's phase and, when it did not finish, the reason, in order.
    expect(hosts.map(host => host.querySelector('[role="status"]')?.getAttribute('data-state') ?? 'live'))
      .toEqual(phases.map(phase => (phase === 'incomplete' ? 'incomplete' : 'live')));
    const statuses = [...row!.querySelectorAll('chat-answer-ui-part [role="status"]')];
    expect(statuses.map(status => status.getAttribute('data-reason'))).toEqual(expected.reasons ?? []);
    statuses.forEach(status => expect(status.textContent).toBe('This interactive block did not finish.'));
    if (phases.length) {
      // The program source is never shown as code.
      expect(row!.querySelector('chat-streaming-md')!.textContent).not.toContain('function Answer');
    } else if (expected.format === 'markdown' && turn.content.includes('answer-ui-v1')) {
      // An unauthorized or nested fence is an ordinary code block.
      expect(row!.querySelector('chat-streaming-md pre')).not.toBeNull();
    }

    // Copy. Angular keeps its message actions on a surface too.
    const copied = view.copyText('turn');
    if (expected.copyText !== undefined) expect(copied).toBe(expected.copyText);
    else if (!phases.length) expect(copied).toBe(turn.content);
    else expect(copied).not.toContain('function Answer');
  });
});

describe('ChatComponent classification defects', () => {
  it('renders a completed horizontal rule as Markdown', async () => {
    const view = await mount([assistant('a', '---', completeDelivery('run', 'success'))]);
    expect(view.row('a')!.querySelector('chat-streaming-md hr')).not.toBeNull();
    expect(view.copyText('a')).toBe('---');
  });

  it('renders completed JSON that is not a spec as Markdown and never loads the renderer', async () => {
    const load = vi.fn(async () => ({ views: { Card: CardComponent } }));
    const view = await mount(
      [assistant('a', '{"answer":42}', completeDelivery('run', 'success'))],
      { views: views({ Card: CardComponent }), loadRender: load },
    );
    expect(view.row('a')!.querySelector('chat-generative-ui')).toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('{"answer":42}');
    expect(view.copyText('a')).toBe('{"answer":42}');
    expect(load).not.toHaveBeenCalled();
  });

  it('never loads the renderer while JSON that is not a spec streams, or once it completes', async () => {
    const load = vi.fn(async () => ({ views: { Card: CardComponent } }));
    const view = await mount(
      [assistant('a', '{"ans', streamingDelivery('run'))],
      { views: views({ Card: CardComponent }), loadRender: load },
    );
    await view.publish([assistant('a', '{"answer":42}', streamingDelivery('run'))]);
    expect(view.row('a')!.querySelector('chat-generative-ui')).toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')).toBeNull();
    await view.publish([assistant('a', '{"answer":42}', completeDelivery('run', 'success'))]);
    expect(view.row('a')!.querySelector('chat-generative-ui')).toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('{"answer":42}');
    expect(load).not.toHaveBeenCalled();
  });

  it('renders a truncated spec that can render', async () => {
    const view = await mount(
      [assistant('a', '{"root":"card","elements":{"card":{"type":"Card","props":{"title":"Op', completeDelivery('run', 'aborted'))],
      { views: views({ Card: CardComponent }) },
    );
    expect(view.row('a')!.querySelector('chat-generative-ui')).not.toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')).toBeNull();
  });

  it('classifies again when only the delivery phase changes', async () => {
    const view = await mount([assistant('a', '---', streamingDelivery('run'))]);
    expect(view.row('a')!.querySelector('chat-streaming-md')).toBeNull();
    await view.publish([assistant('a', '---', completeDelivery('run', 'success'))]);
    expect(view.row('a')!.querySelector('chat-streaming-md hr')).not.toBeNull();
  });

  it('classifies again when a message edited in place only changes phase', async () => {
    const message = assistant('a', '---a2ui', { ...streamingDelivery('run') });
    const view = await mount([message]);
    expect(view.row('a')!.querySelector('chat-streaming-md')).toBeNull();
    Object.assign(message.delivery, { phase: 'complete', outcome: 'success' });
    await view.publish([message]);
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('a2ui');
  });

  it('keeps the marker or a spec in a user or tool message as text', async () => {
    const marker = '---a2ui_JSON---\n{"version":"1.0","createSurface":{"surfaceId":"s","catalogId":"basic"}}\n';
    const spec = '{"root":"card","elements":{"card":{"type":"Card","props":{}}}}';
    const load = vi.fn(async () => ({ views: { Card: CardComponent } }));
    const view = await mount([
      { id: 'u1', role: 'user', content: marker, delivery: completeDelivery('u1', 'success') } as Message,
      { id: 'u2', role: 'user', content: spec, delivery: completeDelivery('u2', 'success') } as Message,
      { id: 't1', role: 'tool', content: marker, toolCallId: 'c', delivery: completeDelivery('t1', 'success') } as Message,
      { id: 't2', role: 'tool', content: spec, toolCallId: 'c', delivery: completeDelivery('t2', 'success') } as Message,
      { id: 's1', role: 'system', content: spec, delivery: completeDelivery('s1', 'success') } as Message,
      assistant('a', 'Done.', completeDelivery('run', 'success')),
    ], {
      views: views({ Card: CardComponent }), loadRender: load,
      a2ui: { component: A2uiStubComponent }, answerUi: renderer(),
    });
    expect(view.root.querySelector('chat-generative-ui, chat-test-a2ui')).toBeNull();
    expect(view.row('u1')!.textContent).toContain('---a2ui_JSON---');
    expect(view.row('u2')!.textContent).toContain('"root":"card"');
    expect(view.row('t1')).toBeNull();
    expect(load).not.toHaveBeenCalled();
    const chat = view.fixture.componentInstance as unknown as { classifiers: Map<string, unknown> };
    expect([...chat.classifiers.keys()]).toEqual(['a']);
  });
});

describe('Copy with answerUi off: recorded turns', () => {
  // The same assertion as React chat's, over the same fixture: a block that
  // is shown as code is copied as code.
  const answers = turns.filter(turn =>
    turn.role === 'assistant' && turn.phase === 'complete' && turn.expect.parts.includes('answer-ui'));

  it('covers every recorded answer with blocks', () => {
    expect(answers.length).toBeGreaterThanOrEqual(5);
  });

  it.each(answers.map(turn => [turn.name, turn] as const))('copies the raw content of: %s', async (_name, turn) => {
    const message = {
      id: 'turn', role: turn.role, content: turn.content,
      delivery: completeDelivery('run', turn.outcome ?? 'success'),
      ...(turn.toolCallIds && { toolCallIds: turn.toolCallIds }),
    } as Message;
    // The other renderers are configured; only the blocks are off.
    const view = await mount([message], {
      views: views({ Card: CardComponent }),
      a2ui: { component: A2uiStubComponent },
      answerUi: false,
    });
    expect(view.row('turn')!.querySelector('chat-answer-ui-part')).toBeNull();
    expect(view.row('turn')!.querySelector('chat-streaming-md pre')).not.toBeNull();
    expect(view.copyText('turn')).toBe(turn.content);
  });
});

describe('ChatComponent [answerUi]', () => {
  const intro = 'Fuel first.\n\n';
  const done = completeDelivery('run', 'success');

  it('leaves the fence a code block with false, and costs the row nothing', async () => {
    const content = intro + fence('function Answer() {}') + '\n\nDone.';
    const view = await mount([assistant('a', content, done)], { answerUi: false });
    expect(view.row('a')!.querySelector('chat-answer-ui-part')).toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('function Answer');
    expect(view.copyText('a')).toBe(content);
  });

  it('tracks a block across a split CRLF and copies only the prose', async () => {
    const content = (intro + fence('first\nsecond') + '\n\nDone.').replaceAll('\n', '\r\n');
    const split = content.indexOf('first\r') + 'first\r'.length;
    const view = await mount(
      [assistant('a', content.slice(0, split), streamingDelivery('run'))],
      { answerUi: renderer() },
    );
    await view.publish([assistant('a', content, done)]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].part()).toMatchObject({ phase: 'complete', source: 'first\nsecond' });
    expect(view.copyText('a')).toBe('Fuel first.\n\nDone.');
  });

  it('keeps a block instance across streaming updates and replaces it with its epoch', async () => {
    const streaming = streamingDelivery('run');
    const view = await mount(
      [assistant('a', intro + fence('function Answer() {\n  return (', false), streaming)],
      { answerUi: renderer() },
    );
    expect(blocks).toHaveLength(1);
    const first = blocks[0];
    expect(first.part().key).toBe('0:0');
    expect(first.part().phase).toBe('streaming');
    const before = first.part().source;

    // The same block, more of it.
    await view.publish([assistant('a', intro + fence('function Answer() {\n  return (<stack />)\n}', false) + '\n', streaming)]);
    expect(blocks).toHaveLength(1);
    expect(first.part().key).toBe('0:0');
    expect(first.part().source.length).toBeGreaterThan(before.length);

    // The fence closes while the run goes on, then the run completes.
    const closed = intro + fence('function Answer() {\n  return (<stack />)\n}') + '\n\nDone.';
    await view.publish([assistant('a', closed, streaming)]);
    expect(first.part().phase).toBe('closed');
    await view.publish([assistant('a', closed, done)]);
    expect(blocks).toHaveLength(1);
    expect(first.part()).toMatchObject({ key: '0:0', phase: 'complete' });
    expect(destroyed).toHaveLength(0);
    expect(view.copyText('a')).toBe('Fuel first.\n\nDone.');

    // A different block under the same message ID.
    const replaced = intro + fence('function Answer() {\n  return (<text>Other</text>)\n}') + '\n\nDone.';
    await view.publish([assistant('a', replaced, completeDelivery('run-2', 'success'))]);
    expect(blocks).toHaveLength(2);
    expect(destroyed).toEqual([first]);
    expect(blocks[1].part()).toMatchObject({ key: '0:1', epoch: 1, phase: 'complete' });
    expect(view.row('a')!.querySelectorAll('.chat-test-block')).toHaveLength(1);
  });

  it('corrects one block while the run goes on, and its neighbours keep their instances', async () => {
    // The default in production. In development the default is to throw, so an
    // application whose server corrects its answers provides this.
    TestBed.overrideProvider(STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY, { useValue: 'rebuild' });
    const answer = (program: string) =>
      ['Intro', fence('one'), 'Then', fence(program), 'And', fence('three'), 'End'].join('\n\n');
    const view = await mount([assistant('a', answer('broken ('), streamingDelivery('run'))], { answerUi: renderer() });
    const [first, broken, third] = blocks;
    const shown = [...view.row('a')!.querySelectorAll('.chat-test-block')];

    // The server put the corrected message in place under the same id.
    await view.publish([assistant('a', answer('fixed ()'), streamingDelivery('run'))]);
    await view.publish([assistant('a', answer('fixed ()'), done)]);
    expect(blocks).toHaveLength(4);
    expect(destroyed).toEqual([broken]);
    expect(blocks[3].part()).toMatchObject({ key: '1:1', source: 'fixed ()', phase: 'complete' });
    expect([first, third].map(block => block.part().phase)).toEqual(['complete', 'complete']);
    const after = [...view.row('a')!.querySelectorAll('.chat-test-block')];
    expect([after[0], after[2]]).toEqual([shown[0], shown[2]]);
    expect(after[1].textContent).toContain('1:1');
    expect(view.row('a')!.textContent).toContain('End');
  });

  it('keeps the instance when identical content reloads under another generation', async () => {
    const content = intro + fence('function Answer() {}') + '\n\nDone.';
    const view = await mount([assistant('a', content, done)], { answerUi: renderer() });
    const first = blocks[0];
    await view.publish([assistant('a', content, completeDelivery('a', 'success'))]);
    expect(blocks).toEqual([first]);
    expect(destroyed).toHaveLength(0);
    expect(first.part().key).toBe('0:0');
  });

  it('asks accepts again when the message object changes, and follows a signal', async () => {
    const trusted = signal(false);
    const accepts = vi.fn((message: Message) => trusted() && message.id === 'a');
    const content = intro + fence('function Answer() {}') + '\n\nDone.';
    const view = await mount([assistant('a', content, done)], { answerUi: renderer(accepts) });
    expect(accepts).toHaveBeenCalled();
    expect(blocks).toHaveLength(0);
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('function Answer');
    expect(view.copyText('a')).toBe(content);

    trusted.set(true);
    await view.settle();
    expect(blocks).toHaveLength(1);
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).not.toContain('function Answer');
    expect(view.copyText('a')).toBe('Fuel first.\n\nDone.');

    const calls = accepts.mock.calls.length;
    const next = assistant('a', content, done);
    await view.publish([next]);
    expect(accepts.mock.calls.length).toBeGreaterThan(calls);
    expect(accepts).toHaveBeenLastCalledWith(next);
    expect(blocks).toHaveLength(1);

    // Withdrawn authorization takes the block away and restores the code block.
    trusted.set(false);
    await view.settle();
    expect(destroyed).toHaveLength(1);
    expect(view.row('a')!.querySelector('chat-answer-ui-part')).toBeNull();
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('function Answer');
    expect(view.copyText('a')).toBe(content);
  });

  it('never asks accepts about a message without the block language', async () => {
    const accepts = vi.fn(() => true);
    await mount([
      assistant('a', 'Plain **answer**.', done),
      assistant('b', '```ts\nconst a = 1;\n```', done),
      { id: 'u', role: 'user', content: fence('x'), delivery: completeDelivery('u', 'success') } as Message,
    ], { answerUi: renderer(accepts) });
    expect(accepts).not.toHaveBeenCalled();
  });

  it.each(['aborted', 'error', 'interrupted'] as const)(
    'keeps a finished block, its values and its focus when the run ends %s',
    async (outcome) => {
      @Component({ selector: 'chat-test-field', standalone: true, template: `<input class="chat-test-field" value="1">` })
      class FieldComponent extends BlockComponent {}
      // Four blocks, the last one cut off.
      const program = 'function Answer() {}';
      const content = intro + [fence(program), fence(program), fence(program), fence('function Answer() {', false)].join('\n\n');
      const view = await mount([assistant('a', content, streamingDelivery('run'))], { answerUi: renderer(() => true, FieldComponent) });
      const fields = () => [...view.row('a')!.querySelectorAll<HTMLInputElement>('.chat-test-field')];
      const before = fields();
      const live = [...blocks];
      expect(before).toHaveLength(4);
      before[1].value = '42';
      before[1].focus();
      expect(document.activeElement).toBe(before[1]);

      await view.publish([assistant('a', content, completeDelivery('run', outcome))]);
      expect(fields()).toEqual(before.slice(0, 3));
      expect(before[1].value).toBe('42');
      expect(document.activeElement).toBe(before[1]);
      expect(blocks).toEqual(live);
      expect(destroyed).toEqual([live[3]]);
      expect(live.slice(0, 3).map(block => [block.part().key, block.part().phase])).toEqual([
        ['0:0', 'complete'], ['1:0', 'complete'], ['2:0', 'complete'],
      ]);
      const statuses = [...view.row('a')!.querySelectorAll('chat-answer-ui-part [role="status"]')];
      expect(statuses.map(status => [status.getAttribute('data-reason'), status.textContent])).toEqual([
        ['unclosed', 'This interactive block did not finish.'],
      ]);
      expect(view.copyText('a')).toBe('Fuel first.');

      // A reload reads the message back under its own ID, with the saved outcome.
      await view.publish([assistant('a', content, completeDelivery('a', outcome))]);
      expect(fields()).toEqual(before.slice(0, 3));
      expect(blocks).toEqual(live);
    },
  );

  it('keeps the block of an earlier step when a later step is stopped', async () => {
    const content = intro + fence('function Answer() {}');
    const first = assistant('a', content, streamingDelivery('run'), { toolCallIds: ['c1'] });
    const view = await mount([first], { answerUi: renderer() });
    const aborted = completeDelivery('run', 'aborted');
    await view.publish([{ ...first, delivery: aborted }, assistant('b', 'Looking it', aborted)]);
    expect(blocks).toHaveLength(1);
    expect(destroyed).toHaveLength(0);
    expect(blocks[0].part().phase).toBe('complete');
    expect(view.root.querySelector('chat-answer-ui-part [role="status"]')).toBeNull();
  });

  it('shows the incomplete label with a status role and creates no renderer', async () => {
    const content = intro + fence('function Answer() {', false);
    const view = await mount([assistant('a', content, streamingDelivery('run'))], {
      answerUi: renderer(),
      answerUiLabels: { incomplete: 'Bloc inachevé.' },
    });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].labels()).toEqual({
      incomplete: 'Bloc inachevé.', unavailable: 'This interactive block is unavailable.', retry: 'Retry',
    });
    // The run is cancelled: no provisional control stays active.
    await view.publish([assistant('a', content, completeDelivery('run', 'aborted'))]);
    expect(destroyed).toHaveLength(1);
    expect(view.row('a')!.querySelector('.chat-test-block')).toBeNull();
    const status = view.row('a')!.querySelector('chat-answer-ui-part [role="status"]')!;
    expect(status.textContent).toBe('Bloc inachevé.');
    expect(status.getAttribute('data-state')).toBe('incomplete');
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).toContain('Fuel first.');
    expect(view.row('a')!.querySelector('chat-streaming-md')!.textContent).not.toContain('function Answer');
  });

  it('takes the strings of the registration, and [answerUiLabels] goes before them', async () => {
    const labels = { incomplete: 'Unvollständig.', retry: 'Nochmal' };
    const answers = { ...renderer(), labels };
    const view = await mount([
      assistant('a', intro + fence('function Answer() {}'), done),
      assistant('b', intro + fence('function Answer() {', false), completeDelivery('b', 'aborted')),
    ], { answerUi: answers });
    const status = () => view.row('b')!.querySelector('chat-answer-ui-part [role="status"]')!.textContent;
    expect(status()).toBe('Unvollständig.');
    expect(blocks.at(-1)!.labels()).toEqual({
      unavailable: 'This interactive block is unavailable.', ...labels,
    });

    view.fixture.componentRef.setInput('answerUiLabels', { incomplete: 'Bloc inachevé.' });
    await view.settle();
    expect(status()).toBe('Bloc inachevé.');
    expect(blocks.at(-1)!.labels().retry).toBe('Nochmal');

    // Another registration brings its own strings.
    view.fixture.componentRef.setInput('answerUiLabels', undefined);
    view.fixture.componentRef.setInput('answerUi', { ...answers, labels: { incomplete: 'Unfinished.' } });
    await view.settle();
    expect(status()).toBe('Unfinished.');
  });

  it.each([
    ['its constructor', class { constructor() { throw new Error('constructor failed'); } }, 'constructor failed'],
    ['its first render', class { get broken(): string { throw new Error('render failed'); } }, 'render failed'],
  ] as const)('shows the unavailable label when the renderer throws in %s', async (_where, base, reason) => {
    @Component({ selector: 'chat-test-broken', standalone: true, template: `{{ $any(this).broken }}` })
    class BrokenComponent extends (base as unknown as new () => object) {
      readonly part = input<AnswerUiPart>();
      readonly message = input<Message>();
      readonly options = input<unknown>();
      readonly labels = input<ChatAnswerUiInputs['labels']>();
    }
    const handleError = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError } }] });
    const content = intro + fence('function Answer() {}') + '\n\nDone.';
    const view = await mount([
      assistant('a', content, done),
      assistant('b', 'A later answer.', completeDelivery('b', 'success')),
    ], { answerUi: renderer(() => true, BrokenComponent) });
    const status = view.row('a')!.querySelector('chat-answer-ui-part [role="status"]')!;
    expect(status.textContent).toBe('This interactive block is unavailable.');
    expect(status.getAttribute('data-state')).toBe('unavailable');
    expect(view.row('a')!.querySelector('chat-test-broken')).toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(String(handleError.mock.calls[0][0])).toContain(reason);
    // The prose around the block and the rest of the transcript still render.
    expect(view.row('a')!.textContent).toContain('Fuel first.');
    expect(view.row('a')!.textContent).toContain('Done.');
    expect(view.row('b')!.textContent).toContain('A later answer.');
    // A later update does not try the failed renderer again.
    await view.publish([assistant('a', content, done), assistant('b', 'A later answer!', completeDelivery('b-2', 'success'))]);
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(view.row('b')!.textContent).toContain('A later answer!');
  });

  it('keeps a failing block from taking its neighbor down', async () => {
    @Component({ selector: 'chat-test-picky', standalone: true, template: `<span class="chat-test-picky">{{ part().key }}</span>` })
    class PickyComponent {
      readonly part = input.required<AnswerUiPart>();
      readonly message = input<Message>();
      readonly options = input<unknown>();
      readonly labels = input<ChatAnswerUiInputs['labels']>();
      constructor() { if (PickyComponent.created++ === 0) throw new Error('first block failed'); }
      static created = 0;
    }
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: vi.fn() } }] });
    const content = intro + fence('function Answer() { return 1 }') + '\n\nThen the hotel.\n\n' +
      fence('function Answer() { return 2 }') + '\n\nDone.';
    const view = await mount([assistant('a', content, done)], { answerUi: renderer(() => true, PickyComponent) });
    const hosts = [...view.row('a')!.querySelectorAll('chat-answer-ui-part')];
    expect(hosts).toHaveLength(2);
    expect(hosts[0].querySelector('[role="status"]')?.textContent).toBe('This interactive block is unavailable.');
    expect(hosts[1].querySelector('[role="status"]')).toBeNull();
    expect([...view.row('a')!.querySelectorAll('.chat-test-picky')].map(element => element.textContent)).toEqual(['1:0']);
    expect(view.copyText('a')).toBe('Fuel first.\n\nThen the hotel.\n\nDone.');
  });
});

describe('ChatComponent generative UI review findings', () => {
  const intro = 'Fuel first.\n\n';
  const done = completeDelivery('run', 'success');
  const copyButton = (row: HTMLElement) => row.querySelector('chat-message-actions button[aria-label="Copy to clipboard"]');

  it('offers no Copy for an answer that is only a block, and keeps the other actions', async () => {
    const view = await mount([
      assistant('a', fence('function Answer() {}'), done),
      assistant('b', intro + fence('function Answer() {}'), done),
    ], { answerUi: renderer() });
    expect(blocks).toHaveLength(2);
    expect(view.copyText('a')).toBe('');
    // Nothing to copy: a dead button is worse than none.
    expect(copyButton(view.row('a')!)).toBeNull();
    expect(view.row('a')!.querySelector('chat-message-actions button[aria-label="Thumbs up"]')).not.toBeNull();
    expect(view.copyText('b')).toBe('Fuel first.');
    expect(copyButton(view.row('b')!)).not.toBeNull();
  });

  it('copies the source of a block-only answer that is shown as code', async () => {
    const content = fence('function Answer() {}');
    const view = await mount([assistant('a', content, done)], { answerUi: renderer(() => false) });
    expect(view.copyText('a')).toBe(content);
    expect(copyButton(view.row('a')!)).not.toBeNull();
  });

  it.each([
    ['only its marks', '```', '```'],
    ['only its marks and a space', '~~~ ', '~~~ '],
    ['a partial info string', '```answer', '```'],
    ['a partial info string after spaces', '```  answer-ui', '```  '],
    ['the whole info string and no line feed', '```answer-ui-v1', '```'],
    ['the whole info string and no source', '```answer-ui-v1\n', '```'],
    ['a tilde fence', '~~~answer-', '~~~'],
  ])('withholds a trailing fence with %s from an authorized streaming answer', async (_name, tail, marks) => {
    const streaming = streamingDelivery('run');
    const view = await mount([assistant('a', intro + tail, streaming)], { answerUi: renderer() });
    const body = () => view.row('a')!.querySelector('chat-streaming-md')!;
    expect(body().textContent).toContain('Fuel first.');
    expect(body().querySelector('pre')).toBeNull();
    expect(body().textContent).not.toContain('thread');
    expect(blocks).toHaveLength(0);

    // The first source line turns the withheld fence into a block: no code block in between.
    await view.publish([assistant('a', intro + marks + 'answer-ui-v1\nfunction Answer() {\n', streaming)]);
    expect(body().querySelector('pre')).toBeNull();
    expect(blocks.map(block => block.part().key)).toEqual(['0:0']);
  });

  it('shows the same trailing fence as code when the message is not authorized, or completed', async () => {
    const view = await mount(
      [assistant('a', intro + '```answer-ui-v1\n', streamingDelivery('run'))],
      { answerUi: renderer(() => false) },
    );
    expect(view.row('a')!.querySelector('chat-streaming-md pre')).not.toBeNull();

    const other = await mount(
      [assistant('b', intro + '```thread', completeDelivery('run', 'success'))],
      { answerUi: renderer() },
    );
    expect(other.row('b')!.querySelector('chat-streaming-md pre')).not.toBeNull();
  });

  it('shows a bare trailing fence as code when the message is not authorized, blocks are off, or its line ended', async () => {
    const streaming = streamingDelivery('run');
    const refused = await mount([assistant('a', intro + '```', streaming)], { answerUi: renderer(() => false) });
    expect(refused.row('a')!.querySelector('chat-streaming-md pre')).not.toBeNull();

    const plain = await mount([assistant('b', intro + '```', streaming)], { answerUi: false });
    expect(plain.row('b')!.querySelector('chat-streaming-md pre')).not.toBeNull();

    // An opening line that ended without a language is an ordinary code block.
    const ended = await mount([assistant('c', intro + '```\n', streaming)], { answerUi: renderer() });
    expect(ended.row('c')!.querySelector('chat-streaming-md pre')).not.toBeNull();
  });

  it('never asks accepts about an ordinary trailing fence', async () => {
    const accepts = vi.fn(() => true);
    const view = await mount(
      [assistant('a', intro + '```python\n', streamingDelivery('run'))],
      { answerUi: renderer(accepts) },
    );
    expect(accepts).not.toHaveBeenCalled();
    expect(view.row('a')!.querySelector('chat-streaming-md pre')).not.toBeNull();
  });

  it('presents a message with an unknown role as plain Markdown', async () => {
    const marker = '---a2ui_JSON---\n{"version":"1.0","createSurface":{"surfaceId":"s","catalogId":"basic"}}\n';
    const spec = '{"root":"card","elements":{"card":{"type":"Card","props":{}}}}';
    const load = vi.fn(async () => ({ views: { Card: CardComponent } }));
    const accepts = vi.fn(() => true);
    const other = (id: string, content: string, delivery: Message['delivery'] = completeDelivery(id, 'success')) =>
      ({ id, role: 'developer', content, delivery }) as unknown as Message;
    const view = await mount([
      other('d1', marker),
      other('d2', spec),
      other('d3', intro + fence('function Answer() {}')),
      other('d4', '---a2ui', streamingDelivery('d4')),
    ], {
      views: views({ Card: CardComponent }), loadRender: load,
      a2ui: { component: A2uiStubComponent }, answerUi: renderer(accepts),
    });
    expect(view.root.querySelector('chat-generative-ui, chat-test-a2ui, chat-a2ui-source, chat-answer-ui-part')).toBeNull();
    expect(view.row('d1')!.querySelector('chat-streaming-md')!.textContent).toContain('a2ui_JSON');
    expect(view.row('d2')!.querySelector('chat-streaming-md')!.textContent).toContain('"root":"card"');
    expect(view.row('d3')!.querySelector('chat-streaming-md pre')).not.toBeNull();
    // Nothing is pending for a role that is never classified.
    expect(view.row('d4')!.querySelector('chat-streaming-md')!.textContent).toContain('a2ui');
    expect(presentationOf(view, 'd1').type).toBe('markdown');
    expect(load).not.toHaveBeenCalled();
    expect(accepts).not.toHaveBeenCalled();
    expect(blocks).toHaveLength(0);
    expect(view.copyText('d1')).toBe(marker);
  });

  it('classifies an assistant message again when the same ID arrives under another role', async () => {
    const marker = '---a2ui_JSON---\n{"version":"1.0","createSurface":{"surfaceId":"s","catalogId":"basic"}}\n';
    const view = await mount(
      [{ id: 'm', role: 'developer', content: marker, delivery: completeDelivery('m', 'success') } as unknown as Message],
      { a2ui: { component: A2uiStubComponent } },
    );
    expect(view.row('m')!.querySelector('.chat-test-a2ui')).toBeNull();
    await view.publish([assistant('m', marker, completeDelivery('m', 'success'))]);
    expect(view.row('m')!.querySelector('.chat-test-a2ui')).not.toBeNull();
  });

  it('tries a renderer that failed while streaming again when the block moves on', async () => {
    @Component({ selector: 'chat-test-flaky', standalone: true, template: `<span class="chat-test-flaky">{{ part().phase }}</span>` })
    class FlakyComponent {
      readonly part = input.required<AnswerUiPart>();
      readonly message = input<Message>();
      readonly options = input<unknown>();
      readonly labels = input<ChatAnswerUiInputs['labels']>();
      constructor() { if (FlakyComponent.created++ === 0) throw new Error('partial source failed'); }
      static created = 0;
    }
    const handleError = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError } }] });
    const streaming = streamingDelivery('run');
    const open = intro + fence('function Answer() {\n  return (', false);
    const view = await mount([assistant('a', open, streaming)], { answerUi: renderer(() => true, FlakyComponent) });
    const status = () => view.row('a')!.querySelector('chat-answer-ui-part [role="status"]');
    expect(status()?.getAttribute('data-state')).toBe('unavailable');
    expect(handleError).toHaveBeenCalledTimes(1);

    // More of the same phase is not another attempt: one failure per phase.
    await view.publish([assistant('a', intro + fence('function Answer() {\n  return (<stack />)', false) + '\n', streaming)]);
    expect(FlakyComponent.created).toBe(1);
    expect(status()?.getAttribute('data-state')).toBe('unavailable');

    // The same key reaches a later phase with its whole source.
    const closed = intro + fence('function Answer() {\n  return (<stack />)\n}') + '\n\nDone.';
    await view.publish([assistant('a', closed, done)]);
    expect(FlakyComponent.created).toBe(2);
    expect(status()).toBeNull();
    expect(view.row('a')!.querySelector('.chat-test-flaky')!.textContent).toBe('complete');
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('offers a retry beside the unavailable label, named by labels.retry', async () => {
    @Component({ selector: 'chat-test-once', standalone: true, template: `<span class="chat-test-once">ok</span>` })
    class OnceComponent {
      readonly part = input.required<AnswerUiPart>();
      readonly message = input<Message>();
      readonly options = input<unknown>();
      readonly labels = input<ChatAnswerUiInputs['labels']>();
      constructor() { if (OnceComponent.created++ === 0) throw new Error('first attempt failed'); }
      static created = 0;
    }
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: vi.fn() } }] });
    const content = intro + fence('function Answer() {}') + '\n\nDone.';
    const view = await mount([assistant('a', content, done)], {
      answerUi: renderer(() => true, OnceComponent),
      answerUiLabels: { retry: 'Réessayer' },
    });
    const host = view.row('a')!.querySelector('chat-answer-ui-part')!;
    const retry = host.querySelector<HTMLButtonElement>('button.chat-answer-ui__retry')!;
    expect(retry.textContent?.trim()).toBe('Réessayer');
    expect(retry.type).toBe('button');
    retry.click();
    await view.settle();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(view.row('a')!.querySelector('.chat-test-once')).not.toBeNull();
    expect(OnceComponent.created).toBe(2);
  });

  it('styles the fallback of a block', async () => {
    const view = await mount(
      [assistant('a', intro + fence('function Answer() {', false), completeDelivery('run', 'aborted'))],
      { answerUi: renderer() },
    );
    expect(view.row('a')!.querySelector('.chat-answer-ui__status')).not.toBeNull();
    const sheets = [...document.querySelectorAll('style')].map(style => style.textContent ?? '');
    const rule = sheets.find(text => text.includes('.chat-answer-ui__status'));
    expect(rule).toBeDefined();
    expect(rule).toMatch(/\.chat-answer-ui__status[^{]*\{[^}]*color:\s*var\(--tplane-chat-text-muted\)/);
  });
});

describe('[answerUi] on the popup and the sidebar', () => {
  it.each([
    ['ChatPopupComponent', ChatPopupComponent],
    ['ChatSidebarComponent', ChatSidebarComponent],
  ] as const)('%s forwards the renderer and its labels to the inner chat', async (_name, shell) => {
    const fixture = TestBed.createComponent<ChatPopupComponent | ChatSidebarComponent>(shell);
    const answers = renderer();
    const labels = { retry: 'Réessayer' };
    fixture.componentRef.setInput('agent', mockAgent({ messages: [] }));
    fixture.componentRef.setInput('answerUi', answers);
    fixture.componentRef.setInput('answerUiLabels', labels);
    fixture.detectChanges();
    await fixture.whenStable();
    const chat = fixture.debugElement.query(By.directive(ChatComponent)).componentInstance as ChatComponent;
    expect(chat.answerUi()).toBe(answers);
    expect(chat.answerUiLabels()).toBe(labels);
  });
});
