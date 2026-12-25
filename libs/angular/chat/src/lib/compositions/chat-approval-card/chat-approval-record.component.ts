import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { injectChatRuntime } from '../../styles/chat-runtime';
import { approvalRecordText, type ChatApprovalRecord } from './approval-records';

/** A read-only line showing how a request was answered. It never resumes the agent. */
@Component({
  selector: 'chat-approval-record',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'chat-approval-record',
    '[attr.data-verdict]': 'verdict()',
  },
  styles: [CHAT_HOST_TOKENS, `
    :host {
      display: block;
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height-tight);
      overflow-wrap: anywhere;
    }
    :host([data-verdict='approved'])::before { content: '✓ ' / ''; }
  `],
  template: '{{ text() }}',
})
export class ChatApprovalRecordComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly verdict = input.required<ChatApprovalRecord['verdict']>();
  /** The action that was approved or declined. Omit for a verdict alone. */
  readonly label = input('');
  protected readonly text = computed(() => approvalRecordText({
    verdict: this.verdict(), label: this.label().trim(),
  }));
}
