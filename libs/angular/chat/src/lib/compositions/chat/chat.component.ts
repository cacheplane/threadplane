// libs/angular/chat/src/lib/compositions/chat/chat.component.ts
import {
  Component, ChangeDetectionStrategy, input, model, output, computed, contentChild, contentChildren, effect, signal, linkedSignal, untracked, viewChild,
  ElementRef, DestroyRef, inject, Injector, runInInjectionContext, DOCUMENT, ChangeDetectorRef, afterNextRender, type EffectRef, type Signal,
} from '@angular/core';
import { onAgentStateUpdate, ɵsameMessageHistory } from '@threadplane/core';
import { DEVELOPMENT_COLLECTION_POLICY, isDevelopmentRuntimeEnabled } from '@threadplane/telemetry/browser/development';
import { NgTemplateOutlet } from '@angular/common';
import { renderableSpec } from '@threadplane/content/messages';
import type { ɵIntelligentUiRow, ɵOwnedIntelligentUi } from '@threadplane/angular/chat/intelligent-ui';
import {
  hostsIntelligentUi, intelligentUiRuntime, loadIntelligentUi, pendingIntelligentUi,
} from '../../markdown/intelligent-ui-runtime';
import {
  isAgentInputBlocked, isAgentRunning,
  type Agent, type AgentPlanStep, type AgentSubagent, type Message, type MessageDelivery,
} from '../../agent';
import type { ViewRegistry, RenderConfig, RenderEvent } from '@threadplane/angular/render';
import type { StateStore } from '@json-render/core';
import { toRenderRegistry, signalStateStore, withViews } from '@threadplane/angular/render/registry';
import type { ClientToolRegistry } from '../../client-tools/tool-def';
import type {
  ClientToolContinuationLimitEvent,
  ClientToolContinuationPolicy,
} from '../../client-tools/tool-def';
import type { ClientToolExecutionGuard } from '../../client-tools/client-tool-execution-guard';
import { createClientToolsCoordinator } from '../../client-tools/client-tools-coordinator';
import { ChatWindowComponent } from '../../primitives/chat-window/chat-window.component';
import { getMessageType } from '../../primitives/chat-message-list/chat-message-list.component';
import { ChatTranscriptComponent } from './chat-transcript.component';
import { type ChatMessageRole } from '../../primitives/chat-message/chat-message.component';
import { type OwnedMarkdownContext } from '../../primitives/chat-message/owned-markdown-context';
import { ChatInputComponent } from '../../primitives/chat-input/chat-input.component';
import { ChatTypingIndicatorComponent } from '../../primitives/chat-typing-indicator/chat-typing-indicator.component';
import { ChatErrorComponent } from '../../primitives/chat-error/chat-error.component';
import { ChatThreadListComponent, type Thread } from '@threadplane/angular/chat/threads';
import {
  markdownDocument,
  type StreamingMarkdownDocument,
} from '../../streaming/streaming-markdown.component';
import type { ToolActivityInfo, ToolActivityOutcome } from '../../primitives/chat-tool-activity/chat-tool-activity.component';
import { ChatToolResultTemplateDirective } from '../../primitives/chat-tool-calls/chat-tool-result-template.directive';
import { ChatToolCallTemplateDirective } from '../../primitives/chat-tool-calls/chat-tool-call-template.directive';
import { resolveMessageToolCalls } from '../../primitives/chat-tool-calls/resolve-message-tool-calls';
import { offersToolRetry, repeatsToolFailure } from '../../primitives/chat-tool-calls/tool-retry-offer';
import { ChatWelcomeComponent } from '../../primitives/chat-welcome/chat-welcome.component';
import { ChatSelectComponent, type ChatSelectOption } from '@threadplane/angular/chat/select';
import { ChatScrollBubbleComponent } from '../../primitives/chat-scroll-bubble/chat-scroll-bubble.component';
import {
  createContentClassifier, createPlainContentClassifier, type ContentClassifier,
} from '../../streaming/content-classifier';
import { a2uiActionLabel } from '../../utils/a2ui-action-label';
import type { ChatA2uiRenderer } from './chat-a2ui';
import type { ChatIntelligentUiInputs, ChatIntelligentUiRenderer } from './chat-intelligent-ui';
import { messageContent } from '../shared/message-utils';
import { formatDuration } from '../../utils/format-duration';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import type { ChatRenderEvent } from './chat-render-event';
import { ChatActivityTemplateDirective, type ChatActivityTemplateContext } from './chat-activity-template.directive';
import { ChatRunActivityTemplateDirective, type ChatRunActivityTemplateContext } from './chat-run-activity-template.directive';
import { ChatInterruptTemplateDirective, type ChatInterruptTemplateContext } from './chat-interrupt-template.directive';
import { CHAT_LIFECYCLE, type ChatLifecycle } from '../../lifecycle';
import { CHAT_APPROVAL_RECORDS, ChatApprovalRecords, type ChatApprovalRecord } from '../chat-approval-card/approval-records';
import { ChatApprovalRecordComponent } from '../chat-approval-card/chat-approval-record.component';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Application code loaded for json-render messages, independently of tool views. */
export interface ChatRenderCatalog {
  views: ViewRegistry;
  functions?: RenderConfig['functions'];
  directives?: RenderConfig['directives'];
}

interface OwnedMarkdownPresentation {
  content: string;
  type: ReturnType<ContentClassifier['type']>;
  spec: ReturnType<ContentClassifier['spec']>;
  a2uiSource: ReturnType<ContentClassifier['a2uiSource']>;
  /** What Copy copies: the content, or the prose of an answer with interactive blocks. */
  copyText: string;
}

