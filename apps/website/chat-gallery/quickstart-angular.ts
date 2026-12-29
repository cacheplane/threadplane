import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import {
  provideFakeAgent,
  type FakeAgentConfig,
} from '@threadplane/angular/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';

@Component({
  selector: 'quickstart-conversation',
  imports: [ChatComponent],
  template: `<chat
    [agent]="agent"
    [answerUi]="false"
    conversationLabel="Angular conversation"
  />`,
})
class Conversation {
  readonly agent = injectAgent();
}

export default function AngularChat({ config }: { config: FakeAgentConfig }) {
  const [providers] = useState(() => provideFakeAgent(config));
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('quickstart-conversation');
    container.current.appendChild(host);
    const ref = app.bootstrap(Conversation, host);
    return () => ref.destroy();
  }, [app]);
  return createElement('div', { className: 'native angular', ref: container });
}
