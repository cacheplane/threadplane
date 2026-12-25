// libs/angular/chat/src/lib/compositions/chat-subagent-card/chat-subagent-card.component.ts
import { Component, ChangeDetectionStrategy, DestroyRef, input, computed, effect, inject } from '@angular/core';
import { ChatTraceComponent, type TraceState } from '../../primitives/chat-trace/chat-trace.component';
import { ChatToolCallCardComponent, type ToolCallInfo } from '../chat-tool-call-card/chat-tool-call-card.component';
import {
  ChatStreamingMdComponent,
  markdownDocument,
  type StreamingMarkdownDocument,
} from '../../streaming/streaming-markdown.component';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { toolCallError, toolCallResult, type AgentSubagent, type AgentSubagentStatus, type Message, type ToolCall } from '../../agent';
import type { ToolActivityInfo } from '../../primitives/chat-tool-activity/chat-tool-activity.component';
import { outcomeSources, type ToolActivityOutcome, type ToolActivitySource } from '../../primitives/chat-tool-activity/tool-outcome';
import { CitationsResolverService } from '@threadplane/angular/chat/shared';
import { injectChatRuntime } from '../../styles/chat-runtime';

/**
 * Returns a CSS style string for a subagent's status badge.
 * Kept exported for backward compatibility with existing consumers; the
 * preferred way to style status visually is via the `data-status` attribute
 * + CSS selectors (see component styles below).
 */
export function statusColor(status: AgentSubagentStatus): string {
  switch (status) {
    case 'pending':  return 'background: var(--tplane-chat-surface-alt); color: var(--tplane-chat-text-muted);';
    case 'running':  return 'background: var(--tplane-chat-warning-bg); color: var(--tplane-chat-warning-text);';
    case 'complete': return 'color: var(--tplane-chat-success-text);';
    case 'error':    return 'background: var(--tplane-chat-error-bg); color: var(--tplane-chat-error-text);';
    // Started, with no ending seen and no run that could still report one.
    case 'unknown':  return 'background: var(--tplane-chat-surface-alt); color: var(--tplane-chat-text-muted);';
  }
}

const statusPaths = {
  pending: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  running: 'M21 12a9 9 0 1 1-9-9',
  complete: 'M4 12l5 5L20 6',
  error: 'M12 7v6m0 4h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  unknown: 'M8 8a4 4 0 1 1 6 3.5Q12 13 12 14m0 4h.01',
};

const STATUS_LABELS: Record<AgentSubagentStatus, string> = {
  pending: 'Pending',
  running: 'Running',
  complete: 'Complete',
  error: 'Failed',
  unknown: 'Status unavailable',
};

function statusToTraceState(s: AgentSubagentStatus): TraceState {
  switch (s) {
    case 'pending':  return 'pending';
    case 'running':  return 'running';
    case 'complete': return 'done';
    case 'error':    return 'error';
    // No longer working, and not known to have failed.
    case 'unknown':  return 'done';
  }
}

