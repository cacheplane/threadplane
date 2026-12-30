import { Component, input } from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { ChatComponent, views } from '@threadplane/angular/chat';
import type { AgentSession } from '@threadplane/core';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';

@Component({
  selector: 'trip-stop',
  template: `
    <div class="trip-stop">
      <span>Union Station</span>
      <strong>{{ city() }}</strong>
      <span>{{ time() }}</span>
    </div>
  `,
})
class Stop {
  readonly city = input('…');
  readonly time = input('…');
}

@Component({
  selector: 'guide-stream-chat',
  imports: [ChatComponent],
  template:
    '<chat [agent]="agent" [views]="registry" [welcomeDisabled]="true" />',
})
class StreamChat {
  readonly agent = injectAgent();
  readonly registry = views({ Stop });
}

export default function AngularStream({ session }: { session: AgentSession }) {
  const [providers] = useState(() =>
    provideAgent({ createSession: async () => session })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('guide-stream-chat');
    container.current.appendChild(host);
    const chat = app.bootstrap(StreamChat, host);
    return () => {
      chat.destroy();
      host.remove();
    };
  }, [app]);
  return createElement('div', { className: 'native angular', ref: container });
}
