import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  viewChildren,
} from '@angular/core';
import { commonStyles, FoundationView, Glyph, records, asText } from './shared';

interface Option {
  value: string;
  label?: string;
  labelText?: string;
  icon?: string;
  tooltip?: string;
}

abstract class Options extends FoundationView {
  readonly options = computed(() => {
    const source = this.prop('options');
    if (!Array.isArray(source)) return [];
    return source.flatMap<Option>((item) => {
      if (typeof item === 'string') return [{ label: item, value: item }];
      if (!item || typeof item.value !== 'string') return [];
      return [item];
    });
  });
  readonly values = computed(() => {
    const list = this.prop('selectedValues');
    return Array.isArray(list)
      ? list.filter((item): item is string => typeof item === 'string')
      : [];
  });
  readonly multiple = computed(() => this.flag('multiSelect'));
}

@Component({
  selector: 'a2ui-foundation-options',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    `
      label {
        display: grid;
        gap: var(--a2ui-spacing-1);
      }
      select {
        min-height: 40px;
        max-width: 100%;
        padding: var(--a2ui-spacing-2);
        background-color: var(--a2ui-input-bg);
        color: var(--a2ui-input-text);
        border: 1px solid var(--a2ui-outline);
        border-radius: var(--a2ui-shape-medium);
      }
      option:checked {
        background-color: var(--accent);
        color: var(--a2ui-on-primary);
      }
    `,
  ],
  template: `
    <label [style.--accent]="selection()">
      {{ text('label') }}
      <select
        #selector
        [multiple]="multiple()"
        [disabled]="!node().canEdit('selectedValues') || !options().length"
        [attr.aria-label]="label() || 'Options'"
        [attr.aria-description]="description()"
        [attr.aria-invalid]="error() ? true : null"
        (change)="select($event, selector)"
      >
        @if(!multiple() || !options().length) {
        <option value="" disabled [selected]="!selected()">
          {{
            options().length
              ? text('placeholder') || 'Choose an option'
              : 'No options'
          }}
        </option>
        } @for(option of options();track option.value){
        <option
          [value]="option.value"
          [selected]="values().includes(option.value)"
        >
          {{ option.label }}
        </option>
        }
      </select>
      @if(multiple() && !selected() && options().length){<small>{{
        text('placeholder')
      }}</small
      >}
    </label>
    @if(error()){<span role="alert">{{ error() }}</span
    >}
  `,
})
export class OptionSelector extends Options {
  readonly selected = computed(() =>
    this.options().some((option) => this.values().includes(option.value))
  );
  select(event: Event, select: HTMLSelectElement) {
    const values = Array.from(select.selectedOptions)
      .filter((item) => !item.disabled)
      .map((item) => item.value);
    this.update(event, 'selectedValues', values);
  }
}

@Component({
  selector: 'a2ui-foundation-radio',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    `
      fieldset {
        border: none;
        min-width: 0;
        padding: 0;
        margin: 0;
      }
      legend {
        font-weight: 600;
      }
      label {
        display: flex;
        gap: var(--a2ui-spacing-2);
        align-items: center;
        min-height: 32px;
      }
    `,
  ],
  template: `
    <fieldset
      role="radiogroup"
      [style.--accent]="selection()"
      [disabled]="!node().canEdit('value')"
      [attr.aria-label]="label() || 'Options'"
      [attr.aria-description]="description()"
      [attr.aria-invalid]="error() ? true : null"
    >
      @if(text('label')){
      <legend>{{ text('label') }}</legend>
      } @for(option of options();track option.value){
      <label
        ><input
          type="radio"
          #radio
          [name]="node().key"
          [checked]="option.value === text('value')"
          [tabIndex]="active() === $index ? 0 : -1"
          [value]="option.value"
          (change)="update($event, 'value', option.value)"
          (keydown)="move($event, $index)"
        />{{ option.label }}</label
      >
      }@empty{<small>No options</small>}
    </fieldset>
    @if(error()){<span role="alert">{{ error() }}</span
    >}
  `,
})
export class RadioButton extends Options {
  // Each template instance has its own name and roving tab stop.
  private readonly radios = viewChildren<ElementRef<HTMLInputElement>>('radio');
  readonly active = computed(() =>
    Math.max(
      0,
      this.options().findIndex((item) => item.value === this.text('value'))
    )
  );
  move(event: KeyboardEvent, index: number) {
    const count = this.options().length;
    const next = ['ArrowLeft', 'ArrowUp'].includes(event.key)
      ? (index + count - 1) % count
      : ['ArrowRight', 'ArrowDown'].includes(event.key)
      ? (index + 1) % count
      : event.key === 'Home'
      ? 0
      : event.key === 'End'
      ? count - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    this.radios()[next].nativeElement.focus();
    if (next !== index) this.update(event, 'value', this.options()[next].value);
  }
}

