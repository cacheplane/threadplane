'use client';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AgentSession, AgentSnapshot } from '@threadplane/core';
import type { MessageContent } from '@threadplane/content/messages';
import { useAgent } from '../use-agent.js';
import {
  ChatInput,
  type ChatInputHandle,
  type ChatInputProps,
} from './chat-input.js';
import {
  useClientToolCalls,
  usePendingClientToolCalls,
  type ChatClientTools,
} from './client-tools.js';
import { ChatError, offersRetry } from './error.js';
import { focusLost } from './internal/focus-lost.js';
import { answerUiMemory } from './internal/answer-ui-memory.js';
import { useMessageContent } from './internal/use-message-content.js';
import {
  ChatLifecycleContext,
  createChatLifecycleStore,
  type ChatLifecycle,
} from './lifecycle.js';
import {
  MessageList,
  repeatsToolFailure,
  type MessageListProps,
} from './message-list.js';
import { ScrollBubble } from './scroll-bubble.js';
import {
  useSessionInterrupts,
  type RenderInterrupt,
} from './session-interrupts.js';
import { sessionSubagents } from './session-subagents.js';
import { useOptionalAgentSession } from '../agent-provider.js';
import {
  TranscriptHostContext,
  type TranscriptHost,
} from './internal/transcript-host.js';
import { Select, type SelectOption } from './select.js';
import { ThreadSelection, type ThreadListItem } from './thread-list.js';
import { classNames } from './internal/class-names.js';

