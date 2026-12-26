// libs/angular/chat/src/lib/compositions/chat/chat-lazy-parts.spec.ts
//
// What stock <chat> shows for an authorized answer before the code that finds
// and hosts interactive blocks (@threadplane/angular/chat/answer-ui) has
// loaded. Nothing here may load it up front: each spec file has its own
// module graph.
import { describe, expect, it, vi } from 'vitest';
import { afterNextRender, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { AnswerUiPart } from '@threadplane/content/messages';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { completeDelivery, streamingDelivery, type Message } from '../../agent';
import { ChatMessageActionsComponent } from '../../primitives/chat-message-actions/chat-message-actions.component';
import { ChatComponent } from './chat.component';
import type { ChatAnswerUiInputs, ChatAnswerUiRenderer } from './chat-answer-ui';

@Component({
  selector: 'chat-test-block',
  standalone: true,
  template: `<span class="chat-test-block">{{ part().key }}</span>`,
})
class BlockComponent {
  readonly part = input.required<AnswerUiPart>();
  readonly message = input.required<Message>();
  readonly options = input<unknown>();
  readonly labels = input.required<ChatAnswerUiInputs['labels']>();
}

const SOURCE = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';
const CONTENT = `Before.\n\n\`\`\`answer-ui-v1\n${SOURCE}\n\`\`\`\n\nAfter.`;
const assistant = (id: string, content: string, delivery: Message['delivery']): Message =>
  ({ id, role: 'assistant', content, delivery }) as Message;

describe('ChatComponent before the interactive block code has loaded', () => {
  // One test: the code loads once for the module graph of this file.
  it('withholds the fence, never shows program source, then renders the block with no new message', async () => {
    const accepts = vi.fn((message: Message) => message.id !== 'refused');
    const renderer: ChatAnswerUiRenderer = { component: BlockComponent, accepts };
    const agent = rawMessagesAgent({
      messages: [
        assistant('bare', 'Intro.\n\n```', streamingDelivery('run')),
        assistant('a', CONTENT, completeDelivery('run', 'success')),
        // Saved before the block language had its present name.
        assistant('saved', CONTENT.replace('answer-ui-v1', 'threadplane-ui-v1'), completeDelivery('run', 'success')),
        // Ordinary code is never a block: of a message the application
        // refuses, of one it accepts, and next to a block in one it accepts.
        assistant('refused', 'Code.\n\n```ts\nconst a = 1;\n```', completeDelivery('run', 'success')),
        assistant('code', 'Code.\n\n```ts\nconst c = 3;\n```', completeDelivery('run', 'success')),
        assistant('mixed', `Mixed.\n\n\`\`\`ts\nconst b = 2;\n\`\`\`\n\n\`\`\`answer-ui-v1\n${SOURCE}\n\`\`\``,
          completeDelivery('run', 'success')),
      ],
    });
    const fixture = TestBed.createComponent(ChatComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('answerUi', renderer);
    const root = fixture.nativeElement as HTMLElement;
    const body = (id: string) => root.querySelector<HTMLElement>(`[data-message-id="${id}"] chat-streaming-md`)!;
    const copyText = (id: string): string | undefined =>
      fixture.debugElement.queryAll(By.directive(ChatMessageActionsComponent))
        .find(actions => root.querySelector(`[data-message-id="${id}"]`)?.contains(actions.nativeElement))
        ?.componentInstance.content();

    // First paint, with no time for a module to load.
    fixture.detectChanges();
    const coldRender = body('a').innerHTML;
    // A last line that may become the fence is withheld without the code.
    expect(body('bare').textContent).toContain('Intro.');
    expect(body('bare').querySelector('pre')).toBeNull();
    // The prose on both sides, no code block, no block yet, raw Copy text.
    expect(body('a').textContent).toContain('Before.');
    expect(body('a').textContent).toContain('After.');
    expect(body('a').textContent).not.toContain('function Answer');
    expect(body('a').querySelector('pre')).toBeNull();
    expect(root.querySelector('chat-answer-ui-part, .chat-test-block')).toBeNull();
    expect(copyText('a')).toBe(CONTENT);
    expect(body('saved').querySelector('pre')).toBeNull();
    // Only a fence that names the block language, in a message the
    // application accepts, is withheld. Every other code block is code from
    // the first paint, whether or not the rest ever loads.
    expect(body('refused').querySelector('pre')?.textContent).toContain('const a = 1;');
    expect(body('code').querySelector('pre')?.textContent).toContain('const c = 3;');
    expect([...body('mixed').querySelectorAll('pre')].map(pre => pre.textContent?.trim())).toEqual(['const b = 2;']);
    expect(body('mixed').textContent).not.toContain('function Answer');

    // The code arrives. The agent publishes nothing new.
    await vi.dynamicImportSettled();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect([...body('a').querySelectorAll('.chat-test-block')].map(block => block.textContent)).toEqual(['0:0']);
    expect(body('a').textContent).not.toContain('function Answer');
    expect(body('a').querySelector('pre')).toBeNull();
    expect(body('a').textContent).toContain('Before.');
    expect(body('a').textContent).toContain('After.');
    expect(copyText('a')).toBe('Before.\n\nAfter.');
    expect(body('saved').querySelectorAll('.chat-test-block')).toHaveLength(1);
    expect(body('saved').querySelector('pre')).toBeNull();
    expect(copyText('saved')).toBe('Before.\n\nAfter.');
    expect(body('bare').querySelector('pre')).toBeNull();
    // Ordinary code blocks are still code.
    expect(body('refused').querySelector('pre')?.textContent).toContain('const a = 1;');
    expect(body('code').querySelector('pre')?.textContent).toContain('const c = 3;');
    expect([...body('mixed').querySelectorAll('pre')].map(pre => pre.textContent?.trim())).toEqual(['const b = 2;']);
    expect(body('mixed').querySelectorAll('.chat-test-block')).toHaveLength(1);

    // A chat's first render is the same once the page has loaded the code:
    // a server that never loads it and a browser that already has agree, so
    // hydration finds the markup it expects. The blocks follow that render,
    // in the same tick, so the reader never sees the difference.
    let firstRender = '';
    // Registered before the chat exists, so it runs before the chat's own
    // hook: it reads what the first render put in the document.
    TestBed.runInInjectionContext(() => afterNextRender(() => {
      firstRender = (warm.nativeElement as HTMLElement)
        .querySelector('[data-message-id="a"] chat-streaming-md')?.innerHTML ?? '';
    }));
    const warm = TestBed.createComponent(ChatComponent);
    warm.componentRef.setInput('agent', rawMessagesAgent({
      messages: [assistant('a', CONTENT, completeDelivery('run', 'success'))],
    }));
    warm.componentRef.setInput('answerUi', renderer);
    warm.detectChanges();
    expect(firstRender).toContain('Before.');
    expect(firstRender).toContain('After.');
    expect(firstRender).not.toContain('function Answer');
    expect(firstRender).not.toContain('<pre');
    expect(firstRender).not.toContain('chat-answer-ui-part');
    expect(firstRender).not.toContain('chat-test-block');
    expect(firstRender).toBe(coldRender);
    await warm.whenStable();
    warm.detectChanges();
    const warmBody = (warm.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-message-id="a"] chat-streaming-md')!;
    expect([...warmBody.querySelectorAll('.chat-test-block')].map(block => block.textContent)).toEqual(['0:0']);
  });
});
