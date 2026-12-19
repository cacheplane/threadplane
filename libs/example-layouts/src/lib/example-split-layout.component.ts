import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { ExampleLayout } from './example-layout';

@Component({
  selector: 'example-split-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ex-shell ex-render' },
  encapsulation: ViewEncapsulation.None,
  styleUrl: './adaptive.css',
  templateUrl: './example-layout.html',
  styles: `
    .ex-render .split__primary {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding: clamp(1rem, 3cqi, 1.5rem);
    }
    .ex-render .ex-inspector > [secondary] {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
    }
  `,
})
export class ExampleSplitLayoutComponent extends ExampleLayout {
  protected readonly render = true;
}
