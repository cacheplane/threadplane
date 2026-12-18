import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_WELCOME_SUGGESTION_STYLES } from '../../styles/chat-welcome.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Renders a labeled welcome suggestion and emits its associated value when selected. */
@Component({
  selector: 'chat-welcome-suggestion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_WELCOME_SUGGESTION_STYLES],
  template: `
    <button
      type="button"
      class="chat-welcome-suggestion"
      [attr.title]="description() || null"
      [attr.aria-description]="description() || null"
      (click)="selected.emit(value())"
    >
      <ng-content select="[chatWelcomeSuggestionIcon]" />
      <span class="chat-welcome-suggestion__label">
        {{ label() }}
        @if (description()) {
          <span class="chat-welcome-suggestion__hint" aria-hidden="true">{{ description() }}</span>
        }
      </span>
      <span class="chat-welcome-suggestion__chevron" aria-hidden="true">›</span>
    </button>
  `,
})
export class ChatWelcomeSuggestionComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  /** Short guidance available before the user chooses the suggestion. */
  readonly description = input<string>();
  readonly selected = output<string>();
}
