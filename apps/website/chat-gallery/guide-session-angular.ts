import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  type ComponentRef,
} from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { CHAT_LIFECYCLE, ChatComponent } from '@threadplane/angular/chat';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { createPreviewSession, type SessionView } from './guide-session-data';

@Component({
  selector: 'guide-session-header',
  imports: [DatePipe],
  host: { class: 'guide-session-reading', role: 'status' },
  template: `
    @switch (variant()) { @case ('count') { Sent from this chat
    <strong>{{ chat.messageCount() }}</strong> } @case ('time') { Last sent
    <strong>{{
      (chat.inputSubmittedAt() | date : 'mediumTime') ?? '—'
    }}</strong>
    } @case ('status') { Session <strong>{{ agent.status() }}</strong> } @case
    ('delivery') { Delivery <strong>{{ outcome() }}</strong> } @default { @if
    (agent.error(); as error) { Recovery <strong>{{ error.recovery }}</strong> }
    @else { Session <strong>{{ agent.status() }}</strong>
    } } }
  `,
})
class SessionHeader {
  readonly variant = input.required<string>();
  readonly agent = injectAgent();
  readonly chat = inject(CHAT_LIFECYCLE);
  readonly outcome = computed(() => {
    const delivery = this.agent.messages().at(-1)?.delivery;
    return delivery?.phase === 'complete'
      ? delivery.outcome
      : delivery?.phase ?? '—';
  });
}

@Component({
  selector: 'guide-session-chat',
  imports: [ChatComponent, SessionHeader],
  template: `
    <chat [agent]="agent" [welcomeDisabled]="true" [answerUi]="false">
      <guide-session-header chatHeader [variant]="variant()" />
    </chat>
  `,
})
class SessionChat {
  readonly variant = input('count');
  readonly agent = injectAgent();
}

export default function AngularSession(view: SessionView) {
  const [providers] = useState(() =>
    provideAgent({ createSession: () => createPreviewSession(view) })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  const ref = useRef<ComponentRef<SessionChat> | null>(null);

  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('guide-session-chat');
    container.current.appendChild(host);
    const chat = app.bootstrap(SessionChat, host);
    ref.current = chat;
    return () => {
      ref.current = null;
      chat.destroy();
      host.remove();
    };
  }, [app]);

  useLayoutEffect(() => {
    ref.current?.setInput('variant', view.variant);
  }, [app, view.variant]);

  return createElement('div', { className: 'native angular', ref: container });
}
