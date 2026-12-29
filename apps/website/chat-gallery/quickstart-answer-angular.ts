import { Component } from '@angular/core';
import { MarkdownComponent } from '@threadplane/angular/markdown';
import { AnswerUiBlockComponent } from '@threadplane/answer-ui/angular';
import { createElement, useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import { reply } from './quickstart-answer-message';

@Component({
  selector: 'quickstart-coffee',
  imports: [MarkdownComponent, AnswerUiBlockComponent],
  template: `
    <threadplane-markdown [snapshot]="reply.markdown" />
    <tp-answer-ui-block [part]="reply.block" />
  `,
})
class CoffeeMessage {
  readonly reply = reply;
}

export default function AngularAnswer() {
  const app = useApplication();
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('quickstart-coffee');
    container.current.appendChild(host);
    const ref = app.bootstrap(CoffeeMessage, host);
    return () => ref.destroy();
  }, [app]);
  return createElement('div', { className: 'native angular', ref: container });
}
