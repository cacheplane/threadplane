import { Component, input, signal } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { a2uiBasicCatalog, a2uiRenderer } from '@threadplane/angular/a2ui';
import { injectRenderHost } from '@threadplane/angular/render';
import {
  ChatComponent,
  action,
  ask,
  tools,
  views,
  type ClientToolLifecycle,
} from '@threadplane/angular/chat';
import {
  injectFakeAgentSession,
  provideFakeAgent,
} from '@threadplane/angular/testing';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { z } from 'zod/v4';
import { useApplication } from '../galleries/application';
import {
  messageConfig,
  question,
  showResults,
  toolConfig,
} from './guide-rich-data';

@Component({
  selector: 'trip-fare',
  template: `
    @if (price() != null) {
    <section class="trip-fare">
      <span>Airport shuttle · &#36;{{ price() }} per seat</span>
      <output>&#36;{{ seats() * price()! }}</output>
      <label
        >Seats · {{ seats() }}
        <input
          #count
          type="range"
          min="2"
          max="8"
          [value]="seats()"
          (input)="seats.set(count.valueAsNumber)"
        />
      </label>
    </section>
    }
  `,
})
class Fare {
  readonly price = input<number>();
  readonly seats = signal(3);
}

@Component({
  selector: 'trip-title',
  template: `<strong class="trip-party">{{ text() }}</strong>`,
})
class Party {
  readonly text = input('');
}

@Component({
  selector: 'trip-zone',
  template: `
    @if (clientTool()?.phase === 'running') {
    <fieldset class="trip-zone">
      <legend>Which city?</legend>
      <button type="button" (click)="host.result('America/Los_Angeles')">
        Portland
      </button>
      <button type="button" (click)="host.result('America/New_York')">
        New York
      </button>
    </fieldset>
    }
  `,
})
class ZonePicker {
  readonly host = injectRenderHost();
  readonly clientTool = input<ClientToolLifecycle>();
}

const zones = tools({
  browser_zone: action(
    'Read the browser time zone.',
    z.object({}),
    () => Intl.DateTimeFormat().resolvedOptions().timeZone
  ),
  pick_zone: ask('Ask which time zone to use.', z.object({}), ZonePicker),
});
const basic = a2uiRenderer();
const custom = a2uiRenderer({
  catalog: views({ ...a2uiBasicCatalog(), Text: Party }),
});

@Component({
  selector: 'rich-conversation',
  imports: [ChatComponent],
  template: `
    <chat
      [agent]="agent"
      [views]="variant() === 'render' ? registry : undefined"
      [a2ui]="
        variant() === 'custom'
          ? custom
          : variant() === 'basic' || variant() === 'a2ui'
          ? basic
          : undefined
      "
      [clientTools]="useTools() ? zones : undefined"
      [welcomeDisabled]="true"
    />
  `,
})
class Conversation {
  readonly agent = injectAgent();
  readonly fake = injectFakeAgentSession();
  readonly variant = input('');
  readonly useTools = input(false);
  readonly registry = views({ Fare });
  readonly zones = zones;
  readonly basic = basic;
  readonly custom = custom;
}

export default function AngularGuide({
  guide,
  variant,
}: {
  guide: string;
  variant: string;
}) {
  const useTools = guide === 'client-tools';
  const [providers] = useState(() =>
    provideFakeAgent({
      session: useTools ? toolConfig(variant) : messageConfig(variant),
    })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('rich-conversation');
    container.current.appendChild(host);
    const ref = app.bootstrap(Conversation, host);
    ref.setInput('variant', variant);
    ref.setInput('useTools', useTools);
    ref.changeDetectorRef.detectChanges();
    const fake = ref.instance.fake();
    const unsubscribe = useTools ? showResults(fake) : undefined;
    void fake.session.submit(question(variant));
    return () => {
      unsubscribe?.();
      ref.destroy();
      host.remove();
    };
  }, [app, useTools, variant]);
  return createElement('div', {
    className: 'native angular rich-guide',
    ref: container,
  });
}
