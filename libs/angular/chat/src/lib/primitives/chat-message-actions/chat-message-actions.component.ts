// libs/angular/chat/src/lib/primitives/chat-message-actions/chat-message-actions.component.ts
import { Component, ChangeDetectionStrategy, DestroyRef, input, model, output, signal, inject, DOCUMENT } from '@angular/core';
import { writeClipboard } from '../../utils/write-clipboard';
import { controlDisabled } from '../message-control-state';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_MESSAGE_ACTIONS_STYLES } from '../../styles/chat-message-actions.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/**
 * Default action buttons that appear under each assistant message:
 * regenerate, copy-to-clipboard, thumbs up, thumbs down. With
 * `variant="user"` the row sits under a user message and offers Edit alone,
 * when `canEdit` is true.
 *
 * Visible standalone. Inside messages, fades in on `:hover`/`:focus-within` of the parent
 * `chat-message`, and stays visible on the current/last assistant message
 * and on mobile.
 */
@Component({
  selector: 'chat-message-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_MESSAGE_ACTIONS_STYLES],
  host: {
    'role': 'group',
    '[attr.aria-label]': '"Message actions"',
  },
  template: `
    @if (variant() === 'user') {
    @if (canEdit()) {
    <button
      type="button"
      class="chat-message-actions__btn"
      aria-label="Edit message"
      title="Edit"
      [disabled]="isDisabled()"
      [attr.aria-disabled]="isDisabled() || null"
      (click)="edit.emit()"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
      </svg>
    </button>
    }
    } @else {
    @if (canRegenerate()) {
    <button
      type="button"
      class="chat-message-actions__btn"
      aria-label="Regenerate response"
      title="Regenerate"
      [disabled]="isDisabled()"
      [attr.aria-disabled]="isDisabled() || null"
      (click)="regenerate.emit()"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 12a9 9 0 0 1 15.5-6.36L21 8" />
        <path d="M21 3v5h-5" />
        <path d="M21 12a9 9 0 0 1-15.5 6.36L3 16" />
        <path d="M3 21v-5h5" />
      </svg>
    </button>
    }
    @if (canCopy()) {
    <button
      type="button"
      class="chat-message-actions__btn"
      [class.is-active]="copied()"
      [attr.aria-label]="copied() ? 'Copied' : 'Copy to clipboard'"
      [title]="copied() ? 'Copied' : 'Copy'"
      (click)="onCopy()"
    >
      @if (copied()) {
        <span class="chat-message-actions__check" aria-hidden="true">✓</span>
      } @else {
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
      }
    </button>
    }
    <button
      type="button"
      class="chat-message-actions__btn"
      [class.is-active]="rating() === 'up'"
      [attr.aria-pressed]="rating() === 'up'"
      aria-label="Thumbs up"
      title="Good response"
      (click)="onRate('up')"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M7 11V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1h3z" />
        <path d="M7 11l4-7a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1.5H7" />
      </svg>
    </button>
    <button
      type="button"
      class="chat-message-actions__btn"
      [class.is-active]="rating() === 'down'"
      [attr.aria-pressed]="rating() === 'down'"
      aria-label="Thumbs down"
      title="Poor response"
      (click)="onRate('down')"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M17 13V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3z" />
        <path d="M17 13l-4 7a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2v-4H4a2 2 0 0 1-2-2l2-7A2 2 0 0 1 6 5h11" />
      </svg>
    </button>
    }
  `,
})
export class ChatMessageActionsComponent {
  protected readonly chatRuntime = injectChatRuntime();
  /** Plain text content to copy. Required for the copy button to function. */
  readonly content = input<string>('');
  /**
   * Which message the row sits under. `'assistant'` (the default) offers
   * Regenerate, Copy and the ratings; `'user'` offers Edit alone.
   */
  readonly variant = input<'assistant' | 'user'>('assistant');
  /** When true, the regenerate and edit buttons are disabled (e.g. while the agent is streaming). */
  readonly disabled = input<boolean>(false);
  protected readonly isDisabled = controlDisabled(this.disabled);

  /**
   * Whether to offer Regenerate at all. `regenerate` is an optional agent
   * command: bind `!!agent.regenerate` so no control is shown for an agent
   * that cannot do it. Defaults to true.
   */
  readonly canRegenerate = input<boolean>(true);

  /**
   * Whether to offer Edit under a user message (`variant="user"`). `edit` is
   * an optional agent command: bind `!!agent.edit`, and false for a message
   * with non-text content. Defaults to false.
   */
  readonly canEdit = input<boolean>(false);

  /**
   * Whether to offer Copy. Bind false when there is no text to copy, so no
   * control is shown that would do nothing. Defaults to true.
   */
  readonly canCopy = input<boolean>(true);

  /** Emitted when the user clicks Edit. Open an editor for the message. */
  readonly edit = output<void>();
  /** Emitted when the user clicks regenerate. Wire this to `agent.regenerate(message.id)`. */
  readonly regenerate = output<void>();
  /** Emits the button clicked. Use ratingChange for the resulting selection, including clears. */
  readonly rate = output<'up' | 'down'>();
  /** Selected rating. Clicking the selected button emits null through ratingChange. */
  readonly rating = model<'up' | 'down' | null>(null);
  /** Emitted with the copied content after a successful clipboard write. */
  readonly contentCopied = output<string>();

  protected readonly copied = signal(false);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private copyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.copyTimer));
  }

  protected async onCopy(): Promise<void> {
    const text = this.content();
    if (!text || !(await writeClipboard(this.document, text)) || this.destroyRef.destroyed) return;
    this.copied.set(true);
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
    this.contentCopied.emit(text);
  }

  protected onRate(value: 'up' | 'down'): void {
    // Toggle off when clicking the same rating.
    this.rating.set(this.rating() === value ? null : value);
    this.rate.emit(value);
  }
}
