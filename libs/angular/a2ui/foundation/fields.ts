import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { commonStyles, FoundationView, Glyph } from './shared';

const fieldStyles = `
@layer tplane-a2ui {
  label,.label {display:block; font-weight:var(--a2ui-typography-label-weight);color:var(--a2ui-label,var(--a2ui-on-surface));margin-block-end:var(--a2ui-spacing-1)}
  div:focus-within > :is(label,.label) {color:var(--accent)}
  .group {display:flex; gap:var(--a2ui-spacing-2); flex-wrap:wrap; align-items:center}
  input,textarea,select,.box {
    box-sizing:border-box;
    background-color:var(--a2ui-input-bg);
    color:var(--a2ui-input-text);
    border:1px solid var(--a2ui-control-border,var(--a2ui-border,var(--a2ui-outline)));
    border-radius:var(--a2ui-control-radius,var(--a2ui-shape-medium));
    padding:var(--a2ui-spacing-2) var(--a2ui-spacing-3);
    min-height:var(--a2ui-control-height,40px)
  }
  input,textarea {flex:1 1 9rem; min-width:0; max-width:100%; font-weight:400}
  input:focus-visible,select:focus-visible {outline-color:var(--accent)}
  [aria-invalid=true] {border-color:var(--a2ui-error)}
  small,[role=alert] {display:block; margin-top:var(--a2ui-spacing-1)}
}
`;

