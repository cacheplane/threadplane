import { Component, computed, input } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatActivityTemplateDirective,
  ChatComponent,
  ChatMessageComponent,
  ChatReasoningComponent,
  ChatRunActivityTemplateDirective,
  ChatSubagentCardComponent,
  ChatToolCallCardComponent,
  ChatToolCallsComponent,
  ChatToolCallTemplateDirective,
} from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { streamingDelivery } from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import {
  answer,
  calls,
  conversation,
  forecast,
  question,
  reasoning,
  secondStep,
  specialist,
  type ActivityView,
} from './guide-activity-data';

function activitySession(variant: string): FakeAgentSessionInit {
  const waiting = variant === 'waiting';
  const user = { role: 'user', content: question } as const;
  return {
    status: waiting ? 'running' : 'idle',
    messages: waiting
      ? [user]
      : [
          user,
          {
            role: 'assistant',
            content: answer,
            toolCallIds: calls.map((call) => call.id),
          },
        ],
    toolCalls: waiting ? [] : calls,
    onSubmit(_, fake) {
      const previous = fake.session.getSnapshot().toolCalls;
      const next = calls.map((call) => ({
        ...call,
        id: call.id + '-' + previous.length,
      }));
      fake.setToolCalls([...previous, ...next]);
      fake.push({
        role: 'assistant',
        content: answer,
        toolCallIds: next.map((call) => call.id),
      });
    },
  };
}

@Component({
  selector: 'trip-activity-example',
  imports: [
    ChatActivityTemplateDirective,
    ChatComponent,
    ChatMessageComponent,
    ChatReasoningComponent,
    ChatRunActivityTemplateDirective,
    ChatSubagentCardComponent,
    ChatToolCallCardComponent,
    ChatToolCallsComponent,
    ChatToolCallTemplateDirective,
  ],
  template: `
    @if (guide() === 'chat-activity-template' || guide() ===
    'chat-run-activity-template') {
    <chat [agent]="agent" placeholder="Ask about the trip">
      @if (guide() === 'chat-run-activity-template') {
      <ng-template chatRunActivityTemplate>
        <span class="trip-waiting">Planning your airport transfer…</span>
      </ng-template>
      }
      <ng-template chatActivityTemplate let-calls="toolCalls">
        @if (calls.length) { @if (variant() === 'steps') { @for (call of calls;
        track call.id) {
        <chat-tool-call-card [toolCall]="call" />
        } } @else {
        <small>{{ calls.length }} tool calls</small>
        } }
      </ng-template>
    </chat>
    } @else {
    <div class="trip-activity">
      <chat-message role="user">{{ transcript().prompt }}</chat-message>
      <chat-message role="assistant" prevRole="user">
        @switch (guide()) { @case ('chat-subagent-card') {
        <chat-subagent-card [subagent]="child()" />
        } @case ('chat-reasoning') {
        <chat-reasoning
          [content]="text()"
          [delivery]="delivery"
          [answered]="variant() === 'answered'"
          [durationMs]="variant() === 'answered' ? 4000 : undefined"
          [steps]="variant() === 'steps' ? 2 : 1"
        />
        @if (variant() === 'steps') {
        <chat-tool-call-card [toolCall]="train" />
        } } @case ('chat-tool-call-card') {
        <chat-tool-call-card [toolCall]="weather()" />
        } @case ('chat-tool-call-template') {
        <chat-tool-calls [agent]="agent" [message]="agent.messages()[1]">
          <ng-template chatToolCallTemplate="get_weather" let-call>
            @if (call.status === 'complete') {
            <strong class="trip-forecast">Portland · {{ call.result }}</strong>
            }
          </ng-template>
          @if (variant() === 'wildcard') {
          <ng-template chatToolCallTemplate="*" let-call>
            <chat-tool-call-card [toolCall]="call" />
          </ng-template>
          }
        </chat-tool-calls>
        } @default {
        <chat-tool-calls
          [agent]="agent"
          [message]="agent.messages()[1]"
          [grouping]="variant() === 'separate' ? 'none' : 'auto'"
        />
        } } @if (transcript().reply) {
        <p>{{ transcript().reply }}</p>
        }
      </chat-message>
    </div>
    }
  `,
})
class TripActivity {
  readonly agent = injectAgent();
  readonly guide = input('');
  readonly variant = input('');
  readonly transcript = computed(() =>
    conversation({ guide: this.guide(), variant: this.variant() })
  );
  readonly child = computed(() => specialist(this.variant()));
  readonly weather = computed(() => forecast(this.variant()));
  readonly train = calls[0];
  readonly text = computed(() =>
    this.variant() === 'steps' ? reasoning + '\n\n' + secondStep : reasoning
  );
  readonly delivery = streamingDelivery('trip-1');
}

export default function AngularActivity({ guide, variant }: ActivityView) {
  const [providers] = useState(() =>
    provideFakeAgent({ session: activitySession(variant) })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('trip-activity-example');
    container.current.appendChild(host);
    const ref = app.bootstrap(TripActivity, host);
    ref.setInput('guide', guide);
    ref.setInput('variant', variant);
    return () => {
      ref.destroy();
      host.remove();
    };
  }, [app, guide, variant]);
  return createElement('div', { className: 'native angular', ref: container });
}
