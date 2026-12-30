import { Component, signal } from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import type { createTripSessions } from './guide-upgrade-data';

@Component({
  selector: 'guide-upgrade-chat',
  imports: [ChatComponent],
  template: `
    <chat [agent]="agent" [welcomeDisabled]="true" [answerUi]="false">
      <output chatHeader class="guide-upgrade-summary">
        <code>threadId: {{ agent.threadId() }}</code>
        <span>{{ agent.messages().length }} messages</span>
      </output>
    </chat>
  `,
})
class UpgradeChat {
  readonly agent = injectAgent();
}

export default function AngularChat({
  threadId,
  createSession,
}: {
  threadId: string;
  createSession: ReturnType<typeof createTripSessions>;
}) {
  const [active] = useState(() => signal(threadId));
  const [providers] = useState(() =>
    provideAgent({ threadId: active, createSession })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    active.set(threadId);
  }, [active, threadId]);

  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('guide-upgrade-chat');
    container.current.appendChild(host);
    const chat = app.bootstrap(UpgradeChat, host);
    return () => {
      chat.destroy();
      host.remove();
    };
  }, [app]);

  return createElement('div', { className: 'native angular', ref: container });
}
