import { Component, computed, input, signal } from '@angular/core';
import type { Spec } from '@json-render/core';
import { RenderElementComponent } from '@threadplane/angular/render';
import { ModalTriggerDirective } from './modal-trigger.directive';

/** Renders an A2UI trigger that opens its associated child content in a modal overlay. */
@Component({
  selector: 'a2ui-modal',
  standalone: true,
  imports: [RenderElementComponent, ModalTriggerDirective],
  template: `
    <!-- Entry point (trigger): always rendered inline, e.g. a button. -->
    @if (entryPointKey(); as epKey) {
      <div
        class="a2ui-modal__trigger"
        [a2uiModalTrigger]="isButton() ? open() : undefined"
        [id]="triggerId"
        [attr.aria-haspopup]="isButton() ? null : 'dialog'"
        [attr.aria-expanded]="isButton() ? null : open()"
        [attr.role]="isButton() ? null : 'button'"
        [attr.tabindex]="isButton() ? null : 0"
        (click)="show(dialog, $event)"
        (keydown.enter)="activateTrigger(dialog, $event)"
        (keydown.space)="activateTrigger(dialog, $event)"
      >
        <render-element [elementKey]="epKey" [spec]="spec()" />
      </div>
    }

    <dialog
      #dialog
      role="dialog"
      class="a2ui-modal__overlay"
      aria-label="Dialog details"
      [attr.aria-labelledby]="triggerId"
      (click)="$event.target === dialog && dismiss(dialog)"
      (cancel)="dismiss(dialog, $event)"
      (keydown)="onDialogKeydown(dialog, $event)"
    >
      <div class="a2ui-modal__panel">
        <button class="a2ui-modal__close" type="button" autofocus
          aria-label="Close dialog" (click)="dismiss(dialog)">Close</button>
        @if (open() && contentKey(); as cKey) {
          <div class="a2ui-modal__body">
            <render-element [elementKey]="cKey" [spec]="spec()" />
          </div>
        }
      </div>
    </dialog>
  `,
  styles: [`
  @layer tplane-a2ui {
    .a2ui-modal__trigger:not([role]) { display: contents; }
    .a2ui-modal__trigger[role] { cursor: pointer; }
    .a2ui-modal__overlay::backdrop {
      background: var(--a2ui-scrim);
    }
    .a2ui-modal__overlay {
      box-sizing: border-box;
      padding: 0;
      margin: auto;
      width: min(512px, 100% - 32px);
      max-width: none;
      max-height: calc(100dvh - 32px);
      color: inherit;
      background: var(--a2ui-surface);
      border: 1px solid var(--a2ui-outline);
      border-radius: var(--a2ui-shape-large);
      box-shadow: var(--a2ui-elevation-4);
    }
    .a2ui-modal__panel {
      display: flex;
      flex-direction: column;
      max-height: calc(100dvh - 34px);
    }
    .a2ui-modal__close {
      align-self: flex-end;
      flex: none;
      min-width: 44px;
      min-height: 44px;
      margin-inline-end: var(--a2ui-spacing-2);
      font: inherit;
      font-size: var(--a2ui-typography-caption-size);
      color: inherit;
      background: transparent;
      border: 0;
      cursor: pointer;
      border-radius: var(--a2ui-shape-small);
    }
    .a2ui-modal__trigger:focus-visible, .a2ui-modal__close:focus-visible {
      outline: var(--a2ui-focus-ring-width) solid var(--a2ui-focus-ring-color);
      outline-offset: -2px;
    }
    .a2ui-modal__body {
      overflow: auto;
      overscroll-behavior: contain;
      overflow-wrap: anywhere;
      padding: 0 var(--a2ui-spacing-5) var(--a2ui-spacing-5);
    }
  }
  `],
})
export class A2uiModalComponent {
  /**
   * 1.0: childKeys[0] = trigger (inline entry point),
   *       childKeys[1] = content (modal body).
   */
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
  /** The v1 adapter resolves the trigger type before wrapping it as an opaque Node. */
  readonly triggerIsButton = input<boolean>();
  // Framework inputs required by the render harness.
  readonly bindings = input<Record<string, string>>({});
  readonly emit = input<(event: string) => void>(() => { /* noop */ });
  readonly loading = input<boolean>(false);

  private static nextId = 0;
  protected readonly triggerId = 'a2ui-modal-trigger-' + ++A2uiModalComponent.nextId;
  protected readonly open = signal(false);

  protected readonly isButton = computed(() => {
    const key = this.entryPointKey();
    return this.triggerIsButton() ?? (!!key && this.spec().elements[key]?.type === 'Button');
  });

  protected activateTrigger(dialog: HTMLDialogElement, event: Event): void {
    if (this.isButton() || event.target !== event.currentTarget || event.defaultPrevented) return;
    event.preventDefault();
    if (!(event as KeyboardEvent).repeat) this.show(dialog);
  }

  protected show(dialog: HTMLDialogElement, event?: Event): void {
    // Some browsers bubble clicks on descendants past the disabled button.
    if (event?.target instanceof Element && event.target.closest('button:disabled')) return;
    this.open.set(true);
    dialog.showModal();
  }

  protected dismiss(dialog: HTMLDialogElement, event?: Event): void {
    event?.preventDefault();
    dialog.close();
    this.open.set(false);
  }

  protected onDialogKeydown(dialog: HTMLDialogElement, event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!event.defaultPrevented && !event.isComposing) this.dismiss(dialog, event);
  }

  protected readonly entryPointKey = computed(() => this.childKeys()[0] ?? null);
  protected readonly contentKey = computed(() => this.childKeys()[1] ?? null);
}
