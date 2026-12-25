import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import type { Spec } from '@json-render/core';
import { injectRenderHost } from '@threadplane/angular/render';
import { emitBinding } from './emit-binding';

/** Renders an A2UI range input that writes numeric changes to its bound render state. */
@Component({
  selector: 'a2ui-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="a2ui-slider">
      @if (label()) {
        <label [htmlFor]="_inputId" class="a2ui-slider__label">{{ label() }}: {{ value() }}</label>
      }
      <input
        [id]="_inputId"
        [attr.aria-describedby]="errorText() ? _inputId + '-error' : null"
        type="range"
        class="a2ui-slider__input"
        [min]="min()"
        [max]="max()"
        [step]="step()"
        [attr.aria-label]="label() ? null : 'Value'"
        [value]="value()"
        (input)="onInput($event)"
      />
      @if (errorText()) {
        <div class="a2ui-check-error" role="alert" [id]="_inputId + '-error'">{{ errorText() }}</div>
      }
    </div>
  `,
  styles: [`
@layer tplane-a2ui {
    .a2ui-slider { display: flex; flex-direction: column; gap: var(--a2ui-spacing-1); }
    .a2ui-slider__label {
      font-size: var(--a2ui-typography-label-size);
      font-weight: var(--a2ui-typography-label-weight);
      color: var(--a2ui-label);
    }
    .a2ui-slider__input {
      width: 100%;
      margin: 0;
      min-height: 24px;
      cursor: pointer;
      accent-color: var(--a2ui-primary);
    }
    .a2ui-slider__input:disabled { cursor: not-allowed; }
    .a2ui-slider__input:focus-visible {
      outline: var(--a2ui-focus-ring-width) solid var(--a2ui-focus-ring-color);
      outline-offset: 2px;
    }
    .a2ui-check-error {
      font-size: var(--a2ui-typography-label-size);
      color: var(--a2ui-error);
    }
}
`],
})
export class A2uiSliderComponent {
  private static _idCounter = 0;
  protected readonly _inputId = `a2ui-slider-${++A2uiSliderComponent._idCounter}`;

  private readonly host = injectRenderHost();

  readonly label = input<string>('');
  /** 1.0 prop: value (resolved DynamicNumber). */
  readonly value = input<number>(0);
  /** 1.0 prop: lower bound (default 0). */
  readonly min = input<number>(0);
  /** 1.0 prop: upper bound. */
  readonly max = input<number>(100);
  readonly step = input<number | 'any'>('any');
  /** Live validation message written by the surface's check gate
   * (bound to /_a2uiChecks/<id>); empty when valid. */
  readonly errorText = input<string>('');
  readonly _bindings = input<Record<string, string>>({});
  // Framework inputs required by the render harness.
  readonly bindings = input<Record<string, string>>({});
  readonly loading = input<boolean>(false);
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | undefined>(undefined);

  onInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    emitBinding(this.host, this._bindings(), 'value', val);
  }
}
