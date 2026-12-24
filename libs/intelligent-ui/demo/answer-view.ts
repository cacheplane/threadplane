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
import { createNodeView } from '../src/view/dom';

// One node of a frame. The markup comes from the package's shared DOM
// renderer (src/view), the same one <tp-answer-view> uses. This page keeps
// its own style sheet.
@Component({
  selector: 'answer-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class NodeView implements OnChanges, OnDestroy {
  @Input() node!: Frame['nodes'][number];
  @Input() i!: number;
  @Input() input!: (index: number, value: number) => void;
  private readonly view = createNodeView(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement
  );

  // A new node reference also resets a native draft the guest refused.
  ngOnChanges() {
    this.view.render(this.node, this.i, this.input);
  }
  ngOnDestroy() {
    this.view.destroy();
  }
}
@Component({
  selector: 'answer-view',
  imports: [NodeView],
  template: `
    @for (node of nodes(); track $index) {
    <answer-node [node]="node" [i]="$index" [input]="input"></answer-node>
    }
  `,
})
export class AnswerView {
  readonly nodes = signal<Frame['nodes']>([]);
  input!: (index: number, value: number) => void;
}