@Component({
  selector: 'a2ui-foundation-text-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    fieldStyles,
    `
    @layer tplane-a2ui {
      .box {
        display: flex;
        align-items: center;
        gap: var(--a2ui-spacing-2);
      }
      .box input,
      .box textarea {
        background: none;
        color: inherit;
        border: none;
        padding: 0;
        min-height: var(--a2ui-spacing-5);
        outline: none;
      }
      .filled,
      .search {
        background-color: var(--a2ui-surface-variant);
        border-color: transparent;
      }
      .filled {
        border-bottom-color: var(--a2ui-on-surface-variant);
        border-end-start-radius: 0;
        border-end-end-radius: 0;
      }
      .search {
        border-radius: 999px;
        padding-block: var(--a2ui-spacing-1);
      }
      .box:focus-within {
        outline: 2px solid var(--accent);
      }
      .invalid {
        border-color: var(--a2ui-error);
      }
      .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
      button {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 32px;
        min-width: 32px;
        padding: var(--a2ui-spacing-1);
      }
      textarea {
        resize: vertical;
      }
    }
    `,
  ],
  template: `
    <div [style.--accent]="color('focusColor') || 'var(--a2ui-primary)'">
      @if(text('label')){<label [attr.for]="controlId"
        >{{ text('label') }}@if(flag('showRequiredIndicator')){<span
          aria-hidden="true"
        >
          *</span
        >}</label
      >}
      <div
        class="box"
        [class.invalid]="!!message()"
        [class.search]="search()"
        [class.filled]="variant() === 'filled'"
        [style.border-radius]="shape()"
        [style.background-color]="background()"
        [style.color]="foreground()"
      >
        <a2ui-foundation-glyph [name]="prop('leadingIcon')" />{{
          text('prefixText')
        }}
        @if(multiline()){
        <textarea
          #field
          [id]="controlId"
          [value]="compositionStart() ?? value()"
          [rows]="rows()"
          [readOnly]="readOnly()"
          [disabled]="flag('disabled')"
          [placeholder]="text('placeholder')"
          [attr.maxlength]="limit()"
          [attr.aria-label]="name()"
          [attr.aria-required]="flag('showRequiredIndicator') || null"
          [attr.aria-invalid]="message() ? true : null"
          [attr.aria-description]="feedback()"
          [attr.aria-describedby]="feedbackId()"
          (compositionstart)="compositionStart.set(value())"
          (compositionend)="compositionStart.set(null); commit($event, field)"
          (input)="commit($event, field)"
        ></textarea>
        }@else {
        <input
          #field
          [id]="controlId"
          [type]="search() ? 'search' : text('type') || 'text'"
          [value]="compositionStart() ?? value()"
          [readOnly]="readOnly()"
          [disabled]="flag('disabled')"
          [placeholder]="text('placeholder')"
          [attr.maxlength]="limit()"
          [attr.pattern]="text('validationRegexp') || null"
          [attr.aria-label]="name()"
          [attr.aria-required]="flag('showRequiredIndicator') || null"
          [attr.aria-invalid]="message() ? true : null"
          [attr.aria-description]="feedback()"
          [attr.aria-describedby]="feedbackId()"
          (compositionstart)="compositionStart.set(value())"
          (compositionend)="compositionStart.set(null); commit($event, field)"
          (input)="commit($event, field)"
          (keydown)="keyDown($event)"
        />
        }
        {{ text('suffixText') }}
        @if(search()){<button
          type="button"
          aria-label="Search"
          [disabled]="node().disabled"
          (click)="node().press($event)"
        >
          <a2ui-foundation-glyph
            [name]="text('trailingIcon') || 'sys-icon-search'"
          /></button
        >} @else {<a2ui-foundation-glyph [name]="prop('trailingIcon')" />}
      </div>
      @if(feedbackId(); as id) {
      <div [id]="id">
        @if(accessibility().description){<span class="visually-hidden">{{
          accessibility().description
        }}</span
        >} @if(helper()){<small>{{ helper() }}</small
        >} @if(message()){<span role="alert">{{ message() }}</span
        >}
      </div>
      }
    </div>
  `,
})
export class TextField extends FoundationView {
  readonly search = computed(() => this.node().type === 'Search');
  private static nextId = 0;
  readonly controlId = 'a2ui-field-' + ++TextField.nextId;
  readonly fieldName = computed(() => (this.search() ? 'inputText' : 'value'));
  readonly value = computed(() => this.text(this.fieldName()));
  readonly name = computed(
    () => this.label() || (this.search() ? 'Search' : 'Text')
  );
  readonly readOnly = computed(() => !this.node().canEdit(this.fieldName()));
  readonly limit = computed(() =>
    this.prop('maxLength') == null
      ? null
      : Math.max(0, Math.floor(this.number('maxLength', 0)))
  );
  readonly rows = computed(() =>
    Math.min(
      20,
      Math.max(
        1,
        Math.floor(this.number('rows', this.flag('multiline') ? 3 : 1))
      )
    )
  );
  readonly multiline = computed(
    () => this.flag('multiline') || this.rows() > 1
  );
  readonly helper = computed(() =>
    this.text(this.search() ? 'supportingText' : 'helperText')
  );
  private readonly invalidValue = signal<string | null>(null);
  readonly message = computed(
    () =>
      this.error() ||
      (this.invalidValue() === this.value()
        ? this.text('errorText') || 'Invalid format'
        : this.text('validationRegexp')
        ? ''
        : this.text('errorText'))
  );
  readonly feedbackId = computed(() =>
    this.helper() || this.message() ? this.controlId + '-feedback' : null
  );
  readonly feedback = computed(
    () =>
      [this.description(), this.helper(), this.error() ? '' : this.message()]
        .filter(Boolean)
        .join(' ') || null
  );
  // Keep Angular's value binding unchanged until the IME commits. Some
  // browsers also send a final input event before the next render.
  readonly compositionStart = signal<string | null>(null);
  private pending: { id: string; value: string } | undefined;
  commit(event: Event, field: HTMLInputElement | HTMLTextAreaElement) {
    if (
      this.compositionStart() !== null ||
      this.readOnly() ||
      (event as InputEvent).isComposing
    )
      return;
    if (
      event.type === 'input' &&
      this.pending?.id === this.node().key &&
      this.pending.value === field.value
    )
      return;
    if (event.type === 'compositionend') {
      this.pending = { id: this.node().key, value: field.value };
      queueMicrotask(() => (this.pending = undefined));
    }
    this.invalidValue.set(field.validity.valid ? null : field.value);
    if (field.value === this.value()) return;
    this.node().write(this.fieldName(), field.value);
    if (!this.search() && field.validity.valid) void this.node().press(event);
  }
  keyDown(event: KeyboardEvent) {
    if (
      this.search() &&
      event.key === 'Enter' &&
      this.compositionStart() === null &&
      !event.isComposing
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void this.node().press(event);
    }
  }
}

