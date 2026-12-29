import { ɵagentMessageRows } from '@threadplane/angular';
// libs/angular/chat/src/lib/primitives/chat-typing-indicator/chat-typing-indicator.component.ts
import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { isAgentRunning, type Agent } from '../../agent';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_TYPING_INDICATOR_STYLES } from '../../styles/chat-typing-indicator.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/**
 * Whether the agent should show a "typing" indicator — it is running and has
 * not yet started streaming the assistant's reply.
 *
 * @param agent - The agent to inspect.
 * @returns `true` while the agent is awaiting a response but no assistant text
 *   has streamed yet; `false` once tokens arrive or the agent is idle.
 * @example
 * ```ts
 * \@if (isTyping(agent)) { <chat-typing-indicator [agent]="agent" /> }
 * ```
 */
export function isTyping(agent: Agent): boolean {
  if (!isAgentRunning(agent)) return false;
  const msgs = ɵagentMessageRows(agent);
  const last = msgs.at(-1);
  if (!last) return true;
  if (last.role === 'user') return true;
  // An assistant message that holds structured blocks has started, even
  // when none of them is text yet.
  return last.role === 'assistant' && !last.content && !last.blocks?.length;
}

/** Displays animated typing dots while a loading agent has not produced assistant content. */
@Component({
  selector: 'chat-typing-indicator',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_TYPING_INDICATOR_STYLES],
  host: {
    '[style.display]': "visible() ? null : 'none'",
  },
  template: `
    @if (visible()) {
      <div class="chat-typing__dots" role="status" aria-label="Assistant is typing">
        <span class="chat-typing__dot"></span>
        <span class="chat-typing__dot"></span>
        <span class="chat-typing__dot"></span>
      </div>
    }
  `,
})
export class ChatTypingIndicatorComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();
  readonly visible = computed(() => isTyping(this.agent()));
}
