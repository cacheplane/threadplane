import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import {
  injectAnswerUi,
  type AnswerUiSource,
} from '@threadplane/answer-ui/angular';
import { NodeView } from '@threadplane-internal/answer-ui-demo/answer-ui-view';
import { createPlayback } from '@threadplane-internal/answer-ui-cockpit/playback';

@Component({
  selector: 'answer-view',
  imports: [NodeView],
  template: `
    @for (node of answer.frame()?.nodes; track $index) {
    <answer-node [node]="node" [i]="$index" [input]="answer.input" />
    }
  `,
})
export class AnswerUiView {
  private readonly playback = createPlayback();
  private readonly source = signal<AnswerUiSource | null>(null);
  readonly answer = injectAnswerUi(this.source, this.playback.options);

  constructor() {
    const detach = this.playback.connect((source) => this.source.set(source));
    inject(DestroyRef).onDestroy(detach);
    effect(() =>
      this.playback.display({
        frame: this.answer.frame(),
        phase: this.answer.phase(),
        error: this.answer.error(),
        rejection: this.answer.rejection(),
      })
    );
  }
}

export const appConfig = { providers: [] };
