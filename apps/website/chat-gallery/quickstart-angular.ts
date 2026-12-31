import { answers } from '../public/quickstart/answer-ui/stepper.component';
import { Component, input, type ComponentRef } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatComponent,
  ChatWelcomeSuggestionComponent,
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
  imports: [
    ChatComponent,
    ChatWelcomeSuggestionComponent,
    TextTranscriptComponent,
  ],
  template: `
    @if (view() === 'transcript') {
    <threadplane-text-transcript [messages]="agent.messages()" />
    } @else {
    <chat
      #chat
      [agent]="agent"
      [welcomeDisabled]="hideWelcome()"
      [answerUi]="stepper() ? answers : renderAnswers() ? undefined : false"
      conversationLabel="Angular conversation"
    >
      @if (view() === 'welcome') {
      <chat-welcome-suggestion
        chatWelcomeSuggestions
        label="Lunch in Portland"
        value="Where can we get lunch near Powell’s Books?"
        (selected)="chat.submitMessage($event)"
      />
      } @if (view() === 'header' || view() === 'welcome') {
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
  readonly view = input<ChatView | 'welcome'>();
  readonly hideWelcome = input(false);
  readonly answers = answers;
  readonly stepper = input(false);
  readonly renderAnswers = input(false);
}

export default function AngularChat({
  config,
  view,
  onSession,
  renderAnswers = false,
  stepper = false,
}: {
  config: FakeAgentConfig;
  view?: ChatView | 'welcome';
  onSession?: (session: AgentSession) => void;
  renderAnswers?: boolean;
  stepper?: boolean;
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
    ref.setInput('stepper', stepper);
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
  }, [app, onSession, renderAnswers, stepper]);
  useLayoutEffect(() => {
    conversation.current?.setInput('view', view);
  }, [app, view]);
  return createElement('div', { className: 'native angular', ref: container });
}
