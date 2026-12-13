// libs/angular/chat/src/lib/primitives/chat-message-versions/chat-message-versions.component.ts
import { Component, ChangeDetectionStrategy, input, output, signal, effect, untracked } from '@angular/core';
import { controlDisabled } from '../message-control-state';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_MESSAGE_VERSIONS_STYLES } from '../../styles/chat-message-versions.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/**
 * The version switcher under a user message: "Previous version", the text
 * "2 of 3", and "Next version". `index` is 0-based, as in the agent's
 * `versions()` entry for the message. The buttons are disabled, not hidden,
 * at the ends and while `disabled` is true. A polite status announces
 * "Showing version {n} of {N}" each time the version on screen changes.
 *
 * Bind it to `agent.versions()[message.id]` and wire `select` to
 * `agent.selectVersion(message.id, index)`.
 */
@Component({
  selector: 'chat-message-versions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_MESSAGE_VERSIONS_STYLES],
  host: {
    'role': 'group',
    '[attr.aria-label]': '"Message versions"',
  },
  template: `
    <button
      type="button"
      class="chat-message-versions__btn"
      aria-label="Previous version"
      title="Previous version"
      [disabled]="isDisabled() || index() <= 0"
      (click)="select.emit(index() - 1)"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
    <span class="chat-message-versions__label">{{ index() + 1 }} of {{ count() }}</span>
    <button
      type="button"
      class="chat-message-versions__btn"
      aria-label="Next version"
      title="Next version"
      [disabled]="isDisabled() || index() >= count() - 1"
      (click)="select.emit(index() + 1)"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 18l6-6-6-6" />
      </svg>
    </button>
    <span class="chat-message-versions__announcement" role="status" aria-live="polite">{{ announcement() }}</span>
  `,
})
export class ChatMessageVersionsComponent {
  protected readonly chatRuntime = injectChatRuntime();
  /** The version on screen, 0-based. */
  readonly index = input.required<number>();
  /** How many versions the turn has. */
  readonly count = input.required<number>();
  /** Disables both buttons, as during a run. */
  readonly disabled = input<boolean>(false);
  protected readonly isDisabled = controlDisabled(this.disabled);
  /** Emitted with the 0-based index of the version the person asked for. */
  // The name is the documented API. The native `select` event comes from text
  // fields, and the switcher holds none, so no DOM event can reach this binding.
  // eslint-disable-next-line @angular-eslint/no-output-native
  readonly select = output<number>();

  /** Empty until the version on screen changes, so mounting announces nothing. */
  protected readonly announcement = signal('');

  constructor() {
    let previous: { index: number; count: number } | undefined;
    effect(() => {
      const current = { index: this.index(), count: this.count() };
      if (previous && previous.index !== current.index) {
        untracked(() => this.announcement.set(`Showing version ${current.index + 1} of ${current.count}`));
      }
      previous = current;
    });
  }
}
