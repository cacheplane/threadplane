import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  effect,
  EmbeddedViewRef,
  input,
  type InputSignal,
  signal,
  TemplateRef,
  untracked,
  ViewContainerRef,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import type { ChatComponent } from './chat.component';
import type { Message } from '../../agent';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_MESSAGE_LIST_STYLES } from '../../styles/chat-message-list.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';
import { ChatMessageComponent } from '../../primitives/chat-message/chat-message.component';
import { OwnedMarkdownContextDirective } from '../../primitives/chat-message/owned-markdown-context';
import { ChatToolCallsComponent } from '../../primitives/chat-tool-calls/chat-tool-calls.component';
import { ChatToolViewsComponent } from '../../primitives/chat-tool-views/chat-tool-views.component';
import { ChatGenerativeUiComponent } from '../../primitives/chat-generative-ui/chat-generative-ui.component';
import { ChatMessageActionsComponent } from '../../primitives/chat-message-actions/chat-message-actions.component';
import { ChatReasoningComponent } from '../../primitives/chat-reasoning/chat-reasoning.component';
import { ChatMessageEditorComponent } from '../../primitives/chat-message-editor/chat-message-editor.component';
import { ChatMessageVersionsComponent } from '../../primitives/chat-message-versions/chat-message-versions.component';

interface RowContext {
  $implicit: Message;
  index: number;
}
interface Row {
  view: EmbeddedViewRef<RowContext>;
  container: ViewContainerRef;
  previousRole: Message['role'] | undefined;
  last: boolean;
  content: Message['content'];
  role: Message['role'];
}