/** Supplies an app-owned agent session, optional transcript projector, and message/composer presentation options. */
export interface ChatProps
  extends Pick<
    ChatInputProps,
    | 'label'
    | 'placeholder'
    | 'hint'
    | 'submitOnEnter'
    | 'disabled'
    | 'runningHint'
  > {
  /**
   * App-owned session. Chat observes and dispatches; it never disposes it.
   * Leave it out inside an `AgentProvider` to use the provider's session.
   */
  readonly session?: AgentSession;
  /** Accessible name of the transcript region when a page contains multiple chats. */
  readonly conversationLabel?: string;
  /** App-owned projection; reused across remounts and never disposed by Chat. */
  readonly content?: MessageContent;
  /** Must be referentially stable; see `MessageListProps.renderMessage`. */
  readonly renderMessage?: MessageListProps['renderMessage'];
  readonly className?: string;
  readonly groupRelatedTools?: MessageListProps['groupRelatedTools'];
  /** Generative UI dispatcher tools whose rows stay hidden; see `MessageListProps.genuiToolNames`. Keep stable. */
  readonly genuiToolNames?: MessageListProps['genuiToolNames'];
  readonly toolLabel?: MessageListProps['toolLabel'];
  /** App-authored confirmed result previews, or `status: 'failed'` to show a completed call as failed; execution and business confirmation remain app-owned. */
  readonly toolOutcome?: MessageListProps['toolOutcome'];
  /** App-owned rich result or action per tool call; execution and retry intent remain app-owned. Keep stable. */
  /** App-owned presentation for one tool call; see `MessageListProps.renderToolCall`. Keep stable. */
  readonly renderToolCall?: MessageListProps['renderToolCall'];
  readonly renderToolResult?: MessageListProps['renderToolResult'];
  /**
   * Interactive client tools from `createClientTools`. While one of its calls waits for the person,
   * its view is drawn below the message's tool calls and the call keeps its row; the answer
   * becomes the tool result, the view goes, and focus moves to the next view still waiting, or to
   * the composer when none is. The app passes `clientTools.tools` to the session; Chat never runs a tool. Off unless set.
   */
  readonly clientTools?: ChatClientTools;
  /**
   * Child agents shown as subagent cards in place of the tool calls that started them. Keep stable.
   * Left unset, Chat shows the child agents the session reports in `snapshot.subagents`. Pass a list,
   * which may be empty, to show that instead.
   */
  readonly subagents?: MessageListProps['subagents'];
  /** Application-owned handler for a retry declared by `toolOutcome`; Chat never re-runs a call. Keep stable. */
  readonly onToolRetry?: MessageListProps['onToolRetry'];
  /**
   * Handles Retry on a retryable error. Without it, Retry calls the session's
   * own `retry`, which sends again only what the backend shows never ran.
   */
  readonly onRetry?: () => void;
  /**
   * App-owned content in a bar above the transcript, such as a title and
   * actions. It steps aside while the `welcome` greeting shows. Off unless set.
   */
  readonly header?: ReactNode;
  /**
   * Conversations listed in a sidebar beside the chat, on viewports at least
   * 768px wide. Passing the prop, even as an empty array, wraps the chat in a
   * `tp-chat-shell` row; the sidebar appears once there are conversations.
   * For row actions, projects or a collapsible sidebar, compose `ChatSidenav`
   * instead.
   */
  readonly threads?: readonly ThreadListItem[];
  /** The conversation marked as current in the `threads` sidebar. */
  readonly activeThreadId?: string | null;
  /** Called with the chosen conversation's ID; the app switches sessions. */
  readonly onThreadSelect?: (threadId: string) => void;
  /** App-owned notice above the composer; see `ChatInputProps.banner`. */
  readonly inputBanner?: ChatInputProps['banner'];
  /** App-owned content above the input surface; see `ChatInputProps.attachments`. */
  readonly inputAttachments?: ChatInputProps['attachments'];
  /**
   * A pending approval, such as an `ApprovalCard`, shown at the end of the transcript. While it is
   * set, the composer reads "Answer the approval to continue"; once it clears, focus returns to the
   * composer. The app decides when it is pending and what answering does.
   */
  readonly approval?: ReactNode;
  /**
   * Draws each interrupt the session reports in `snapshot.interrupts`, in the place `approval`
   * takes. Chat shows nothing for an interrupt by itself: return the card, and call
   * `respond.resolve(value)` or `respond.cancel()` from it. Chat holds each answer until every
   * pending interrupt has one, then sends them together with `session.resume`. Which value answers
   * an interrupt is the backend's contract, so it stays with the app. Ignored while `approval` is
   * set, and on a session with no `resume`. Off unless set.
   */
  readonly renderInterrupt?: RenderInterrupt;
  /**
   * Called when `session.resume` rejects an answer sent from `renderInterrupt`; the interrupts can
   * then be answered again. Left unset, the failure is reported as an unhandled error.
   */
  readonly onInterruptError?: (error: unknown) => void;
  /** Answered approvals as one-line records in the transcript; see `MessageListProps.approvalRecords`. */
  readonly approvalRecords?: MessageListProps['approvalRecords'];
  /**
   * Built-in Copy and rating under finished assistant messages; see `MessageListProps.messageActions`.
   * A session with `regenerate` adds Regenerate, and one with `edit` adds Edit under user messages,
   * unless the object supplies `onRegenerate` or `onEdit` to handle them itself. Keep stable.
   */
  readonly messageActions?: MessageListProps['messageActions'];
  /**
   * Called with `snapshot.branch` each time it changes, as after the person
   * switches to another version of a turn. Not called for the initial value.
   * When the session is replaced while a branch was shown, called with the
   * new session's branch, `undefined` on its default path. Save it to restore
   * the same versions later.
   */
  readonly onBranchChange?: (branch: string | undefined) => void;
  /** Typesets math in message text; see `MessageListProps.math`. Keep stable. */
  readonly math?: MessageListProps['math'];
  /** Generated UI rendered from assistant messages in the transcript; see `MessageListProps.generativeUi`. Keep stable. Answer UI blocks are on unless `answerUi` is `false`. */
  readonly generativeUi?: MessageListProps['generativeUi'];
  /** Replaces how chosen Markdown node types render; see `MessageListProps.markdownComponents`. Define it outside render. */
  readonly markdownComponents?: MessageListProps['markdownComponents'];
  /** Replaces an assistant message's reasoning and tool-call area; see `MessageListProps.renderMessageActivity`. Keep stable. */
  readonly renderMessageActivity?: MessageListProps['renderMessageActivity'];
  /** One reasoning disclosure per multi-step turn; see `MessageListProps.mergeReasoning`. Defaults to true. */
  readonly mergeReasoning?: MessageListProps['mergeReasoning'];
  /** Shows an A2UI action sent as a user message by its label; see `MessageListProps.a2uiActionLabels`. Defaults to true. */
  readonly a2uiActionLabels?: MessageListProps['a2uiActionLabels'];
  /**
   * The waiting indicator in the transcript; see `MessageListProps.typingIndicator`. Pass
   * `{ announce: false }` when the app already announces progress, such as a status in
   * `inputFooter`, so the run is not read twice.
   */
  readonly typingIndicator?: MessageListProps['typingIndicator'];
  /**
   * Replaces the typing indicator between a submit and the run's first
   * assistant message, which can be long when the first model call is slow.
   * It receives the current run's messages (those after the last user message)
   * and renders in a polite status region after the last message. Once an
   * assistant message arrives it leaves, and the message's own reasoning and
   * tool area takes over. Define it outside render or keep it stable.
   */
  readonly renderRunActivity?: (context: ChatRunActivityContext) => ReactNode;
  /** App-owned content before the draft; see `ChatInputProps.leading`. */
  readonly inputLeading?: ChatInputProps['leading'];
  /** App-owned controls before Stop and Send; see `ChatInputProps.trailing`. */
  readonly inputTrailing?: ChatInputProps['trailing'];
  /** App-owned content below the composer; see `ChatInputProps.footer`. */
  readonly inputFooter?: ChatInputProps['footer'];
  /**
   * A model picker in the composer, before `inputTrailing`. The app owns the
   * value: `onValueChange` reports a choice and nothing is sent to the session,
   * so pass the chosen model to your backend yourself. Hidden while `options`
   * is empty. Off unless set.
   */
  readonly modelPicker?: ChatModelPicker;
  /**
   * A greeting shown while the conversation is empty: a centred title above the
   * composer and optional suggestions below it. `true` uses the default title;
   * an object replaces the title (null omits it) and adds `suggestions`, such as
   * `WelcomeSuggestion` buttons the application handles. It leaves when the
   * first message, a run, an error or a pending approval appears, and the
   * composer keeps its draft and focus through that change. Off unless set.
   */
  readonly welcome?:
    | boolean
    | { readonly title?: ReactNode; readonly suggestions?: ReactNode };
  /**
   * Says how a run ended. After a stopped run, "Response stopped" stands at the
   * end of the transcript where the reply would have been, until the next run.
   * A polite status region also reads "Response stopped." or "Response
   * complete." when a run ends; a run that ends in an error or a pending
   * `approval` is left to those to announce. Off unless set.
   */
  readonly runStatus?: boolean;
  /**
   * Called with the chat's lifecycle each time one of its values changes,
   * starting with `componentReady` after mount. Content rendered inside the
   * chat reads the same values with `useChatLifecycle`.
   */
  readonly onLifecycleChange?: (lifecycle: ChatLifecycle) => void;
}

