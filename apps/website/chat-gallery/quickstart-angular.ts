import { Component, input, type ComponentRef } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatComponent,
  TextTranscriptComponent,
} from '@threadplane/angular/chat';
import {
  injectFakeAgentSession,
  provideFakeAgent,
  type FakeAgentConfig,
} from '@threadplane/angular/testing';
import type { AgentSession } from '@threadplane/core';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import type { ChatView } from '../src/lib/quickstart-example';

@Component({
  selector: 'quickstart-conversation',
  imports: [ChatComponent, TextTranscriptComponent],
  template: `
    @if (view() === 'transcript') {
      <threadplane-text-transcript [messages]="agent.messages()" />
    } @else {
      <chat
        [agent]="agent"
        [welcomeDisabled]="hideWelcome()"
        [answerUi]="renderAnswers() ? undefined : false"
        conversationLabel="Angular conversation"
      >
        @if (view() === 'header') {
          <strong chatHeader>
            Portland · {{ agent.messages().length }} messages
          </strong>
        }
      </chat>
    }
  `,
})
class Conversation {
  readonly agent = injectAgent();
  readonly session = injectFakeAgentSession();
  readonly view = input<ChatView>();
  readonly hideWelcome = input(false);
  readonly renderAnswers = input(false);
}

export default function AngularChat({
  config,
  view,
  onSession,
  renderAnswers = false,
}: {
  config: FakeAgentConfig;
  view?: ChatView;
  onSession?: (session: AgentSession) => void;
  renderAnswers?: boolean;
}) {
  const [providers] = useState(() => provideFakeAgent(config));
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  const conversation = useRef<ComponentRef<Conversation> | null>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('quickstart-conversation');
    container.current.appendChild(host);
    const ref = app.bootstrap(Conversation, host);
    ref.setInput('renderAnswers', renderAnswers);
    if (onSession) {
      ref.setInput('hideWelcome', true);
      onSession(ref.instance.session().session);
    }
    conversation.current = ref;
    return () => {
      conversation.current = null;
      ref.destroy();
    };
  }, [app, onSession, renderAnswers]);
  useLayoutEffect(() => {
    conversation.current?.setInput('view', view);
  }, [app, view]);
  return createElement('div', { className: 'native angular', ref: container });
}
