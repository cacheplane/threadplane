import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { rawMessagesAgent } from '../../../testing/raw-messages-agent';
import { completeDelivery, type Message } from '../../agent';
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
