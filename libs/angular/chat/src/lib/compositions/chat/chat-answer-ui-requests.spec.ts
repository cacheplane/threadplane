// libs/angular/chat/src/lib/compositions/chat/chat-answer-ui-requests.spec.ts
//
// What a stock <chat> asks for, and when. One test, in order: each spec file
// has its own module graph, and a module loads once.
import { expect, it, vi } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { mockAgent } from '../../testing/mock-agent';
import { completeDelivery, type Message } from '../../agent';
import { ChatComponent } from './chat.component';

const asked = vi.hoisted(() => ({ files: [] as string[], component: undefined as unknown }));
vi.mock('@threadplane/angular/chat/answer-ui', async (original) => {
  asked.files.push('host');
  return original();
});
vi.mock('@threadplane/answer-ui/angular/chat', () => {
  asked.files.push('renderer');
  return { answerUi: () => ({ component: asked.component }) };
});

@Component({ selector: 'chat-test-program', standalone: true, template: `<span class="program"></span>` })
class ProgramComponent {
  readonly part = input<unknown>();
  readonly message = input<unknown>();
  readonly options = input<unknown>();
  readonly labels = input<unknown>();
}
asked.component = ProgramComponent;

const answer = (id: string, content: string): Message =>
  ({ id, role: 'assistant', content, delivery: completeDelivery(id, 'success') });
const BLOCK = 'Before.\n\n```answer-ui-v1\nfunction Answer() {}\n```';

it('asks for nothing until a block is shown, and for no renderer until one runs', async () => {
  const fixture = TestBed.createComponent(ChatComponent);
  const agent = mockAgent({ messages: [answer('a1', 'Plain.'), answer('a2', '```ts\nconst a = 1;\n```')] });
  const register = vi.fn();
  Object.assign(agent, { answerUiControls: { version: 1, register } });
  fixture.componentRef.setInput('agent', agent);
  const settle = async () => {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await vi.dynamicImportSettled();
      await fixture.whenStable();
    }
  };
  await settle();
  expect(asked.files).toEqual([]);

  // Off, a block is code like any other.
  fixture.componentRef.setInput('answerUi', false);
  agent.messages.set([answer('a3', BLOCK)]);
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector('pre')!.textContent).toContain('function Answer');
  expect(asked.files).toEqual([]);

  // On, a restored block brings the card and nothing that could run it.
  fixture.componentRef.setInput('answerUi', undefined);
  await settle();
  expect(asked.files).toEqual(['host']);
  expect(register).not.toHaveBeenCalled();
  root.querySelector<HTMLButtonElement>('button.chat-answer-ui__run')!.click();
  await settle();
  expect(asked.files).toEqual(['host', 'renderer']);
  expect(root.querySelector('.program')).not.toBeNull();
});
