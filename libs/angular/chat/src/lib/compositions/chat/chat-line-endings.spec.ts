import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { InteractivePart } from '@threadplane/content/messages';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadIntelligentUi } from '../../markdown/intelligent-ui-runtime';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { completeDelivery, streamingDelivery, type Message } from '../../agent';
import { ChatComponent } from './chat.component';

const message = (id: string, content: string): Message => ({
  id,
  role: 'assistant',
  content,
  delivery: completeDelivery(id, 'success'),
});

describe.each([
  ['CRLF', '```js\r\nfirst();\r\nsecond();\r\n```'],
  ['U+2028 in the opener', '```js\u2028\nfirst();\nsecond();\n```'],
  ['U+2029 in the opener', '```js\u2029\nfirst();\nsecond();\n```'],
])('fenced code in the transcript with %s', (_, content) => {
  it('renders the code block and the messages that follow it', async () => {
    const block = message('a', content);
    const agent = rawMessagesAgent({ messages: [block], status: 'idle' });
    const fixture = TestBed.createComponent(ChatComponent);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const element: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('agent', agent);
    await settle();
    expect(element.querySelector('pre code')?.textContent).toBe(
      'first();\nsecond();'
    );

    agent.messages.set([block, message('b', 'A later answer')]);
    await settle();
    expect(element.querySelector('pre code')).not.toBeNull();
    expect(element.textContent).toContain('A later answer');
  });
});

@Component({
  selector: 'chat-test-block',
  standalone: true,
  template: `<output [attr.data-block]="part().key" [attr.data-phase]="part().phase">{{ part().source }}</output>`,
})
class BlockComponent {
  readonly part = input.required<InteractivePart>();
  readonly message = input<unknown>();
  readonly options = input<unknown>();
  readonly labels = input<unknown>();
}

const answer = [
  'Before.',
  '',
  '```js',
  'first();',
  'second();',
  '```',
  '',
  '```threadplane-ui-v1',
  'const a = 1;',
  '',
  '<A />',
  '```',
  'After.',
].join('\n');

/** Streams the chunks as one message, then completes it. */
async function stream(chunks: readonly string[], authorized: boolean, seen: (view: HTMLElement) => void) {
  const agent = rawMessagesAgent({ messages: [], status: 'running' });
  const fixture = TestBed.createComponent(ChatComponent);
  fixture.componentRef.setInput('agent', agent);
  fixture.componentRef.setInput('intelligentUi', { component: BlockComponent, accepts: () => authorized });
  const element: HTMLElement = fixture.nativeElement;
  const publish = async (content: string, delivery: Message['delivery']) => {
    agent.messages.set([{ ...message('a', content), delivery }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  let content = '';
  for (const chunk of chunks) {
    await publish((content += chunk), streamingDelivery('g'));
    seen(element);
  }
  await publish(content, completeDelivery('g', 'success'));
  return element;
}

describe.each([
  ['LF', '\n'],
  ['CRLF', '\r\n'],
  ['a lone CR', '\r'],
])('fences whose lines end in %s', (_name, eol) => {
  // What finds and hosts interactive blocks loads on first use.
  beforeAll(async () => { await loadIntelligentUi(); });

  const text = answer.replaceAll('\n', eol);
  // Every CR ends a chunk, so each LF of a CRLF starts the next one.
  const cuts = text.split(/(?<=\r)/);
  describe.each([
    ['whole', [text]],
    ['character by character', [...text]],
    ['cut after each CR', cuts],
  ])('%s', (_cut, chunks) => {
    const code = (view: HTMLElement) =>
      [...view.querySelectorAll('pre code')].map((node) => node.textContent);

    it('shows an ordinary code block and an interactive one', async () => {
      const view = await stream(chunks, true, (now) => {
        // Not for one moment is the interactive block a code block.
        expect(now.querySelectorAll('pre').length).toBeLessThanOrEqual(1);
        expect(now.querySelector('pre')?.textContent ?? '').not.toContain('const a');
        expect(now.querySelectorAll('[data-block]').length).toBeLessThanOrEqual(1);
      });
      expect(code(view)).toEqual(['first();\nsecond();']);
      const blocks = view.querySelectorAll('[data-block]');
      expect(blocks).toHaveLength(1);
      expect(blocks[0].getAttribute('data-block')).toBe('0:0');
      expect(blocks[0].getAttribute('data-phase')).toBe('complete');
      expect(blocks[0].textContent).toBe('const a = 1;\n\n<A />');
      expect([...view.querySelectorAll('chat-streaming-md p')].map((node) => node.textContent?.trim())).toEqual([
        'Before.',
        'After.',
      ]);
    });

    it('shows both as code in a message that is not authorized', async () => {
      const view = await stream(chunks, false, () => undefined);
      expect(code(view)).toEqual(['first();\nsecond();', 'const a = 1;\n\n<A />']);
      expect(view.querySelector('[data-block]')).toBeNull();
    });
  });
});