/** What `renderRunActivity` receives while a run has no assistant message yet. */
export interface ChatRunActivityContext {
  /** The current run's messages: every message after the last user message. */
  readonly messages: AgentSnapshot['messages'];
}

/** The options, controlled value and labels of the composer's model picker. */
export interface ChatModelPicker {
  readonly options: readonly SelectOption[];
  /** The chosen option's value; one that matches no option shows `placeholder`. */
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** Names the list for assistive technology. Defaults to "Model". */
  readonly label?: string;
  /** Shown while no option matches `value`. Defaults to "Choose a model". */
  readonly placeholder?: string;
  readonly disabled?: boolean;
}

const ignore = () => undefined;
const always = () => true;
const never = () => false;

/** Holds the open state so the app controls only the value. */
function ModelPicker({
  options,
  value,
  onValueChange,
  label = 'Model',
  placeholder = 'Choose a model',
  disabled,
}: ChatModelPicker) {
  const [open, setOpen] = useState(false);
  return (
    <Select
      className="tp-chat__model-picker"
      options={options}
      value={value}
      onValueChange={(next) => onValueChange(next)}
      open={open}
      onOpenChange={setOpen}
      label={label}
      placeholder={placeholder}
      disabled={disabled}
    />
  );
}

/** Transcript, error and composer wired to an app-owned `AgentSession`, or to the nearest `AgentProvider`'s. */
export function Chat({
  session: ownSession,
  conversationLabel = 'Conversation',
  content,
  renderMessage,
  className,
  groupRelatedTools,
  genuiToolNames,
  toolLabel,
  toolOutcome,
  renderToolCall,
  renderToolResult,
  clientTools,
  subagents,
  onToolRetry,
  onRetry,
  header,
  threads,
  activeThreadId,
  onThreadSelect = ignore,
  inputBanner,
  inputAttachments,
  inputLeading,
  inputTrailing,
  inputFooter,
  modelPicker,
  approval: ownApproval,
  renderInterrupt,
  onInterruptError,
  approvalRecords,
  messageActions,
  math,
  generativeUi,
  markdownComponents,
  mergeReasoning,
  a2uiActionLabels,
  renderMessageActivity,
  typingIndicator,
  renderRunActivity,
  welcome,
  runStatus = false,
  onLifecycleChange,
  onBranchChange,
  ...input
}: ChatProps) {
  // Always read, so the hook order is the same with or without a session.
  const provided = useOptionalAgentSession();
  const session = ownSession ?? provided;
  if (!session)
    throw new Error(
      'Chat needs a session prop, or an <AgentProvider> above it.'
    );
  const snapshot = useAgent(session);
  const running = snapshot.status === 'running';
  const lifecycleChanged = useRef(onLifecycleChange);
  lifecycleChanged.current = onLifecycleChange;
  const [lifecycle] = useState(() =>
    createChatLifecycleStore((next) => lifecycleChanged.current?.(next))
  );
  // Another session is another conversation: its counts start again.
  useEffect(() => {
    lifecycle.set({
      componentReady: true,
      messageCount: 0,
      inputSubmittedAt: null,
    });
  }, [lifecycle, session]);
  // A polite status for versions a switcher cannot announce itself: one that
  // mounts with a new user message after a selection or an edit. Cleared first
  // and set a task later, so the same text twice in a row is read twice.
  const [versionStatus, setVersionStatus] = useState<{
    readonly session: AgentSession;
    readonly text: string;
  } | null>(null);
  const versionStatusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  useEffect(() => () => clearTimeout(versionStatusTimer.current), []);
  const announceVersion = useCallback(
    (owner: AgentSession, text: string) => {
      setVersionStatus(null);
      clearTimeout(versionStatusTimer.current);
      versionStatusTimer.current = setTimeout(
        () => setVersionStatus({ session: owner, text }),
        0
      );
    },
    []
  );
  // A provider's session can gain its optional commands after the chat mounts,
  // when its backend loads on demand: these flags make the memos below follow.
  const canRegenerate = session.regenerate !== undefined;
  const canEdit = session.edit !== undefined;
  const canSelectVersion = session.selectVersion !== undefined;
  // The list's way to its latest content. A turn the person starts here shows
  // even if the session never reports it running.
  const scrollToLatest = useRef<() => void>(ignore);
  // A session that can regenerate or edit gets the built-in action, unless the
  // app handles it itself. Built-in actions stay off until `messageActions` is set.
  const actions = useMemo(() => {
    if (!messageActions) return messageActions;
    const own = messageActions === true ? {} : messageActions;
    const regenerate = canRegenerate && !own.onRegenerate;
    const edit = canEdit && !own.onEdit;
    if (!regenerate && !edit) return messageActions;
    return {
      ...own,
      ...(regenerate && {
        onRegenerate: (messageId: string) => {
          scrollToLatest.current();
          // The button goes away with the answer. A pointer press leaves focus
          // alone: a touch keyboard would cover the new one.
          if (keyboardFocus()) composer.current?.focus();
          session.regenerate?.(messageId).catch(ignore);
        },
      }),
      ...(edit && {
        onEdit: (messageId: string, text: string) => {
          const current = session.getSnapshot();
          if (current.status === 'running' || current.inputBlocked) return;
          const position = promptsOf(current).findIndex(
            (message) => message.id === messageId
          );
          // A refused edit rejects to the list, which opens the editor again.
          return session.edit?.(messageId, text).then(() => {
            // An edited turn kept as a version starts with a new user message,
            // so a new switcher mounts and announces nothing: the chat does.
            const editedId = promptsOf(session.getSnapshot())[position]?.id;
            const entry =
              editedId !== undefined && editedId !== messageId
                ? session.getSnapshot().versions?.[editedId]
                : undefined;
            if (entry) announceVersion(session, versionText(entry));
          });
        },
      }),
    };
  }, [messageActions, canRegenerate, canEdit, session, announceVersion]);
  // Shows another version of a turn through `session.selectVersion`.
  const selectVersion = useMemo(
    () =>
      canSelectVersion
        ? (messageId: string, index: number) => {
            const count = session.getSnapshot().versions?.[messageId]?.count;
            session.selectVersion?.(messageId, index).then(() => {
              // The switcher announces a change of version it sees itself. When
              // the version on screen begins with a user message of another id,
              // a new switcher takes its place and announces nothing, so the chat does.
              if (
                count !== undefined &&
                !session.getSnapshot().versions?.[messageId]
              )
                announceVersion(session, versionText({ index, count }));
              // A refused selection is not an unhandled failure. The version on
              // screen stays, and the status region says so.
            }, () => announceVersion(session, 'That version cannot be shown.'));
          }
        : undefined,
    [canSelectVersion, session, announceVersion]
  );
  // Each change of the selected branch after the first read, per session.
  const branchChanged = useRef(onBranchChange);
  branchChanged.current = onBranchChange;
  const branch = snapshot.branch;
  const seenBranch = useRef({ session, branch });
  useEffect(() => {
    const seen = seenBranch.current;
    seenBranch.current = { session, branch };
    // With another session, a branch shown before is gone.
    if (
      seen.branch !== branch &&
      (seen.session === session || seen.branch !== undefined)
    )
      branchChanged.current?.(branch);
  }, [session, branch]);
  // Stable so the current transcript row keeps its memo while work runs.
  const tracksStop = useRef(runStatus);
  tracksStop.current = runStatus;
  const [stopped, setStopped] = useState<StoppedTurn | null>(null);
  const [announcement, setAnnouncement] = useState<{
    readonly session: AgentSession;
    readonly text: string;
  } | null>(null);
  const stop = useCallback(() => {
    if (tracksStop.current) {
      // The prompt identifies the turn: message ids can change when history reloads after a stop.
      const users = promptsOf(session.getSnapshot());
      const prompt = users[users.length - 1];
      setStopped(
        prompt
          ? { session, userCount: users.length, prompt: prompt.content }
          : null
      );
    }
    session.stop().catch(ignore);
  }, [session]);
  // Answering removes the approval and its focused button; continue in the
  // composer. An app that disables the composer while the answered run goes on
  // gets focus there as soon as it is enabled again.
  const composer = useRef<ChatInputHandle>(null);
  // The session's own pending interrupts, unless the app supplies the approval.
  const asks = useSessionInterrupts(
    session,
    snapshot.interrupts,
    ownApproval === undefined ? renderInterrupt : undefined,
    onInterruptError
  );
  const approval = ownApproval === undefined ? asks : ownApproval;
  const pending =
    approval !== undefined && approval !== null && approval !== false;
  const disabled = input.disabled ?? false;
  // An answered client tool leaves the transcript the same way.
  const renderPrompt = useClientToolCalls(clientTools);
  const waiting = usePendingClientToolCalls(clientTools).length;
  const asked = waiting > 0;
  const awaited = pending || asked;
  const hadApproval = useRef(awaited);
  // 'if lost' after Retry or Check status: the button may stay with its error.
  const focusOwed = useRef<boolean | 'if lost'>(false);
  const error = snapshot.error;
  useEffect(() => {
    if (hadApproval.current && !awaited) focusOwed.current = true;
    if (awaited) focusOwed.current = false;
    hadApproval.current = awaited;
    if (focusOwed.current && !disabled) {
      if (focusOwed.current === true || focusLost()) composer.current?.focus();
      focusOwed.current = false;
    }
  }, [awaited, disabled, error]);
  // One of several asks ended and took its focused control with it: continue in
  // the next one still waiting, unless focus already sits somewhere else.
  const root = useRef<HTMLDivElement>(null);
  const hadWaiting = useRef(waiting);
  useEffect(() => {
    const fewer = waiting > 0 && waiting < hadWaiting.current;
    hadWaiting.current = waiting;
    if (!fewer || !focusLost()) return;
    root.current
      ?.querySelector<HTMLElement>(
        '[data-tool-prompt] :is(button, input, select, textarea, a[href], [tabindex]):not(:disabled, [tabindex="-1"])'
      )
      ?.focus();
  }, [waiting]);
  // A custom renderMessage draws every row, so its blocks stay in the text
  // unless the app asks for them.
  const answerUi = generativeUi?.answerUi ?? (renderMessage ? false : {});
  const accepts = answerUi ? answerUi.accepts : never;
  const rows = useMessageContent(
    snapshot,
    session,
    content,
    accepts ?? always,
    answerUi ? answerUi.parts : undefined
  );
  // Follows every snapshot, whatever the options are now. An app that
  // authorizes, here or in its projector, has decided what runs.
  const memory = answerUiMemory(session, snapshot);
  const asksToRun = content || accepts ? undefined : memory;
  const answerUiControls = answerUi ? session.answerUiControls : undefined;
  const inputBlocked = snapshot.inputBlocked !== undefined;
  const transcriptHost = useMemo<TranscriptHost>(
    () => ({
      focusComposer: () => composer.current?.focus(),
      inputBlocked,
      answerUi: asksToRun,
      answerUiControls,
      answerUiSession: sessionKey(memory),
    }),
    [inputBlocked, asksToRun, answerUiControls, memory]
  );
  // A failed call already shows these words, and the notice would add no action or detail of its own.
  // A custom renderMessage owns that display, so the notice stays whenever one is in use.
  const sessionRetry = session.retry;
  const retry =
    onRetry ??
    (sessionRetry &&
      (() => {
        sessionRetry.call(session).catch(ignore);
      }));
  // Acts on the error shown, as long as it is the session's.
  const recover = (action: (() => void) | undefined) =>
    action &&
    (() => {
      if (session.getSnapshot().error !== error) return;
      focusOwed.current = keyboardFocus() && 'if lost';
      action();
    });
  const repeated =
    !!error &&
    !renderMessage &&
    !error.detail &&
    error.recovery !== 'check' &&
    !(retry && offersRetry(error)) &&
    repeatsToolFailure(error.message, rows, toolOutcome);
  const greeting =
    welcome !== undefined &&
    welcome !== false &&
    rows.length === 0 &&
    !running &&
    !error &&
    !pending
      ? welcome === true
        ? {}
        : welcome
      : null;
  // A run the composer did not start still means a message was sent.
  useEffect(() => {
    if (running) lifecycle.set({ firstMessageSent: true });
  }, [lifecycle, running]);
  const showStopped =
    runStatus && !running && endedStopped(snapshot, session, stopped);
  // A new run clears the stopped turn and the last announcement, so a repeat is read again.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!runStatus) {
      wasRunning.current = false;
      return;
    }
    if (running) {
      if (wasRunning.current) return;
      wasRunning.current = true;
      setStopped(null);
      setAnnouncement(null);
      return;
    }
    if (!wasRunning.current) return;
    wasRunning.current = false;
    if (error || pending) return;
    setAnnouncement({
      session,
      text: showStopped ? 'Response stopped.' : 'Response complete.',
    });
  }, [runStatus, running, error, pending, showStopped, session]);
  const suggestions = greeting?.suggestions;
  // Choosing a suggestion removes the button that had focus; continue in the composer.
  const greeted = greeting !== null;
  const suggestionFocus = useRef(false);
  useEffect(() => {
    if (greeted || !suggestionFocus.current) return;
    suggestionFocus.current = false;
    composer.current?.focus();
  }, [greeted]);
  // The session's own child agents, unless the app supplies the cards.
  const children = subagents === undefined ? snapshot.subagents : undefined;
  const reported = useMemo(
    () =>
      children?.length
        ? sessionSubagents(children, { toolLabel, toolOutcome })
        : undefined,
    [children, toolLabel, toolOutcome]
  );
  // The run's messages keep their identity while only later snapshots change.
  const messages = snapshot.messages;
  const runMessages = useMemo(() => {
    let from = messages.length;
    while (from > 0 && messages[from - 1].role !== 'user') from--;
    return messages.slice(from);
  }, [messages]);
  const runActivity =
    renderRunActivity &&
    running &&
    !runMessages.some((message) => message.role === 'assistant')
      ? renderRunActivity({ messages: runMessages })
      : null;
  const chat = (
    <div
      ref={root}
      className={classNames('tp-chat', greeting && 'tp-chat--welcome', className)}
    >
      {greeting || header == null || header === false ? null : (
        <div className="tp-chat__header">{header}</div>
      )}
      {/* The composer below keeps its place and key, so it is never remounted. */}
      {greeting === null || greeting.title === null ? null : (
        <div className="tp-chat__welcome-title">
          {greeting.title === undefined ? (
            <h2>How can I help?</h2>
          ) : (
            greeting.title
          )}
        </div>
      )}
      <TranscriptHostContext.Provider value={transcriptHost}>
        <MessageList
          rows={rows}
          label={conversationLabel}
          renderMessage={renderMessage}
          groupRelatedTools={groupRelatedTools}
          genuiToolNames={genuiToolNames}
          toolLabel={toolLabel}
          toolOutcome={toolOutcome}
          renderToolCall={renderToolCall}
          renderToolCallPrompt={renderPrompt}
          renderToolResult={renderToolResult}
          subagents={subagents ?? reported}
          // A session child may name no tool call, as a LangGraph child graph does not.
          placeUnanchoredSubagents={subagents === undefined}
          onToolRetry={onToolRetry}
          plan={snapshot.plan}
          onStop={running ? stop : undefined}
          running={running}
          approvalRecords={approvalRecords}
          messageActions={actions}
          versions={snapshot.versions}
          onSelectVersion={selectVersion}
          math={math}
          generativeUi={generativeUi}
          markdownComponents={markdownComponents}
          mergeReasoning={mergeReasoning}
          a2uiActionLabels={a2uiActionLabels}
          renderMessageActivity={renderMessageActivity}
          typingIndicator={runActivity === null ? typingIndicator : false}
          renderScrollControl={(controls) => {
            scrollToLatest.current = controls.scrollToLatest;
            return controls.pinned ? null : (
              <ScrollBubble
                mode={running ? 'streaming' : 'idle'}
                onClick={() => {
                  controls.scrollToLatest();
                  controls.focus();
                }}
              />
            );
          }}
        >
          {runActivity === null ? null : (
            <div
              className="tp-chat__run-activity"
              role="status"
              aria-atomic="false"
            >
              {runActivity}
            </div>
          )}
          {pending ? approval : null}
          {showStopped ? (
            <p className="tp-chat__stopped">
              <svg
                viewBox="0 0 24 24"
                width="12"
                height="12"
                aria-hidden="true"
                focusable="false"
              >
                <rect
                  x="6"
                  y="6"
                  width="12"
                  height="12"
                  rx="2"
                  fill="currentColor"
                />
              </svg>
              Response stopped
            </p>
          ) : null}
        </MessageList>
      </TranscriptHostContext.Provider>
      <ChatError
        error={repeated ? undefined : error}
        className="tp-chat__error"
        onRetry={recover(retry)}
        onCheckStatus={recover(
          session.checkStatus &&
            (() => {
              session.checkStatus?.().catch(ignore);
            })
        )}
      />
      {session.selectVersion ? (
        <div className="tp-chat-sr-only" role="status">
          {versionStatus?.session === session ? versionStatus.text : ''}
        </div>
      ) : null}
      {runStatus ? (
        <div className="tp-chat-sr-only" role="status">
          {announcement?.session === session ? announcement.text : ''}
        </div>
      ) : null}
      <ChatInput
        ref={composer}
        key={sessionKey(session)}
        {...input}
        banner={inputBanner}
        attachments={inputAttachments}
        placeholder={
          pending ? 'Answer the approval to continue' : input.placeholder
        }
        leading={inputLeading}
        trailing={
          modelPicker && modelPicker.options.length > 0 ? (
            <>
              <ModelPicker {...modelPicker} />
              {inputTrailing}
            </>
          ) : (
            inputTrailing
          )
        }
        footer={inputFooter}
        busy={running}
        onSubmit={(text) => {
          lifecycle.set({
            firstMessageSent: true,
            messageCount: lifecycle.getSnapshot().messageCount + 1,
            inputSubmittedAt: Date.now(),
          });
          scrollToLatest.current();
          session.submit(text.trim()).catch(ignore);
        }}
        onStop={stop}
      />
      {suggestions === undefined ||
      suggestions === null ||
      suggestions === false ? null : (
        <div
          className="tp-chat__welcome-suggestions"
          onFocus={() => {
            suggestionFocus.current = true;
          }}
          onBlur={(event) => {
            // Focus that moves elsewhere on purpose is no longer ours to return.
            if (event.relatedTarget !== null) suggestionFocus.current = false;
          }}
        >
          {suggestions}
        </div>
      )}
    </div>
  );
  return (
    <ChatLifecycleContext.Provider value={lifecycle}>
      {/* The prop's presence, not its length, decides the wrapper, so a list that loads later never remounts the chat. */}
      {threads === undefined ? (
        chat
      ) : (
        <div className="tp-chat-shell">
          {threads.length > 0 ? (
            <aside className="tp-chat tp-chat-shell__sidebar">
              <ThreadSelection
                threads={threads}
                activeThreadId={activeThreadId}
                onSelect={onThreadSelect}
              />
            </aside>
          ) : null}
          {chat}
        </div>
      )}
    </ChatLifecycleContext.Provider>
  );
}

