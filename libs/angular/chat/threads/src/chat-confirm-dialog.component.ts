// libs/angular/chat/threads/src/chat-confirm-dialog.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_CONFIRM_DIALOG_STYLES } from './chat-confirm-dialog.styles';
import { ɵinjectChatRootStyles as injectChatRuntime } from '@threadplane/angular/chat/shared';

let confirmDialogInstanceCounter = 0;

/** Renders a configurable confirmation dialog and emits confirm or cancel actions. */
@Component({
  selector: 'chat-confirm-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_CONFIRM_DIALOG_STYLES],
  template: `
    @if (open()) {
      <dialog
        #dialog
        class="chat-confirm-dialog chat-confirm-dialog__scrim"
        role="dialog"
        aria-modal="true"
        (click)="$event.target === dialog && cancel()"
        (cancel)="$event.preventDefault(); cancel()"
        (keydown)="onDialogKeydown($event)"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="body() ? bodyId : null"
      >
        <div class="chat-confirm-dialog__panel">
          <h2 [id]="titleId" class="chat-confirm-dialog__title">{{ title() }}</h2>
          @if (body()) {
            <p [id]="bodyId" class="chat-confirm-dialog__body">{{ body() }}</p>
          }
          <div class="chat-confirm-dialog__actions">
            <button
              autofocus
              type="button"
              class="chat-confirm-dialog__cancel"
              (click)="cancel()"
            >{{ cancelLabel() }}</button>
            <button
              type="button"
              class="chat-confirm-dialog__confirm"
              [class.chat-confirm-dialog__confirm--destructive]="tone() === 'destructive'"
              (click)="confirm()"
            >{{ confirmLabel() }}</button>
          </div>
        </div>
      </dialog>
    }
  `,
})
export class ChatConfirmDialogComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly open = input<boolean>(false);
  readonly title = input<string>('Are you sure?');
  readonly body = input<string>('');
  readonly confirmLabel = input<string>('Confirm');
  readonly cancelLabel = input<string>('Cancel');
  readonly tone = input<'destructive' | 'normal'>('normal');

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  private readonly instanceId = ++confirmDialogInstanceCounter;
  protected readonly titleId = `chat-confirm-dialog__title-${this.instanceId}`;
  protected readonly bodyId = `chat-confirm-dialog__body-${this.instanceId}`;

  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private submitted = false;

  constructor() {
    effect((onCleanup) => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      this.submitted = false;
      if (!dialog.showModal) return;
      const opener = dialog.ownerDocument.activeElement;
      dialog.showModal();
      onCleanup(() => {
        dialog.close();
        // Angular can detach the view before native close restores focus.
        if (opener instanceof HTMLElement && dialog.ownerDocument.activeElement === dialog.ownerDocument.body) {
          opener.focus();
        }
      });
    });
  }

  protected confirm(): void {
    if (this.submitted) return;
    this.submitted = true;
    this.confirmed.emit();
  }

  protected cancel(): void {
    if (this.submitted) return;
    this.submitted = true;
    this.cancelled.emit();
  }

  protected onDialogKeydown(event: KeyboardEvent): void {
    // Keep Tab inside the two controls even when the browser would focus its address bar.
    if (event.key === 'Tab' && !event.defaultPrevented && !event.isComposing) {
      const controls = this.dialog()?.nativeElement.querySelectorAll<HTMLElement>('button');
      if (controls?.length === 2 && event.target === controls[event.shiftKey ? 0 : 1]) {
        event.preventDefault();
        controls[event.shiftKey ? 1 : 0].focus();
      }
      return;
    }
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    this.cancel();
  }
}
