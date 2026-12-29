import { ɵagentMessageRows } from '@threadplane/angular';
import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  ElementRef,
  TemplateRef,
  afterRenderEffect,
  computed,
  contentChild,
  effect,
  linkedSignal,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { installFixedChatViewport } from '../shared/fixed-viewport';
import { NgTemplateOutlet } from '@angular/common';
import type { Agent, AgentInterrupt } from '../../agent';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { ChatStatusPanelComponent } from '../../primitives/chat-status-panel/chat-status-panel.component';
import { CHAT_APPROVAL_RECORDS } from './approval-records';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Actions emitted by the approval dialog for the host to handle. */
export type ChatApprovalAction = 'approve' | 'edit' | 'cancel';
/** `dialog` opens a modal; `inline` renders a status panel where the card is placed, such as a `chatInterruptTemplate`. */
export type ChatApprovalPresentation = 'dialog' | 'inline';

/** Displays an approval for a matching agent interrupt or an app-supplied `request`, as a modal dialog or an inline panel, and emits approve, edit, or cancel actions. */
@Component({
  selector: 'chat-approval-card',
  standalone: true,
  imports: [NgTemplateOutlet, ChatStatusPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_HOST_TOKENS,
    `
    :host { display: contents; }
    dialog.chat-approval-card {
      box-sizing: border-box;
      max-height: calc(var(--tplane-chat-viewport-height, 100dvh) - 32px);
      overflow: auto;
      overscroll-behavior: contain;
      overflow-wrap: anywhere;
      width: 440px;
      max-width: calc(100vw - 32px);
      /* Center in the viewport. The UA stylesheet sets margin:auto on open
         modal dialogs, but our reset properties below shadow it. Re-assert. */
      margin: auto;
      top: var(--tplane-chat-viewport-top, 0px);
      bottom: calc(100% - var(--tplane-chat-viewport-height, 100dvh) - var(--tplane-chat-viewport-top, 0px));
      padding: 0;
      border: 0;
      border-radius: var(--tplane-chat-radius-sheet);
      background: var(--tplane-chat-surface);
      color: var(--tplane-chat-text);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height-tight);
      box-shadow: var(--tplane-chat-elevation-float);
    }
    dialog.chat-approval-card::backdrop {
      background: var(--tplane-chat-scrim);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
    }
    dialog.chat-approval-card[open] {
      display: flex;
      flex-direction: column;
    }
    .chat-approval-card__header {
      flex: none;
      padding: 14px 16px 12px;
      display: flex;
      align-items: center;
      gap: 8px;
      border-bottom: 1px solid var(--tplane-chat-separator);
    }
    .chat-approval-card__header h4 {
      margin: 0;
      font-size: inherit;
      font-weight: 600;
      color: var(--tplane-chat-text);
    }
    .chat-approval-card__header svg {
      color: var(--tplane-chat-warning-text);
      width: 16px;
      height: 16px;
      flex: 0 0 16px;
    }
    .chat-approval-card__body {
      /* Let the dialog scroll before wrapping actions hide the request. */
      box-sizing: border-box;
      min-block-size: calc(1lh + 28px);
      overflow: auto;
      padding: 14px 16px;
      color: var(--tplane-chat-text);
    }
    .chat-approval-card__actions {
      flex: none;
      flex-wrap: wrap;
      padding: 8px 16px 14px;
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      align-items: center;
    }
    .btn {
      min-height: 32px;
      overflow-wrap: anywhere;
      border: 1px solid transparent;
      padding: 4px 12px;
      border-radius: var(--tplane-chat-radius-button);
      font: inherit;
      cursor: pointer;
      transition: transform var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease), opacity var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    }
    .btn:enabled:hover { transform: scale(1.03); }
    .btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-primary { background: var(--tplane-chat-primary); color: var(--tplane-chat-on-primary); }
    .btn-secondary { background: transparent; color: var(--tplane-chat-text); border: 1px solid var(--tplane-chat-separator); }
    .btn-text {
      background: transparent;
      color: var(--tplane-chat-text-muted);
    }
    .btn-text:hover { color: var(--tplane-chat-text); }
    .btn:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
    .btn-danger { background: var(--tplane-chat-destructive); color: var(--tplane-chat-on-destructive); }
    .chat-approval-card__request { overflow-wrap: anywhere; margin: 0; color: var(--tplane-chat-text); }
    @media (pointer: coarse) { .btn { min-height: 44px; } }
    @media (forced-colors: active) { .btn-primary, .btn-danger { border: 1px solid ButtonText; } }
    `,
  ],
  template: `
    @if (presentation() === 'inline') {
      @if (hasRequest()) {
        @let p = payload();
        <div
          chatStatusPanel
          class="chat-approval-card chat-approval-card--inline"
          [tone]="destructive() ? 'danger' : 'warning'"
          [lead]="lead()"
        >
          <p class="chat-approval-card__request">{{ title() }}</p>
          @if (p !== null && p !== undefined && bodyTemplate(); as tpl) {
            <ng-container *ngTemplateOutlet="tpl; context: { $implicit: p }"></ng-container>
          } @else if ((request() === null || request() === undefined) && interrupt()?.message) {
            <p class="chat-approval-card__request">{{ interrupt()?.message }}</p>
          }
          <button #firstAction chatStatusPanelActions type="button" [disabled]="answered()" class="btn" [class.btn-primary]="!destructive()" [class.btn-danger]="destructive()" (click)="emit('approve')">{{ approveLabel() }}</button>
          @if (showEdit()) {
            <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-secondary" (click)="emit('edit')">Edit</button>
          }
          <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-secondary" (click)="emit('cancel')">{{ cancelLabel() }}</button>
        </div>
      }
    }
    <!-- Always rendered so the dialog exists from creation; it only opens in dialog presentation. -->
    <dialog #dialogEl role="dialog" class="chat-approval-card" [attr.aria-label]="title()" (keydown)="onDialogKeydown($event)" (cancel)="onCancelEvent($event)">
      <div class="chat-approval-card__header">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        <div>
          <h4>{{ title() }}</h4>
          @if (destructive()) { <strong>{{ lead() }}</strong> }
        </div>
      </div>
      <div class="chat-approval-card__body">
        @if (presentation() === 'dialog' && hasRequest()) {
          @let p = payload();
          @if (p !== null && p !== undefined && bodyTemplate(); as tpl) {
            <ng-container *ngTemplateOutlet="tpl; context: { $implicit: p }"></ng-container>
          } @else if ((request() === null || request() === undefined) && interrupt()?.message) {
            {{ interrupt()?.message }}
          }
        }
      </div>
      <div class="chat-approval-card__actions">
        <button #dialogCancel type="button" [disabled]="answered()" class="btn btn-text" (click)="emit('cancel')">{{ cancelLabel() }}</button>
        @if (showEdit()) {
          <button type="button" [disabled]="answered()" class="btn btn-secondary" (click)="emit('edit')">Edit</button>
        }
        <button type="button" [disabled]="answered()" class="btn" [class.btn-primary]="!destructive()" [class.btn-danger]="destructive()" (click)="emit('approve')">{{ approveLabel() }}</button>
      </div>
    </dialog>
  `,
})
export class ChatApprovalCardComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();
  readonly matchKind = input<string | undefined>(undefined);
  readonly title = input<string>('Approval required');
  readonly showEdit = input<boolean>(false);
  /** `inline` (default) renders a status panel in place; put the card in a `chatInterruptTemplate` so it sits at the end of the transcript. `dialog` opens a modal instead. */
  readonly presentation = input<ChatApprovalPresentation>('inline');
  /** Inline only. By default focus the first action only when no control owns focus. */
  readonly autoFocus = input<boolean>();
  /** Marks an action that cannot be undone: danger tint, the lead "This can't be undone." and a danger primary button. Name the exact effect in `approveLabel`, such as "Delete 12 drafts". */
  readonly destructive = input<boolean>(false);
  /** Primary button text. Name the action, such as "Save note". */
  readonly approveLabel = input<string>('Approve');
  /** Secondary button text. Name the alternative, such as "Don't save". */
  readonly cancelLabel = input<string>('Cancel');
  /**
   * Inline only: what the one-line record names once the approval is answered,
   * as in "Approved: Save note". Defaults to `approveLabel` when the app named
   * the action; otherwise the record reads just "Approved" or "Declined".
   */
  readonly recordLabel = input<string | undefined>(undefined);
  /**
   * An approval that is not an agent interrupt, such as a yes-or-no client-tool `ask`.
   * While set, the card shows it in place of the interrupt and ignores `matchKind`; the
   * body template receives it as its payload. Clear it once the request is answered.
   */
  readonly request = input<unknown>(undefined);

  readonly action = output<ChatApprovalAction>();

  protected readonly lead = computed(() =>
    this.destructive() ? "This can't be undone." : 'Waiting for your approval.'
  );

  protected readonly bodyTemplate = contentChild<TemplateRef<unknown>>('body');
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');
  private readonly dialogCancel = viewChild<ElementRef<HTMLButtonElement>>('dialogCancel');
  private readonly firstAction = viewChild<ElementRef<HTMLButtonElement>>('firstAction');
  private readonly records = inject(CHAT_APPROVAL_RECORDS, { optional: true });

  /**
   * The pending interrupt this card answers: the first one the agent lists, or
   * with `matchKind` the first whose value has that `kind`.
   */
  readonly interrupt = computed((): AgentInterrupt | undefined => {
    const want = this.matchKind();
    return (this.agent().interrupts() ?? []).find((pending) => {
      if (want === undefined) return true;
      const value = pending.value;
      return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === want;
    });
  });

  protected readonly hasRequest = computed(() => this.request() != null || !!this.interrupt());
  protected readonly payload = computed((): unknown => {
    const request = this.request();
    if (request !== undefined && request !== null) return request;
    return this.interrupt()?.value;
  });

  protected readonly answered = linkedSignal({
    source: computed(() => this.request() ?? this.interrupt()?.id),
    computation: () => false,
  });

  constructor() {
    installFixedChatViewport();
    // Tell the chat while an inline approval waits, so the composer can say what unblocks the run.
    const records = this.records;
    if (records) {
      effect(() => records.setWaiting(this, this.presentation() === 'inline' && this.hasRequest()));
      inject(DestroyRef).onDestroy(() => records.setWaiting(this, false));
    }
    // Keep focus in an active composer unless the host requests a handoff.
    afterRenderEffect(() => {
      const button = this.firstAction()?.nativeElement;
      if (!button || button.disabled) return;
      const doc = button.ownerDocument;
      if (this.autoFocus() ?? (doc.activeElement === doc.body)) button.focus();
    });
    effect(() => {
      const p = this.presentation() === 'dialog' && this.hasRequest() && !this.answered();
      const dialog = this.dialogRef()?.nativeElement;
      if (!dialog?.showModal) return;
      if (p && !dialog.open) {
        dialog.showModal();
        // Cross-origin frames block HTML autofocus. Once the browser puts focus
        // inside the modal, prefer Cancel even if a projected field comes first.
        if (dialog.contains(dialog.ownerDocument.activeElement)) {
          this.dialogCancel()?.nativeElement.focus({ preventScroll: true });
        }
      } else if (!p && dialog.open) {
        dialog.close();
      }
    });
  }

  protected emit(action: ChatApprovalAction): void {
    if (this.answered()) return;
    if (action !== 'edit') {
      this.answered.set(true);
      this.record(action === 'approve' ? 'approved' : 'declined');
    }
    this.action.emit(action);
    // 'approve' and 'cancel' are terminal — they resolve the interrupt, so the
    // dialog closes. 'edit' is non-terminal: the caller reveals an inline
    // editor in the body slot and submits the resume itself, so we leave the
    // dialog open.
    if (action !== 'edit') {
      this.closeDialog();
    }
  }

  protected onCancelEvent(ev: Event): void {
    // Native dialog's cancel event fires on Escape. Treat as cancel.
    ev.preventDefault();
    this.emit('cancel');
  }

  /** Inline answers leave a one-line record after the message they followed. */
  private record(verdict: 'approved' | 'declined'): void {
    if (!this.records || this.presentation() !== 'inline' || !this.hasRequest()) return;
    const approve = this.approveLabel();
    const label = this.recordLabel() ?? (approve === 'Approve' ? '' : approve);
    const messages = ɵagentMessageRows(this.agent());
    let afterMessageId: string | undefined;
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages.at(i);
      if (message?.role === 'assistant') {
        afterMessageId = message.id;
        break;
      }
    }
    this.records.add({ verdict, label, afterMessageId });
  }

  private closeDialog(): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (!dialog) return;
    if (dialog.open) dialog.close();
  }

  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!event.defaultPrevented && !event.isComposing) this.onCancelEvent(event);
  }
}