function validDate(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

@Component({
  selector: 'a2ui-foundation-date',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [commonStyles, fieldStyles],
  template: `
    <div [style.--accent]="selection()">
      <span class="label">{{ text('label') || 'Date' }}</span>
      <div class="group">
        @for(field of fields();track field){
        <input
          #date
          [type]="picker() ? 'date' : 'text'"
          [value]="text(field)"
          [min]="min(field)"
          [max]="max(field)"
          [placeholder]="text('placeholder') || 'YYYY-MM-DD'"
          [disabled]="!node().canEdit(field)"
          [attr.aria-label]="
            name() + (range() ? (field === 'value' ? ' start' : ' end') : '')
          "
          [attr.aria-description]="
            invalid() === field ? warning : description()
          "
          [attr.aria-invalid]="invalid() === field || error() ? true : null"
          (input)="setDate($event, field, date)"
          (blur)="restore(field, date)"
        />
        }
      </div>
      @if(invalid() || error()){<span role="alert">{{
        invalid() ? warning : error()
      }}</span
      >}
    </div>
  `,
})
export class Datepicker extends FoundationView {
  readonly range = computed(() => this.variant().startsWith('range-'));
  readonly picker = computed(() => !this.variant().endsWith('input'));
  readonly name = computed(() => this.label() || 'Date');
  readonly fields = computed(() =>
    this.range() ? ['value', 'endDate'] : ['value']
  );
  readonly invalid = signal<string | null>(null);
  readonly warning = 'Enter a valid date in range (YYYY-MM-DD).';
  min(field: string) {
    return [
      this.text('minDate'),
      field === 'endDate' ? this.text('value') : '',
    ].sort()[1];
  }
  max(field: string) {
    return (
      [
        this.text('maxDate'),
        field === 'value' && this.range() ? this.text('endDate') : '',
      ]
        .filter(Boolean)
        .sort()[0] || ''
    );
  }
  setDate(event: Event, field: string, input: HTMLInputElement) {
    const value = input.value;
    if (
      input.validity.badInput ||
      (value &&
        (!validDate(value) ||
          value < this.min(field) ||
          (this.max(field) && value > this.max(field))))
    ) {
      this.invalid.set(field);
      return;
    }
    this.invalid.set(null);
    if (value !== this.text(field)) this.update(event, field, value);
  }
  restore(field: string, input: HTMLInputElement) {
    if (this.invalid() !== field) return;
    input.value = this.text(field);
    this.invalid.set(null);
  }
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

@Component({
  selector: 'a2ui-foundation-time',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    fieldStyles,
    `
    @layer tplane-a2ui {
      .dial {
        position: relative;
        width: min(100%, 16rem);
        aspect-ratio: 1;
        margin: var(--a2ui-spacing-3) auto;
        border-radius: 50%;
        background-color: var(--a2ui-surface-variant);
      }
      .dial button {
        position: absolute;
        left: 50%;
        top: 50%;
        translate: -50% -50%;
        width: 14%;
        aspect-ratio: 1;
        border-radius: 50%;
        padding: 0;
        font-variant-numeric: tabular-nums;
      }
      button[aria-pressed='true'] {
        background-color: var(--accent);
        color: var(--on-accent);
      }
    }
    `,
  ],
  template: `
    <div [style.--accent]="selection()" [style.--on-accent]="selectionForeground()">
      <label [attr.for]="controlId">{{ text('label') || 'Time' }}</label>
      <div class="group">
        <input
          #time
          [id]="controlId"
          type="text"
          [placeholder]="text('placeholder') || 'HH:MM'"
          [value]="display()"
          [disabled]="!node().canEdit('value')"
          [attr.aria-label]="name()"
          [attr.aria-description]="invalid() ? warning : description()"
          [attr.aria-invalid]="invalid() || error() ? true : null"
          (input)="setTime($event, time.value)"
          (blur)="restore(time)"
        />
        @if(!military()){
        <select
          #period
          [attr.aria-label]="name() + ' period'"
          [disabled]="!node().canEdit('value')"
          (change)="setPeriod($event, period.value === 'PM')"
        >
          <option [selected]="!pm()">AM</option>
          <option [selected]="pm()">PM</option>
        </select>
        } @if(dial()){<button
          type="button"
          [disabled]="!node().canEdit('value')"
          (click)="minutes.set(!minutes())"
        >
          {{ minutes() ? 'Hours' : 'Minutes' }}</button
        >}
      </div>
      @if(dial()){
      <div
        class="dial"
        role="group"
        [attr.aria-label]="name() + (minutes() ? ' minutes' : ' hours')"
      >
        @for(tick of ticks();track $index){
        <button
          type="button"
          [style.left.%]="tick.x"
          [style.top.%]="tick.y"
          [attr.aria-pressed]="
            !!text('value') &&
            (minutes() ? minute() : displayHour()) === tick.value
          "
          [disabled]="!node().canEdit('value')"
          (click)="pick($event, tick.value)"
        >
          {{ tick.label }}
        </button>
        }
      </div>
      } @if(invalid() || error()){<span role="alert">{{
        invalid() ? warning : error()
      }}</span
      >}
    </div>
  `,
})
export class Timepicker extends FoundationView {
  private static nextId = 0;
  readonly controlId = 'a2ui-time-' + ++Timepicker.nextId;
  readonly military = computed(() => this.flag('is24Hour'));
  readonly dial = computed(() => this.variant() !== 'input');
  readonly name = computed(() => this.label() || 'Time');
  readonly invalid = signal(false);
  readonly warning = 'Enter a valid time (HH:MM).';
  readonly minutes = signal(false);
  readonly hour = computed(() => Number(this.text('value').slice(0, 2)) || 0);
  readonly minute = computed(() => Number(this.text('value').slice(3)) || 0);
  readonly displayHour = computed(() =>
    this.military() ? this.hour() : this.hour() % 12 || 12
  );
  readonly display = computed(() =>
    this.text('value') ? pad(this.displayHour()) + ':' + pad(this.minute()) : ''
  );
  private readonly initialPM = signal(false);
  readonly pm = computed(() =>
    this.text('value') ? this.hour() >= 12 : this.initialPM()
  );
  readonly ticks = computed(() =>
    Array.from(
      { length: this.military() && !this.minutes() ? 24 : 12 },
      (_, index) => {
        const angle = (index * Math.PI) / 6;
        const radius = index >= 12 ? 26 : 42;
        const value = this.minutes()
          ? index * 5
          : this.military()
          ? index
          : index || 12;
        return {
          x: 50 + radius * Math.sin(angle),
          y: 50 - radius * Math.cos(angle),
          value,
          label: pad(value),
        };
      }
    )
  );
  private commit(event: Event, hour: number, minute: number) {
    this.invalid.set(false);
    const value = pad(hour) + ':' + pad(minute);
    if (value !== this.text('value')) this.update(event, 'value', value);
  }
  private asHour(value: number) {
    return this.military() ? value : (value % 12) + (this.pm() ? 12 : 0);
  }
  setTime(event: Event, value: string) {
    if (!value) {
      this.invalid.set(false);
      this.update(event, 'value', '');
      return;
    }
    const [h, m] = value.split(':').map(Number);
    if (
      !/^\d{1,2}:\d\d$/.test(value) ||
      m > 59 ||
      (this.military() ? h > 23 : h < 1 || h > 12)
    ) {
      this.invalid.set(true);
      return;
    }
    this.commit(event, this.asHour(h), m);
  }
  restore(input: HTMLInputElement) {
    input.value = this.display();
    this.invalid.set(false);
  }
  setPeriod(event: Event, pm: boolean) {
    this.initialPM.set(pm);
    if (this.text('value'))
      this.commit(event, (this.hour() % 12) + (pm ? 12 : 0), this.minute());
  }
  pick(event: Event, value: number) {
    if (this.minutes()) this.commit(event, this.hour(), value);
    else this.commit(event, this.asHour(value), this.minute());
    this.minutes.update((current) => !current);
  }
}
