import { Component, createComponent, input } from '@angular/core';
import {
  A2uiMessageSurfacesComponent,
  a2uiBasicCatalog,
  type A2uiRendererOptions,
} from '@threadplane/angular/a2ui';
import { experimentalFoundation } from '@threadplane/angular/a2ui/foundation';
import { ChatMessageComponent, views } from '@threadplane/angular/chat';
import { createElement, useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import { fareAlert, question } from './guide-flight-catalog-data';

@Component({
  selector: 'fare-summary',
  template: `<strong class="fare-summary">{{ text() }}</strong>`,
})
class FareSummary {
  readonly text = input('');
}

@Component({
  selector: 'flight-preferences',
  imports: [ChatMessageComponent, A2uiMessageSurfacesComponent],
  template: `
    <div class="trip-activity">
      <chat-message role="user">{{ question }}</chat-message>
      <chat-message role="assistant" prevRole="user">
        <a2ui-message-surfaces [source]="source()" [options]="options()" />
      </chat-message>
    </div>
  `,
})
class Preferences {
  readonly question = question;
  readonly source = input.required<string>();
  readonly options = input<A2uiRendererOptions>();
}

export default function AngularCatalog({ variant }: { variant: string }) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(Preferences, {
      environmentInjector: app.injector,
    });
    host.current.appendChild(ref.location.nativeElement);
    ref.setInput('source', fareAlert(variant));
    if (variant === 'custom') {
      ref.setInput('options', {
        catalog: views({ ...a2uiBasicCatalog(), Text: FareSummary }),
      });
    } else if (variant === 'foundation') {
      ref.setInput('options', experimentalFoundation());
    }
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, variant]);
  return createElement('div', { className: 'native angular', ref: host });
}