// This internal list declares its own embedded views. Projecting every row
// from ChatComponent would mark every outlet for refresh on each publication.
@Component({
  selector: 'chat-message-list[chatTranscript]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, NgComponentOutlet,
    ChatMessageComponent,
    OwnedMarkdownContextDirective,
    ChatToolCallsComponent,
    ChatToolViewsComponent,
    ChatGenerativeUiComponent,
    ChatMessageActionsComponent,
    ChatReasoningComponent,
    ChatMessageEditorComponent,
    ChatMessageVersionsComponent,
  ],
  styles: [CHAT_HOST_TOKENS, CHAT_MESSAGE_LIST_STYLES, `
    .chat-a2ui-source { white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--tplane-chat-font-mono, monospace); font-size: 13px; }
    .chat-plan-steps { margin: 0 0 20px; }
    .chat-plan-steps__step { margin: 12px 0 0; font-weight: 500; color: var(--tplane-chat-text-muted); }
    .chat-approval-record {
      margin: 0;
      /* The assistant body's own inset, so the record lines up with the reply text. */
      padding-inline-start: 4px;
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height-tight);
    }
    .chat-approval-record[data-verdict='approved']::before { content: '✓ ' / ''; }
  `],
  template: `
    <ng-template #row let-message let-i="index">
      @let ctx = chat();
      @let currentAgent = ctx.host.agent();
      @let currentActivityTemplate = settings().currentActivityTemplate;
      @let currentExcludedToolNames = settings().currentExcludedToolNames;
      @let currentToolCallTemplates = settings().currentToolCallTemplates;
      @let currentToolResultTemplates = settings().currentToolResultTemplates;
      @let currentGroupRelatedTools = settings().currentGroupRelatedTools;
      @let currentToolLabel = settings().currentToolLabel;
      @let currentToolOutcome = settings().currentToolOutcome;
      @let currentViews = settings().currentViews;
      @let currentStore = settings().currentStore;
      @let currentHandlers = settings().currentHandlers;
      @switch (message.role) {
        @case ('user') {
          @if (ctx.editingMessageId() === message.id) {
            <!-- One editor at a time, in place of the message. -->
            <chat-message-editor
              [content]="ctx.editDraft() ?? ctx.host.messageContent(message)"
              [notice]="ctx.editDropsLaterTurns(currentAgent, currentMessages, message.id) ? 'Later messages will be removed' : undefined"
              [disabled]="ctx.running() || ctx.inputBlocked()"
              (send)="ctx.host.onEditSend(message.id, $event)"
              (cancel)="ctx.host.onEditCancel(message.id)"
            />
          } @else {
            @let editable = ctx.canEditMessage(currentAgent, message);
            @let messageVersions = currentAgent.versions()?.[message.id];
            <chat-message
              [role]="'user'"
              [prevRole]="ctx.previousRole(currentMessages, i)"
              [attr.data-message-id]="message.id"
              [attr.tabindex]="currentAgent.edit ? -1 : null"
            >{{ ctx.pendingEdit()?.messageId === message.id ? ctx.pendingEdit()!.content : ctx.humanContent(message) }}@if (messageVersions) {<chat-message-versions
                chatMessageControls
                [index]="messageVersions.index"
                [count]="messageVersions.count"
                [disabled]="ctx.running() || ctx.inputBlocked()"
                (select)="ctx.host.onSelectVersion(message.id, $event)"
              />}@if (editable) {<chat-message-actions
                chatMessageControls
                variant="user"
                [canEdit]="true"
                [disabled]="ctx.running() || ctx.inputBlocked()"
                (edit)="ctx.host.onEditOpen(message.id)"
              />}</chat-message>
          }
        }
        @case ('system') {
          <chat-message [role]="'system'">{{ ctx.host.messageContent(message) }}</chat-message>
        }
        @case ('tool') {
          <!-- Tool messages route through chat-trace; hidden from main flow. -->
        }
        @default {
          @let body = ctx.ownedMarkdownBodyFor(message.id);
          @let presentation = ctx.ownedMarkdownPresentationFor(message.id);
          @let content = presentation.content;
          <chat-message
            [chatOwnedMarkdownContext]="body"
            [role]="'assistant'"
            [message]="message"
            [prevRole]="ctx.previousRole(currentMessages, i)"
            [streaming]="message.delivery.phase === 'streaming'"
            [current]="i === currentMessages.length - 1"
          >
            <ng-container ngProjectAs="[chatBeforeMarkdown]">
            <!-- A projected chatActivityTemplate owns the reasoning +
                 tool-call region for this message. It renders at
                 message level (never inside a clipped trace body). -->
            @if (currentActivityTemplate; as activity) {
              <ng-container
                [ngTemplateOutlet]="activity.templateRef"
                [ngTemplateOutletContext]="ctx.activityContextFor(message, i)"
              />
            } @else {
              <!-- Reasoning is merged across a run of consecutive (tool-
                   separated) reasoning steps and rendered ONCE at the run's
                   first step as "Thought for {total} · {N} steps", so a
                   multi-step agent shows one compact pill instead of a
                   stack of "Thought for 1s" chips. Single-step turns render
                   a normal "Thought for {duration}" pill. -->
              @if (message.reasoning && ctx.reasoningRunStart(i)) {
                @let run = ctx.reasoningRun(i);
                <chat-reasoning
                  [content]="run.content"
                  [delivery]="run.delivery"
                  [durationMs]="run.durationMs"
                  [label]="run.label"
                />
              }
              <!-- Per-tool templates projected into <chat> are collected
                   here and handed down as an input: a content query on
                   <chat-tool-calls> cannot see templates re-projected
                   through <chat>'s own ng-content. -->
              <chat-tool-calls
                [agent]="currentAgent"
                [message]="message"
                [excludeToolNames]="currentExcludedToolNames"
                [toolCallTemplates]="currentToolCallTemplates"
                [toolResultTemplates]="currentToolResultTemplates"
                [groupRelated]="currentGroupRelatedTools"
                [toolLabel]="currentToolLabel"
                [toolOutcome]="currentToolOutcome"
                (toolRetry)="ctx.host.toolRetry.emit($event)"
              />
            }
            <chat-tool-views
              [agent]="currentAgent"
              [message]="message"
              [views]="currentViews"
              [store]="currentStore"
              [handlers]="currentHandlers"
              (events)="ctx.onClientToolEvent($event)"
            />
            @if (ctx.trailingPlan(); as tail) { @if (tail.messageId === message.id) {
              <!-- Upcoming steps come only from a plan the agent declared. -->
              <div class="chat-plan-steps">
                @for (step of tail.steps; track $index) {
                  <p class="chat-plan-steps__step">{{ step.label }}</p>
                }
              </div>
            } }
            </ng-container>
            <ng-container ngProjectAs="[chatAfterMarkdown]">
            @if (presentation.spec; as spec) {
              <!-- Pass ONLY the explicit consumer store (may be
                   undefined) — never the conversation-wide internal
                   fallback. Without a consumer store, render-spec
                   self-seeds a per-instance store from spec.state so
                   same-key dashboards across messages stay isolated
                   (a2ui parity). -->
              <chat-generative-ui
                [spec]="spec"
                [registry]="ctx.host.renderRegistry()"
                [store]="ctx.host.store()"
                [handlers]="currentHandlers"
                [loading]="ctx.running()"
                (events)="ctx.host.onSpecEvent($event, i)"
              />
            }
            @if (presentation.type === 'a2ui' && !ctx.host.a2ui()) {
              <!-- No [a2ui] renderer: the A2UI content as text. -->
              <div class="chat-a2ui-source">{{ presentation.content }}</div>
            }
            @if (presentation.type === 'a2ui' && ctx.host.a2ui(); as renderer) {
              <ng-container
                *ngComponentOutlet="renderer.component; inputs: {
                  source: presentation.a2uiSource,
                  options: renderer.options,
                  handlers: currentHandlers,
                  messageIndex: i,
                  submitAction: ctx.submitA2uiAction,
                  emitEvent: ctx.emitA2uiEvent,
                }"
              />
            }
            </ng-container>
            <!-- Only show message actions when there is copyable assistant
                 text. Content-less messages (a bare tool call or a subagent
                 delegation card) have nothing to copy/regenerate/rate, so the
                 actions panel is pure whitespace there — suppress it to keep
                 the stream compact. -->
            @if (content.trim()) {
              <chat-message-actions
                chatMessageControls
                [content]="content"
                [disabled]="ctx.running() || ctx.inputBlocked()"
                [canRegenerate]="!!currentAgent.regenerate"
                (regenerate)="ctx.host.onRegenerate(i)"
                (rate)="ctx.host.onRate(message, $event)"
                (contentCopied)="ctx.host.onCopy(message, $event)"
              />
            }
            <!-- Answered approvals render inside the row, after its controls. As
                 siblings of every row they made a long transcript far slower to
                 build, and most chats never answer one: a single boolean read
                 keeps the repeater out of every message until one does. -->
            <ng-container ngProjectAs="[chatAfterMessage]">
              @if (ctx.hasApprovalRecords()) {
                @for (record of ctx.approvalRecordsAfter(message.id); track record.id) {
                  <p class="chat-approval-record" [attr.data-verdict]="record.verdict">{{ ctx.recordText(record) }}</p>
                }
              }
            </ng-container>
          </chat-message>
        }
      }
    </ng-template>
    <ng-content />
  `,
})
export class ChatTranscriptComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly chat: InputSignal<ChatComponent['transcriptContext']> = input.required<ChatComponent['transcriptContext']>();
  readonly settings = input.required<{
    currentActivityTemplate: ReturnType<ChatComponent['activityTemplate']>;
    currentExcludedToolNames: ReturnType<ChatComponent['excludedToolNames']>;
    currentToolCallTemplates: ReturnType<ChatComponent['toolCallTemplates']>;
    currentToolResultTemplates: ReturnType<ChatComponent['toolResultTemplates']>;
    currentGroupRelatedTools: ReturnType<ChatComponent['groupRelatedTools']>;
    currentToolLabel: ReturnType<ChatComponent['toolLabel']>;
    currentToolOutcome: ReturnType<ChatComponent['toolOutcome']>;
    currentViews: ReturnType<ChatComponent['effectiveViews']>;
    currentStore: ReturnType<ChatComponent['resolvedStore']>;
    currentHandlers: ReturnType<ChatComponent['handlers']>;
  }>();
  private readonly template =
    viewChild.required<TemplateRef<RowContext>>('row');
  private readonly container = viewChild.required('row', {
    read: ViewContainerRef,
  });
  // The projected anchor lives in the enclosing composition's change-detection
  // tree but in the same DOM list. Dynamic child inputs in the response can
  // dirty their ancestors without scheduling the historical views.
  private readonly responseContainer = contentChild.required('responseRow', {
    read: ViewContainerRef,
  });
  private readonly rows = new Map<string, Row>();

  // A plain field lets targeted row checks see the latest neighbors without
  // subscribing the whole transcript template to the messages signal.
  protected currentMessages: readonly Message[] = [];
  private initialized = false;
  private readonly invalid = new Set<string>();
  private readonly revision = signal(0);

  invalidate(id: string): void {
    if (!this.rows.has(id) || this.invalid.has(id)) return;
    this.invalid.add(id);
    this.revision.update((value) => value + 1);
  }

  constructor() {
    effect(() => {
      this.revision();
      const messages = this.chat().host.agent().messages();
      const container = this.container();
      const template = this.template();
      const response = this.responseContainer();
      untracked(() => this.reconcile(messages, container, response, template));
    });
  }

  private reconcile(
    messages: readonly Message[],
    container: ViewContainerRef,
    response: ViewContainerRef,
    template: TemplateRef<RowContext>
  ): void {
    const structural =
      this.rows.size !== messages.length ||
      messages.some(
        (message, index) =>
          this.rows.get(message.id)?.view.context.index !== index
      );
    this.currentMessages = messages;
    if (structural) {
      const live = new Set(messages.map((message) => message.id));
      for (const [id, row] of this.rows) {
        if (live.has(id)) continue;
        row.container.remove(row.container.indexOf(row.view));
        this.rows.delete(id);
        this.invalid.delete(id);
      }
    }
    for (let index = 0; index < messages.length; index++) {
      const message = messages[index];
      const previousRole = messages[index - 1]?.role;
      const last =
        message.role === 'assistant' && index === messages.length - 1;
      const target = last ? response : container;
      const position = last ? 0 : index;
      const row = this.rows.get(message.id);
      if (!row) {
        const view = target.createEmbeddedView(
          template,
          { $implicit: message, index },
          position
        );
        this.rows.set(message.id, {
          view,
          container: target,
          previousRole,
          last,
          role: message.role,
          content: message.content,
        });
        // Angular checks newly inserted views during the initial component render.
        if (this.initialized) view.detectChanges();
        continue;
      }
      const context = row.view.context;
      const moved = context.index !== index;
      const changed =
        this.invalid.delete(message.id) ||
        row.role !== message.role ||
        moved ||
        row.last !== last ||
        row.previousRole !== previousRole ||
        context.$implicit !== message ||
        row.content !== message.content;
      if (row.container !== target) {
        row.container.detach(row.container.indexOf(row.view));
        target.insert(row.view, position);
        row.container = target;
      } else if (structural && target.get(position) !== row.view) {
        target.move(row.view, position);
      }
      if (!changed) continue;
      context.$implicit = message;
      context.index = index;
      Object.assign(row, {
        previousRole,
        last,
        role: message.role,
        content: message.content,
      });
      row.view.detectChanges();
    }
    this.initialized = true;
  }
}
