// What stock <chat> does with JSON nested past the limit its parsers read.
import { describe, expect, it } from 'vitest';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { a2uiRenderer } from '@threadplane/angular/chat/a2ui';
import { views } from '@threadplane/angular/render/registry';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { completeDelivery, streamingDelivery, type Message, type ToolCall } from '../../agent';
import { ChatMessageActionsComponent } from '../../primitives/chat-message-actions/chat-message-actions.component';
import { ChatSubagentCardComponent } from '../chat-subagent-card/chat-subagent-card.component';
import { ChatToolCallCardComponent } from '../chat-tool-call-card/chat-tool-call-card.component';
import { ChatComponent } from './chat.component';

@Component({ selector: 'chat-test-card', standalone: true, template: `<span class="chat-test-card">{{ title() }}</span>` })
class CardComponent {
  readonly title = input<unknown>();
  readonly x = input<unknown>();
}

const LEVELS = 100_000;
const nest = '['.repeat(LEVELS) + ']'.repeat(LEVELS);
const card = '"card":{"type":"Card","props":{"title":"Ops"}}';
const message = (id: string, content: string, streaming = false): Message => ({
  id, role: 'assistant', content,
  delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
});
const around = (deep: Message) =>
  [message('before', 'An earlier answer'), deep, message('after', 'A later answer')];

async function mount(messages: Message[], inputs: Record<string, unknown> = {}, toolCalls: ToolCall[] = []) {
  // In a plain signal: the fake session copies its calls by recursion.
  const agent = Object.assign(rawMessagesAgent({ messages }), { toolCalls: signal(toolCalls) });
  const fixture = TestBed.createComponent(ChatComponent);
  fixture.componentRef.setInput('agent', agent);
  fixture.componentRef.setInput('views', views({ Card: CardComponent }));
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const row = (id: string) => root.querySelector<HTMLElement>(`[data-message-id="${id}"]`)!;
  return {
    root, row,
    cards: () => root.querySelectorAll('.chat-test-card').length,
    publish: async (next: Message[]) => { agent.messages.set(next); await settle(); },
    copyText: (id: string): string | undefined =>
      fixture.debugElement.queryAll(By.directive(ChatMessageActionsComponent))
        .find(actions => row(id).contains(actions.nativeElement))?.componentInstance.content(),
    neighbours: () => {
      expect(root.textContent).toContain('An earlier answer');
      expect(root.textContent).toContain('A later answer');
    },
  };
}

describe('JSON nested past the limit in <chat>', () => {
  it.each([
    ['a value of JSON that is not a spec', `{"answer":${nest}}`],
    ['a member before the elements', `{"root":"card","state":{"x":${nest}},"elements":{${card}}}`],
  ])('shows a finished message as text with its actions: %s', async (_name, content) => {
    const view = await mount(around(message('deep', content)));
    expect(view.cards()).toBe(0);
    expect(view.row('deep').querySelector('chat-streaming-md')?.textContent).toContain(content.slice(0, 8));
    expect(view.copyText('deep')).toBe(content);
    view.neighbours();
  });

  it('keeps the surface of a spec that is too deep after its root, like one with a syntax error there', async () => {
    const start = `{"root":"card","elements":{${card},"b":{"type":"Card","props":{"x":`;
    for (const rest of [`${nest}}}}}`, 'oops}}}}']) {
      for (const streaming of [true, false]) {
        const view = await mount(around(message('deep', start + rest, streaming)));
        expect(view.cards()).toBe(1);
        view.neighbours();
      }
    }
  });

  it('streams past the limit and settles', async () => {
    const start = '{"root":"card","elements":{"card":{"type":"Card","props":{"title":"Ops","x":';
    const view = await mount(around(message('deep', start, true)));
    expect(view.cards()).toBe(1);
    for (const length of [100, 128, 200, 5000, LEVELS]) {
      await view.publish(around(message('deep', start + '['.repeat(length), true)));
      expect(view.cards()).toBe(1);
      view.neighbours();
    }
    await view.publish(around(message('deep', `${start}${nest}}}}}`)));
    expect(view.root.querySelector('.chat-test-card')?.textContent).toBe('Ops');
    view.neighbours();
  });

  it('refuses an A2UI frame and keeps the rest of the transcript', async () => {
    const frame = `{"version":"1.0","createSurface":{"surfaceId":"s","x":${nest}}}\n`;
    for (const streaming of [true, false]) {
      const view = await mount(
        around(message('deep', `---a2ui_JSON---\n${frame}`, streaming)),
        { a2ui: a2uiRenderer() },
      );
      expect(view.row('deep').querySelector('a2ui-message-surfaces')).not.toBeNull();
      view.neighbours();
    }
  });

  it.each([
    ['arguments', { status: 'running', args: { x: JSON.parse(nest) } }],
    ['an array result', { status: 'complete', args: {}, result: JSON.parse(nest) }],
    ['a text result', { status: 'complete', args: {}, result: `{"title":"Ops","x":${nest}}` }],
  ] as const)('shows a tool call with too deep %s, as a row or as a view', async (_name, fields) => {
    for (const name of ['lookup', 'Card']) {
      const call = { id: 'c', name, ...fields } as unknown as ToolCall;
      const view = await mount(
        around({ ...message('deep', 'Looking it up'), toolCallIds: ['c'] } as Message),
        {}, [call],
      );
      view.neighbours();
      expect(view.root.textContent).toContain('Looking it up');
      // The view is there, without the props it could not resolve.
      expect(view.cards()).toBe(name === 'Card' ? 1 : 0);
    }
  });

  it('names the kind of a value too deep to write in the tool and subagent cards', () => {
    const value = JSON.parse(nest);
    const tool = TestBed.createComponent(ChatToolCallCardComponent);
    tool.componentRef.setInput('toolCall', { id: 'c', name: 'lookup', args: { x: value }, result: value });
    tool.componentRef.setInput('defaultCollapsed', false);
    tool.detectChanges();
    expect(tool.componentInstance.formatJson({ x: value })).toBe('[object Object]');
    expect(tool.componentInstance.formatJson(value)).toBe('[object Array]');
    const child = TestBed.createComponent(ChatSubagentCardComponent);
    child.componentRef.setInput('subagent', {
      id: 's', name: 'researcher', status: 'complete', messages: [],
      toolCalls: [{ id: 'c', name: 'lookup', args: { x: value }, status: 'complete', result: value }],
    });
    child.componentRef.setInput('toolOutcome', () => undefined);
    child.detectChanges();
    expect(child.nativeElement.textContent).toContain('researcher');
  });
});
