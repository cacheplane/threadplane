// libs/angular/chat/src/lib/compositions/chat-tool-call-card/chat-tool-call-card.component.ts
import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { ChatTraceComponent, type TraceState } from '../../primitives/chat-trace/chat-trace.component';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import type { ToolCallStatus } from '../../agent';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Tool invocation details consumed by the default tool call card. */
export interface ToolCallInfo {
  id: string;
  name: string;
  /** App-owned readable label shown in place of the technical name, which then moves into the opened card. */
  label?: string;
  args: unknown;
  result?: unknown;
  /** Literal diagnostic error, independent of result. */
  error?: unknown;
  /** Optional — present when the parent provides it. Drives the pill + default-collapsed logic. */
  status?: ToolCallStatus;
}

/** Displays a tool call’s status, arguments, and optional result in a collapsible trace. */
@Component({
  selector: 'chat-tool-call-card',
  standalone: true,
  imports: [ChatTraceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, `
    :host { display: block; }
    .tcc__name {
      font-family: var(--tplane-chat-font-mono);
      font-size: var(--tplane-chat-font-size-sm, 13px);
      color: var(--tplane-chat-text-muted);
      font-weight: 400;
      padding-left: 2px;
    }
    .tcc__name--label {
      font-family: inherit;
      color: var(--tplane-chat-text);
    }
    .tcc__pill {
      display: inline-flex;
      align-items: center;
      gap: var(--tplane-chat-space-1);
      padding: 1px var(--tplane-chat-space-2);
      border-radius: var(--tplane-chat-radius-launcher);
      background: var(--tplane-chat-surface-alt);
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
      font-weight: 500;
      margin-left: 6px;
      line-height: 1.4;
    }
    .tcc__pill svg { width: 10px; height: 10px; }
    .tcc__pill[data-status="running"] svg { animation: tcc-spin 0.8s linear infinite; }
    @media (prefers-reduced-motion: reduce) {
      .tcc__pill[data-status="running"] svg { animation: none; }
    }
    @keyframes tcc-spin { to { transform: rotate(360deg); } }
    .tcc__section { padding: 8px 0; }
    .tcc__section + .tcc__section { border-top: 1px solid var(--tplane-chat-separator); }
    .tcc__section-label {
      font-size: var(--tplane-chat-font-size-xs);
      font-weight: 500;
      color: var(--tplane-chat-text-muted);
      margin: 0 0 4px;
    }
    .tcc__section-body {
      font-family: var(--tplane-chat-font-mono);
      font-size: var(--tplane-chat-font-size-xs);
      color: var(--tplane-chat-text);
      white-space: pre-wrap;
      overflow-x: auto;
      margin: 0;
    }
  `],
  template: `
    <chat-trace [state]="state()" [defaultExpanded]="autoExpanded()">
      <span traceLabel>
        <span class="tcc__name" [class.tcc__name--label]="!!toolCall().label">{{ toolCall().label || toolCall().name }}</span>
        <span class="tcc__pill" role="img" [attr.data-status]="status()" [attr.aria-label]="ariaLabel()">
          @switch (status()) {
            @case ('pending') {
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
                <circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 2"/>
              </svg>
            }
            @case ('running') {
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M8 2 a6 6 0 0 1 6 6" stroke-linecap="round"/>
              </svg>
            }
            @case ('complete') {
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m3 8 4 4 6-8"/>
              </svg>
            }
            @case ('error') {
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
                <path d="M8 4v5"/>
                <circle cx="8" cy="12" r="0.5" fill="currentColor"/>
              </svg>
            }
          }
        </span>
      </span>
      @if (toolCall().label) {
        <div class="tcc__section">
          <p class="tcc__section-label">Tool</p>
          <pre class="tcc__section-body">{{ toolCall().name }}</pre>
        </div>
      }
      <div class="tcc__section">
        <p class="tcc__section-label">Inputs</p>
        <pre class="tcc__section-body">{{ formatJson(toolCall().args) }}</pre>
      </div>
      @if (toolCall().result !== undefined) {
        <div class="tcc__section">
          <p class="tcc__section-label">Output</p>
          <pre class="tcc__section-body">{{ formatJson(toolCall().result) }}</pre>
        </div>
      }
      @if (toolCall().error !== undefined) { <div class="tcc__section"><p class="tcc__section-label">Error</p><pre class="tcc__section-body">{{ formatJson(toolCall().error) }}</pre></div> }
    </chat-trace>
  `,
})
export class ChatToolCallCardComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly toolCall = input.required<ToolCallInfo>();
  readonly defaultCollapsed = input<boolean>(true);

  readonly status = computed<ToolCallStatus>(() => {
    const tc = this.toolCall();
    if (tc.status) return tc.status;
    if (tc.error !== undefined) return 'error';
    return tc.result !== undefined ? 'complete' : 'running';
  });

  readonly state = computed<TraceState>(() => {
    switch (this.status()) {
      case 'complete': return 'done';
      case 'error':    return 'error';
      case 'running':  return 'running';
      default:         return 'pending';
    }
  });

  readonly autoExpanded = computed<boolean>(() => {
    const s = this.status();
    if (s === 'running' || s === 'error') return true;
    return !this.defaultCollapsed();
  });

  readonly ariaLabel = computed<string>(() => {
    switch (this.status()) {
      case 'running':  return 'Running';
      case 'complete': return 'Completed';
      case 'error':    return 'Failed';
      default:         return 'Pending';
    }
  });

  formatJson(value: unknown): string {
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value, null, 2); } catch { return String(value); }
  }
}