// The marks that open a fenced code block. A message without them has no
// interactive block, and none arriving.
const FENCE = /```|~~~/;

interface OwnedMarkdownRowContext extends OwnedMarkdownContext {
  presentation: OwnedMarkdownPresentation;
}

/**
 * Internal helper: WritableSignals backing the readonly ChatLifecycle surface
 * exposed via CHAT_LIFECYCLE. ChatComponent populates these as the user
 * interacts; consumers (e.g. cockpit-telemetry) only see the readonly view.
 */
interface ChatLifecycleInternal extends ChatLifecycle {
  _internal: {
    componentReady: ReturnType<typeof signal<boolean>>;
    firstMessageSent: ReturnType<typeof signal<boolean>>;
    messageCount: ReturnType<typeof signal<number>>;
    inputSubmittedAt: ReturnType<typeof signal<number | null>>;
  };
}

function createChatLifecycle(): ChatLifecycleInternal {
  const componentReady = signal(false);
  const firstMessageSent = signal(false);
  const messageCount = signal(0);
  const inputSubmittedAt = signal<number | null>(null);
  return {
    componentReady: componentReady.asReadonly(),
    firstMessageSent: firstMessageSent.asReadonly(),
    messageCount: messageCount.asReadonly(),
    inputSubmittedAt: inputSubmittedAt.asReadonly(),
    _internal: { componentReady, firstMessageSent, messageCount, inputSubmittedAt },
  };
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/**
 * Returns true when the scroll position is within `tolerance` px of the bottom.
 * Pure helper extracted for unit testing.
 */
/**
 * Calls `moved` when focus left the element for somewhere else (another
 * control, or plain page content), not when the element was removed while
 * focused. Browsers may dispatch focusout during removal, while the target is
 * still connected, so the removal check waits one task.
 */
function onFocusMovedAway(event: FocusEvent, moved: () => void): void {
  if (event.relatedTarget) { moved(); return; }
  const target = event.target as Node | null;
  setTimeout(() => { if (target?.isConnected) moved(); }, 0);
}

function userMessages(messages: readonly Message[]): Message[] {
  return messages.filter(message => message.role === 'user');
}

function matchesFocusVisible(target: EventTarget | null): boolean {
  try { return target instanceof Element && target.matches(':focus-visible'); } catch { return false; }
}

export function isPinned(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  tolerance = 150,
): boolean {
  return scrollHeight - scrollTop - clientHeight < tolerance;
}

/**
 * Composes an agent conversation with message input, streaming content, tool views, and customizable activity templates.
 * Project `[chatInputFooter]` for composer help in both presentations, and
 * `[chatFooterStatus]` for application-owned status below the transcript composer.
 */
@Component({
  selector: 'chat',
  standalone: true,
  imports: [
    NgTemplateOutlet, ChatWindowComponent, ChatTranscriptComponent, ChatApprovalRecordComponent,
    ChatInputComponent, ChatTypingIndicatorComponent, ChatErrorComponent,
    ChatThreadListComponent, ChatWelcomeComponent, ChatSelectComponent, ChatScrollBubbleComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: CHAT_LIFECYCLE, useFactory: createChatLifecycle },
    { provide: CHAT_APPROVAL_RECORDS, useFactory: () => new ChatApprovalRecords() },
    {
      provide: DEVELOPMENT_COLLECTION_POLICY,
      useFactory: () => {
        const host = inject(ChatComponent);
        const parent = inject(DEVELOPMENT_COLLECTION_POLICY, { optional: true, skipSelf: true });
        return () => (parent?.() ?? true) && isDevelopmentRuntimeEnabled(host.agent());
      },
    },
  ],
  styles: [CHAT_HOST_TOKENS, `
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      height: 100%;
      min-height: 0;
      max-height: 100%;
      overflow: hidden;
      background: var(--tplane-chat-bg);
    }
    :host > chat-welcome {
      display: flex;
      flex: 1 1 auto;
      width: 100%;
    }
    .chat-shell { display: flex; flex: 1; min-height: 0; overflow: hidden; }
    .chat-shell__sidebar {
      width: 240px;
      flex-shrink: 0;
      border-right: 1px solid var(--tplane-chat-separator);
      background: var(--tplane-chat-surface-alt);
      overflow-y: auto;
      display: none;
    }
    @media (min-width: 768px) { .chat-shell__sidebar { display: block; } }
    .chat-shell__main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
    /* The scroll pane already provides top padding. A popup still needs
       clearance for its close button when there is no header. */
    chat-window { --chat-window-header-gap: 0px; }
    :host-context(chat-popup) chat-window { --chat-window-header-gap: var(--tplane-chat-input-gap); }
    .chat-scroll { flex: 1; min-height: 0; overflow-y: auto; padding-top: var(--tplane-chat-edge-pad); }
    .chat-scroll::-webkit-scrollbar { width: 6px; }
    .chat-scroll::-webkit-scrollbar-thumb { background: var(--tplane-chat-separator); border-radius: var(--tplane-chat-radius-launcher); }
    [chatFooter] {
      padding-bottom: var(--tplane-chat-edge-pad);
    }
    .chat-footer-wrap { position: relative; }
    chat-error:not(:empty) { margin-bottom: var(--tplane-chat-space-2); }
    .chat-scroll:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: -2px; }
    .chat-stopped-notice {
      display: flex;
      align-items: center;
      gap: var(--tplane-chat-space-2);
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height-tight);
    }
    .chat-stopped-notice svg { width: 12px; height: 12px; flex: none; }
    /* Keep notices and approvals aligned with the transcript column. */
    .chat-interrupt-region, .chat-stopped-notice, .chat-approval-record--floor {
      box-sizing: border-box;
      width: 100%;
      max-width: var(--tplane-chat-max-width);
      margin: 0 auto;
      padding: 0 var(--tplane-chat-space-6);
    }
    .chat-approval-record--floor {
      /* Match the extra inset of the assistant reply text. */
      padding-inline-start: calc(var(--tplane-chat-space-6) + 4px);
    }
    .chat-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `],
  template: `
    @let currentAgent = agent();
    @let currentMessages = reconcileOwnedMarkdownBodies(currentAgent, currentAgent.messages());
    <ng-template #welcomeSuggestions>
      <ng-content select="[chatWelcomeSuggestions]" />
    </ng-template>
    <ng-template #inputFooter>
      <ng-content select="[chatInputFooter]" />
    </ng-template>
    @if (showWelcome()) {
      <chat-welcome (focusin)="welcomeHadFocus = isKeyboardFocus($event)" (focusout)="onWelcomeFocusOut($event)">
        <chat-input #composer chatWelcomeInput [agent]="agent()" [submitOnEnter]="true" [placeholder]="placeholder()">
          @if (showModelPicker() && modelOptions().length > 0) {
            <ng-container ngProjectAs="[chatInputModelSelect]">
              @defer (on immediate) {
                <chat-select
                  chatInputModelSelect
                  [options]="modelOptions()"
                  [(value)]="selectedModel"
                  [placeholder]="modelPickerPlaceholder()"
                />
              }
            </ng-container>
          }
          <!-- Project the outlet itself so empty slots retain their hydration anchor. -->
          <ng-container ngProjectAs="[chatInputFooter]" [ngTemplateOutlet]="inputFooter" />
        </chat-input>
        <ng-container ngProjectAs="[chatWelcomeSuggestions]" [ngTemplateOutlet]="welcomeSuggestions" />
      </chat-welcome>
    } @else {
    <div class="chat-shell">
      @if (threads().length > 0) {
        <aside class="chat-shell__sidebar">
          <!-- The thread list loads on demand, with @threadplane/angular/chat/threads. -->
          @defer (on immediate) {
            <chat-thread-list
              [threads]="threads()"
              [activeThreadId]="activeThreadId()"
              (threadSelected)="threadSelected.emit($event)"
            />
          }
        </aside>
      }
      <div class="chat-shell__main">
        <chat-window>
          <ng-content select="[chatHeader]" chatHeader />
          <!-- A named region the keyboard can focus and scroll: a long reply
               with no links holds no other tab stop to scroll it into view. -->
          <div chatBody class="chat-scroll" #scrollContainer (scroll)="onScroll($event)"
               role="region" [attr.aria-label]="conversationLabel()" tabindex="0">
            @let currentActivityTemplate = activityTemplate();
            @if (currentMessages.length === 0) {
              <ng-container [ngTemplateOutlet]="welcomeSuggestions" />
            }
            <chat-message-list chatTranscript [chat]="transcriptContext" [settings]="{
              activityTemplate: currentActivityTemplate,
              excludedToolNames: currentActivityTemplate ? [] : excludedToolNames(),
              toolCallTemplates: currentActivityTemplate ? [] : toolCallTemplates(),
              toolResultTemplates: currentActivityTemplate ? [] : toolResultTemplates(),
              groupRelatedTools: groupRelatedTools(),
              toolLabel: toolLabel(),
              toolOutcome: toolOutcome(),
              views: effectiveViews(),
              store: resolvedStore(),
              handlers: handlers(),
            }">
              <ng-template #responseRow />
            </chat-message-list>

            <!-- A projected chatRunActivityTemplate renders the run while
                 it has no assistant message yet, in place of the typing
                 indicator. The first assistant message hands the run over
                 to the per-message activity slot. -->
            @if (runActivityContext(); as runContext) {
              <div #runActivityRegion class="chat-run-activity" role="status" aria-atomic="false">
                <ng-container
                  [ngTemplateOutlet]="runActivityTemplate()!.templateRef"
                  [ngTemplateOutletContext]="runContext"
                />
              </div>
            } @else if (pinned() && !currentAssistantStreaming()) {
              <!-- Suppress the floor typing-indicator while the current
                   assistant bubble is streaming: its own caret is already
                   the loading affordance. Showing both reads as visual
                   noise rather than richer feedback. See
                   currentAssistantStreaming() on the component class. -->
              <chat-typing-indicator [agent]="agent()" />
            }

            <!-- Answered approvals with no assistant message to follow. -->
            @for (record of approvalRecordsAfter(undefined); track record.id) {
              <chat-approval-record class="chat-approval-record--floor" [verdict]="record.verdict" [label]="record.label" />
            }

            <!-- A projected chatInterruptTemplate renders the pending
                 interrupt at the end of the transcript. No default UI. -->
            @if (interruptContext(); as pending) {
              <div #interruptRegion class="chat-interrupt-region" role="status" aria-atomic="false">
                <ng-container
                  [ngTemplateOutlet]="interruptTemplate()!.templateRef"
                  [ngTemplateOutletContext]="pending"
                />
              </div>
            }

            <!-- Where the stopped reply would have been: the stream can end
                 with no assistant message kept, which otherwise reads as a
                 prompt nobody answered. -->
            @if (showStoppedNotice()) {
              <p class="chat-stopped-notice">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
                Response stopped
              </p>
            }
          </div>
          <div chatFooter class="chat-footer-wrap">
            @if (!pinned()) {
              <chat-scroll-bubble
                [mode]="running() ? 'streaming' : 'idle'"
                (clicked)="onScrollBubbleClick()"
              />
            }
            @if (!errorRepeatsToolFailure()) {
              <chat-error [agent]="agent()" [retryHidden]="toolRetryOffered()" (focusin)="errorHadFocus = isKeyboardFocus($event)" (focusout)="onErrorFocusOut($event)" />
            }
            <chat-input #composer [agent]="agent()" [submitOnEnter]="true" [placeholder]="composerPlaceholder()" (submitted)="onUserSubmitted()" (stopped)="onUserStopped()">
              @if (showModelPicker() && modelOptions().length > 0) {
                <ng-container ngProjectAs="[chatInputModelSelect]">
                  @defer (on immediate) {
                    <chat-select
                      chatInputModelSelect
                      [options]="modelOptions()"
                      [(value)]="selectedModel"
                      [placeholder]="modelPickerPlaceholder()"
                    />
                  }
                </ng-container>
              } @else {
                <ng-container ngProjectAs="[chatInputModelSelect]">
                  <ng-content select="[chatInputModelSelect]" />
                </ng-container>
              }
              <ng-container ngProjectAs="[chatInputFooter]" [ngTemplateOutlet]="inputFooter" />
            </chat-input>
            <ng-content select="[chatFooterStatus]" />
          </div>
        </chat-window>
        <!-- Run endings for assistive technology. Streaming text is not
             announced token by token; the reply is read from the region. -->
        <div class="chat-sr-only" role="status">{{ runAnnouncement() }}</div>
      </div>
    </div>
    }
  `,
})
export class ChatComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();
  readonly views = input<ViewRegistry | undefined>(undefined);
  /**
   * Load application views, functions and directives on the first json-render
   * message. Use a stable callback such as `() => import('./dashboard')`.
   * Keep tool views in [views] so their names are known before a spec arrives.
   */
  readonly loadRender = input<(() => Promise<ChatRenderCatalog>) | undefined>(undefined);
  /**
   * Renders A2UI content: a message that starts with `---a2ui_JSON---`. Pass
   * `a2uiRenderer()` from `@threadplane/angular/chat/a2ui`. Without it, that content
   * shows as text, and the chat UI bundles none of the A2UI code.
   */
  readonly a2ui = input<ChatA2uiRenderer | undefined>(undefined);
  /**
   * Renders interactive blocks inside a Markdown answer: root-level fenced
   * code blocks in the `threadplane-ui-v1` language, in assistant messages the
   * renderer's `accepts` authorizes. Without it, or for any other message, the
   * fence shows as a code block. For an answer with blocks, Copy copies the
   * prose and leaves out the blocks' source.
   *
   * @experimental
   */
  readonly intelligentUi = input<ChatIntelligentUiRenderer | undefined>(undefined);
  /**
   * Replaces the English strings shown for an interactive block that did not
   * finish or could not be rendered, and the name of its retry control.
   *
   * @experimental
   */
  readonly intelligentUiLabels = input<Partial<ChatIntelligentUiInputs['labels']> | undefined>(undefined);
  /**
   * Client-declared tools (`view`/`ask`/`function`) the model may call. When
   * provided, a coordinator ships their catalog to the agent, runs `function`
   * tools in the browser, and renders/resolves `view`/`ask` tools through the
   * same tool-views pipeline as `views`. Additive — leave undefined for the
   * classic server-tools-only experience.
   */
  readonly clientTools = input<ClientToolRegistry | undefined>(undefined);
  readonly store = input<StateStore | undefined>(undefined);
  readonly handlers = input<Record<string, (params: Record<string, unknown>) => unknown | Promise<unknown>>>({});
  readonly threads = input<Thread[]>([]);
  readonly activeThreadId = input<string>('');
  readonly welcomeDisabled = input<boolean>(false);
  /** Accessible name of the transcript region when a page contains multiple chats. */
  readonly conversationLabel = input('Conversation');
  /** Placeholder shared by welcome and transcript composers. */
  readonly placeholder = input('Type a message...');

  /**
   * High-level model-picker API. When `modelOptions` is non-empty, the chat
   * composition renders a `<chat-select>` inside the input pill (in BOTH
   * welcome and conversation modes), wired to the two-way `selectedModel`
   * model. Consumers who want full control should leave `modelOptions`
   * empty and project a `<chat-select chatInputModelSelect>` themselves.
   */
  readonly modelOptions = input<readonly ChatSelectOption[]>([]);
  /**
   * When `false`, hide the auto-rendered model picker even when
   * `modelOptions` is non-empty. Useful in cramped surfaces (popup,
   * sidebar) where the picker crowds the input. Defaults to `true`.
   * Has no effect when consumers project their own
   * `<chat-select chatInputModelSelect>` via content projection.
   */
  readonly showModelPicker = input<boolean>(true);
  readonly selectedModel = model<string>('');
  readonly modelPickerPlaceholder = input<string>('Choose a model');

  /**
   * Tool names whose calls produce a rendered GenUI surface rather than
   * visible text. Used to (a) filter <chat-tool-calls> so internal
   * dispatchers don't render args JSON as cards, and (b) detect
   * "this is a GenUI turn" for the building-UI skeleton.
   * Default covers the canonical A2UI + json-render schema tools.
   */
  readonly genuiToolNames = input<readonly string[]>([
    'generate_a2ui_schema',
    'generate_json_render_spec',
    'render_spec',
  ]);
  readonly clientToolExecutionGuard = input<ClientToolExecutionGuard | undefined>(undefined);
  readonly clientToolContinuationPolicy = input<ClientToolContinuationPolicy | undefined>(undefined);

  readonly showWelcome = computed(() => {
    if (this.welcomeDisabled()) return false;
    if (this.agent().isThreadLoading()) return false;
    return this.agent().messages().length === 0;
  });
  /** True while the agent is running a request. */
  protected readonly running = computed(() => isAgentRunning(this.agent()));
  /** True while the agent refuses ordinary submissions. */
  protected readonly inputBlocked = computed(() => isAgentInputBlocked(this.agent()));
  readonly threadSelected = output<string>();
  readonly renderEvent = output<ChatRenderEvent>();
  readonly clientToolContinuationLimit = output<ClientToolContinuationLimitEvent>();
  /** Emitted when the user clicks the regenerate button on an assistant message. */
  readonly regenerate = output<void>();
  /** Emitted when the user rates an assistant message. */
  readonly rate = output<{ messageIndex: number; rating: 'up' | 'down' }>();
  /** Resulting selection for an assistant message. Selecting the same rating again clears it. */
  readonly ratingChange = output<{ messageIndex: number; rating: 'up' | 'down' | null }>();
  /** Emitted when the user copies an assistant message. */
  readonly messageCopy = output<{ messageIndex: number; content: string }>();
  /**
   * Emitted for an edited user message when the edited run finishes, whatever
   * its outcome; not for an edit the session refused.
   */
  readonly edit = output<{ messageId: string; content: string }>();
  /**
   * Emitted with `agent.branch()` each time it changes, as after the user
   * switches to another version of a turn. Not emitted for the initial value.
   */
  readonly branchChange = output<string | undefined>();
  /** The user message whose inline editor is open; one at a time. */
  protected readonly editingMessageId = signal<string | null>(null);
  /** Text the open editor starts with in place of the message: the draft of a refused edit. */
  protected readonly editDraft = signal<string | null>(null);
  /**
   * An edit sent and not yet settled. Its row shows the edited text until the
   * session replaces the transcript, and focus follows the user message at
   * `position` when the session puts a new message there.
   */
  protected readonly pendingEdit = signal<{ messageId: string; content: string; position: number } | null>(null);
  /** The id of the user message at the pending edit's position when focus last went there. */
  private pendingEditRowId: string | undefined;
  // Like measured history, retain the conversation when its first server ID
  // arrives. A replacement session can reuse both thread and message IDs.
  private readonly conversation = linkedSignal<{ agent: Agent; epoch: number; thread: string | null }, number>({
    source: () => {
      const agent = this.agent();
      return { agent, epoch: agent.sessionEpoch(), thread: agent.threadId() };
    },
    computation: (next, previous) => {
      if (!previous) return 0;
      const old = previous.source;
      return old.agent !== next.agent || old.epoch !== next.epoch || (old.thread !== null && old.thread !== next.thread)
        ? previous.value + 1 : previous.value;
    },
  });
  private readonly internalStore = computed(() => {
    this.conversation();
    return signalStateStore({});
  });
  readonly resolvedStore = computed(() => {
    const explicit = this.store();
    if (explicit) return explicit;
    // A render store is needed whenever there's any view registry to render
    // through — user-supplied `views()` OR client-tool view/ask components.
    if (this.effectiveViews()) return this.internalStore();
    return undefined;
  });

  /**
   * Lazily-built client-tools coordinator, scoped to one agent and registry.
   * Undefined when no client tools are declared. The
   * coordinator owns the catalog/executor wiring and the view/ask render
   * registry; the composition merges and connects it below.
   */
  private readonly coordinator = computed(() => {
    const reg = this.clientTools();
    if (!reg) return undefined;
    // A replacement agent may reuse call IDs and user-turn IDs.
    this.agent();
    const policy = this.clientToolContinuationPolicy();
    return createClientToolsCoordinator(reg, {
      executionGuard: this.clientToolExecutionGuard(),
      continuationPolicy: {
        ...policy,
        onLimit: (event) => {
          policy?.onLimit?.(event);
          this.clientToolContinuationLimit.emit(event);
        },
      },
    });
  });

  /**
   * The view registry actually used for rendering tool-views and for
   * excluding view-backed tool names from default tool-call cards. Merges
   * the coordinator's `view`/`ask` components (keyed by tool name) into the
   * user-supplied `views()` so client-declared component tools render through
   * the same pipeline. Falls back to `views()` when no client tools exist.
   */
  protected readonly effectiveViews = computed(() => {
    const base = this.views();
    const coord = this.coordinator();
    if (!coord) return base;
    return base ? withViews(base, coord.viewRegistry) : coord.viewRegistry;
  });

  // Only the spec branch of the transcript reads this computed. Share one
  // request across messages, including while the first spec is streaming.
  private readonly loadedCatalog = computed(() => {
    const load = this.loadRender();
    if (!load) return undefined;
    // Each loader owns its result. A slow previous request cannot overwrite
    // the current catalog when the host switches loaders.
    const result = signal<ChatRenderCatalog | 'loading' | 'error'>('loading');
    Promise.resolve().then(load).then(
      catalog => result.set(catalog),
      () => result.set('error'),
    );
    return result;
  });

  /** @internal */
  readonly renderCatalog = computed(() => {
    const loaded = this.loadedCatalog()?.();
    if (!loaded || typeof loaded === 'string') return loaded;
    const base = this.views();
    return {
      registry: toRenderRegistry(base ? withViews(base, loaded.views) : loaded.views),
      functions: loaded.functions,
      directives: loaded.directives,
    };
  });

  readonly renderRegistry = computed(() => {
    const v = this.views();
    return v ? toRenderRegistry(v) : undefined;
  });

  /** Tool names that have a registered view (keys of the effective view
   *  registry, including client-declared view/ask tools). These render as
   *  inline tool-views and are excluded from the default tool-call card so
   *  they don't render twice. */
  readonly viewToolNames = computed<readonly string[]>(() => Object.keys(this.effectiveViews() ?? {}));

  /** Union of GenUI dispatcher tool names and registered view tool names. */
  readonly excludedToolNames = computed<readonly string[]>(() => [
    ...this.genuiToolNames(),
    ...this.viewToolNames(),
  ]);

  /**
   * While the latest turn waits on a browser view (such as a client-tool ask),
   * the run has ended and no tool group is running to list the plan, so the
   * plan's pending steps follow that message until the browser answers.
   */
  protected readonly trailingPlan = computed((): { readonly messageId: string; readonly steps: readonly AgentPlanStep[] } | undefined => {
    const agent = this.agent();
    // A client tool is pending only once the run has ended and before the browser settles it.
    const waiting = agent.pendingClientTools() ?? [];
    if (waiting.length === 0) return undefined;
    const views = new Set(this.viewToolNames());
    const waitingViews = new Set(waiting.filter((call) => views.has(call.name)).map((call) => call.id));
    if (waitingViews.size === 0) return undefined;
    const steps = agent.plan()?.filter((step) => step.status === 'pending') ?? [];
    if (steps.length === 0) return undefined;
    const messages = agent.messages();
    let latest: Message | undefined;
    for (let i = messages.length - 1; i >= 0 && !latest; i--) {
      if (messages[i].role === 'assistant') latest = messages[i];
    }
    if (!latest) return undefined;
    return resolveMessageToolCalls(agent, latest).some((call) => waitingViews.has(call.id))
      ? { messageId: latest.id, steps }
      : undefined;
  });

  readonly messageContent = messageContent;

  /**
   * Optional per-message activity renderer projected as
   * `<ng-template chatActivityTemplate>`. When present it replaces the
   * reasoning pill and the tool-call region of every assistant message, and
   * takes precedence over any projected `chatToolCallTemplate`.
   */
  readonly activityTemplate = contentChild(ChatActivityTemplateDirective);

  /**
   * Per-tool-name templates projected as `<ng-template chatToolCallTemplate>`.
   * Collected here and passed to each message's `<chat-tool-calls>`, which
   * cannot query templates re-projected through `<chat>`. Unused while an
   * `activityTemplate` is present.
   */
  readonly toolCallTemplates = contentChildren(ChatToolCallTemplateDirective);
  /**
   * Per-tool-name result or action templates projected as
   * `<ng-template chatToolResultTemplate>`, forwarded like `toolCallTemplates`.
   * Unused while an `activityTemplate` is present.
   */
  readonly toolResultTemplates = contentChildren(ChatToolResultTemplateDirective);
  /** Group built-in tool rows across names per assistant message; false retains adjacent same-name grouping. */
  readonly groupRelatedTools = input(true);
  /** App-authored readable labels; technical names remain in Details. */
  readonly toolLabel = input<((name: string, args?: unknown) => string | undefined) | undefined>(undefined);
  /** App-authored confirmed outcome previews for default tool rendering; return `status: 'failed'` to show a completed call as failed. */
  readonly toolOutcome = input<((activity: ToolActivityInfo) => ToolActivityOutcome | undefined) | undefined>(undefined);
  /**
   * Emits the failed activity when a retry declared by `toolOutcome` is activated. The application owns what a retry does.
   * While one is offered, the error banner drops its generic Retry, which would re-send the whole request.
   */
  readonly toolRetry = output<ToolActivityInfo>();
  protected readonly toolRetryOffered = computed(() => {
    const agent = this.agent();
    return !isAgentRunning(agent) && offersToolRetry(agent.toolCalls(), this.toolOutcome());
  });

  /**
   * The run error says nothing the transcript does not: a failed call already shows the same words, and the
   * notice would carry no action or detail of its own. Custom tool or activity templates own that display, so
   * the notice stays whenever they are in use.
   */
  protected readonly errorRepeatsToolFailure = computed(() => {
    const agent = this.agent();
    const error = agent.error();
    if (!error || error.detail || error.recovery === 'check') return false;
    if (error.retryable && !this.toolRetryOffered()) return false;
    if (this.toolCallTemplates().length > 0 || this.activityTemplate()) return false;
    return repeatsToolFailure(error.message, agent.toolCalls(), this.toolOutcome());
  });

  private readonly activityContexts = new Map<string, ChatActivityTemplateContext>();

  /**
   * Optional turn-level run renderer projected as
   * `<ng-template chatRunActivityTemplate>`. Rendered after the last message
   * while a run is active and has no assistant message yet, in place of the
   * typing indicator.
   */
  readonly runActivityTemplate = contentChild(ChatRunActivityTemplateDirective);

  /**
   * Optional interrupt renderer projected as
   * `<ng-template chatInterruptTemplate>`. Rendered at the end of the
   * transcript while `agent.interrupts()` lists a pending interrupt.
   */
  readonly interruptTemplate = contentChild(ChatInterruptTemplateDirective);

  /**
   * The current run's messages: every message after the last user message,
   * or every message when there is none.
   */
  private readonly currentRunMessages = computed<readonly Message[]>(
    () => {
      const msgs = this.agent().messages();
      let start = msgs.length;
      while (start > 0 && msgs[start - 1].role !== 'user') start--;
      return msgs.slice(start);
    },
    { equal: sameItems },
  );

  /**
   * Context for the run-activity template, or undefined when it should not
   * render: no template, no active run, or the current run already has an
   * assistant message. Reused while the agent and run messages are unchanged.
   */
  protected readonly runActivityContext = computed<ChatRunActivityTemplateContext | undefined>(
    () => {
      if (!this.runActivityTemplate()) return undefined;
      const agent = this.agent();
      if (!isAgentRunning(agent)) return undefined;
      const messages = this.currentRunMessages();
      if (messages.some((m) => m.role === 'assistant')) return undefined;
      return { $implicit: agent, running: true, hasAssistantMessage: false, messages };
    },
    {
      equal: (a, b) =>
        a === b ||
        (!!a && !!b && a.$implicit === b.$implicit && sameItems(a.messages, b.messages)),
    },
  );

  /**
   * Context for the interrupt template, or undefined when there is no
   * template or no pending interrupt.
   */
  protected readonly interruptContext = computed<ChatInterruptTemplateContext | undefined>(
    () => {
      if (!this.interruptTemplate()) return undefined;
      const agent = this.agent();
      const interrupts = agent.interrupts() ?? [];
      const interrupt = interrupts[0];
      return interrupt ? { $implicit: agent, interrupt, interrupts } : undefined;
    },
    {
      equal: (a, b) =>
        a === b ||
        (!!a && !!b && a.$implicit === b.$implicit && a.interrupt === b.interrupt && sameItems(a.interrupts, b.interrupts)),
    },
  );

  private readonly approvalRecords = inject(CHAT_APPROVAL_RECORDS, { optional: true });
  /** Answered inline approvals, keyed by the assistant message they followed. */
  private readonly approvalRecordsByMessage = computed(() => {
    const byMessage = new Map<string | undefined, ChatApprovalRecord[]>();
    const records = this.approvalRecords?.records() ?? [];
    // Most chats never answer an inline approval: skip the message read entirely.
    if (records.length === 0) return byMessage;
    const ids = new Set(this.agent().messages().map((m) => m.id));
    for (const record of records) {
      // A record whose message is gone (another thread) is not shown.
      if (record.afterMessageId !== undefined && !ids.has(record.afterMessageId)) continue;
      const list = byMessage.get(record.afterMessageId) ?? [];
      list.push(record);
      byMessage.set(record.afterMessageId, list);
    }
    return byMessage;
  });
  protected readonly hasApprovalRecords = computed(() => (this.approvalRecords?.records().length ?? 0) > 0);
  private static readonly NO_RECORDS: readonly ChatApprovalRecord[] = [];
  protected approvalRecordsAfter(messageId: string | undefined): readonly ChatApprovalRecord[] {
    return this.approvalRecordsByMessage().get(messageId) ?? ChatComponent.NO_RECORDS;
  }

  private readonly runActivityRegion = viewChild<ElementRef<HTMLElement>>('runActivityRegion');
  private readonly interruptRegion = viewChild<ElementRef<HTMLElement>>('interruptRegion');
  /** A pending interrupt, or an inline approval card that waits on an app-supplied request. */
  private readonly awaitingApproval = computed(
    () => !!this.interruptContext() || !!this.approvalRecords?.waiting()
  );
  /** While an approval waits in the transcript, the composer says what unblocks the run. */
  protected readonly composerPlaceholder = computed(() =>
    this.awaitingApproval() ? 'Answer the approval to continue' : this.placeholder()
  );

  /**
   * Builds the activity template context for one assistant message. Tool
   * calls are scoped to the message (same resolution as `<chat-tool-calls>`,
   * minus excluded dispatcher/view tool names); child agents are anchored by
   * `AgentSubagent.toolCallId` to the message's calls. The previous context is
   * reused when nothing changed, so the embedded view keeps stable inputs.
   */
  protected activityContextFor(message: Message, index: number): ChatActivityTemplateContext {
    const agent = this.agent();
    const excluded = new Set(this.excludedToolNames());
    const toolCalls = resolveMessageToolCalls(agent, message).filter((tc) => !excluded.has(tc.name));
    const byCallId = new Map<string, AgentSubagent>();
    for (const sa of agent.subagents() ?? []) {
      if (sa.toolCallId !== undefined) byCallId.set(sa.toolCallId, sa);
    }
    const subagents: AgentSubagent[] = [];
    for (const tc of toolCalls) {
      const sa = byCallId.get(tc.id);
      if (sa) subagents.push(sa);
    }
    const prior = this.activityContexts.get(message.id);
    if (
      prior &&
      prior.$implicit === message &&
      prior.index === index &&
      prior.agent === agent &&
      sameItems(prior.toolCalls, toolCalls) &&
      sameItems(prior.subagents, subagents)
    ) {
      return prior;
    }
    const context: ChatActivityTemplateContext = { $implicit: message, index, toolCalls, subagents, agent };
    this.activityContexts.set(message.id, context);
    return context;
  }

  /**
   * Renderable content for a human-role message bubble. Most human
   * messages are typed prompts and pass through `messageContent`
   * unchanged. A2UI action messages (e.g. form submits, button clicks
   * on a rendered surface) flow through the same submit channel and
   * land in the message stream as a HumanMessage whose content is a
   * JSON-serialized `A2uiActionMessage`. Showing the raw JSON as if
   * the user typed it leaks the protocol; per the A2UI spec
   * those events resemble tool calls more than user utterances.
   *
   * `a2uiActionLabel` returns a short human-readable label for
   * recognized action shapes ("Search flights", "Selected flight UA123",
   * etc.) — or null for any non-action content, in which case we fall
   * back to the original text.
   */
  protected humanContent(message: { content: unknown }): string {
    const raw = messageContent(message);
    return a2uiActionLabel(raw) ?? raw;
  }

  /** The nearest preceding assistant message (skipping hidden tool messages), or undefined. */
  private prevAssistant(msgs: readonly Message[], index: number): Message | undefined {
    for (let j = index - 1; j >= 0; j--) {
      if (msgs[j].role === 'tool') continue;
      return msgs[j].role === 'assistant' ? msgs[j] : undefined;
    }
    return undefined;
  }

  /**
   * True when message[index] starts a reasoning RUN — a maximal sequence of
   * consecutive assistant reasoning steps separated only by (hidden) tool
   * messages. The merged reasoning pill renders once, here.
   */
  protected reasoningRunStart(index: number): boolean {
    const msgs = this.agent().messages();
    if (!msgs[index]?.reasoning) return false;
    return !this.prevAssistant(msgs, index)?.reasoning;
  }

  /**
   * Aggregate the reasoning RUN starting at `index`: joins each step's
   * reasoning, sums durations, counts steps, and returns the last step's
   * delivery because that step owns the current aggregate snapshot. Also
   * computes the merged label when `N > 1` (`Thought for {total} · {N} steps`,
   * or just `{N} steps` when no step reported timing).
   */
  protected reasoningRun(index: number): {
    content: string;
    durationMs: number | undefined;
    delivery: MessageDelivery;
    label: string | undefined;
  } {
    const msgs = this.agent().messages();
    const steps: Message[] = [];
    for (let j = index; j < msgs.length; j++) {
      const m = msgs[j];
      if (m.role === 'tool') continue;            // skip hidden tool messages
      if (m.role === 'assistant' && m.reasoning) { steps.push(m); continue; }
      break;                                      // any other message ends the run
    }
    const content = steps.map((step) => step.reasoning ?? '').filter(Boolean).join('\n\n');
    const durations = steps
      .map((step) => step.reasoningDurationMs)
      .filter((d): d is number => typeof d === 'number');
    const durationMs = durations.length ? durations.reduce((a, b) => a + b, 0) : undefined;
    const last = steps[steps.length - 1];
    const delivery = last?.delivery ?? msgs[index].delivery;
    // Only claim a duration when at least one step reported timing. Otherwise
    // "Thought for <1s" would read as "fast" when it really means "unknown", so
    // drop the duration phrase and label by step count alone.
    const label =
      steps.length > 1
        ? durationMs !== undefined
          ? `Thought for ${formatDuration(durationMs)} · ${steps.length} steps`
          : `${steps.length} steps`
        : undefined;
    return { content, durationMs, delivery, label };
  }

  private readonly classifiers = new Map<
    string,
    { generation: string; plain: boolean; classifier: ContentClassifier; content?: string; phase?: MessageDelivery['phase'] }
  >();
  private readonly markdownDocuments = new Map<string, StreamingMarkdownDocument>();
  private readonly ownedMarkdownBodies = new Map<string, {
    context: OwnedMarkdownRowContext;
    classifier: ReturnType<typeof signal<ContentClassifier>>;
    content: ReturnType<typeof signal<string>>;
    delivery: ReturnType<typeof signal<Pick<Message, 'id' | 'delivery'>>>;
    message: ReturnType<typeof signal<Message>>;
    generation: string;
    classifiedContent: string;
    classifiedPhase: MessageDelivery['phase'];
    classifiedRole: Message['role'];
    bridge?: EffectRef;
  }>();
  private ownedMarkdownAgent?: Agent;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly changeDetector = inject(ChangeDetectorRef, { optional: true });
  private readonly composerDocument = inject(DOCUMENT);
  // Resolved against the component's own `providers` in normal use. The fallback
  // is for tests that construct ChatComponent via `new` inside a bare injection
  // context (no element injector, so component-level providers are skipped).
  private readonly lifecycle = (inject(CHAT_LIFECYCLE, { optional: true }) ?? createChatLifecycle()) as ChatLifecycleInternal;

  private readonly scrollContainer = viewChild<ElementRef<HTMLElement>>('scrollContainer');
  private readonly composer = viewChild<ChatInputComponent>('composer');
  /** Clears the local composer after an application-owned conversation reset. */
  clearDraft(): void {
    this.composer()?.clearDraft();
  }
  /**
   * Controls that remove themselves when used — the welcome view on the first
   * send (typed or a suggestion), Retry once the error clears — drop focus to
   * <body>; the conversation composer is where the person continues. Each
   * flag is true while focus is inside that control. A focusout with no
   * relatedTarget is the removal itself, so it keeps the flag.
   */
  protected welcomeHadFocus = false;
  protected errorHadFocus = false;

  /**
   * The turn the person stopped, identified by its prompt (user-message count
   * and text survive the history refresh that can re-key message ids after a
   * stop). Cleared when the next run starts.
   */
  private readonly stoppedTurn = signal<{ userCount: number; prompt: string } | null>(null);

  /** True while the latest turn ended because the person (or adapter) stopped it. */
  protected readonly showStoppedNotice = computed(() => {
    const agent = this.agent();
    if (isAgentRunning(agent)) return false;
    const msgs = agent.messages();
    const last = msgs[msgs.length - 1];
    const delivery = last?.role === 'assistant' ? last.delivery : undefined;
    if (delivery?.phase === 'complete' && delivery.outcome === 'aborted') return true;
    const stopped = this.stoppedTurn();
    // A reply that completed after the stop (an adapter that could not stop,
    // or another thread with the same last prompt) is not a stopped turn.
    if (!stopped || (delivery?.phase === 'complete' && delivery.outcome === 'success')) return false;
    const users = userMessages(msgs);
    const prompt = users[users.length - 1];
    return users.length === stopped.userCount && !!prompt && messageContent(prompt) === stopped.prompt;
  });

  /** Polite status text for the end of a run; emptied when a run starts so a repeat is re-announced. */
  protected readonly runAnnouncement = signal('');
  private prevMessageCount = 0;
  private wasLoading = false;
  protected readonly pinned = signal<boolean>(true);
  private programmaticScrollCount = 0;
  private programmaticScrollTop = 0;
  private navigation = 0;
  private upwardWheel: { events: WheelEvent[]; scrollTop: number; settled: boolean; supported: boolean; followDeferred: boolean } | undefined;

  /**
   * True iff the current (last-index) assistant message owns an active
   * delivery generation. The bubble's own caret already signals loading;
   * we suppress the floor typing-indicator in that case so the user
   * doesn't see two loading affordances at once.
   *
   * Matches the same `streaming + current` condition the bubble uses
   * to enable `.chat-message__caret`.
   *
   * Restricted to assistant role because the caret only renders on
   * assistant bubbles matching:
   *
   * ```css
   * :host([data-role="assistant"][data-current="true"][data-streaming="true"])
   * ```
   */
  protected readonly currentAssistantStreaming = computed(() => {
    const msgs = this.agent().messages();
    if (msgs.length === 0) return false;
    const last = msgs[msgs.length - 1];
    return last?.role === 'assistant' && last.delivery.phase === 'streaming';
  });

  /**
   * True once this chat has rendered in a browser; never on a server.
   * Interactive blocks are placed only after it; see `ownedIntelligentUi`.
   */
  private readonly renderedOnce = signal(false);

  constructor() {
    afterNextRender(() => this.renderedOnce.set(true));
    // Answering an approval removes its panel and the focused button with it;
    // continue in the composer instead of dropping focus to <body>. The run that
    // follows the answer may keep the composer disabled, so focus stays owed
    // until it is enabled again, unless another approval appears first.
    let hadApproval = false;
    let focusOwed = false;
    effect(() => {
      const pending = this.awaitingApproval();
      const agent = this.agent();
      const enabled = !isAgentRunning(agent) && !isAgentInputBlocked(agent);
      if (hadApproval && !pending) {
        focusOwed = true;
        untracked(() => this.continueInComposer());
      } else if (pending) {
        focusOwed = false;
      } else if (focusOwed && enabled) {
        focusOwed = false;
        untracked(() => this.continueInComposer());
      }
      hadApproval = pending;
    });
    // An open editor closes when its message leaves the transcript (another
    // thread, another version), so it never reopens when the id comes back.
    effect(() => {
      const editing = this.editingMessageId();
      if (editing === null) return;
      if (!this.agent().messages().some((message) => message.id === editing)) {
        untracked(() => {
          this.editingMessageId.set(null);
          // Focus inside the removed editor fell to <body>; continue in the composer.
          this.continueInComposer();
        });
      }
    });
    // A session may replace the transcript well after Send (LangGraph reads its
    // history first). The edited row then goes away with focus inside it, so
    // focus moves to the user message now at that position.
    effect(() => {
      const pending = this.pendingEdit();
      if (!pending) return;
      this.agent().messages();
      untracked(() => this.followEditedRow(pending.position));
    });
    // Each change of the selected branch after the first read, per agent.
    let branchAgent: Agent | undefined;
    let branch: string | undefined;
    effect(() => {
      const agent = this.agent();
      const next = agent.branch();
      if (agent === branchAgent && next !== branch) {
        untracked(() => this.branchChange.emit(next));
      }
      branchAgent = agent;
      branch = next;
    });
    this.destroyRef.onDestroy(() => this.clearClassifiers());
    let previousConversation: number | undefined;
    effect(() => {
      const current = this.conversation();
      if (previousConversation !== undefined && previousConversation !== current) this.approvalRecords?.clear();
      previousConversation = current;
    });
    effect((onCleanup) => {
      let agent: ReturnType<typeof this.agent>;
      try { agent = this.agent(); } catch { return; }
      this.lifecycle._internal.componentReady.set(true);
      // Render-store updates arrive as `state_update` custom events. The
      // agent's listener outlives a thread switch.
      const release = onAgentStateUpdate(agent, (update) => {
        const store = untracked(() => this.agent() === agent ? this.resolvedStore() : undefined);
        if (!store) return;
        store.update({ ...update });
      });
      onCleanup(release);
    });

    // Sync the agent STATE signal into the render store. Every backend
    // publishes its application state through the same `state()` signal. The render
    // store keys are JSON pointers, so map each top-level state key `k` to
    // `/k`. Exclude `messages` (carried in the snapshot but irrelevant to the
    // render store and large). Fires for any agent whose `state()` carries
    // non-message keys; no-op when no render store is active. Coexists with
    // the `state_update` event path above (both merge into the same store).
    effect(() => {
      let agentRef: ReturnType<typeof this.agent>;
      try { agentRef = this.agent(); } catch { return; }
      const state: unknown = agentRef.state();
      const store = this.resolvedStore();
      if (!store || state == null || typeof state !== 'object' || Array.isArray(state)) return;
      const updates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(state as Record<string, unknown>)) {
        if (k === 'messages') continue;
        updates['/' + k] = v;
      }
      if (Object.keys(updates).length > 0) store.update(updates);
    });

    // Spec 4: flip CHAT_LIFECYCLE.firstMessageSent when the agent's stream
    // starts, regardless of submit path (input-bound, programmatic, suggestion-
    // click). Sticky — guarded so we never re-set a flag that's already true.
    // The mark stays null on a session that publishes no lifecycle.
    effect(() => {
      let agentRef: ReturnType<typeof this.agent>;
      try { agentRef = this.agent(); } catch { return; }
      const streamStartedAt = agentRef.lifecycle.streamStartedAt();
      if (streamStartedAt != null && !this.lifecycle._internal.firstMessageSent()) {
        this.lifecycle._internal.firstMessageSent.set(true);
      }
    });

    effect(() => {
      if (!this.composer() || !this.welcomeHadFocus) return;
      this.welcomeHadFocus = false;
      this.continueInComposer();
    });

    effect(() => {
      let error: unknown;
      try { error = this.agent().error(); } catch { return; }
      if (error || !this.errorHadFocus) return;
      this.errorHadFocus = false;
      this.continueInComposer();
    });

    // Run boundaries: a new run clears the stopped marker and the last
    // announcement; its end says how it ended (errors announce via the alert).
    let runActive = false;
    effect(() => {
      let loading: boolean;
      try { loading = isAgentRunning(this.agent()); } catch { return; }
      if (loading) {
        const startsRun = !runActive;
        runActive = true;
        untracked(() => {
          this.stoppedTurn.set(null);
          this.runAnnouncement.set('');
          // A run on the person's own prompt (a send, or Retry re-sending it)
          // follows the reply, as a submit does.
          const msgs = this.agent().messages();
          if (startsRun && msgs[msgs.length - 1]?.role === 'user' && !this.pinned()) {
            this.repin();
            this.followIfPinned();
          }
        });
        return;
      }
      if (!runActive) return;
      runActive = false;
      untracked(() => {
        // Errors announce through the alert; a pending interrupt through the
        // host's interrupt template.
        if (this.agent().error() || this.agent().interrupts()?.length) return;
        this.runAnnouncement.set(this.showStoppedNotice() ? 'Response stopped.' : 'Response complete.');
      });
    });

    // Native scroll events can arrive while our programmatic frame guard is
    // still live. Retain upward intent without cancelling or moving the user;
    // only actual transcript movement can interrupt that guard.
    effect((onCleanup) => {
      const el = this.scrollContainer()?.nativeElement;
      if (!el) return;
      const dispatchTasks = new Set<ReturnType<typeof setTimeout>>();
      const onWheel = (event: WheelEvent) => {
        if (event.deltaY >= 0 || event.ctrlKey || event.defaultPrevented) return;
        for (const target of event.composedPath()) {
          if (target === el) break;
          if (!(target instanceof HTMLElement) || target.scrollTop <= 0 || target.scrollHeight <= target.clientHeight) continue;
          if (/^(auto|scroll|overlay)$/.test(getComputedStyle(target).overflowY)) return;
        }
        const previous = this.upwardWheel;
        if (previous && !previous.settled) {
          previous.events.push(event);
          return;
        }
        const intent = {
          events: [event], scrollTop: Math.max(this.programmaticScrollTop, el.scrollTop, previous?.scrollTop ?? 0),
          settled: false, supported: previous?.supported ?? false, followDeferred: previous?.followDeferred ?? false,
        };
        this.upwardWheel = intent;
        // A task observes cancellation after the whole native dispatch: browser
        // microtask checkpoints can run before later bubbling listeners. The
        // compositor may already have moved the transcript before wheel delivery.
        const task = setTimeout(() => {
          dispatchTasks.delete(task);
          if (this.upwardWheel !== intent || this.scrollContainer()?.nativeElement !== el) return;
          intent.settled = true;
          // Later cancelled events in the same burst cannot erase valid input.
          // Release dispatch references once only the confirmed support is needed.
          intent.supported ||= intent.events.some((wheel) => !wheel.defaultPrevented);
          intent.events = [];
          if (!intent.supported) this.upwardWheel = undefined;
          else if (el.scrollTop < intent.scrollTop) this.onScroll();
          const followDeferred = intent.followDeferred;
          intent.followDeferred = false;
          if (followDeferred) this.followIfPinned();
        }, 0);
        dispatchTasks.add(task);
      };
      el.addEventListener('wheel', onWheel, { passive: true });
      onCleanup(() => {
        el.removeEventListener('wheel', onWheel);
        for (const task of dispatchTasks) clearTimeout(task);
        dispatchTasks.clear();
        this.upwardWheel = undefined;
      });
    });

    // Auto-scroll-to-bottom. Fires on every signal update during streaming
    // (each token mutates the last message's content), so this MUST be cheap
    // and idempotent. Earlier this used scrollTo({ behavior: 'smooth' }) per
    // token, which queues overlapping smooth-scroll animations (~12/sec)
    // and produces visibly jerky scroll. Direct `scrollTop = scrollHeight`
    // is instant, free, and only repaints when the value actually changes.
    effect(() => {
      let msgs: ReturnType<ReturnType<typeof this.agent>['messages']>;
      try { msgs = this.agent().messages(); } catch { return; }
      if (!this.scrollContainer()) return;
      const count = msgs.length;
      const previousCount = this.prevMessageCount;
      const isNewMessage = count !== previousCount;
      this.prevMessageCount = count;
      // Re-pin for the person's own turn or a replaced transcript: a thread
      // switch or load empties the list first, a rollback shrinks it. A reply
      // arriving is not a reason to move a reader who scrolled up while it
      // was pending. In a measured window, adding or removing older history
      // can also change the count while leaving the latest turn in place.
      const replaced = previousCount === 0 || count < previousCount;
      if (isNewMessage && (replaced || msgs[count - 1]?.role === 'user') &&
          !this.transcript()?.history?.keepsTail(msgs)) {
        untracked(() => this.repin());
      }
      if (isNewMessage || this.pinned()) this.followIfPinned();
    });

    // Final scroll when streaming completes. The content-mutation effect above
    // fires on every token but stops when streaming ends; action buttons
    // (reload, copy) render on idle and can land below the fold without this.
    effect(() => {
      let loading: boolean;
      try { loading = isAgentRunning(this.agent()); } catch { return; }
      if (loading) {
        this.wasLoading = true;
        return;
      }
      if (!this.wasLoading) return;
      this.wasLoading = false;
      if (this.pinned() && typeof requestAnimationFrame === 'function') {
        // Defer one frame so message-actions have rendered.
        requestAnimationFrame(() => this.followIfPinned());
      }
    });

    // The answer can grow after the message effect runs (Markdown layout,
    // images), as can the activity and interrupt regions below it. Observe
    // the full transcript once. Measured history already observes its list.
    effect((onCleanup) => {
      const regions = [
        this.transcript()?.resizeTarget,
        this.runActivityRegion()?.nativeElement,
        this.interruptRegion()?.nativeElement,
      ].filter((el): el is HTMLElement => !!el);
      if (regions.length === 0 || typeof requestAnimationFrame !== 'function') return;
      if (typeof ResizeObserver === 'undefined') {
        requestAnimationFrame(() => this.followIfPinned());
        return;
      }
      const observer = new ResizeObserver(() => this.followIfPinned());
      for (const el of regions) observer.observe(el);
      onCleanup(() => observer.disconnect());
    });


    // connect() installs effects, so run it outside the reactive context.
    // One child injector owns the effects, stop listeners and active handlers
    // until either input changes or this chat is destroyed.
    effect((onCleanup) => {
      const coord = this.coordinator();
      if (!coord) return;
      const agent = this.agent();
      const scope = Injector.create({ providers: [], parent: this.injector });
      let active = true;
      onCleanup(() => {
        active = false;
        scope.destroy();
      });
      queueMicrotask(() => {
        if (!active || this.coordinator() !== coord) return;
        runInInjectionContext(scope, () => coord.connect(agent));
      });
    });

    let lastCleaned: readonly Message[] | undefined;
    effect(() => {
      // An update to the same response cannot orphan a classifier.
      let liveIds: Set<string>;
      try {
        const messages = this.agent().messages();
        if (ɵsameMessageHistory(lastCleaned, messages)) {
          lastCleaned = messages;
          return;
        }
        liveIds = new Set<string>();
        for (const m of messages) {
          const id = (m as unknown as { id?: string }).id;
          if (id) liveIds.add(id);
        }
        lastCleaned = messages;
      } catch { return; }
      for (const key of [...this.classifiers.keys()]) {
        if (!liveIds.has(key)) {
          this.removeOwnedMarkdownBody(key);
          this.classifiers.get(key)?.classifier.dispose();
          this.classifiers.delete(key);
        }
      }
      for (const key of [...this.markdownDocuments.keys()]) {
        if (!liveIds.has(key)) this.markdownDocuments.delete(key);
      }
      for (const key of [...this.ownedMarkdownBodies.keys()]) {
        if (!liveIds.has(key)) this.removeOwnedMarkdownBody(key);
      }
      for (const key of [...this.activityContexts.keys()]) {
        if (!liveIds.has(key)) this.activityContexts.delete(key);
      }
    });
  }

  prevRole(index: number): ChatMessageRole | undefined {
    if (index === 0) return undefined;
    return this.previousRole(this.agent().messages(), index);
  }

  protected previousRole(messages: readonly Message[], index: number): ChatMessageRole | undefined {
    const role = messages[index - 1]?.role;
    return role === 'user' || role === 'assistant' || role === 'system' || role === 'tool' ? role : undefined;
  }

  protected onScroll(event?: Event): void {
    const el = this.scrollContainer()?.nativeElement;
    if (!el || (event && event.target !== el)) return;
    const intent = this.upwardWheel;
    if (intent && !intent.settled) return;
    const userScrolledUp = intent && intent.supported && el.scrollTop < intent.scrollTop;
    if (intent && el.scrollTop !== intent.scrollTop) this.upwardWheel = undefined;
    if (this.programmaticScrollCount > 0 && !userScrolledUp) return;
    this.syncPin(el);
  }

  private syncPin(el: HTMLElement): void {
    this.pinned.set(isPinned(el.scrollHeight, el.scrollTop, el.clientHeight));
  }

  private repin(): void {
    this.upwardWheel = undefined;
    this.pinned.set(true);
  }

  /** @internal Bridge for the opt-in navigation directive. */
  ɵnavigation() {
    return {
      scroll: this.scrollContainer()?.nativeElement,
      version: this.navigation,
      rowFor: (id: string) => this.transcript()?.rowFor(id),
      moved: (el: HTMLElement) => {
        this.upwardWheel = undefined;
        this.programmaticScrollTop = el.scrollTop;
        this.syncPin(el);
      },
    };
  }

  /**
   * Scrolls the transcript to its newest content and re-pins it, exactly as
   * the scroll-to-bottom bubble does. Hosts that apply many messages in one
   * pass (a replay seeking to a recorded time, a restored thread rendered
   * after tool views mount) call this once their layout has settled: the
   * chat's own pin runs when messages change, which can be before the views
   * that follow them have rendered. The write is counted as programmatic so
   * the scroll event it raises does not read as the user unpinning.
   */
  scrollToBottom(): void {
    this.navigation++;
    this.repin();
    this.followIfPinned();
  }

  /** Scrolls to the newest content when the view is pinned to the bottom. */
  private followIfPinned(): void {
    // Prerendered history has a scroll container but no browser frame to
    // release the programmatic scroll guard.
    if (typeof requestAnimationFrame !== 'function' || !untracked(() => this.pinned())) return;
    const el = this.scrollContainer()?.nativeElement;
    if (!el) return;
    const intent = this.upwardWheel;
    if (intent && el.scrollTop < intent.scrollTop) {
      if (!intent.settled) {
        // A token, completion frame or ResizeObserver must not erase movement
        // before the whole wheel dispatch can confirm or cancel its intent.
        intent.followDeferred = true;
        return;
      }
      this.onScroll();
      if (!untracked(() => this.pinned())) return;
    }
    this.programmaticScrollCount++;
    el.scrollTop = el.scrollHeight;
    this.programmaticScrollTop = el.scrollTop;
    if (intent && this.upwardWheel === intent) intent.scrollTop = this.programmaticScrollTop;
    requestAnimationFrame(() => { this.programmaticScrollCount--; });
  }

  protected onUserStopped(): void {
    const users = userMessages(this.agent().messages());
    const prompt = users[users.length - 1];
    this.stoppedTurn.set(prompt ? { userCount: users.length, prompt: messageContent(prompt) } : null);
  }

  protected onWelcomeFocusOut(event: FocusEvent): void {
    onFocusMovedAway(event, () => { this.welcomeHadFocus = false; });
  }

  protected onErrorFocusOut(event: FocusEvent): void {
    onFocusMovedAway(event, () => { this.errorHadFocus = false; });
  }

  /** Text fields always match :focus-visible; buttons only from the keyboard. */
  protected isKeyboardFocus(event: FocusEvent): boolean {
    return matchesFocusVisible(event.target);
  }

  /** After the current render, focuses the composer if focus fell to <body>. */
  private continueInComposer(): void {
    if (typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      const active = this.composerDocument.activeElement;
      if (!active || active === this.composerDocument.body) this.composer()?.focusTextarea();
    });
  }

  protected onScrollBubbleClick(): void {
    // Re-pinning removes the bubble. From the keyboard, the latest content is
    // where the composer is; a pointer press leaves focus alone (a touch
    // keyboard would cover what was just scrolled to).
    const active = this.composerDocument.activeElement;
    const fromKeyboard = !!active?.closest('chat-scroll-bubble') && matchesFocusVisible(active);
    this.scrollToBottom();
    if (fromKeyboard) this.continueInComposer();
  }

  protected onUserSubmitted(): void {
    this.repin();
    this.recordSubmit();
  }

  /**
   * Programmatic submit. Calls `agent.submit({ message: text })` and updates
   * the CHAT_LIFECYCLE signals. Trimmed-empty text is a no-op.
   */
  submitMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || isAgentInputBlocked(this.agent())) return;
    // A refused or failed submission is published as the agent's error.
    this.agent().submit({ message: trimmed }).catch(() => undefined);
    this.recordSubmit();
  }

  /**
   * Clears local view state (classifiers, surface store, lifecycle counters)
   * for a new thread.
   *
   * Resets messageCount to 0 and inputSubmittedAt to null. componentReady and
   * firstMessageSent are NOT reset (sticky for the chat instance lifetime).
   */
  clearThread(): void {
    this.clearClassifiers();
    this.conversation.update(value => value + 1);
    this.lifecycle._internal.messageCount.set(0);
    this.lifecycle._internal.inputSubmittedAt.set(null);
  }

  private recordSubmit(): void {
    if (!this.lifecycle._internal.firstMessageSent()) {
      this.lifecycle._internal.firstMessageSent.set(true);
    }
    this.lifecycle._internal.messageCount.update((c) => c + 1);
    this.lifecycle._internal.inputSubmittedAt.set(Date.now());
  }

  /**
   * Look up the previous message in the agent's messages list.
   * Returns undefined for the first message.
   */
  protected prevMessage(index: number): unknown {
    if (index === 0) return undefined;
    return this.agent().messages()[index - 1];
  }

  /**
   * True when this assistant message is part of a GenUI render turn.
   * Walks backward through messages from `index` until it finds either
   * an assistant message with `tool_calls` referencing a GenUI tool
   * (→ this turn produces a surface) or a human message (→ the
   * preceding turn ended; this assistant message stands on its own).
   *
   * Also checks the message itself for:
   *   - `extra.tool_calls[].name` matching a GenUI tool (post-streaming
   *     state of the tool-call AI message), OR
   *   - `extra.content[].type === 'function_call' && .name` matching
   *     (live during the OpenAI Responses-API streaming chunks before
   *     `tool_calls` populates).
   *
   * The walk-back approach is robust to LangGraph's in-place
   * replacement of the ToolMessage (which strips the `name` field),
   * unlike a single prev-message check.
   */
  protected isGenuiTurn(message: unknown, _prevMsg: unknown, index?: number): boolean {
    const names = new Set(this.genuiToolNames());
    const m = message as { extra?: Record<string, unknown> } | null | undefined;
    if (!m) return false;

    // Direct check on the message itself (covers the tool-call AI message).
    const calls = (m.extra?.['tool_calls'] as Array<{ name?: string }> | undefined) ?? [];
    if (calls.some(c => c.name != null && names.has(c.name))) return true;

    const rawContent = m.extra?.['content'];
    if (Array.isArray(rawContent)) {
      for (const block of rawContent) {
        if (block != null
            && typeof block === 'object'
            && (block as { type?: unknown }).type === 'function_call'
            && typeof (block as { name?: unknown }).name === 'string'
            && names.has((block as { name: string }).name)) {
          return true;
        }
      }
    }

    // Content-shape detector: during streaming, LangGraph projects the
    // sub-LLM's tool_call.arguments as the assistant message's content
    // string (NOT as a structured array). The structured array form
    // only materialises after streaming completes. So during streaming,
    // we see the JSON envelopes flowing in as text — neither tool_calls
    // nor content[].function_call are populated. Detect via stable
    // A2UI/json-render markers in the content string.
    const projectedContent = (m as { content?: unknown }).content;
    if (typeof projectedContent === 'string' && projectedContent.length > 0) {
      // A2UI 1.0 envelope keys (canonical Google shape).
      if (projectedContent.includes('"createSurface"')
          || projectedContent.includes('"updateComponents"')
          || projectedContent.includes('"updateDataModel"')) {
        return true;
      }
      // json-render spec shape — looks like `{ "root": "...", "elements": ... }`.
      if (projectedContent.includes('"root"') && projectedContent.includes('"elements"')) {
        return true;
      }
    }

    // Direct prev-message check (fast path for the well-formed case
    // where the immediately-preceding tool message still has its name).
    const p = _prevMsg as { role?: string; name?: string; extra?: Record<string, unknown> } | null | undefined;
    if (p && p.role === 'tool') {
      const toolName = (p.extra?.['name'] as string | undefined) ?? p.name;
      if (typeof toolName === 'string' && names.has(toolName)) return true;
    }

    // Walk backward through messages for the emit-phase assistant
    // message whose own structure has no GenUI hint. Bounded by the
    // most recent human message (= start of the current turn).
    if (typeof index === 'number' && index > 0) {
      const msgs = this.agent().messages();
      for (let i = index - 1; i >= 0; i--) {
        const prev = msgs[i] as { role?: string; extra?: Record<string, unknown> };
        if (!prev) break;
        if (prev.role === 'user') break;  // crossed the turn boundary

        const prevCalls = (prev.extra?.['tool_calls'] as Array<{ name?: string }> | undefined) ?? [];
        if (prevCalls.some(c => c.name != null && names.has(c.name))) return true;

        const prevRaw = prev.extra?.['content'];
        if (Array.isArray(prevRaw)) {
          for (const block of prevRaw) {
            if (block != null
                && typeof block === 'object'
                && (block as { type?: unknown }).type === 'function_call'
                && typeof (block as { name?: unknown }).name === 'string'
                && names.has((block as { name: string }).name)) {
              return true;
            }
          }
        }
      }
    }

    return false;
  }

  protected reconcileOwnedMarkdownBodies(agent: Agent, messages: ReturnType<Agent['messages']>): ReturnType<Agent['messages']> {
    // The root template invokes this before any row consumes its context.
    // Unlike ngDoCheck, this also runs when this view refreshes independently
    // of its parent's pre-order hooks. Do not subscribe that root template to
    // the individual classifier or delivery signals read during reconciliation.
    untracked(() => this.reconcileOwnedMarkdownRows(agent, messages));
    return messages;
  }

  private readonly transcript = viewChild(ChatTranscriptComponent);
  private markdownMessages?: readonly Message[];

  private reconcileOwnedMarkdownRows(agent: Agent, messages: readonly Message[]): void {
    if (this.ownedMarkdownAgent !== agent) {
      this.clearClassifiers();
      this.ownedMarkdownAgent = agent;
    }
    // Mutable adapters can re-notify same-object edits anywhere. Only an
    // owned, unchanged prefix lets us skip those reads and the removal pass.
    const tailOnly = ɵsameMessageHistory(this.markdownMessages, messages);
    const liveIds = tailOnly ? undefined : new Set<string>();
    for (let i = tailOnly ? messages.length - 1 : 0; i < messages.length; i++) {
      const message = messages[i];
      if (getMessageType(message) !== 'ai') continue;
      // The bridge can outlive a snapshot, especially when a session reuses
      // IDs. Capture just the ID so old messages and blocks can be collected.
      const { id } = message;
      liveIds?.add(id);
      const content = messageContent(message);
      const generation = message.delivery.generation;
      const phase = message.delivery.phase;
      let entry = this.ownedMarkdownBodies.get(id);
      if (!entry) {
        const classifier = signal(this.classifyMessage(content, message));
        const contentSignal = signal(content);
        const delivery = signal<Pick<Message, 'id' | 'delivery'>>({ id, delivery: { ...message.delivery } });
        // A mutable adapter can publish the same object again.
        const current = signal(message, { equal: () => false });
        const interactive = this.ownedIntelligentUi(current);
        const document = computed(() => {
          const markdown = classifier().markdown();
          return markdown ? this.markdownDocumentFor(markdown, delivery()) : null;
        });
        entry = {
          context: {
            classifier, content: contentSignal, document, interactive,
            presentation: this.ownedMarkdownPresentation(content, classifier(), interactive()),
          },
          classifier, content: contentSignal, delivery, message: current, generation,
          classifiedContent: content, classifiedPhase: phase, classifiedRole: message.role,
        };
        this.ownedMarkdownBodies.set(id, entry);
        this.transcript()?.invalidate(id);
        const row = entry;
        // Embedded row views share their ancestor's reactive consumer. Keep
        // per-row signal dependencies here instead of enrolling every row in
        // that consumer. The body component still tracks its own document.
        entry.bridge = effect(() => {
          if (this.refreshOwnedMarkdownPresentation(row.context, row.content(), row.classifier())) {
            this.transcript()?.invalidate(id);
            this.changeDetector?.markForCheck();
          }
        }, { injector: this.injector, manualCleanup: true });
      } else {
        // The last streaming update and the completion usually carry the same
        // content, so the phase is part of the witness.
        const reclassify = entry.generation !== generation || entry.classifiedContent !== content ||
          entry.classifiedPhase !== phase || entry.classifiedRole !== message.role;
        if (reclassify) {
          const classifier = this.classifyMessage(content, message);
          entry.classifier.set(classifier);
          entry.content.set(content);
          // Commit the witness only after classifier.update has succeeded.
          entry.generation = generation;
          entry.classifiedContent = content;
          entry.classifiedPhase = phase;
          entry.classifiedRole = message.role;
        }
        const prior = entry.delivery();
        const delivered = prior.delivery.generation !== generation || prior.delivery.phase !== phase;
        if (delivered) {
          entry.delivery.set({ id, delivery: { ...message.delivery } });
          this.transcript()?.invalidate(id);
        }
        if (reclassify || delivered || untracked(entry.message) !== message) entry.message.set(message);
        // Normal message updates already check this template. Commit first so
        // the scheduled bridge does not mark it again for the same snapshot.
        if (this.refreshOwnedMarkdownPresentation(entry.context, content, entry.classifier())) {
          this.transcript()?.invalidate(id);
        }
      }
    }
    if (liveIds) {
      for (const key of this.ownedMarkdownBodies.keys()) {
        if (!liveIds.has(key)) this.removeOwnedMarkdownBody(key);
      }
    }
    this.markdownMessages = messages;
  }

  /**
   * The interactive blocks of one row. A message is looked at only while a
   * renderer is set and its content has a fenced code block. It hosts blocks
   * when it is an assistant message that names the block language (or, while
   * it streams, ends in a fence that may still name it) and the application
   * accepts it. Only then is anything withheld, and only those fences: any
   * other code block is code from the first paint. The code that finds and
   * hosts blocks loads the first time a message that names the language is
   * accepted, so a chat with no renderer, and answers with ordinary code,
   * never load it.
   *
   * A chat's first render never places a block, and a server never loads the
   * code: what a row shows first depends on its message alone, not on what
   * the page loaded before, so server markup and a browser's first render
   * agree. The blocks follow that render.
   */
  private ownedIntelligentUi(message: () => Message): Signal<ɵOwnedIntelligentUi | undefined> {
    let row: ɵIntelligentUiRow | undefined;
    return computed(() => {
      const renderer = this.intelligentUi();
      const current = message();
      const content: unknown = current.content;
      if (!renderer || typeof content !== 'string' || !FENCE.test(content)) {
        // A message looked at again starts over, as its renderers do.
        row = undefined;
        return undefined;
      }
      const rendered = this.renderedOnce();
      const runtime = rendered ? intelligentUiRuntime() : undefined;
      // The loaded code asks the application itself.
      if (runtime) return (row ??= runtime())(renderer, current, this.intelligentUiLabels());
      row = undefined;
      // Without the code a fence stays ordinary code.
      if (runtime === null) return undefined;
      const hosts = hostsIntelligentUi(current, content, renderer);
      if (!hosts) return undefined;
      if (rendered && hosts === 'named') void loadIntelligentUi();
      return pendingIntelligentUi(content);
    });
  }

  private ownedMarkdownPresentation(
    content: string, classifier: ContentClassifier, interactive: ɵOwnedIntelligentUi | undefined,
  ): OwnedMarkdownPresentation {
    const type = classifier.type();
    const spec = classifier.spec();
    return {
      content, type,
      // Only a tree whose root element has a type reaches the template, so
      // JSON that is not a spec never asks for the renderer or the catalog.
      spec: renderableSpec(spec) ? spec : null,
      a2uiSource: classifier.a2uiSource(),
      copyText: interactive ? interactive.copyText : content,
    };
  }

  private refreshOwnedMarkdownPresentation(context: OwnedMarkdownRowContext, content: string, classifier: ContentClassifier): boolean {
    const next = this.ownedMarkdownPresentation(content, classifier, context.interactive?.());
    const prior = context.presentation;
    if (prior.content === next.content && prior.type === next.type && prior.spec === next.spec
      && prior.a2uiSource === next.a2uiSource && prior.copyText === next.copyText) return false;
    Object.assign(prior, next);
    return true;
  }

  private removeOwnedMarkdownBody(id: string): void {
    this.ownedMarkdownBodies.get(id)?.bridge?.destroy();
    this.ownedMarkdownBodies.delete(id);
  }

  protected ownedMarkdownBodyFor(id: string): OwnedMarkdownContext {
    return this.ownedMarkdownBodies.get(id)!.context;
  }

  protected ownedMarkdownPresentationFor(id: string): OwnedMarkdownPresentation {
    const row = this.ownedMarkdownBodies.get(id);
    if (!row) throw new Error('Owned markdown presentation is unavailable');
    return row.context.presentation;
  }

  /**
   * The classifier that decides how a message's content is shown. Only an
   * assistant message is classified. Pass the message's `role`: with any
   * other role the content is plain Markdown whatever it holds, so text the
   * assistant did not write can never become a surface. Without a role the
   * message is taken to be the assistant's.
   */
  classifyMessage(
    content: string,
    message: Pick<Message, 'id' | 'delivery'> & { readonly role?: Message['role'] },
  ): ContentClassifier {
    const generation = message.delivery.generation;
    const plain = message.role !== undefined && message.role !== 'assistant';
    let entry = this.classifiers.get(message.id);
    if (!entry || entry.generation !== generation || entry.plain !== plain) {
      entry?.classifier.dispose();
      entry = {
        generation, plain,
        classifier: plain ? createPlainContentClassifier() : createContentClassifier(),
      };
      this.classifiers.set(message.id, entry);
    }
    const phase = message.delivery.phase;
    if (entry.content !== content || entry.phase !== phase) {
      entry.classifier.update(content, phase);
      entry.content = content;
      entry.phase = phase;
    }
    return entry.classifier;
  }

  protected markdownDocumentFor(
    content: string,
    message: Pick<Message, 'id' | 'delivery'>,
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

  clearClassifiers(): void {
    this.markdownMessages = undefined;
    for (const key of this.ownedMarkdownBodies.keys()) this.removeOwnedMarkdownBody(key);
    for (const [, entry] of this.classifiers) {
      entry.classifier.dispose();
    }
    this.classifiers.clear();
    this.markdownDocuments.clear();
    this.activityContexts.clear();
  }

  onSpecEvent(event: RenderEvent, messageIndex: number): void {
    this.renderEvent.emit({ messageIndex, event });
  }

  /**
   * Forwards a render event bubbled up from a `<chat-tool-views>` component
   * (a client-declared `view`/`ask` tool's rendered UI) to the client-tools
   * coordinator. The coordinator resolves the matching pending `ask` tool call
   * when the event is a `result`. No-op when no client tools are wired.
   */
  protected onClientToolEvent(event: RenderEvent, toolCallId?: string): void {
    const coord = this.coordinator();
    if (!coord) return;
    let agentRef: ReturnType<typeof this.agent>;
    try { agentRef = this.agent(); } catch { return; }
    coord.handleRenderEvent(agentRef, event, toolCallId);
  }

  private readonly pendingA2ui = signal<{ agent: Agent; threadId: string | null } | undefined>(undefined);
  private readonly a2uiDisabled = computed(() => {
    const agent = this.agent();
    const pending = this.pendingA2ui();
    return isAgentRunning(agent) || isAgentInputBlocked(agent) ||
      (pending?.agent === agent && pending.threadId === agent.threadId());
  });

  onA2uiAction(message: object): void {
    if (this.a2uiDisabled()) return;
    const agent = this.agent();
    // Acquire before submit. The agent may publish its running state later.
    const pending = { agent, threadId: agent.threadId() };
    this.pendingA2ui.set(pending);
    const release = () => this.pendingA2ui.update(current => current === pending ? undefined : current);
    try {
      void agent.submit({ message: JSON.stringify(message) }).then(release, release);
    } catch (error) {
      release();
      throw error;
    }
  }

  onA2uiEvent(event: RenderEvent, messageIndex: number, surfaceId: string): void {
    this.renderEvent.emit({ messageIndex, surfaceId, event });
  }

  /** Stable callbacks for the A2UI renderer's inputs. */
  protected readonly submitA2uiAction = (message: object): void => this.onA2uiAction(message);
  protected readonly emitA2uiEvent = (event: RenderEvent, messageIndex: number, surfaceId: string): void =>
    this.onA2uiEvent(event, messageIndex, surfaceId);

  /**
   * Regenerate the assistant response at the given message index, through
   * `agent.regenerate(messageId)`. The control is offered only while the agent
   * has that command.
   */
  onRegenerate(messageIndex: number): void {
    const agent = this.agent();
    const message = agent.messages()[messageIndex];
    if (!message || !agent.regenerate) return;
    this.repin();
    // A rejected regeneration (during a run, say) is not an unhandled failure.
    agent.regenerate(message.id).catch(() => undefined);
    this.regenerate.emit();
  }

  /**
   * True when the user message can be edited: the agent has `edit`, the
   * message is finished, and its content is text alone (no image or other
   * non-text part, and no A2UI action shown as a label).
   */
  protected canEditMessage(agent: Agent, message: Message): boolean {
    if (!agent.edit || message.role !== 'user') return false;
    if (message.delivery?.phase === 'streaming') return false;
    if (typeof message.content !== 'string') return false;
    if (message.blocks?.some((block) => block.type !== 'text')) return false;
    return a2uiActionLabel(message.content) === null;
  }

  /**
   * True when sending an edit of this message drops later turns for good: the
   * session can edit but keeps no versions, and a later user message exists.
   */
  protected editDropsLaterTurns(agent: Agent, messages: readonly Message[], messageId: string): boolean {
    if (!agent.edit || agent.selectVersion) return false;
    const users = userMessages(messages);
    const index = users.findIndex((message) => message.id === messageId);
    return index >= 0 && index < users.length - 1;
  }

  /** Opens the inline editor for a user message, closing any other. */
  onEditOpen(messageId: string): void {
    this.editDraft.set(null);
    this.editingMessageId.set(messageId);
  }

  /** Closes the editor without editing and returns focus to its Edit button. */
  onEditCancel(messageId: string): void {
    if (this.editingMessageId() !== messageId) return;
    this.editingMessageId.set(null);
    this.editDraft.set(null);
    this.focusAfterRender(() =>
      this.userRow(messageId)
        ?.querySelector<HTMLElement>('button[aria-label="Edit message"]'),
    );
  }

  /**
   * Sends an edited user message through `agent.edit(messageId, content)` and
   * moves focus to the edited message. A session may give the new message a
   * new id, so focus follows the row's position among the user messages, and
   * the row shows the edited text until the session replaces it. Refused
   * while the agent runs or input is blocked, with the editor (and its text)
   * left open. When the session refuses the edit, the editor opens again on
   * the message with the text kept. `edit` is emitted when the edited run
   * finishes, whatever its outcome; not for an edit the session refused.
   */
  onEditSend(messageId: string, content: string): void {
    const agent = this.agent();
    if (!agent.edit || isAgentRunning(agent) || isAgentInputBlocked(agent)) return;
    const position = userMessages(agent.messages()).findIndex(message => message.id === messageId);
    this.editingMessageId.set(null);
    this.editDraft.set(null);
    const wasPinned = this.pinned();
    this.repin();
    const pending = { messageId, content, position };
    this.pendingEditRowId = messageId;
    this.pendingEdit.set(pending);
    const settled = () => {
      if (this.pendingEdit() !== pending) return;
      // The run may end before the next render: follow a replaced row first.
      this.followEditedRow(position);
      this.pendingEdit.set(null);
    };
    agent.edit(messageId, content).then(() => {
      settled();
      this.edit.emit({ messageId, content });
      // An edited turn kept as a version starts with a new user message, so a
      // new switcher mounts and announces nothing: the chat announces it.
      const editedId = this.userId(position);
      const entry = editedId !== undefined && editedId !== messageId ? this.agent().versions()?.[editedId] : undefined;
      if (entry) this.announce(`Showing version ${entry.index + 1} of ${entry.count}`);
    }, () => {
      settled();
      // A refused edit is not an unhandled failure: the editor opens again
      // on the message, holding the text, so nothing typed is lost.
      if (this.editingMessageId() !== null) return;
      if (!this.agent().messages().some((message) => message.id === messageId)) return;
      this.pinned.set(wasPinned);
      this.editDraft.set(content);
      this.editingMessageId.set(messageId);
    });
    this.focusAfterRender(() => this.userRow(this.userId(position)));
  }

  /**
   * Moves focus to the user message at `position` of a pending edit when the
   * session has put a new message there since focus last went to it, unless
   * the person has moved focus elsewhere.
   */
  private followEditedRow(position: number): void {
    const id = this.userId(position);
    if (id === undefined || id === this.pendingEditRowId) return;
    this.pendingEditRowId = id;
    this.focusAfterRender(() => {
      const active = this.composerDocument.activeElement;
      if (active && active !== this.composerDocument.body && active.isConnected) return null;
      return this.userRow(id);
    });
  }

  /** Shows another version of a turn through `agent.selectVersion(messageId, index)`. */
  onSelectVersion(messageId: string, index: number): void {
    const agent = this.agent();
    if (!agent.selectVersion) return;
    const count = agent.versions()?.[messageId]?.count;
    const current = agent.versions()?.[messageId]?.index ?? index;
    const direction = index < current ? 'previous' : 'next';
    const position = userMessages(agent.messages()).findIndex(message => message.id === messageId);
    agent.selectVersion(messageId, index).then(() => {
      this.followVersionSwitch(position, direction);
      // The switcher announces a change of version it sees itself. When the
      // version on screen begins with a user message of another id, a new
      // switcher takes its place and announces nothing, so the chat does.
      if (count !== undefined && !this.agent().versions()?.[messageId]) {
        this.announce(`Showing version ${index + 1} of ${count}`);
      }
      // A refused selection is not an unhandled failure. The version on screen
      // stays, and the status region says so.
    }, () => this.announce('That version cannot be shown.'));
  }

  /**
   * Keeps focus in the switcher after a switch. The switch can replace the
   * switcher it was made from (the version starts with another user message)
   * or disable the button that made it (the last version), and focus falls to
   * the page: it moves to the switcher at the same position, on the button in
   * the same direction when it can be used, else the other one. Focus the
   * person moved elsewhere stays there.
   */
  private followVersionSwitch(position: number, direction: 'previous' | 'next'): void {
    this.focusAfterRender(() => {
      const active = this.composerDocument.activeElement;
      const lost = !active || active === this.composerDocument.body || !active.isConnected
        || (active as HTMLButtonElement).disabled === true;
      if (!lost) return null;
      const row = this.userRow(this.userId(position));
      const group = row?.querySelector<HTMLElement>('chat-message-versions');
      if (!group) return row;
      const button = (name: string) => group.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
      const [first, second] = direction === 'previous'
        ? [button('Previous version'), button('Next version')]
        : [button('Next version'), button('Previous version')];
      return first && !first.disabled ? first : second && !second.disabled ? second : row;
    });
  }

  /**
   * Puts text in the polite status region. Cleared first and set a task later,
   * so the same text announced twice in a row is read twice.
   */
  private announce(text: string): void {
    this.runAnnouncement.set('');
    setTimeout(() => this.runAnnouncement.set(text), 0);
  }

  private userId(position: number): string | undefined {
    return userMessages(this.agent().messages())[position]?.id;
  }

  /** Only a subset of the transcript may be mounted, and editors replace rows. */
  private userRow(id: string | undefined): HTMLElement | undefined {
    const rows = this.scrollContainer()?.nativeElement.querySelectorAll<HTMLElement>('chat-message[data-role="user"]');
    return Array.from(rows ?? []).find(row => row.dataset['messageId'] === id);
  }

  private focusAfterRender(target: () => HTMLElement | null | undefined): void {
    afterNextRender(() => target()?.focus(), { injector: this.injector });
  }

  onRate(message: unknown, value: 'up' | 'down'): void {
    const idx = this.agent().messages().indexOf(message as never);
    this.rate.emit({ messageIndex: idx, rating: value });
  }

  onRatingChange(message: Message, rating: 'up' | 'down' | null): void {
    this.ratingChange.emit({ messageIndex: this.agent().messages().indexOf(message), rating });
  }

  onCopy(message: unknown, content: string): void {
    const idx = this.agent().messages().indexOf(message as never);
    this.messageCopy.emit({ messageIndex: idx, content });
  }

  // Keep the composition's protected helpers private to its own row template.
  protected readonly transcriptContext = {
    host: this as ChatComponent,
    followIfPinned: () => this.followIfPinned(),
    pinned: this.pinned,
    running: this.running,
    // Only the controls subscribe. A run transition must not refresh every row.
    actionsDisabled: computed(() => this.running() || this.inputBlocked()),
    trailingPlan: this.trailingPlan,
    a2uiDisabled: this.a2uiDisabled,
    submitA2uiAction: this.submitA2uiAction,
    emitA2uiEvent: this.emitA2uiEvent,
    hasApprovalRecords: this.hasApprovalRecords,
    editingMessageId: this.editingMessageId,
    editDraft: this.editDraft,
    pendingEdit: this.pendingEdit,
    humanContent: this.humanContent.bind(this),
    previousRole: (messages: readonly Message[], index: number) => this.previousRole(messages, index),
    ownedMarkdownBodyFor: (id: string) => this.ownedMarkdownBodyFor(id),
    ownedMarkdownPresentationFor: this.ownedMarkdownPresentationFor.bind(this),
    activityContextFor: this.activityContextFor.bind(this),
    reasoningRunStart: this.reasoningRunStart.bind(this),
    reasoningRun: this.reasoningRun.bind(this),
    onClientToolEvent: this.onClientToolEvent.bind(this),
    approvalRecordsAfter: this.approvalRecordsAfter.bind(this),
    canEditMessage: this.canEditMessage.bind(this),
    editDropsLaterTurns: this.editDropsLaterTurns.bind(this),
  };
}
