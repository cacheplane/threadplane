import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  effect,
  ElementRef,
  EmbeddedViewRef,
  inject,
  input,
  type InputSignal,
  signal,
  TemplateRef,
  untracked,
  ViewContainerRef,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { MEASURED_HISTORY } from './measured-history';
import { ɵagentMessageRows } from '@threadplane/angular';
import { ɵcontinuesReasoning, ɵsameMessageHistory, type ɵMessageReader } from '@threadplane/core';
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
import { MESSAGE_CONTROLS_DISABLED } from '../../primitives/message-control-state';
import { ChatMessageVersionsComponent } from '../../primitives/chat-message-versions/chat-message-versions.component';
import { ChatApprovalRecordComponent } from '../chat-approval-card/chat-approval-record.component';

interface RowContext {
  $implicit: Message;
  index: number;
}
interface Row {
  view: EmbeddedViewRef<RowContext>;
  container: ViewContainerRef;
  previousRole: Message['role'] | undefined;
  content: Message['content'];
  role: Message['role'];
}

// This internal list declares its own embedded views. Projecting every row
// from ChatComponent would mark every outlet for refresh on each publication.
@Component({
  selector: 'chat-message-list[chatTranscript]',
  viewProviders: [{
    provide: MESSAGE_CONTROLS_DISABLED,
    useFactory: () => inject(ChatTranscriptComponent).chat().actionsDisabled,
  }],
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
    ChatApprovalRecordComponent,
  ],
  styles: [CHAT_HOST_TOKENS, CHAT_MESSAGE_LIST_STYLES, `
    .chat-a2ui-source { white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--tplane-chat-font-mono, monospace); font-size: 13px; }
    .chat-a2ui-message { display: contents; }
    .chat-plan-steps { margin: 0 0 20px; }
    .chat-plan-steps__step { margin: 12px 0 0; font-weight: 500; color: var(--tplane-chat-text-muted); }
    chat-approval-record {
      /* The assistant body's own inset, so the record lines up with the reply text. */
      padding-inline-start: 4px;
    }
  `],
  template: `
    <ng-template #row let-message let-i="index">
      @let ctx = chat();
      @let currentAgent = ctx.host.agent();
      @let config = settings();
      @switch (message.role) {
        @case ('user') {
          @if (ctx.editingMessageId() === message.id) {
            <!-- One editor at a time, in place of the message. -->
            <chat-message-editor
              [content]="ctx.editDraft() ?? ctx.host.messageContent(message)"
              [notice]="ctx.editDropsLaterTurns(currentAgent, currentMessages, message.id) ? 'Later messages will be removed' : undefined"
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
                (select)="ctx.host.onSelectVersion(message.id, $event)"
              />}@if (editable) {<chat-message-actions
                chatMessageControls
                variant="user"
                [canEdit]="true"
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
            [attr.data-message-id]="message.id"
            [message]="message"
            [prevRole]="ctx.previousRole(currentMessages, i)"
            [streaming]="message.delivery.phase === 'streaming'"
            [current]="i === currentMessages.length - 1"
          >
            <ng-container ngProjectAs="[chatBeforeMarkdown]">
            <!-- A projected chatActivityTemplate owns the reasoning +
                 tool-call region for this message. It renders at
                 message level (never inside a clipped trace body). -->
            @if (config.activityTemplate; as activity) {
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
                  [answered]="run.answered"
                  [durationMs]="run.durationMs"
                  [steps]="run.steps"
                />
              }
              <!-- Per-tool templates projected into <chat> are collected
                   here and handed down as an input: a content query on
                   <chat-tool-calls> cannot see templates re-projected
                   through <chat>'s own ng-content. -->
              <chat-tool-calls
                [agent]="currentAgent"
                [message]="message"
                [excludeToolNames]="config.excludedToolNames"
                [toolCallTemplates]="config.toolCallTemplates"
                [toolResultTemplates]="config.toolResultTemplates"
                [groupRelated]="config.groupRelatedTools"
                [toolLabel]="config.toolLabel"
                [toolOutcome]="config.toolOutcome"
                (toolRetry)="ctx.host.toolRetry.emit($event)"
              />
            }
            <chat-tool-views
              [agent]="currentAgent"
              [message]="message"
              [views]="config.views"
              [store]="config.store"
              [handlers]="config.handlers"
              (toolResult)="ctx.onClientToolEvent($event.event, $event.toolCallId)"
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
                [catalog]="ctx.host.renderCatalog()"
                [store]="ctx.host.store()"
                [handlers]="config.handlers"
                [loading]="ctx.running()"
                (events)="ctx.host.onSpecEvent($event, i)"
              />
            }
            @if (presentation.type === 'a2ui' && !ctx.host.a2ui()) {
              <!-- No [a2ui] renderer: the A2UI content as text. -->
              <div class="chat-a2ui-source">{{ presentation.content }}</div>
            }
            @if (presentation.type === 'a2ui' && ctx.host.a2ui(); as renderer) {
              <div class="chat-a2ui-message" [attr.inert]="ctx.a2uiDisabled() ? '' : null"
                   [attr.aria-busy]="ctx.a2uiDisabled() ? 'true' : null">
                <ng-container
                  *ngComponentOutlet="renderer.component; inputs: {
                    source: presentation.a2uiSource,
                    streaming: message.delivery.phase === 'streaming',
                    options: renderer.options,
                    handlers: config.handlers,
                    messageIndex: i,
                    submitAction: ctx.submitA2uiAction,
                    emitEvent: ctx.emitA2uiEvent,
                  }"
                />
              </div>
            }
            </ng-container>
            <!-- Only show message actions when there is copyable assistant
                 text. Content-less messages (a bare tool call or a subagent
                 delegation card) have nothing to copy/regenerate/rate, so the
                 actions panel is pure whitespace there — suppress it to keep
                 the stream compact. An answer that is only interactive blocks
                 has content but no prose: it keeps the row without Copy. -->
            @if (content.trim()) {
              <chat-message-actions
                chatMessageControls
                [content]="presentation.copyText"
                [canCopy]="!!presentation.copyText.trim()"
                [canRegenerate]="!!currentAgent.regenerate"
                (regenerate)="ctx.host.onRegenerate(i)"
                (rate)="ctx.host.onRate(message, $event)"
                (ratingChange)="ctx.host.onRatingChange(message, $event)"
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
                  <chat-approval-record [verdict]="record.verdict" [label]="record.label" />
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
    activityTemplate: ReturnType<ChatComponent['activityTemplate']>;
    excludedToolNames: ReturnType<ChatComponent['excludedToolNames']>;
    toolCallTemplates: ReturnType<ChatComponent['toolCallTemplates']>;
    toolResultTemplates: ReturnType<ChatComponent['toolResultTemplates']>;
    groupRelatedTools: ReturnType<ChatComponent['groupRelatedTools']>;
    toolLabel: ReturnType<ChatComponent['toolLabel']>;
    toolOutcome: ReturnType<ChatComponent['toolOutcome']>;
    views: ReturnType<ChatComponent['effectiveViews']>;
    store: ReturnType<ChatComponent['resolvedStore']>;
    handlers: ReturnType<ChatComponent['handlers']>;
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
  readonly #rows = new Map<string, Row>();

  // A plain field lets targeted row checks see the latest neighbors without
  // subscribing the whole transcript template to the messages signal.
  protected currentMessages: ɵMessageReader = [];
  #initialized = false;
  readonly #invalid = new Set<string>();
  readonly #revision = signal(0);
  readonly history = inject(MEASURED_HISTORY, { optional: true })?.(this.chat);
  // A windowed transcript already watches the list through its history observer.
  readonly #list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly resizeTarget = this.history ? undefined : this.#list;

  rowFor(id: string): HTMLElement | undefined {
    if (this.history) return this.history.rowFor(id);
    // Angular's switch also contributes comment anchors. An inline editor
    // replaces its message, and a grouped tool result has no element.
    return this.#rows.get(id)?.view.rootNodes.find(node => node.nodeType === 1);
  }

  invalidate(id: string): void {
    if ((!this.history && !this.#rows.has(id)) || this.#invalid.has(id)) return;
    this.#invalid.add(id);
    this.#revision.update((value) => value + 1);
  }

  constructor() {
    effect(() => {
      this.#revision();
      const agent = this.chat().host.agent();
      const container = this.container();
      const template = this.template();
      const response = this.responseContainer();
      const history = this.history;
      if (history) {
        history.trackSession();
        const messages = ɵagentMessageRows(agent);
        this.currentMessages = messages;
        untracked(() => history.render(messages, container, response, template, this.#invalid));
      } else {
        const messages = agent.messages();
        untracked(() => this.#reconcile(messages, container, response, template));
      }
    });
  }

  #reconcile(
    messages: readonly Message[],
    container: ViewContainerRef,
    response: ViewContainerRef,
    template: TemplateRef<RowContext>
  ): void {
    const rows = this.#rows;
    const invalid = this.#invalid;
    const currentMessages = this.currentMessages;
    this.currentMessages = messages;
    // A classifier may invalidate an older view independently of the stream.
    const tailOnly = ɵsameMessageHistory(currentMessages, messages) &&
      (!invalid.size || (invalid.size === 1 && invalid.has(messages[messages.length - 1].id)));
    const structural = !tailOnly && (
      rows.size !== messages.length ||
      messages.some(
        (message, index) =>
          rows.get(message.id)?.view.context.index !== index
      ));
    if (structural) {
      const live = new Set(messages.map((message) => message.id));
      for (const [id, row] of rows) {
        if (live.has(id)) continue;
        rows.delete(id);
        invalid.delete(id);
        // A reply that so far only reasoned keeps its row, and what the reader
        // did to it, when its answer arrives under another ID.
        const { $implicit, index } = row.view.context;
        const next = messages[index];
        if (ɵcontinuesReasoning($implicit, next) && !rows.has(next.id)) rows.set(next.id, row);
        else row.container.remove(row.container.indexOf(row.view));
      }
    }
    // The response container holds the last answer. Moving a row between the
    // containers takes it out of the page, which ends a drag and drops focus.
    // So while the transcript is in use, the rows there stay, and later ones
    // join them.
    let split = messages.length - Number(messages.at(-1)?.role === 'assistant');
    if (this.chat().inUse(this.#list)) {
      const held = messages.findIndex((message) => rows.get(message.id)?.container === response);
      if (held >= 0) split = held;
    }
    for (let index = tailOnly ? messages.length - 1 : 0; index < messages.length; index++) {
      const message = messages[index];
      const { id, role, content } = message;
      const previousRole = messages[index - 1]?.role;
      const target = index < split ? container : response;
      const position = index < split ? index : index - split;
      const row = rows.get(id);
      if (!row) {
        const view = target.createEmbeddedView(
          template,
          { $implicit: message, index },
          position
        );
        rows.set(id, { view, container: target, previousRole, role, content });
        // Angular checks newly inserted views during the initial component render.
        if (this.#initialized) view.detectChanges();
        continue;
      }
      const { view, container: owner } = row;
      const context = view.context;
      const changed =
        invalid.delete(id) ||
        row.role !== role ||
        context.index !== index ||
        owner !== target ||
        row.previousRole !== previousRole ||
        context.$implicit !== message ||
        row.content !== content;
      if (owner !== target) {
        owner.detach(owner.indexOf(view));
        target.insert(view, position);
        row.container = target;
      } else if (structural && target.get(position) !== view) {
        target.move(view, position);
      }
      if (!changed) continue;
      context.$implicit = message;
      context.index = index;
      Object.assign(row, { previousRole, role, content });
      view.detectChanges();
    }
    this.#initialized = true;
  }
}
