import { Component, output } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { a2uiRenderer } from '@threadplane/angular/a2ui';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import type { A2uiActionMessage } from '@threadplane/a2ui';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { flightSession, type InspectAction } from './guide-flight-data';

@Component({
  selector: 'flight-search',
  imports: [ChatComponent],
  template: '<chat [agent]="agent" [a2ui]="renderer" />',
})
class FlightSearch {
  readonly agent = injectAgent();
  readonly submitted = output<A2uiActionMessage>();
  readonly renderer = a2uiRenderer({
    runtime: {
      send: (frame) => {
        if ('action' in frame) this.submitted.emit(frame);
      },
    },
  });
}

export default function AngularFlight({ inspect }: { inspect: InspectAction }) {
  const [providers] = useState(() =>
    provideFakeAgent({ session: flightSession })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('flight-search');
    container.current.appendChild(host);
    const ref = app.bootstrap(FlightSearch, host);
    ref.instance.submitted.subscribe(inspect);
    return () => {
      ref.destroy();
      host.remove();
    };
  }, [app, inspect]);
  return createElement('div', { className: 'native angular', ref: container });
}
