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
    .ex-render .split__header {
      container: sample-picker / inline-size;
      flex: none;
      border-bottom: 1px solid var(--tplane-chat-separator);
    }
    @container sample-picker (width < 560px) {
      .ex-render .split__header .bar {
        flex-wrap: wrap;
        gap: 4px;
        padding: 6px 8px;
      }
      .ex-render .split__header .tabs {
        order: 1;
        flex: 1 0 100%;
        min-width: 0;
        box-sizing: border-box;
        border-radius: 14px;
      }
      .ex-render .split__header .tab {
        flex: 1;
        min-width: 0;
        min-height: 44px;
        padding: 4px;
        line-height: 1.25;
        border-radius: 10px;
        text-wrap: balance;
        overflow-wrap: anywhere;
      }
    }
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
