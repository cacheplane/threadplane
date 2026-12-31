import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { Chat } from '@threadplane/react/chat';

interface OpenChat {
  framework: 'react' | 'angular';
  history: string;
  enabled: boolean;
}

declare global {
  interface Window {
    openChat: (options: OpenChat) => Promise<void>;
    disableAnswers: () => void;
    beginReply: (text: string) => void;
    finishReply: (text: string) => void;
    historyJson: () => string;
  }
}

// Use the stock authorization policy. Only the session's messages cross a
// page boundary. Neither the user's choice to run a block nor its state does.
window.openChat = async ({ framework, history, enabled }) => {
  const fake = createFakeAgentSession({ messages: JSON.parse(history) });
  const { session } = fake;
  window.historyJson = () => JSON.stringify(session.getSnapshot().messages);
  window.beginReply = (text) => {
    const turn = session.getSnapshot().messages.length;
    fake.push({
      id: 'question-' + turn,
      role: 'user',
      content: 'Show the calculation.',
    });
    const reply = fake.stream({ id: 'reply-' + turn, text });
    window.finishReply = (tail) => {
      reply.append(tail);
      reply.complete();
    };
  };
  if (framework === 'react') {
    const host = document.querySelector('app-root');
    if (!host) throw new Error('Missing Chat mount');
    const root = createRoot(host);
    const draw = (on: boolean) =>
      flushSync(() => {
        root.render(
          <Chat
            session={session}
            generativeUi={on ? undefined : { answerUi: false }}
          />
        );
      });
    draw(enabled);
    window.disableAnswers = () => draw(false);
  } else {
    // Load JIT before evaluating the partial declarations in split chunks.
    await import('@angular/compiler');
    const { Component, provideZonelessChangeDetection, signal } = await import(
      '@angular/core'
    );
    const { bootstrapApplication } = await import('@angular/platform-browser');
    const { injectAgent, provideAgent } = await import('@threadplane/angular');
    const { ChatComponent } = await import('@threadplane/angular/chat');
    const active = signal<false | undefined>(enabled ? undefined : false);
    class Page {
      readonly agent = injectAgent();
      readonly answerUi = active;
    }
    Component({
      selector: 'app-root',
      standalone: true,
      imports: [ChatComponent],
      template: '<chat [agent]="agent" [answerUi]="answerUi()" />',
    })(Page);
    const app = await bootstrapApplication(Page, {
      providers: [
        provideZonelessChangeDetection(),
        provideAgent({ createSession: async () => session }),
      ],
    });
    await app.whenStable();
    window.disableAnswers = () => active.set(false);
  }
};