const versionText = (entry: { index: number; count: number }) =>
  `Showing version ${entry.index + 1} of ${entry.count}`;

/** True when the keyboard put focus where it is. */
const keyboardFocus = () =>
  !!document.activeElement?.matches(':focus-visible');

/** The person's own messages, in order. */
function promptsOf(snapshot: AgentSnapshot) {
  return snapshot.messages.filter((message) => message.role === 'user');
}

interface StoppedTurn {
  readonly session: AgentSession;
  readonly userCount: number;
  readonly prompt: string;
}

/** True when the latest turn ended because it was stopped, by the person here or by the adapter. */
function endedStopped(
  snapshot: ReturnType<AgentSession['getSnapshot']>,
  session: AgentSession,
  stopped: StoppedTurn | null
): boolean {
  const messages = snapshot.messages;
  const last = messages[messages.length - 1];
  const delivery = last?.role === 'assistant' ? last.delivery : undefined;
  if (delivery?.phase === 'complete' && delivery.outcome === 'aborted') {
    return true;
  }
  // A reply that completed after the stop, or another conversation, is not a stopped turn.
  if (
    !stopped ||
    stopped.session !== session ||
    (delivery?.phase === 'complete' && delivery.outcome === 'success')
  ) {
    return false;
  }
  const users = promptsOf(snapshot);
  const prompt = users[users.length - 1];
  return (
    users.length === stopped.userCount &&
    prompt !== undefined &&
    prompt.content === stopped.prompt
  );
}

const keys = new WeakMap<object, number>();
let nextKey = 0;
function sessionKey(session: object): number {
  let key = keys.get(session);
  if (key === undefined) keys.set(session, (key = ++nextKey));
  return key;
}
