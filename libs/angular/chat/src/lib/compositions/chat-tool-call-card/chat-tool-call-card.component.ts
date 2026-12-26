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
    :host { display: block; container-type: inline-size; }
    .tcc__pill { display: inline-flex; flex: none; }
    .tcc__pill[data-status="complete"] { color: var(--tplane-chat-primary); }
    .tcc__pill svg { width: 14px; height: 14px; }
    .tcc__phase { color: var(--tplane-chat-text-muted); }
    .tcc__phase:empty { display: none; }
    .tcc__pill[data-status="running"] + .tcc__name { font-weight: 600; }
    .tcc__error { color: var(--tplane-chat-error-text); font-size: 13px; margin: 8px 0; }
    .tcc__pill[data-status="running"] { position: absolute; clip-path: inset(50%); }
  `],
  template: `
    <chat-trace [state]="state()" [defaultExpanded]="autoExpanded()">
      <span traceIcon class="tcc__pill" role="img" [attr.data-status]="status()" [attr.aria-label]="ariaLabel()">
        @switch (status()) {
          @case ('pending') {
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 2"/>
            </svg>
          }
          @case ('complete') {
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2.8 8.2 6.4 12 13.4 4.4"/>
            </svg>
          }
          @case ('error') {
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
              <path d="M8 4v5"/>
              <circle cx="8" cy="12" r="0.5" fill="currentColor"/>
            </svg>
          }
        }
      </span>
      <span traceLabel class="tcc__name" [class.tcc__name--label]="!!toolCall().label">{{ toolCall().label || toolCall().name }}</span>
      <span traceLabel class="tcc__phase" aria-hidden="true">{{ status() === 'complete' ? '' : ariaLabel() }}</span>
      <dl class="tp-raw">
        <dt>Tool</dt><dd><code>{{ toolCall().name }}</code></dd>
        <dt>Call ID</dt><dd><code>{{ toolCall().id }}</code></dd>
        <dt>Arguments</dt><dd><pre>{{ formatJson(toolCall().args) }}</pre></dd>
        @if (toolCall().result !== undefined) {
          <dt>Result</dt><dd><pre>{{ formatJson(toolCall().result) }}</pre></dd>
        }
        @if (toolCall().error !== undefined) {
          <dt>Error</dt><dd><pre>{{ formatJson(toolCall().error) }}</pre></dd>
        }
      </dl>
    </chat-trace>
    @if (status() === 'error') {
      <p class="tcc__error" role="alert">This tool could not finish.</p>
    }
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
