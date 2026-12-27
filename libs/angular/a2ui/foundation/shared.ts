import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  inject,
  InjectionToken,
  input,
} from '@angular/core';
import type { Spec } from '@json-render/core';
import type { A2uiNode, Json } from '@threadplane/a2ui/v1';
import {
  foundationColor,
  foundationShape,
  foundationIcon,
  safeMediaUrl,
} from '@threadplane/a2ui/foundation';

export const commonStyles = `
@layer tplane-a2ui {
  :host { display:block; min-width:0; overflow-wrap:anywhere; font-size:var(--a2ui-typography-body-size); line-height:var(--a2ui-typography-body-line-height); }
  :host([hidden]) { display:none }
  :is(button,input,select,textarea) { box-sizing:border-box; max-inline-size:100%; font:inherit; color:inherit; accent-color:var(--accent, var(--a2ui-primary)) }
  /* Keep editable fields large enough to avoid focus zoom in mobile Safari. */
  @media (pointer: coarse) {
    input:not([type=checkbox], [type=radio], [type=range]), textarea, select {
      font-size: max(16px, 1em);
    }
  }
  /* Mobile WebKit ignores min-height on native dropdowns. Leave list boxes auto-sized. */
  select:not([multiple]) { height:max(var(--a2ui-control-height, 40px), calc(1lh + 2 * var(--a2ui-spacing-2) + 2px)) }
  button { cursor:pointer; background:none; border:0; padding:var(--a2ui-spacing-2); border-radius:var(--a2ui-shape-medium); }
  button:enabled:hover { background-color:color-mix(in srgb,currentColor 8%,transparent) }
  :disabled { cursor:not-allowed; opacity:.55 }
  :focus-visible { outline:2px solid var(--a2ui-focus-ring-color, var(--a2ui-primary)); outline-offset:2px }
  small { font-size:var(--a2ui-typography-caption-size); color:var(--a2ui-on-surface-variant) }
  [role=alert] { color:var(--a2ui-error); font-size:var(--a2ui-typography-caption-size) }
}
`;

export function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
export function records<T extends object>(value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) =>
    typeof item === 'object' && item !== null ? item : {}
  );
}

export function size(value: unknown, sizes: number[]): number {
  const index = [
    'extra-small',
    'small',
    'medium',
    'large',
    'extra-large',
  ].indexOf(asText(value));
  return sizes[index] ?? sizes[2];
}

@Directive({
  host: { '[attr.hidden]': "node().props['visible'] === false ? '' : null" },
})
export abstract class FoundationView {
  readonly node = input.required<A2uiNode>();
  readonly spec = input.required<Spec>();
  readonly accessibility = computed(() => this.node().accessibility);
  readonly variant = computed(() => this.text('variant'));
  readonly label = computed(
    () => this.accessibility().label || this.text('label')
  );
  readonly shape = computed(() => foundationShape(this.prop('containerShape')));
  readonly background = computed(() => this.color('containerColor'));
  readonly foreground = computed(
    () =>
      this.color('contentColor') ||
      foundationColor(this.text('containerColor') + '-foreground')
  );
  readonly error = computed(() => this.node().errors.join(' '));
  readonly description = computed(() => {
    const hints = this.prop('hints');
    return (
      [
        this.accessibility().description,
        ...(Array.isArray(hints) ? hints : []),
        this.error(),
      ]
        .filter(Boolean)
        .join(' ') || null
    );
  });
  readonly selection = computed(
    () => this.color('selectionColor') || 'var(--a2ui-primary)'
  );
  readonly selectionForeground = computed(
    () =>
      foundationColor(this.text('selectionColor') + '-foreground') ||
      'var(--a2ui-on-primary)'
  );
  readonly media = safeMediaUrl;
  prop(name: string) {
    return this.node().props[name];
  }
  text(name: string) {
    return asText(this.prop(name));
  }
  color(name: string) {
    return foundationColor(this.prop(name));
  }
  number(name: string, fallback: number) {
    const value = this.prop(name);
    return typeof value === 'number' && Number.isFinite(value)
      ? value
      : fallback;
  }
  flag(name: string) {
    return this.prop(name) === true;
  }
  update(event: Event, field: string, value: Json) {
    if (!this.node().canEdit(field)) return;
    this.node().write(field, value);
    void this.node().press(event);
  }
}

// Controls must remain readable even when the host has no symbol font.
const controlIcons: Record<string, string> = {
  'sys-icon-check': 'M4 12l5 5L20 6l1.4 1.4L9 19.8 2.6 13.4z',
  'sys-icon-close': 'M6 4.6 12 10.6 18 4.6 19.4 6 13.4 12 19.4 18 18 19.4 12 13.4 6 19.4 4.6 18 10.6 12 4.6 6z',
  'sys-icon-search': 'M10 2a8 8 0 1 0 4.9 14.3l5.7 5.7 1.4-1.4-5.7-5.7A8 8 0 0 0 10 2m0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12',
};

/** Map custom names and built-in icon tokens to SVG path data in a 24 by 24 view box. */
export const FOUNDATION_ICONS = new InjectionToken<
  Readonly<Record<string, string>>
>('Foundation icons');

@Component({
  selector: 'a2ui-foundation-glyph',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: `
 @layer tplane-a2ui {
 :host {display:inline-flex; flex:none; align-items:center; justify-content:center; vertical-align:middle; line-height:1; font-style:normal; font-weight:normal; letter-spacing:normal; direction:ltr; font-family:'Material Symbols Outlined'; font-feature-settings:'liga'; white-space:nowrap}
 :host:empty {display:none}
 :host {font-size:var(--icon-size,1.25em)}
 }
 `,
  template: `@if(path(); as d) {
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor">
      <path [attr.d]="d" />
    </svg>
    } @else if (name()) { {{ glyph() }} }`,
})
export class Glyph {
  readonly name = input<unknown>();
  private readonly icons = inject(FOUNDATION_ICONS, { optional: true });
  readonly path = computed(() => {
    const key = asText(this.name());
    if (this.icons && Object.hasOwn(this.icons, key)) return this.icons[key];
    return Object.hasOwn(controlIcons, key) ? controlIcons[key] : null;
  });
  readonly glyph = computed(() => foundationIcon(this.name()));
}
