import { Component, inject, input, ChangeDetectionStrategy } from '@angular/core';
import type { Spec } from '@json-render/core';
import { RenderElementComponent } from '@threadplane/angular/render';
import { ModalTriggerDirective } from './modal-trigger.directive';

type ButtonVariant = 'default' | 'primary' | 'borderless';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: 'a2ui-btn a2ui-btn--default',
  primary: 'a2ui-btn a2ui-btn--primary',
  borderless: 'a2ui-btn a2ui-btn--borderless',
};

/** Renders A2UI child content as a styled button and forwards clicks to the render event handler. */
@Component({
  selector: 'a2ui-button',
  standalone: true,
  imports: [RenderElementComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      [class]="cssClass()"
      [disabled]="disabled()"
      [attr.aria-haspopup]="trigger && trigger.expanded() !== undefined ? 'dialog' : null"
      [attr.aria-expanded]="trigger?.expanded()"
      (click)="handleClick()"
    >
      @for (key of childKeys(); track key) {
        <render-element [elementKey]="key" [spec]="spec()" />
      }
    </button>
  `,
  styles: [`
  @layer tplane-a2ui {
    :host { --a2ui-shape-button: var(--a2ui-button-radius, var(--a2ui-shape-extra-large)); }
    .a2ui-btn {
      display: inline-flex;
      max-width: 100%;
      gap: var(--a2ui-spacing-2);
      align-items: center;
      justify-content: center;
      padding: var(--a2ui-spacing-2) var(--a2ui-spacing-4);
      min-height: var(--a2ui-control-height, 40px);
      border-radius: var(--a2ui-shape-button);
      font: inherit;
      font-size: var(--a2ui-typography-body-size);
      font-weight: 600;
      --a2ui-typography-body-weight: 600;
      cursor: pointer;
      transition: background var(--a2ui-motion-duration-short) var(--a2ui-motion-easing-standard),
                  opacity var(--a2ui-motion-duration-short) var(--a2ui-motion-easing-standard);
      border: 1px solid transparent;
    }
    .a2ui-btn:focus-visible {
      outline: var(--a2ui-focus-ring-width) solid var(--a2ui-focus-ring-color);
      outline-offset: 2px;
    }
    .a2ui-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .a2ui-btn--primary {
      background: var(--a2ui-primary);
      color: var(--a2ui-on-primary);
    }
    .a2ui-btn--primary:hover:not(:disabled) { background: var(--a2ui-primary-hover); }
    .a2ui-btn--default {
      background: var(--a2ui-surface-variant);
      color: var(--a2ui-on-surface);
      border: 1px solid var(--a2ui-outline);
    }
    .a2ui-btn--default:hover:not(:disabled) { background: var(--a2ui-outline); }
    .a2ui-btn--borderless {
      padding-inline: var(--a2ui-spacing-2);
      background: transparent;
      color: var(--a2ui-on-surface);
      border: 1px solid transparent;
    }
    .a2ui-btn--borderless:hover:not(:disabled) { background: var(--a2ui-surface-variant); }
  }
  `],
})
export class A2uiButtonComponent {
  protected readonly trigger = inject(ModalTriggerDirective, { optional: true });
  /** 1.0: child Text component is rendered inside the button via childKeys. */
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
  /** 1.0 prop: visual style (default 'default'). */
  readonly variant = input<ButtonVariant>('default');
  readonly disabled = input<boolean>(false);
  readonly emit = input<(event: string) => void>(() => { /* noop */ });
  // Framework inputs required by the render harness.
  readonly bindings = input<Record<string, string>>({});
  readonly loading = input<boolean>(false);

  protected cssClass(): string {
    return VARIANT_CLASS[this.variant()] ?? VARIANT_CLASS['default'];
  }

  handleClick(): void {
    this.emit()('click');
  }
}
