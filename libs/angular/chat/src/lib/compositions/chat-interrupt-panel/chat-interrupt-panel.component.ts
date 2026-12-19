import {
  Component,
  computed,
  input,
  linkedSignal,
  output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { pendingInterrupt, type Agent, type AgentInterrupt } from '../../agent';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Review actions emitted by the interrupt panel for the host to handle. */
export type InterruptAction = 'accept' | 'edit' | 'respond' | 'ignore';

/**
 * Retrieves the current interrupt value from an Agent, or undefined when
 * the runtime does not expose interrupts.
 * Exported for unit testing without DOM rendering.
 */
export function getInterruptFromAgent(agent: Agent): AgentInterrupt | undefined {
  return pendingInterrupt(agent);
}

/**
 * Extracts a human-readable reason from an interrupt value. When the value
 * is an object with a string `reason` field, returns that directly. Falls
 * back to a JSON dump so consumers always see something rather than nothing.
 * Exported for unit testing.
 */
export function interruptReasonText(interrupt: AgentInterrupt | undefined): string {
  if (!interrupt) return '';
  const v = interrupt.value as { reason?: unknown } | undefined;
  if (v && typeof v === 'object' && typeof (v as { reason?: unknown }).reason === 'string') {
    return (v as { reason: string }).reason;
  }
  if (typeof v === 'string') return v;
  // A pause that carries no value is described by the backend's own text.
  if (v === undefined && (interrupt.message || interrupt.reason)) return interrupt.message ?? interrupt.reason ?? '';
  return JSON.stringify(v ?? '', null, 2);
}

/** Displays the agent’s current interrupt reason and emits accept, edit, respond, or ignore actions. */
@Component({
  selector: 'chat-interrupt-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_HOST_TOKENS,
    `
    .chat-interrupt-panel {
      background: var(--tplane-chat-surface);
      color: var(--tplane-chat-text);
      border: 1px solid var(--tplane-chat-separator);
      border-radius: var(--tplane-chat-radius-card);
      padding: 14px 16px;
      font-size: var(--tplane-chat-font-size-sm);
    }
    .chat-interrupt-panel__eyebrow {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: var(--tplane-chat-font-size-xs);
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--tplane-chat-warning-text);
      margin: 0 0 8px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .chat-interrupt-panel__dot {
      width: 6px;
      height: 6px;
      border-radius: var(--tplane-chat-radius-launcher);
      background: var(--tplane-chat-warning-text);
      flex: 0 0 6px;
    }
    .chat-interrupt-panel__body {
      margin: 0 0 12px;
      color: var(--tplane-chat-text);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      max-height: 40dvh;
      overflow: auto;
    }
    .chat-interrupt-panel__actions {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      align-items: center;
    }
    .btn {
      border: 0;
      padding: 6px 14px;
      border-radius: var(--tplane-chat-radius-button);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: transform var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease), opacity var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    }
    .btn:hover { transform: scale(1.03); }
    .btn-primary { background: var(--tplane-chat-primary); color: var(--tplane-chat-on-primary); }
    .btn-secondary { background: transparent; color: var(--tplane-chat-text); border: 1px solid var(--tplane-chat-separator); }
    .btn-text {
      background: transparent;
      color: var(--tplane-chat-text-muted);
      padding: 6px 10px;
    }
    .btn-text:hover { color: var(--tplane-chat-text); }
    `,
  ],
  template: `
    @if (interrupt()) {
      <div role="alert" class="chat-interrupt-panel">
        <p class="chat-interrupt-panel__eyebrow">
          <span class="chat-interrupt-panel__dot" aria-hidden="true"></span>
          Agent paused — review needed
        </p>
        <p class="chat-interrupt-panel__body">{{ interruptReason() }}</p>
        <div class="chat-interrupt-panel__actions">
          <button type="button" [disabled]="answered()" class="btn btn-primary" (click)="choose('accept')">Accept</button>
          <button type="button" [disabled]="answered()" class="btn btn-secondary" (click)="choose('edit')">Edit</button>
          <button type="button" [disabled]="answered()" class="btn btn-secondary" (click)="choose('respond')">Respond</button>
          <button type="button" [disabled]="answered()" class="btn btn-text" (click)="choose('ignore')">Ignore</button>
        </div>
      </div>
    }
  `,
})
export class ChatInterruptPanelComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();

  readonly action = output<InterruptAction>();

  readonly interrupt = computed(() => getInterruptFromAgent(this.agent()));

  protected readonly answered = linkedSignal({
    source: computed(() => this.interrupt()?.id),
    computation: () => false,
  });

  protected choose(action: InterruptAction): void {
    if (this.answered()) return;
    if (action === 'accept' || action === 'ignore') this.answered.set(true);
    this.action.emit(action);
  }

  readonly interruptReason = computed(() => interruptReasonText(this.interrupt()));
}
