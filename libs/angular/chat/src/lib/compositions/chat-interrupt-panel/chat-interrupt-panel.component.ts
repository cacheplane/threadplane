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
import { ChatStatusPanelComponent } from '../../primitives/chat-status-panel/chat-status-panel.component';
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
  imports: [ChatStatusPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_HOST_TOKENS,
    `
    :host { display: block; }
    .chat-interrupt-panel__body {
      margin: 0;
      white-space: pre-wrap;
      max-width: 100%;
      max-height: min(40dvh, 40rem);
      overflow: auto;
    }
    .btn {
      min-height: 32px;
      padding: 6px 14px;
      border: 1px solid transparent;
      border-radius: var(--tplane-chat-radius-button);
      font: inherit;
      font-weight: 500;
      background: transparent;
      color: var(--tplane-chat-text);
      cursor: pointer;
    }
    .btn-primary { background: var(--tplane-chat-primary); color: var(--tplane-chat-on-primary); }
    .btn-secondary { border-color: var(--tplane-chat-separator); }
    .btn-text { color: var(--tplane-chat-text-muted); }
    .btn-primary:enabled:hover { opacity: 0.9; }
    .btn-secondary:enabled:hover, .btn-text:enabled:hover {
      background: var(--tplane-chat-surface);
      color: var(--tplane-chat-text);
    }
    .btn:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
    .btn:disabled { opacity: 0.6; cursor: default; }
    @media (pointer: coarse) { .btn { min-height: 44px; } }
    @media (forced-colors: active) { .btn { border-color: ButtonText; } }
    `,
  ],
  template: `
    @if (interrupt()) {
      <div chatStatusPanel class="chat-interrupt-panel" role="status" tone="warning" lead="Agent paused. Review needed.">
        <p class="chat-interrupt-panel__body">{{ interruptReason() }}</p>
        <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-primary" (click)="choose('accept')">Accept</button>
        <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-secondary" (click)="choose('edit')">Edit</button>
        <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-secondary" (click)="choose('respond')">Respond</button>
        <button chatStatusPanelActions type="button" [disabled]="answered()" class="btn btn-text" (click)="choose('ignore')">Ignore</button>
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
