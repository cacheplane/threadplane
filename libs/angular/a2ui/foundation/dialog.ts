import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { RenderElementComponent } from '@threadplane/angular/render';
import { commonStyles, FoundationView, Glyph } from './shared';

@Component({
  selector: 'a2ui-foundation-dialog',
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      .a2ui-foundation-dialog {
        box-sizing: border-box;
        margin: auto;
        width: min(26rem, 100% - 32px);
        max-width: none;
        max-height: calc(100dvh - 32px);
        padding: var(--a2ui-spacing-5);
        border: 1px solid var(--a2ui-outline);
        border-radius: var(--a2ui-shape-large);
        color: var(--a2ui-on-surface);
        background: var(--a2ui-surface);
        box-shadow: var(--a2ui-elevation-4);
        overflow-wrap: anywhere;
      }
      .a2ui-foundation-dialog::backdrop {
        background: var(--a2ui-scrim);
      }
      .a2ui-foundation-dialog h2 {
        margin: 0 0 var(--a2ui-spacing-4);
        font-size: var(--a2ui-typography-h4-size);
      }
      .a2ui-foundation-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--a2ui-spacing-3);
        margin-top: var(--a2ui-spacing-4);
        padding-top: var(--a2ui-spacing-4);
        border-top: 1px solid var(--a2ui-outline);
      }
      .a2ui-foundation-actions:empty {
        display: none;
      }
      .a2ui-foundation-actions > button {
        font: inherit;
        font-size: var(--a2ui-typography-body-size);
        color: inherit;
        background: transparent;
        min-height: 40px;
        cursor: pointer;
        border: none;
      }
      .full-screen {
        max-width: 100dvw;
        max-height: 100dvh;
        width: 100dvw;
        height: 100dvh;
        margin: 0;
        border-radius: 0;
        border: none;
      }
      .a2ui-foundation-dialog p {
        margin: 0 0 var(--a2ui-spacing-3);
      }
    }
    `,
  ],
  standalone: true,
  imports: [RenderElementComponent, Glyph],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (child of node().slots['trigger']; track child.key) {
    <render-element
      [elementKey]="child.key"
      [spec]="spec()"
      (click)="focusTrigger($event)"
    />
    }
    <dialog
      #panel
      role="dialog"
      class="a2ui-foundation-dialog"
      [class.full-screen]="variant() === 'full-screen'"
      [style.background-color]="background()"
      [style.color]="foreground()"
      [style.border-radius]="shape()"
      [attr.aria-label]="label() || text('title') || 'Dialog'"
      [attr.aria-description]="description()"
      [attr.aria-describedby]="
        text('supportingText') ? supportingId : null
      "
      [open]="open() && !editable()"
      (keydown.escape)="$event.stopPropagation()"
      (cancel)="$event.preventDefault(); node().write('open', false)"
    >
      <a2ui-foundation-glyph [name]="prop('icon')" />
      @if(text('title')){
      <h2>{{ text('title') }}</h2>
      } @if(text('supportingText')){
      <p [id]="supportingId">{{ text('supportingText') }}</p>
      } @for (child of node().slots['children']; track child.key) {
      <render-element [elementKey]="child.key" [spec]="spec()" />
      }
      <div class="a2ui-foundation-actions">
        @if (editable()) {
        <button type="button" (click)="node().write('open', false)">
          Back
        </button>
        } @for (child of node().slots['actions']; track child.key) {
        <render-element [elementKey]="child.key" [spec]="spec()" />
        }
      </div>
    </dialog>
  `,
})
export class Dialog extends FoundationView {
  private static nextId = 0;
  readonly supportingId = 'a2ui-dialog-supporting-' + ++Dialog.nextId;
  readonly open = computed(
    () => this.flag('open') && this.prop('visible') !== false
  );
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly editable = computed(() => this.node().canEdit('open'));
  private readonly panel =
    viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  // WebKit leaves pointer-activated buttons unfocused. Focus the invoking
  // control before the next render opens the modal so Escape restores it.
  protected focusTrigger(event: MouseEvent) {
    if (event.target instanceof Element)
      event.target
        .closest<HTMLElement>('button, [role="button"]')
        ?.focus({ preventScroll: true });
  }
  constructor() {
    super();
    afterRenderEffect((cleanup) => {
      if (!this.open() || !this.editable()) return;
      const dialog = this.panel().nativeElement;
      const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
      if (dialog.showModal) dialog.showModal();
      else dialog.open = true;
      cleanup(() => {
        if (dialog.close) dialog.close();
        else dialog.open = false;
        if (previous?.isConnected && previous !== dialog.ownerDocument.body)
          previous.focus();
        else {
          this.host.nativeElement.tabIndex = -1;
          this.host.nativeElement.focus();
        }
      });
    });
  }
}
