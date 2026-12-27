import { Component, computed, input, ChangeDetectionStrategy } from '@angular/core';
import { a2uiDateTimeInput } from '@threadplane/a2ui/v1';
import type { Spec } from '@json-render/core';
import { injectRenderHost } from '@threadplane/angular/render';
import { emitBinding } from './emit-binding';

/** Renders an A2UI date, time, or local date-time input and writes changes to its bound state. */
@Component({
  selector: 'a2ui-date-time-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="a2ui-dti">
      @if (label()) {
        <label [htmlFor]="_inputId" class="a2ui-dti__label">{{ label() }}</label>
      }
      <input
        [id]="_inputId"
        [attr.aria-describedby]="errorText() ? _inputId + '-error' : null"
        [type]="native().type"
        [attr.step]="native().type === 'date' ? null : 'any'"
        [value]="native().value"
        [attr.min]="native().min ?? null"
        [attr.max]="native().max ?? null"
        [attr.aria-label]="label() ? null : names[native().type]"
        class="a2ui-dti__input"
        (change)="onChange($event)"
      />
      @if (errorText()) {
        <div class="a2ui-check-error" role="alert" [id]="_inputId + '-error'">{{ errorText() }}</div>
      }
    </div>
  `,
  styles: [`
  @layer tplane-a2ui {
    :host { --a2ui-shape-control: var(--a2ui-control-radius, var(--a2ui-shape-small)); }
    .a2ui-dti { display: flex; flex-direction: column; gap: var(--a2ui-spacing-1); }
    .a2ui-dti__label {
      font-size: var(--a2ui-typography-label-size);
      font-weight: var(--a2ui-typography-label-weight);
      color: var(--a2ui-label);
    }
    .a2ui-dti__input {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      min-height: var(--a2ui-control-height, 40px);
      font: inherit;
      padding: var(--a2ui-spacing-2) var(--a2ui-spacing-3);
      font-size: var(--a2ui-typography-body-size);
      border-radius: var(--a2ui-shape-control);
      background: var(--a2ui-input-bg);
      color: var(--a2ui-on-surface);
      border: 1px solid var(--a2ui-control-border, var(--a2ui-outline));
      outline: none;
      transition: border-color var(--a2ui-motion-duration-short) var(--a2ui-motion-easing-standard);
    }
    @media (pointer: coarse) {
      .a2ui-dti__input {
        font-size: max(16px, var(--a2ui-typography-body-size));
      }
    }
    .a2ui-dti__input:focus {
      outline: var(--a2ui-focus-ring-width) solid var(--a2ui-focus-ring-color);
      outline-offset: 2px;
      border-color: var(--a2ui-primary);
    }
    [aria-invalid=true] { border-color: var(--a2ui-error); }
    :disabled { color: var(--a2ui-on-surface-variant); }
    .a2ui-check-error {
      font-size: var(--a2ui-typography-label-size);
      color: var(--a2ui-error);
    }
  }
  `],
})
export class A2uiDateTimeInputComponent {
  private static _idCounter = 0;
  protected readonly _inputId = `a2ui-date-time-input-${++A2uiDateTimeInputComponent._idCounter}`;

  private readonly host = injectRenderHost();

  readonly label = input<string>('');
  /** 1.0 prop: ISO 8601 value (resolved DynamicString). Still renders when absent. */
  readonly value = input<string>('');
  /** 1.0 prop: enableDate — include date portion. */
  readonly enableDate = input<boolean>();
  /** 1.0 prop: enableTime — include time portion. */
  readonly enableTime = input<boolean>(false);
  /** 1.0 prop: ISO lower bound mapped to the native input's min. */
  readonly min = input<string | undefined>(undefined);
  /** 1.0 prop: ISO upper bound mapped to the native input's max. */
  readonly max = input<string | undefined>(undefined);
  /** Live validation message written by the surface's check gate
   * (bound to /_a2uiChecks/<id>); empty when valid. */
  readonly errorText = input<string>('');
  readonly _bindings = input<Record<string, string>>({});
  // Framework inputs required by the render harness.
  readonly bindings = input<Record<string, string>>({});
  readonly loading = input<boolean>(false);
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | undefined>(undefined);

  protected readonly names = { date: 'Date', time: 'Time', 'datetime-local': 'Date and time' };
  protected readonly native = computed(() => a2uiDateTimeInput({
    enableDate: this.enableDate(), enableTime: this.enableTime(),
    value: this.value(), min: this.min(), max: this.max(),
  }));

  onChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    emitBinding(this.host, this._bindings(), 'value', val);
  }
}
