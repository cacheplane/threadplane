import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  viewChildren,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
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
    @layer tplane-a2ui {
      label {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        color: var(--a2ui-label);
        font-weight: var(--a2ui-typography-label-weight);
        gap: var(--a2ui-spacing-1);
      }
      label:focus-within {
        color: var(--accent);
      }
      select {
        min-height: var(--a2ui-control-height, 40px);
        max-width: 100%;
        padding: var(--a2ui-spacing-2) var(--a2ui-spacing-3);
        font-weight: var(--a2ui-typography-body-weight);
        background-color: var(--a2ui-input-bg);
        color: var(--a2ui-input-text);
        border: 1px solid var(--a2ui-control-border, var(--a2ui-outline));
        border-radius: var(--a2ui-control-radius, var(--a2ui-shape-medium));
      }
      option:checked {
        background-color: var(--accent);
        color: var(--on-accent);
      }
    }
    `,
  ],
  template: `
    <label [style.--accent]="selection()" [style.--on-accent]="selectionForeground()">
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
              ? text('placeholder') || 'Select an option'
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
    @layer tplane-a2ui {
      fieldset {
        border: none;
        min-width: 0;
        padding: 0;
        margin: 0;
      }
      legend {
        color: var(--a2ui-label);
        font-weight: var(--a2ui-typography-label-weight);
      }
      label {
        display: flex;
        gap: var(--a2ui-spacing-2);
        align-items: center;
        min-height: 36px;
      }
      input {
        margin: 0;
        width: 18px;
        height: 18px;
      }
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
          [name]="groupName"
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
  // Node keys can repeat in independently mounted sessions.
  private static nextId = 0;
  readonly groupName = 'a2ui-radio-' + ++RadioButton.nextId;
  private readonly radios = viewChildren<ElementRef<HTMLInputElement>>('radio');
  readonly active = computed(() =>
    Math.max(
      0,
      this.options().findIndex((item) => item.value === this.text('value'))
    )
  );
  move(event: KeyboardEvent, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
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
@layer tplane-a2ui {
 [role=group] {display:flex; flex-wrap:wrap; gap:var(--a2ui-spacing-2)}
 button {display:inline-flex;align-items:center;justify-content:center;gap:var(--a2ui-spacing-2);min-height:34px;font-weight:600;color:var(--accent);border:1px solid var(--a2ui-control-border,var(--a2ui-outline));padding:var(--a2ui-spacing-1) clamp(var(--a2ui-spacing-2),3%,var(--a2ui-spacing-4));border-radius:var(--a2ui-button-radius,999px)}
 button[aria-pressed=true] {background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
 button[aria-pressed=true]:hover {background:color-mix(in srgb,var(--accent) 80%,black)}
}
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
    @layer tplane-a2ui {
      [role='group'] {
        gap: 2px;
      }
      button:focus-visible {
        z-index: 1;
      }
      button {
        border-radius: var(--a2ui-shape-extra-small);
        min-height: var(--a2ui-control-height, 40px);
        min-width: var(--a2ui-control-height, 40px);
        padding-inline: clamp(var(--a2ui-spacing-1), 2%, var(--a2ui-spacing-4));
        gap: var(--a2ui-spacing-1);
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
    }
    `,
  ],
  template: `
    <div
      role="group"
      [attr.aria-label]="label() || 'Segments'"
      [style.--accent]="selection()"
      [style.--on-accent]="selectionForeground()"
      [attr.aria-description]="description()"
    >
      @for(option of options(); track option.value){
      <button
        type="button"
        [attr.title]="option.tooltip || null"
        [attr.aria-label]="option.labelText || option.tooltip || option.value"
        [disabled]="!node().canEdit('selectedValues') && !node().hasAction()"
        [attr.aria-pressed]="values().includes(option.value)"
        (click)="choose($event, option.value)"
      >
        <a2ui-foundation-glyph [name]="values().includes(option.value) ? 'sys-icon-check' : option.icon" />{{ option.labelText || (!option.icon ? option.value : '') }}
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
    if (this.node().canEdit('selectedValues')) this.node().write('selectedValues', next);
    if (this.node().hasAction()) void this.node().press(event);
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
    @layer tplane-a2ui {
      [data-variant='assist'] button,
      [data-variant='suggestion'] button {
        border-radius: var(--a2ui-shape-medium);
      }
      [data-variant='input'] button {
        background-color: var(--a2ui-surface-variant);
      }
    }
    `,
  ],
  template: `
    <div
      role="group"
      [attr.aria-label]="label() || 'Chips'"
      [attr.aria-description]="description()"
      [style.--accent]="selection()"
      [style.--on-accent]="selectionForeground()"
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
        <a2ui-foundation-glyph [name]="selected(chip) ? 'sys-icon-check' : chip.icon" />{{ chip.label }}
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
  writable(index: number) {
    return (
      this.node().canEdit(this.field(index)) ||
      (this.single() && this.node().canEdit('value'))
    );
  }
  enabled(chip: Chip, index: number) {
    return (
      !chip.disabled &&
      (this.node().hasAction('options', index) || this.writable(index))
    );
  }
  selected(chip: Chip) {
    if (
      this.single() &&
      typeof this.prop('value') === 'string'
    )
      return this.prop('value') === (chip.value ?? chip.label);
    return (
      chip.selected ??
      (this.single() || this.variant() === 'filter-multiple' ? false : null)
    );
  }
  choose(event: Event, chip: Chip, index: number) {
    if (!this.enabled(chip, index)) return;
    const changes: Record<string, boolean | string> = {};
    if (this.single() && this.node().canEdit('value'))
      changes['value'] = chip.value ?? chip.label;
    if (this.single() && this.writable(index)) {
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
  imports: [Glyph, NgTemplateOutlet],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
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
      .item {
        display: flex;
        gap: var(--a2ui-spacing-3);
        align-items: center;
        text-align: start;
        width: 100%;
        min-height: 48px;
        box-sizing: border-box;
        padding: var(--a2ui-spacing-2);
        border-radius: var(--a2ui-shape-medium);
      }
      [data-size='two-line'] .item {
        min-height: 64px;
      }
      [data-size='three-line'] .item {
        min-height: 80px;
      }
      [data-selected='true'] .item {
        background: color-mix(in srgb, var(--a2ui-primary) 12%, transparent);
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
        background: var(--a2ui-danger, #b91c1c);
        color: var(--a2ui-danger-foreground, #fff);
        padding: 2px 6px;
        border-radius: 999px;
        font-size: var(--a2ui-typography-caption-size);
      }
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
      <li [attr.data-selected]="!!item.selected">
        <ng-template #content>
          @if(avatarUrl(item);as image){<img [src]="image" alt="" />} @else
          {<a2ui-foundation-glyph
            [name]="item.leadingAvatar || item.leadingIcon"
          />}
          <span
            >{{ item.headline }}<small>{{ item.supportingText }}</small></span
          >
          @if(item.badge){<b>{{ item.badge }}</b
          >}
          @if(item.trailingSupportingText){<small>{{ item.trailingSupportingText }}</small>}
          <a2ui-foundation-glyph [name]="item.trailingIcon" />
        </ng-template>
        @if(item.disabled || interactive($index)){
        <button
          class="item"
          type="button"
          [disabled]="!!item.disabled"
          [attr.aria-pressed]="item.selected ?? (node().canEdit(field($index)) ? false : null)"
          (click)="activate($event, item, $index)"
        >
          <ng-container [ngTemplateOutlet]="content" />
        </button>
        } @else {
        <div class="item"><ng-container [ngTemplateOutlet]="content" /></div>
        }
      </li>
      }
    </ul>
  `,
})
export class List extends FoundationView {
  readonly items = computed(() => records<ListItem>(this.prop('items')));
  avatarUrl(item: ListItem) {
    const avatar = asText(item.leadingAvatar);
    return avatar.startsWith('sys-icon-') || avatar.startsWith('custom:') ? undefined : this.media(avatar);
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
