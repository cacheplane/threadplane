import '@angular/compiler';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { answerUi } from '@threadplane/answer-ui/angular/chat';
import type { AgentSession, Message } from '@threadplane/core';

/** Authorize only this journey's fixed interactive replies. */
export async function mount(session: AgentSession, answers: readonly string[]) {
  class Page {
    readonly agent = injectAgent();
    readonly answers = answerUi<Message>({
      accepts: (message) =>
        typeof message.content === 'string' &&
        answers.includes(message.content),
    });
  }
  Component({
    selector: 'app-root',
    standalone: true,
    imports: [ChatComponent],
    template: '<chat [agent]="agent" [answerUi]="answers" />',
  })(Page);
  const app = await bootstrapApplication(Page, {
    providers: [
      provideZonelessChangeDetection(),
      provideAgent({ createSession: async () => session }),
    ],
  });
  await app.whenStable();
  return () => app.destroy();
}
