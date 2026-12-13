// libs/angular/chat/src/lib/primitives/chat-message-editor/chat-message-editor.component.ts
import {
  Component, ChangeDetectionStrategy, ElementRef, afterNextRender, computed, input, linkedSignal, output, viewChild,
} from '@angular/core';
import { controlDisabled } from '../message-control-state';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_MESSAGE_EDITOR_STYLES } from '../../styles/chat-message-editor.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

let nextEditorId = 0;

/**
 * Inline editor for a sent user message: a textarea holding the text, an
 * optional one-line notice, and "Cancel" and "Send". Focus enters the textarea
 * when it opens. Escape cancels, Ctrl+Enter or Cmd+Enter sends, and plain
 * Enter inserts a newline. Send is disabled while the text is only whitespace and while `disabled`.
 * A notice is linked to the textarea as its description.
 */
@Component({
  selector: 'chat-message-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_MESSAGE_EDITOR_STYLES],
  template: `
    <textarea
      #field
      class="chat-message-editor__field"
      aria-label="Message text"
      dir="auto"
      [attr.aria-describedby]="notice() ? noticeId : null"
      [value]="draft()"
      (input)="draft.set($any($event.target).value)"
      (keydown)="onKeydown($event)"
    ></textarea>
    @if (notice(); as text) {
      <p class="chat-message-editor__notice" [id]="noticeId">{{ text }}</p>
    }
    <div class="chat-message-editor__actions">
      <button type="button" class="chat-message-editor__btn" (click)="cancel.emit()">Cancel</button>
      <button
        type="button"
        class="chat-message-editor__btn chat-message-editor__btn--send"
        [disabled]="!canSend()"
        (click)="onSend()"
      >Send</button>
    </div>
  `,
})
export class ChatMessageEditorComponent {
  protected readonly chatRuntime = injectChatRuntime();
  /** The message text the editor opens with. */
  readonly content = input<string>('');
  /** A one-line notice under the textarea, such as "Later messages will be removed". */
  readonly notice = input<string | undefined>(undefined);
  /** Disables Send (and Ctrl/Cmd+Enter), as while the agent runs; the text is kept. */
  readonly disabled = input<boolean>(false);
  protected readonly isDisabled = controlDisabled(this.disabled);
  /** Emitted with the edited text when the person sends it. */
  readonly send = output<string>();
  /** Emitted when the person cancels the edit. */
  // The name is the documented API. Nothing inside fires a native `cancel`
  // (dialogs and file inputs do), so no DOM event can reach this binding.
  // eslint-disable-next-line @angular-eslint/no-output-native
  readonly cancel = output<void>();

  protected readonly draft = linkedSignal(() => this.content());
  protected readonly canSend = computed(() => !this.isDisabled() && this.draft().trim() !== '');
  /** Links the notice to the textarea, so it is read when focus enters. */
  protected readonly noticeId = `chat-message-editor-notice-${nextEditorId++}`;
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  constructor() {
    afterNextRender(() => {
      const textarea = this.field().nativeElement;
      textarea.focus();
      // Start at the end of the text, where an edit usually begins.
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    // Some browsers report composition only through keyCode 229.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      // The edit, not an enclosing popup or drawer, is what Escape closes.
      event.stopPropagation();
      this.cancel.emit();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.onSend();
    }
  }

  protected onSend(): void {
    if (!this.canSend()) return;
    this.send.emit(this.draft());
  }
}
