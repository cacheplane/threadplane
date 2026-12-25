import { Component, ChangeDetectionStrategy } from '@angular/core';

/** Built-in loading skeleton used when a render entry does not provide its own fallback component. */
@Component({
  selector: 'render-default-fallback',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../../../design-tokens/src/lib/render.css',
  styles: ':host { display: block; min-inline-size: 0; }',
  template: `
    <div class="render-default-fallback tp-render-pending" aria-atomic="true" role="status" aria-live="polite">
      <div class="render-default-fallback__label tp-genui-skeleton__label">
        <span>Building UI…</span>
      </div>
      <div class="render-default-fallback__rows tp-genui-skeleton__rows" aria-hidden="true">
        <div class="render-default-fallback__row tp-genui-skeleton__row"></div>
        <div class="render-default-fallback__row tp-genui-skeleton__row"></div>
        <div class="render-default-fallback__row tp-genui-skeleton__row"></div>
      </div>
    </div>
  `,
})
export class DefaultFallbackComponent {}
