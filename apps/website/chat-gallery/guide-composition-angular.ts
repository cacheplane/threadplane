import { Component, ElementRef, inject, viewChild } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatInputComponent,
  ChatMessageComponent,
  ChatMessageListComponent,
  ChatStreamingMdComponent,
  ChatSuggestionsComponent,
  markdownDocument,
  MessageTemplateDirective,
} from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { prompts, trip } from './guide-composition-data';

@Component({
  selector: 'trip-transcript',
  imports: [
    ChatMessageListComponent,
    MessageTemplateDirective,
    ChatMessageComponent,
    ChatStreamingMdComponent,
  ],
  host: {
    role: 'log',
    'aria-label': 'Trip conversation',
    tabindex: '0',
    '(scroll)': 'onScroll()',
  },
  styles: `
    :host {
      display: block;
      min-height: 0;
      height: 100%;
      overflow-y: auto;
      scrollbar-width: thin;
    }
    :host:focus-visible {
      outline: 2px solid var(--tplane-chat-focus-ring);
      outline-offset: -2px;
    }
  `,
  template: `
    <chat-message-list [agent]="agent">
      <ng-template chatMessageTemplate="human" let-message let-index="index">
        <chat-message
          role="user"
          [prevRole]="index ? 'assistant' : undefined"
          >{{ message.content }}</chat-message
        >
      </ng-template>
      <ng-template chatMessageTemplate="ai" let-message>
        <chat-message
          role="assistant"
          [current]="message.delivery.phase === 'streaming'"
          [streaming]="message.delivery.phase === 'streaming'"
        >
          <chat-streaming-md
            [document]="markdownDocument(message.content, message.delivery)"
          />
        </chat-message>
      </ng-template>
    </chat-message-list>
  `,
})
export class TripTranscript {
  readonly agent = injectAgent();
  readonly markdownDocument = markdownDocument;
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly list = viewChild.required(ChatMessageListComponent, {
    read: ElementRef,
  });
  private pinned = true;
  private readonly resize = new ResizeObserver(() => {
    if (this.pinned) this.host.scrollTop = this.host.scrollHeight;
  });

  ngAfterViewInit() {
    this.resize.observe(this.host);
    this.resize.observe(this.list().nativeElement);
  }

  onScroll() {
    const { scrollHeight, scrollTop, clientHeight } = this.host;
    this.pinned = scrollHeight - scrollTop - clientHeight < 8;
  }

  ngOnDestroy() {
    this.resize.disconnect();
  }
}

@Component({
  selector: 'trip-composer',
  host: { class: 'trip-composer' },
  imports: [TripTranscript, ChatInputComponent, ChatSuggestionsComponent],
  template: `
    <trip-transcript />
    <chat-suggestions
      role="group"
      aria-label="Suggested replies"
      [suggestions]="labels"
      (selected)="
        composer.messageText.set(prompts[$event]); composer.focusTextarea()
      "
    />
    <chat-input #composer [agent]="agent" placeholder="Ask about the trip" />
  `,
})
class TripComposer {
  readonly agent = injectAgent();
  readonly prompts = prompts;
  readonly labels = Object.keys(prompts);
}

export default function AngularPrimitives() {
  const [providers] = useState(() => provideFakeAgent({ session: trip }));
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('trip-composer');
    container.current.appendChild(host);
    const ref = app.bootstrap(TripComposer, host);
    return () => {
      ref.destroy();
      host.remove();
    };
  }, [app]);
  return createElement('div', { className: 'native angular', ref: container });
}
