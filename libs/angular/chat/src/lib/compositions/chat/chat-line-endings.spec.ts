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

describe('CRLF fenced code in the transcript', () => {
  it('renders the code block and the messages that follow it', async () => {
    const crlf = message('a', '```js\r\nfirst();\r\nsecond();\r\n```');
    const agent = rawMessagesAgent({ messages: [crlf], status: 'idle' });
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

    agent.messages.set([crlf, message('b', 'A later answer')]);
    await settle();
    expect(element.querySelector('pre code')).not.toBeNull();
    expect(element.textContent).toContain('A later answer');
  });
});