const pillStyles = `
 [role=group] {display:flex; flex-wrap:wrap; gap:var(--a2ui-spacing-2)}
 button {display:inline-flex;align-items:center;justify-content:center;gap:var(--a2ui-spacing-1);min-height:34px;border:1px solid var(--a2ui-outline);padding-inline:var(--a2ui-spacing-3);border-radius:999px}
 button[aria-pressed=true] {background:var(--accent);color:var(--a2ui-on-primary);border-color:var(--accent)}
 button[aria-pressed=true]:hover {background:color-mix(in srgb,var(--accent) 80%,black)}
`;

@Component({
  selector: 'a2ui-foundation-segments',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    pillStyles,
    `
      [role='group'] {
        gap: 0;
      }
      button {
        border-radius: 0;
        color: var(--accent);
      }
      button:first-child {
        border-start-start-radius: 999px;
        border-end-start-radius: 999px;
      }
      button:last-child {
        border-start-end-radius: 999px;
        border-end-end-radius: 999px;
      }
    `,
  ],
  template: `
    <div
      role="group"
      [attr.aria-label]="label() || 'Segments'"
      [style.--accent]="selection()"
      [attr.aria-description]="description()"
    >
      @for(option of options(); track option.value){
      <button
        type="button"
        [attr.title]="option.tooltip || null"
        [attr.aria-label]="option.labelText || option.tooltip || option.value"
        [disabled]="!node().canEdit('selectedValues')"
        [attr.aria-pressed]="values().includes(option.value)"
        (click)="choose($event, option.value)"
      >
        <a2ui-foundation-glyph [name]="option.icon" />{{ option.labelText }}
      </button>
      }
    </div>
    @if(error()){<span role="alert">{{ error() }}</span
    >}
  `,
})
export class SegmentedButton extends Options {
  choose(event: Event, value: string) {
    const previous = this.values();
    const next = !this.multiple()
      ? [value]
      : previous.includes(value)
      ? previous.filter((item) => item !== value)
      : [...previous, value];
    this.update(event, 'selectedValues', next);
  }
}

interface Chip {
  label: string;
  value?: string;
  icon?: string;
  trailingIcon?: string;
  selected?: boolean;
  disabled?: boolean;
}

@Component({
  selector: 'a2ui-foundation-chips',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    pillStyles,
    `
      [data-variant='assist'] button,
      [data-variant='suggestion'] button {
        border-radius: var(--a2ui-shape-medium);
      }
      [data-variant='input'] button {
        background-color: var(--a2ui-surface-variant);
      }
    `,
  ],
  template: `
    <div
      role="group"
      [attr.aria-label]="label() || 'Chips'"
      [attr.aria-description]="description()"
      [style.--accent]="selection()"
      [attr.data-variant]="variant()"
    >
      @for(chip of chips(); track $index){
      <button
        type="button"
        [style.border-radius]="shape()"
        [attr.aria-pressed]="selected(chip)"
        [disabled]="!enabled(chip, $index)"
        (click)="choose($event, chip, $index)"
      >
        <a2ui-foundation-glyph [name]="chip.icon" />{{ chip.label }}
        <a2ui-foundation-glyph
          [name]="
            chip.trailingIcon ||
            (variant() === 'input' ? 'sys-icon-close' : null)
          "
        />
      </button>
      }
    </div>
  `,
})
export class Chips extends FoundationView {
  readonly chips = computed(() => records<Chip>(this.prop('options')));
  readonly single = computed(
    () => !this.variant() || this.variant() === 'filter-single'
  );
  field(index: number) {
    return 'options.' + index + '.selected';
  }
  enabled(chip: Chip, index: number) {
    return (
      !chip.disabled &&
      (this.node().hasAction('options', index) ||
        this.node().canEdit(this.field(index)) ||
        (chip.value !== undefined && this.node().canEdit('value')))
    );
  }
  selected(chip: Chip) {
    if (
      this.single() &&
      typeof chip.value === 'string' &&
      this.prop('value') != null
    )
      return this.prop('value') === chip.value;
    return (
      chip.selected ??
      (this.single() || this.variant() === 'filter-multiple' ? false : null)
    );
  }
  choose(event: Event, chip: Chip, index: number) {
    if (!this.enabled(chip, index)) return;
    const changes: Record<string, boolean | string> = {};
    if (typeof chip.value === 'string' && this.node().canEdit('value'))
      changes['value'] = chip.value;
    if (this.single()) {
      this.chips().forEach((_, i) => {
        if (this.node().canEdit(this.field(i)))
          changes[this.field(i)] = i === index;
      });
    } else if (this.node().canEdit(this.field(index)))
      changes[this.field(index)] = !chip.selected;
    if (Object.keys(changes).length) this.node().writeFields(changes);
    void this.node().press(event, 'options', index);
  }
}

