import {
  Component,
  type ComponentRef,
  computed,
  input,
  signal,
} from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import {
  ChatInputComponent,
  ChatMessageComponent,
  ChatMessageListComponent,
  MessageTemplateDirective,
} from '@threadplane/angular/chat';
import { ChatSelectComponent } from '@threadplane/angular/chat/select';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { TripTranscript } from './guide-composition-angular';
import { trip } from './guide-composition-data';
import { picker } from './guide-controls-data';

@Component({
  selector: 'trip-controls',
  host: { class: 'trip-composer' },
  imports: [
    TripTranscript,
    ChatInputComponent,
    ChatSelectComponent,
    ChatMessageListComponent,
    ChatMessageComponent,
    MessageTemplateDirective,
  ],
  template: `
    @if (variant() === 'text') {
    <chat-message-list
      [agent]="agent"
      role="log"
      aria-label="Trip conversation"
    >
      <ng-template chatMessageTemplate="human" let-message>
        <chat-message role="user">{{ message.content }}</chat-message>
      </ng-template>
      <ng-template chatMessageTemplate="ai" let-message>
        <chat-message role="assistant">{{ message.content }}</chat-message>
      </ng-template>
    </chat-message-list>
    } @else {
    <trip-transcript />
    } @if (variant() === 'model' || variant() === 'pace') {
    <chat-input [agent]="agent" placeholder="Ask…">
      <chat-select
        chatInputModelSelect
        [menuLabel]="choice().label"
        [options]="choice().options"
        [(value)]="selected"
      />
      <output chatInputFooter class="trip-selection"
        >{{ variant() }}: "{{ selected() }}"</output
      >
    </chat-input>
    } @else if (variant() === 'send' || variant() === 'newline') {
    <chat-input
      [agent]="agent"
      [submitOnEnter]="variant() === 'send'"
      placeholder="Ask about the trip"
    />
    }
  `,
})
class TripControls {
  readonly agent = injectAgent();
  readonly variant = input('');
  readonly choice = computed(() => picker(this.variant()));
  readonly selected = signal('');
}

export default function AngularControls({ variant }: { variant: string }) {
  const [providers] = useState(() => provideFakeAgent({ session: trip }));
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  const component = useRef<ComponentRef<TripControls> | null>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('trip-controls');
    container.current.appendChild(host);
    const ref = app.bootstrap(TripControls, host);
    component.current = ref;
    return () => {
      component.current = null;
      ref.destroy();
      host.remove();
    };
  }, [app]);
  useLayoutEffect(() => {
    const ref = component.current;
    if (!ref) return;
    ref.setInput('variant', variant);
    ref.instance.selected.set(picker(variant).options[0].value);
    ref.changeDetectorRef.detectChanges();
  }, [app, variant]);
  return createElement('div', { className: 'native angular', ref: container });
}
