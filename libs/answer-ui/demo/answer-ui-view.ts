import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Input,
  signal,
  type OnChanges,
  type OnDestroy,
} from '@angular/core';
import type { Frame } from '../src/api';
import { createNodeView, type AnswerUiInput } from '../src/view/dom';
import { installAnswerUiStyles } from '../src/view/styles';

installAnswerUiStyles();

@Component({
  selector: 'answer-node',
  host: { 'data-node': '' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class NodeView implements OnChanges, OnDestroy {
  @Input() node!: Frame['nodes'][number];
  @Input() i!: number;
  @Input() input!: AnswerUiInput;
  private readonly view = createNodeView(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement
  );

  // A new node reference also resets a native draft the guest refused.
  ngOnChanges() {
    this.view.render(this.node, this.i, this.input);
    this.view.drawn();
  }
  ngOnDestroy() {
    this.view.destroy();
  }
}
@Component({
  selector: 'answer-view',
  host: { class: 'tp-answer-ui-view' },
  imports: [NodeView],
  template: `
    @for (node of nodes(); track $index) {
    <answer-node [node]="node" [i]="$index" [input]="input"></answer-node>
    }
  `,
})
export class AnswerUiView {
  readonly nodes = signal<Frame['nodes']>([]);
  input!: AnswerUiInput;
}