interface ListItem {
  headline: string;
  supportingText?: string;
  trailingSupportingText?: string;
  badge?: string;
  leadingIcon?: string;
  trailingIcon?: string;
  leadingAvatar?: string;
  selected?: boolean;
  disabled?: boolean;
}

@Component({
  selector: 'a2ui-foundation-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    `
      ul {
        display: grid;
        padding: 0;
        margin: 0;
        list-style: none;
      }
      .segmented {
        gap: var(--a2ui-spacing-1);
      }
      .segmented li {
        background-color: var(--a2ui-surface-variant);
        border-radius: var(--a2ui-shape-medium);
      }
      .divided li + li {
        border-top: 1px solid var(--a2ui-outline);
      }
      button {
        display: flex;
        gap: var(--a2ui-spacing-3);
        align-items: center;
        text-align: start;
        width: 100%;
        min-height: 48px;
      }
      [data-size='two-line'] button {
        min-height: 64px;
      }
      [data-size='three-line'] button {
        min-height: 80px;
      }
      [aria-pressed='true'] {
        background: color-mix(in srgb, var(--a2ui-primary) 14%, transparent);
      }
      img {
        width: 36px;
        height: 36px;
        object-fit: cover;
        border-radius: 50%;
      }
      span {
        flex: 1;
      }
      small {
        display: block;
      }
      b {
        background: var(--a2ui-error);
        color: var(--a2ui-on-error);
        padding: 2px 6px;
        border-radius: 999px;
        font-size: var(--a2ui-typography-caption-size);
      }
      .static {
        opacity: 1;
        cursor: default;
      }
    `,
  ],
  template: `
    <ul
      [class.segmented]="variant() === 'segmented'"
      [class.divided]="flag('divider')"
      [attr.data-size]="text('size')"
      [attr.aria-label]="label() || null"
      [attr.aria-description]="description()"
      [style.background-color]="background()"
      [style.color]="foreground()"
    >
      @for(item of items(); track $index){
      <li>
        <button
          type="button"
          [disabled]="item.disabled || !interactive($index)"
          [class.static]="!item.disabled && !interactive($index)"
          [attr.aria-pressed]="item.selected ?? null"
          (click)="activate($event, item, $index)"
        >
          @if(avatarUrl(item);as image){<img [src]="image" alt="" />} @else
          {<a2ui-foundation-glyph
            [name]="item.leadingIcon || item.leadingAvatar"
          />}
          <span
            >{{ item.headline }}<small>{{ item.supportingText }}</small></span
          >
          @if(item.badge){<b>{{ item.badge }}</b
          >}
          <small>{{ item.trailingSupportingText }}</small>
          <a2ui-foundation-glyph [name]="item.trailingIcon" />
        </button>
      </li>
      }
    </ul>
  `,
})
export class List extends FoundationView {
  readonly items = computed(() => records<ListItem>(this.prop('items')));
  avatarUrl(item: ListItem) {
    const avatar = asText(item.leadingAvatar);
    return avatar.startsWith('sys-icon-') ? undefined : this.media(avatar);
  }
  field(index: number) {
    return 'items.' + index + '.selected';
  }
  interactive(index: number) {
    return (
      this.node().canEdit(this.field(index)) ||
      this.node().hasAction('items', index)
    );
  }
  activate(event: Event, item: ListItem, index: number) {
    if (item.disabled) return;
    if (this.node().canEdit(this.field(index)))
      this.node().write(this.field(index), !item.selected);
    void this.node().press(event, 'items', index);
  }
}
