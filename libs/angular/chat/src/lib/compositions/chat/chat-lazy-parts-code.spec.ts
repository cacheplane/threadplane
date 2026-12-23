// libs/angular/chat/src/lib/compositions/chat/chat-lazy-parts-code.spec.ts
//
// A chat that has a renderer but shows only ordinary code never loads the
// code that finds and hosts interactive blocks, and shows that code at once.
// Nothing here may load it up front: each spec file has its own module graph.
import { describe, expect, it, vi } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { InteractivePart } from '@threadplane/content/messages';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { completeDelivery, streamingDelivery, type Message } from '../../agent';
import { ChatComponent } from './chat.component';
import type { ChatIntelligentUiInputs, ChatIntelligentUiRenderer } from './chat-intelligent-ui';

// Counts how often the lazily loaded entry point is evaluated.
const lazy = vi.hoisted(() => ({ loads: 0 }));
vi.mock('@threadplane/angular/chat/intelligent-ui', async (original) => {
  lazy.loads++;
  return original();
});

@Component({ selector: 'chat-test-block', standalone: true, template: `` })
class BlockComponent {
  readonly part = input.required<InteractivePart>();
  readonly message = input.required<Message>();
  readonly options = input<unknown>();
  readonly labels = input.required<ChatIntelligentUiInputs['labels']>();
}

const assistant = (id: string, content: string, delivery: Message['delivery']): Message =>
  ({ id, role: 'assistant', content, delivery }) as Message;

describe('ChatComponent with a renderer and only ordinary code', () => {
  it('shows every code block at first paint and never loads the block code', async () => {
    const renderer: ChatIntelligentUiRenderer = { component: BlockComponent, accepts: () => true };
    const agent = rawMessagesAgent({
      messages: [
        assistant('done', 'Code.\n\n```ts\nconst a = 1;\n```', completeDelivery('run', 'success')),
        assistant('live', 'More.\n\n~~~py\nb = 2', streamingDelivery('run')),
        // A fence that may still name the block language is withheld, with
        // nothing loaded, until it does.
        assistant('bare', 'Intro.\n\n```thread', streamingDelivery('run')),
      ],
    });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('intelligentUi', renderer);
    const root = fixture.nativeElement as HTMLElement;
    const body = (id: string) => root.querySelector<HTMLElement>(`[data-message-id="${id}"] chat-streaming-md`)!;

    fixture.detectChanges();
    expect(body('done').querySelector('pre')?.textContent).toContain('const a = 1;');
    expect(body('live').querySelector('pre')?.textContent).toContain('b = 2');
    expect(body('bare').querySelector('pre')).toBeNull();

    await vi.dynamicImportSettled();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(lazy.loads).toBe(0);
    expect(body('done').querySelector('pre')?.textContent).toContain('const a = 1;');
    expect(body('live').querySelector('pre')?.textContent).toContain('b = 2');
    expect(body('bare').querySelector('pre')).toBeNull();
  });
});