/** Displays a subagent’s status, reasoning, markdown messages, and message-scoped tool calls in a collapsible trace. */
@Component({
  selector: 'chat-subagent-card',
  standalone: true,
  imports: [ChatTraceComponent, ChatToolCallCardComponent, ChatStreamingMdComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, `
    :host { display: block; min-width: 0; container-type: inline-size; }
    .sac__summary {
      flex: 1;
      min-width: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 4px 12px;
      overflow-wrap: anywhere;
    }
    .sac__icon {
      width: 18px;
      height: 18px;
      padding: 9px;
      box-sizing: content-box;
      border-radius: var(--tplane-chat-radius-button);
      background: var(--tplane-chat-surface-alt);
      color: var(--tplane-chat-text);
    }
    .sac__heading { display: block; min-width: 0; }
    .sac__task {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      color: var(--tplane-chat-text);
      font-weight: 600;
      line-height: 1.4;
    }
    chat-trace[data-expanded="true"] .sac__task { display: block; }
    .sac__count, .sac__pill {
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
      line-height: 1.5;
    }
    .sac__count { display: block; margin-top: 2px; }
    .sac__pill { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; }
    .sac__pill svg { flex: none; }
    .sac__pill[data-status="running"] svg { color: var(--tplane-chat-warning-text); }
    .sac__pill[data-status="complete"] { color: var(--tplane-chat-success-text); }
    .sac__pill[data-status="error"], .sac__error { color: var(--tplane-chat-error-text); }
    @container (max-width: 25rem) {
      .sac__summary { grid-template-columns: auto minmax(0, 1fr); gap: 4px 8px; }
      .sac__pill { grid-column: 2; }
    }
    .sac__msg { padding: 6px 0; }
    .sac__empty { margin: 0; color: var(--tplane-chat-text-muted); }
    .sac__msg + .sac__msg { border-top: 1px solid var(--tplane-chat-separator); }
    .sac__reasoning {
      font-size: var(--tplane-chat-font-size-xs);
      color: var(--tplane-chat-text-muted);
      font-style: italic;
      margin-bottom: 4px;
    }
  `],
  template: `
    <chat-trace class="subagent" [state]="state()" [autoExpand]="hasDetails()">
      <span traceLabel class="sac__summary">
        <svg class="sac__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path d="M6 8v8m0-3c0-5 12 0 12-5M9 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0" />
        </svg>
        <span class="sac__heading">
          <span class="sac__task" [class.sac__name]="!task()">{{ task() || agentName() || 'Subagent' }}</span>
          <span class="sac__count">
            @if (task() && agentName() && agentName() !== task()) {
              <span class="sac__name">{{ agentName() }}</span> ·
            }
            {{ messageCount() }}
          </span>
        </span>
        <span class="sac__pill" [attr.data-status]="subagent().status">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path [attr.d]="statusPaths[subagent().status]" />
          </svg>{{ statusLabel() }}</span>
      </span>
      @if (subagent().status === 'error' && subagent().error) {
        <div class="sac__error" role="alert">{{ subagent().error }}</div>
      }
      @if (!hasDetails()) {
        <p class="sac__empty">No messages yet.</p>
      }
      @for (m of subagent().messages; track m.id) {
        <div class="sac__msg" [attr.data-role]="m.role">
          @if (m.reasoning) {
            <div class="sac__reasoning">{{ m.reasoning }}</div>
          }
          @if (textOf(m); as t) {
            <chat-streaming-md [document]="markdownDocumentFor(t, m)" />
          }
          @for (tc of toolCallsFor(m); track tc.id) {
            <chat-tool-call-card [toolCall]="toToolCallInfo(tc)" />
          }
        </div>
      }
    </chat-trace>
  `,
})
export class ChatSubagentCardComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly subagent = input.required<AgentSubagent>();
  /** App-owned readable labels for the subagent's own tool calls. Technical names stay inside each opened call. */
  readonly toolLabel = input<((name: string) => string | undefined) | undefined>(undefined);
  /**
   * App-authored outcomes for the subagent's own completed calls, the same callback `<chat>` takes.
   * Sources an outcome declares are listed in the Sources panel of the message that started the subagent.
   */
  readonly toolOutcome = input<((activity: ToolActivityInfo) => ToolActivityOutcome | undefined) | undefined>(undefined);
  protected readonly statusPaths = statusPaths;
  protected readonly task = computed(() => this.subagent().description?.trim());
  protected readonly agentName = computed(() => {
    const name = this.subagent().name?.trim();
    return name && name !== 'tools' ? name : undefined;
  });
  protected readonly statusLabel = computed(() => STATUS_LABELS[this.subagent().status]);
  readonly state = computed<TraceState>(() => statusToTraceState(this.subagent().status));
  protected readonly hasDetails = computed(() => {
    const child = this.subagent();
    return child.messages.length > 0 || (child.status === 'error' && !!child.error);
  });
  /** Sources declared for the subagent's completed calls; empty without `toolOutcome`. */
  private readonly sources = computed<readonly ToolActivitySource[]>(() => {
    const decode = this.toolOutcome();
    if (!decode) return [];
    const literal = (value: unknown): string => {
      if (typeof value === 'string') return value;
      try {
        return JSON.stringify(value, null, 2) ?? '';
      } catch {
        return String(value);
      }
    };
    return outcomeSources(
      this.subagent().toolCalls.flatMap((tc) => {
        if (tc.status !== 'complete') return [];
        const activity: ToolActivityInfo = {
          id: tc.id,
          name: tc.name,
          label: this.toolLabel()?.(tc.name),
          phase: 'complete',
          argumentsText: literal(tc.args),
          resultText: literal(tc.result),
        };
        try {
          return [{ ...activity, outcome: decode(activity) }];
        } catch {
          // A throwing app hook must not break the card.
          return [];
        }
      }),
    );
  });
  /** "1 message" / "3 messages". The spawning call's ID is not shown: it means nothing to a reader. */
  protected readonly messageCount = computed(() => {
    const count = this.subagent().messages.length;
    return `${count} ${count === 1 ? 'message' : 'messages'}`;
  });
  private readonly markdownDocuments = new Map<string, StreamingMarkdownDocument>();

  constructor() {
    // Inside a message, what the subagent read joins that message's Sources panel.
    const resolver = inject(CitationsResolverService, { optional: true });
    if (resolver) {
      effect(() => resolver.setToolSources(this, this.sources()));
      inject(DestroyRef).onDestroy(() => resolver.setToolSources(this, []));
    }
    effect(() => {
      let liveIds: Set<string>;
      try {
        liveIds = new Set(this.subagent().messages.map((message) => message.id));
      } catch {
        return;
      }
      for (const id of [...this.markdownDocuments.keys()]) {
        if (!liveIds.has(id)) this.markdownDocuments.delete(id);
      }
    });
  }

  protected markdownDocumentFor(
    content: string,
    message: Message,
  ): StreamingMarkdownDocument {
    const prior = this.markdownDocuments.get(message.id);
    const delivery = message.delivery;
    if (
      prior?.generation === delivery.generation &&
      prior.phase === delivery.phase &&
      prior.content === content
    ) {
      return prior;
    }
    const document = markdownDocument(content, delivery);
    this.markdownDocuments.set(message.id, document);
    return document;
  }

  protected textOf(m: Message): string {
    return m.content;
  }

  protected toolCallsFor(m: Message): ToolCall[] {
    const ids = m.toolCallIds ?? [];
    if (ids.length === 0) return [];
    const all = this.subagent().toolCalls;
    return ids.map((id) => all.find((tc) => tc.id === id)).filter((tc): tc is ToolCall => !!tc);
  }

  protected toToolCallInfo(tc: ToolCall): ToolCallInfo {
    return {
      id: tc.id,
      name: tc.name,
      label: this.toolLabel()?.(tc.name),
      args: tc.args,
      result: toolCallResult(tc),
      error: toolCallError(tc),
      status: tc.status,
    };
  }
}
