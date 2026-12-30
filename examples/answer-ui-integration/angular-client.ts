import '@angular/compiler';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { answerUi } from '@threadplane/answer-ui/angular/chat';
import type { AgentSession, Message } from '@threadplane/core';

/** Mount the public Chat component for this probe's one trusted reply. */
export async function mount(session: AgentSession, slider: string) {
  class Page {
    readonly agent = injectAgent();
    readonly answers = answerUi<Message>({
      accepts: (message) => message.content === slider,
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
