// libs/angular/chat/src/lib/primitives/chat-scroll-bubble/chat-scroll-bubble.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed } from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_SCROLL_BUBBLE_STYLES } from '../../styles/chat-scroll-bubble.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Selects streaming activity dots or an idle scroll arrow for the latest-activity button. */
export type ChatScrollBubbleMode = 'streaming' | 'idle';

/** Renders a latest-activity button with streaming dots or an idle scroll arrow. */
@Component({
  selector: 'chat-scroll-bubble',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_SCROLL_BUBBLE_STYLES],
  host: { '[attr.data-position]': 'position()' },
  template: `
    <button
      type="button"
      class="chat-scroll-bubble"
      [attr.aria-label]="ariaLabel()"
      (click)="clicked.emit()"
    >
      @if (mode() === 'streaming') {
        <span class="chat-scroll-bubble__dots" aria-hidden="true">
          <span class="chat-scroll-bubble__dot"></span>
          <span class="chat-scroll-bubble__dot"></span>
          <span class="chat-scroll-bubble__dot"></span>
        </span>
      } @else {
        <svg class="chat-scroll-bubble__arrow" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2" stroke-linecap="round"
             stroke-linejoin="round" aria-hidden="true">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <polyline points="19 12 12 19 5 12"/>
        </svg>
      }
    </button>
  `,
})
export class ChatScrollBubbleComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly mode = input.required<ChatScrollBubbleMode>();
  /** Float above the composer or center in the normal document flow. */
  readonly position = input<'floating' | 'inline'>('floating');
  readonly clicked = output<void>();
  protected readonly ariaLabel = computed(() =>
    // Name the action in both modes; the dots only show that more is arriving.
    this.mode() === 'streaming' ? 'Scroll to latest, response in progress' : 'Scroll to latest',
  );
}
