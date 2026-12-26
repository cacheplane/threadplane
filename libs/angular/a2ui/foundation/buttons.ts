import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { foundationColor } from '@threadplane/a2ui/foundation';
import { commonStyles, FoundationView, Glyph, size } from './shared';

@Component({
  selector: 'a2ui-foundation-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      .a2ui-foundation-button {
        --corner: var(--button-shape, var(--shape, var(--a2ui-button-radius, 999px)));
        display: inline-flex;
        max-width: 100%;
        align-items: center;
        justify-content: center;
        gap: var(--a2ui-spacing-2);
        min-height: var(--height);
        padding: var(--a2ui-spacing-1) var(--connected-padding, calc(var(--height) * 0.45));
        border: 1px solid transparent;
        border-start-start-radius: var(--button-start, var(--corner));
        border-end-start-radius: var(--button-start, var(--corner));
        border-start-end-radius: var(--button-end, var(--corner));
        border-end-end-radius: var(--button-end, var(--corner));
        font-weight: 600;
        color: var(--accent);
      }
      .icon {
        --icon-size: calc(var(--height) * 0.5);
        min-width: var(--height);
        padding: 0;
      }
      .a2ui-foundation-button[data-variant='text']:not(.icon) {
        padding-inline: var(--a2ui-spacing-2);
      }
      .icon[data-width='narrow'] {
        min-width: max(28px, var(--height) * 0.8);
      }
      .icon[data-width='wide'] {
        min-width: calc(var(--height) * 1.4);
      }
      [data-variant='outlined'] {
        border-color: var(--a2ui-control-border, var(--a2ui-outline));
      }
      [data-variant='elevated'] {
        background: var(--a2ui-surface);
        box-shadow: var(--a2ui-elevation-1);
      }
      [data-variant='tonal'] {
        background: color-mix(in srgb, var(--accent) 12%, transparent);
      }
      button[data-variant='filled'],
      button[aria-pressed='true'] {
        background-color: var(--accent);
        color: var(--on-accent);
      }
      button[data-variant='filled'][aria-pressed='true'] {
        box-shadow: inset 0 0 0 2px currentColor;
      }
      .a2ui-foundation-button:enabled:hover {
        background-color: color-mix(
          in srgb,
          var(--accent) 82%,
          var(--a2ui-surface)
        );
        color: var(--on-accent);
      }
    }
    `,
  ],
  template: `
    <button
      class="a2ui-foundation-button"
      type="button"
      [class.icon]="iconOnly()"
      [attr.data-variant]="variant() || (iconOnly() ? 'standard' : 'filled')"
      [attr.data-width]="text('width')"
      [style.--height]="height()"
      [style.--shape]="shape()"
      [style.--accent]="color('color') || 'var(--a2ui-primary)'"
      [style.--on-accent]="onAccent()"
      [attr.aria-label]="
        label() || text('labelText') || text('tooltip') || iconLabel()
      "
      [attr.aria-description]="description() || text('tooltip') || null"
      [attr.title]="text('tooltip') || null"
      [attr.aria-pressed]="selected()"
      [disabled]="flag('disabled') || (node().disabled && !node().canEdit('selected'))"
      (click)="activate($event)"
    >
      <a2ui-foundation-glyph [name]="icon()" />
      {{ text('labelText') }}
    </button>
    @if(error()){<span role="alert">{{ error() }}</span
    >}
  `,
})
export class Button extends FoundationView {
  readonly selected = computed(() =>
    this.prop('selected') == null && !this.node().canEdit('selected') ? null : this.flag('selected')
  );
  readonly iconOnly = computed(() => this.node().type === 'IconButton');
  readonly icon = computed(() =>
    this.text(this.iconOnly() ? 'icon' : 'leadingIcon')
  );
  readonly iconLabel = computed(
    () =>
      this.icon()
        .replace(/^(sys-icon-|custom:)/, '')
        .replaceAll('-', ' ') || 'Button'
  );
  readonly height = computed(
    () =>
      'var(--group-size,' +
      (this.prop('size') == null
        ? 'var(--a2ui-control-height, 40px)'
        : size(this.prop('size'), [28, 34, 40, 48, 56]) + 'px') +
      ')'
  );
  readonly onAccent = computed(
    () =>
      foundationColor(this.text('color') + '-foreground') ||
      'var(--a2ui-on-primary)'
  );
  activate(event: Event) {
    if (this.node().canEdit('selected'))
      this.node().write('selected', !this.flag('selected'));
    void this.node().press(event);
  }
}

@Component({
  selector: 'a2ui-foundation-toggle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      label {
        display: flex;
        min-height: 36px;
        align-items: center;
        gap: var(--a2ui-spacing-2);
        cursor: pointer;
      }
      input {
        display: block;
        margin: 0;
        width: 18px;
        height: 18px;
      }
      .switch {
        position: relative;
        display: inline-flex;
        align-items: center;
      }
      .switch input {
        appearance: none;
        width: 44px;
        height: 26px;
        background-color: var(--a2ui-surface-variant);
        border: 1px solid var(--a2ui-secondary);
        border-radius: 99px;
        cursor: pointer;
      }
      .switch input:checked {
        background-color: var(--accent);
        border-color: var(--accent);
      }
      .handle {
        --icon-size: 14px;
        pointer-events: none;
        position: absolute;
        display: grid;
        place-items: center;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        inset-inline-start: 3px;
        background-color: var(--a2ui-secondary);
        color: var(--a2ui-on-secondary);
      }
      input:checked + .handle {
        inset-inline-start: 21px;
        background-color: var(--on-accent);
        color: var(--accent);
      }
      @media (forced-colors: active) {
        .switch input {
          appearance: auto;
        }
        .handle {
          display: none;
        }
      }
    }
    `,
  ],
  template: `
    <label [style.--accent]="selection()" [style.--on-accent]="selectionForeground()">
      <span [class.switch]="isSwitch()">
        <input
          #control
          type="checkbox"
          [attr.role]="isSwitch() ? 'switch' : null"
          [checked]="flag('checked')"
          [indeterminate]="flag('indeterminate')"
          [attr.aria-label]="label() || node().type"
          [attr.aria-description]="description()"
          [attr.aria-invalid]="error() ? true : null"
          [disabled]="!node().canEdit('checked')"
          (change)="toggle($event, control)"
        />
        @if(isSwitch()){<span class="handle"
          ><a2ui-foundation-glyph [name]="prop('icon')" /></span
        >}
      </span>
      {{ text('label') }}
    </label>
    @if(error()){<span role="alert">{{ error() }}</span
    >}
  `,
})
export class Toggle extends FoundationView {
  readonly isSwitch = computed(() => this.node().type === 'Switch');
  toggle(event: Event, input: HTMLInputElement) {
    if (!this.node().canEdit('checked')) return;
    if (this.node().canEdit('indeterminate'))
      this.node().writeFields({ checked: input.checked, indeterminate: false });
    else this.node().write('checked', input.checked);
    void this.node().press(event);
  }
}
