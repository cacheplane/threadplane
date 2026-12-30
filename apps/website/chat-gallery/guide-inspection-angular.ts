import { Component, computed, input, signal } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatApprovalCardComponent,
  ChatComponent,
  ChatInterruptPanelComponent,
  ChatInterruptTemplateDirective,
  ChatMessageComponent,
  ChatTraceComponent,
  type InterruptAction,
} from '@threadplane/angular/chat';
import { ChatDebugComponent } from '@threadplane/angular/chat/debug';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import {
  booking,
  checkpoints,
  question,
  route,
  trip,
} from './guide-inspection-data';

@Component({
  selector: 'trip-inspection',
  imports: [
    ChatComponent,
    ChatApprovalCardComponent,
    ChatInterruptPanelComponent,
    ChatInterruptTemplateDirective,
    ChatMessageComponent,
    ChatTraceComponent,
    ChatDebugComponent,
  ],
  template: `
    @switch (guide()) { @case ('chat-trace') {
    <div class="trip-lookup">
      <chat-message role="user">{{ question }}</chat-message>
      <chat-trace [state]="step().state" [defaultExpanded]="step().state === 'done'">
        <span traceLabel>{{ step().label }}</span>
        <span traceMeta>{{ step().meta }}</span>
        {{ step().detail }}
      </chat-trace>
      @if (step().reply) {
      <chat-message role="assistant">{{ step().reply }}</chat-message>
      }
    </div>
    } @case ('inspector') {
    <div class="trip-inspector">
      @if (intent()) {
        <span role="status">{{ intent() }}</span>
      } @else {
        <chat-message role="user">Make that two seats to Portland.</chat-message>
      }
      <chat-debug
        [agent]="agent"
        dock="bottom"
        storageKey=""
        [defaultOpen]="true"
        [closeOnOutsideClick]="false"
        (replayRequested)="intent.set('Replay requested for ' + $event)"
        (forkRequested)="intent.set('Fork requested for ' + $event)"
      />
    </div>
    } @case ('chat-interrupt-panel') {
    <chat [agent]="agent">
      <ng-template chatInterruptTemplate let-agent let-item="interrupt">
        <chat-interrupt-panel [agent]="agent" (action)="act($event)" />
        @if (editing(); as action) {
        <form
          class="trip-change"
          (submit)="$event.preventDefault(); answer(item.id, text.value)"
        >
          <input
            #text
            required
            [attr.aria-label]="action === 'edit' ? 'Edit request' : 'Reply'"
            [value]="action === 'edit' ? item.message : ''"
            [placeholder]="action === 'edit' ? 'Edit request' : 'Reply'"
          />
          <button type="submit">Send</button>
        </form>
        }
      </ng-template>
    </chat>
    } @case ('chat-interrupt-template') {
    <chat [agent]="agent">
      <ng-template chatInterruptTemplate let-agent let-items="interrupts">
        @for (item of items; track item.id) {
        <chat-approval-card
          [agent]="agent"
          [request]="item"
          [autoFocus]="false"
          [title]="item.message ?? 'Review request'"
          approveLabel="Approve"
          cancelLabel="Decline"
          (action)="answer(item.id, $event === 'approve')"
        />
        }
      </ng-template>
    </chat>
    } }
  `,
})
class TripInspection {
  readonly guide = input('');
  readonly variant = input('done');
  readonly agent = injectAgent();
  readonly question = question;
  readonly step = computed(() => route[this.variant() as keyof typeof route]);
  readonly intent = signal('');
  readonly editing = signal<'edit' | 'respond' | undefined>(undefined);
  private readonly answers = new Map<string, string | boolean>();

  act(action: InterruptAction) {
    if (action === 'edit' || action === 'respond') {
      this.editing.set(action);
      return;
    }
    const item = this.agent.interrupts()?.[0];
    if (item) this.answer(item.id, action === 'accept');
  }

  answer(id: string, choice: string | boolean) {
    const pending = this.agent.interrupts() ?? [];
    if (!pending.some((item) => item.id === id)) return;
    this.answers.set(id, choice);
    if (!pending.every((item) => this.answers.has(item.id))) return;
    const responses = pending.map((item) => {
      const answer = this.answers.get(item.id);
      return {
        interruptId: item.id,
        status: 'resolved' as const,
        value:
          typeof answer === 'string' ? answer : { approved: answer === true },
      };
    });
    this.answers.clear();
    this.editing.set(undefined);
    void this.agent.resume?.(responses);
  }
}

export default function AngularInspection({
  guide,
  variant,
}: {
  guide: string;
  variant: string;
}) {
  const [providers] = useState(() =>
    provideFakeAgent({
      session:
        guide === 'inspector'
          ? {
              state: trip,
              checkpoints: variant === 'history' ? checkpoints : undefined,
            }
          : guide === 'chat-trace'
          ? {}
          : booking(variant),
    })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('trip-inspection');
    container.current.appendChild(host);
    const ref = app.bootstrap(TripInspection, host);
    ref.setInput('guide', guide);
    ref.setInput('variant', variant);
    return () => {
      ref.destroy();
      host.remove();
    };
  }, [app, guide, variant]);
  return createElement('div', { className: 'native angular', ref: container });
}
