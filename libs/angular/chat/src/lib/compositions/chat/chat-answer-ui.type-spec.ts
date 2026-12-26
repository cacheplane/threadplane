// What the [answerUi] slot of the three chat components takes.
import type { InputSignal, Type } from '@angular/core';
import type { Message } from '@threadplane/core';
import type { ChatPopupComponent } from '../chat-popup/chat-popup.component';
import type { ChatSidebarComponent } from '../chat-sidebar/chat-sidebar.component';
import type { ChatComponent } from './chat.component';
import type { ChatAnswerUiInputs, ChatAnswerUiRenderer } from './chat-answer-ui';

type Slot<T extends { readonly answerUi: unknown }> = T['answerUi'] extends InputSignal<infer V> ? V : never;

export function answerUiSlot(
  { answerUi }: typeof import('@threadplane/answer-ui/angular/chat'),
  component: Type<unknown>,
  mine: (message: Message) => boolean,
) {
  const values = [
    undefined,
    false as const,
    { component },
    { component, accepts: mine, options: { theme: 'dark' }, labels: { waiting: 'Earlier.', run: 'Start' } },
    answerUi<Message>(),
    answerUi<Message>({ labels: { run: 'Start' } }),
    answerUi<Message>({ accepts: mine }),
  ];
  const chat: Slot<ChatComponent>[] = values;
  const popup: Slot<ChatPopupComponent>[] = values;
  const sidebar: Slot<ChatSidebarComponent>[] = values;

  // @ts-expect-error Leave the input out to keep the blocks on.
  const on: Slot<ChatComponent> = true;
  // @ts-expect-error A renderer has a component.
  const bare: ChatAnswerUiRenderer = { accepts: mine };
  // A renderer component that knows only the first three labels still fits.
  const labels: ChatAnswerUiInputs['labels'] = { incomplete: '', unavailable: '', retry: '' };
  const all: ChatAnswerUiInputs['labels'] = {
    ...labels, waiting: '', run: '', loading: '', unloaded: '', reload: '',
  };
  return [chat, popup, sidebar, on, bare, labels, all];
}
