import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Literal observed text. The caller owns tool/result association and formatting. */
@Component({
  selector: 'threadplane-tool-observation',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-label]="label()">
      <h3>{{ name() }}</h3>
      <dl>
        <dt>Arguments</dt>
        <dd>
          <pre>{{ argumentsText() }}</pre>
        </dd>
        @if (resultText() !== undefined) {
        <dt>Result</dt>
        <dd>
          <pre>{{ resultText() }}</pre>
        </dd>
        }
      </dl>
    </section>
  `,
  styles: `
    :host {
      display: block;
      color: var(--tplane-chat-text, var(--ds-text-primary, CanvasText));
      font-family: var(--tplane-chat-font-family, inherit);
      font-size: var(--tplane-chat-font-size-sm, .875rem);
      line-height: var(--tplane-chat-line-height-tight, 1.5);
      overflow-wrap: anywhere;
    }
    section {
      margin-block: var(--tplane-chat-space-4, 1rem);
      padding-inline-start: var(--tplane-chat-space-4, 1rem);
      border-inline-start: 2px solid var(--tplane-chat-separator, var(--ds-border, GrayText));
    }
    h3 { margin-block: 0 var(--tplane-chat-space-2, .5rem); font: inherit; font-weight: 600; }
    dl, dd { margin: 0; }
    dt { font-weight: 600; }
    pre {
      margin-block: .25rem;
      font-family: var(--tplane-chat-font-mono, monospace);
      font-size: var(--tplane-chat-font-size-xs, .75rem);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class ToolObservationComponent {
  readonly name = input.required<string>();
  readonly argumentsText = input.required<string>();
  readonly resultText = input<string>();
  readonly label = input('Tool observation');
}
