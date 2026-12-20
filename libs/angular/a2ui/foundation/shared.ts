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
  :host { display:block; min-width:0; overflow-wrap:anywhere; font-size:var(--a2ui-typography-body-size); }
  :host([hidden]) { display:none }
  :is(button,input,select,textarea) { box-sizing:border-box; font:inherit; color:inherit; accent-color:var(--accent, var(--a2ui-primary)) }
  button { cursor:pointer; background:none; border:0; padding:var(--a2ui-spacing-2); border-radius:var(--a2ui-shape-medium); }
  button:enabled:hover { background-color:color-mix(in srgb,currentColor 8%,transparent) }
  :disabled { cursor:not-allowed; opacity:.55 }
  :focus-visible { outline:2px solid var(--a2ui-focus-ring-color, var(--a2ui-primary)); outline-offset:2px }
  small { font-size:var(--a2ui-typography-caption-size); color:var(--a2ui-on-surface-variant) }
  [role=alert] { color:var(--a2ui-error); font-size:var(--a2ui-typography-caption-size) }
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

/** Map app-defined names such as custom:rocket to SVG path data in a 24 by 24 view box. */
export const FOUNDATION_ICONS = new InjectionToken<
  Readonly<Record<string, string>>
>('Foundation icons');

@Component({
  selector: 'a2ui-foundation-glyph',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: `
 :host {display:inline-flex; flex:none; align-items:center; justify-content:center; vertical-align:middle; line-height:1; font-style:normal; font-weight:normal; letter-spacing:normal; direction:ltr; font-family:'Material Symbols Outlined'; font-feature-settings:'liga'; white-space:nowrap}
 :host:empty {display:none}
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
    return this.icons &&
      key.startsWith('custom:') &&
      Object.hasOwn(this.icons, key)
      ? this.icons[key]
      : null;
  });
  readonly glyph = computed(() => foundationIcon(this.name()));
}
