'use client';
import {
  Fragment,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MessageRow } from '@threadplane/content/messages';
import {
  isStoppedToolCall,
  ɵcontinuesReasoning,
  type AgentMessageVersions,
  type AgentPlanStep,
  type Message,
} from '@threadplane/core';
import { Markdown, type MarkdownProps } from '../markdown/markdown.js';
import { useIsomorphicLayoutEffect } from './internal/isomorphic-layout-effect.js';
import {
  ToolActivity,
  ToolActivityGroup,
  toolActivityPhase,
  type ToolActivityInfo,
  type ToolActivityOutcome,
} from './tool-activity.js';
import {
  citationsWithToolSources,
  resolveToolOutcome,
  withoutStaleRetry,
} from './tool-outcome.js';
import { Reasoning } from './reasoning.js';
import { a2uiActionLabel } from './internal/a2ui-action-label.js';
import { focusLost } from './internal/focus-lost.js';
import { literal } from './internal/literal.js';
import { trackTranscriptUse } from './internal/transcript-use.js';
import { isTyping, TypingIndicator } from './typing-indicator.js';
import {
  BuiltInActions,
  BuiltInUserActions,
  type BuiltInMessageActions,
} from './message-actions.js';
import { MessageEditor } from './message-editor.js';
import { MessageVersions } from './message-versions.js';
import { TranscriptHostContext } from './internal/transcript-host.js';
import { Citations } from './citations.js';
import { SubagentCard, type SubagentInfo } from './subagent-card.js';
import { ChatMessage, type ChatMessageRole } from './chat-message.js';
import {
  approvalRecordsByRow,
  renderApprovalRecords,
  type ApprovalRecordEntry,
} from './approval-card.js';
import {
  carriesA2ui,
  GenerativeUiContent,
  useRowPresentation,
  type MessageGenerativeUi,
} from './generative-ui.js';
// A relative import would bypass the package's browser condition and break synchronous SSR or code splitting.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { AnswerUiMessageBlock } from '#chat-renderer';
import { classNames } from './internal/class-names.js';

type RenderRow<TRow extends MessageRow> = [TRow] extends [never]
  ? MessageRow
  : TRow;

/** Each supplied row's final-row flag and immediately preceding projected row role. */
export interface MessageListRowContext {
  /** True exactly for the final supplied row, regardless of role. */
  readonly current: boolean;
  /** Role of rows[index - 1], or undefined for the first supplied row. */
  readonly prevRole?: ChatMessageRole;
}

function createRowContexts(
  current: boolean
): Readonly<Record<ChatMessageRole | 'first', MessageListRowContext>> {
  const context = (prevRole?: ChatMessageRole) =>
    Object.freeze({ current, prevRole });
  return {
    first: context(),
    user: context('user'),
    assistant: context('assistant'),
    system: context('system'),
    tool: context('tool'),
  };
}

const CURRENT_ROW_CONTEXTS = createRowContexts(true);
const HISTORICAL_ROW_CONTEXTS = createRowContexts(false);

/** View-owned actions. Retained actions become inert when this list unmounts. */
export interface MessageListScrollControls {
  readonly pinned: boolean;
  readonly scrollToLatest: () => void;
  readonly focus: () => void;
}

/** What `renderMessageActivity` receives for one assistant message. */
export interface MessageActivityContext<TRow extends MessageRow = MessageRow> {
  readonly row: TRow;
  /** The tool calls this message made, in order. */
  readonly toolCalls: TRow['toolCalls'];
  /** Child agents started by this message's tool calls. */
  readonly subagents: readonly SubagentInfo[];
}
/** Supplies projected transcript rows and an optional stable custom renderer to a scrolling list with memoized rows. */
export interface MessageListProps<TRow extends MessageRow = MessageRow> {
  readonly rows: readonly TRow[];
  /**
   * Replace the default row rendering. The default skips a tool row whose call an earlier row already shows;
   * a custom renderer receives every row, tool rows included. Must be referentially stable (define it
   * outside the component or wrap it in `useCallback`); a new function each
   * render defeats row memoization and re-renders every row.
   */
  readonly renderMessage?: (
    row: NoInfer<RenderRow<TRow>>,
    context: MessageListRowContext
  ) => ReactNode;
  readonly label?: string;
  readonly className?: string;
  /** Group built-in tool activity by default. False renders separate tools; custom renderers keep full ownership. */
  readonly groupRelatedTools?: boolean;
  /**
   * Names of generative UI dispatcher tools, such as `render_spec`, whose calls produce a rendered
   * surface instead of visible text. The default rendering shows no tool row for them and hides the
   * tool rows that answer them; a custom `renderMessage` still receives every call. Defaults to
   * `generate_a2ui_schema`, `generate_json_render_spec` and `render_spec`; pass `[]` to show them.
   * Keep stable like `renderMessage`.
   */
  readonly genuiToolNames?: readonly string[];
  /** Steps the agent declared (`snapshot.plan`); the current turn's running group lists the pending ones. */
  readonly plan?: readonly AgentPlanStep[];
  /** Stops the run; the current turn's running group offers it beside the elapsed time. */
  readonly onStop?: () => void;
  /**
   * The session is still working (`snapshot.status === 'running'`). A call still running after its
   * message completed, such as a browser client tool, then shows as running instead of unknown.
   */
  readonly running?: boolean;
  /** App-authored human labels from the tool name and the call's arguments, such as "Read Array.prototype.toSorted"; keep this function stable like renderMessage. */
  readonly toolLabel?: (name: string, args?: unknown) => string | undefined;
  /** App-authored confirmed result previews, or `status: 'failed'` to show a completed call as failed. Keep stable; custom renderMessage retains full ownership. */
  readonly toolOutcome?: (
    activity: ToolActivityInfo
  ) => ToolActivityOutcome | undefined;
  /**
   * App-owned presentation for one tool call, in place of its built-in activity row. Return `undefined` to keep the
   * built-in row for that call, or `null` to show nothing. A replaced call leaves its group, and `renderToolResult`,
   * `toolOutcome` previews and retry controls no longer apply to it. Keep stable like renderMessage; custom
   * renderMessage retains full ownership.
   */
  readonly renderToolCall?: (
    call: NoInfer<RenderRow<TRow>>['toolCalls'][number],
    activity: ToolActivityInfo
  ) => ReactNode;
  /**
   * App-owned control for a tool call that waits on the person, drawn below the message's tool calls. Unlike
   * `renderToolCall` the call keeps its place: its row, group, progress and Stop stay as they are. Return `undefined`
   * for a call with nothing to ask. Keep stable like renderMessage; custom renderMessage retains full ownership.
   */
  readonly renderToolCallPrompt?: (
    call: NoInfer<RenderRow<TRow>>['toolCalls'][number],
    activity: ToolActivityInfo
  ) => ReactNode;
  /** App-owned rich result or action for one tool call, rendered outside technical Details. Keep stable like renderMessage; custom renderMessage retains full ownership. */
  readonly renderToolResult?: (activity: ToolActivityInfo) => ReactNode;
  /**
   * Application-owned handler for a retry declared by `toolOutcome` on a failed call. The control is offered only while
   * nothing is running and no later call repeats the same tool and arguments. Without it no retry control renders. Keep stable.
   */
  readonly onToolRetry?: (activity: ToolActivityInfo) => void;
  /**
   * Child agents observed for this transcript. A child whose `toolCallId` matches a row's tool call renders as a
   * subagent card in place of that call's activity; other children are left to the application. Keep the array
   * stable between updates; custom renderMessage retains full ownership.
   */
  readonly subagents?: readonly SubagentInfo[];
  /**
   * Also places a child that names no tool call: its card follows the tool calls of the first
   * assistant message of the latest turn. Off unless set, so such children stay with the application.
   */
  readonly placeUnanchoredSubagents?: boolean;
  /**
   * Answered approvals, each rendered as a one-line `ApprovalRecord` after the row its `afterId`
   * names, or after the last row when that row is absent. Records stay where the app put them while
   * the run continues below.
   */
  readonly approvalRecords?: readonly ApprovalRecordEntry[];
  /**
   * Replaces the reasoning disclosure and the tool-call area of an assistant message with your
   * own content, shown above the message text. It receives the row, its tool calls and the child
   * agents those calls started. Text, sources, generated UI and message actions still render.
   * While it returns content, `renderToolCall`, `renderToolResult` and subagent cards are not
   * used for that message; return `undefined` to keep the built-in area for a message, or `null`
   * to show nothing. Keep stable. A custom renderMessage retains full ownership.
   */
  readonly renderMessageActivity?: (
    context: MessageActivityContext<TRow>
  ) => ReactNode;
  /**
   * While `running`, a typing indicator follows the rows until the assistant sends text or a block (see `isTyping`).
   * Pass `false` to render your own, or `{ label, announce }` to change its wording or keep it out of the polite
   * status region when the application already announces progress.
   */
  readonly typingIndicator?:
    | boolean
    | { readonly label?: string; readonly announce?: boolean };
  /**
   * Built-in actions under each finished assistant message that has text. `true` adds Copy, which
   * writes the message source to the clipboard and reads "Copied" for two seconds. An object can add
   * `onCopy`, and `onRate` to show thumbs up and down; the row keeps the rating and reports each
   * change, with null when it is cleared. Keep the object stable; custom renderMessage retains full
   * ownership. Off unless set.
   */
  readonly messageActions?: BuiltInMessageActions;
  /**
   * Which version of each turn is on screen, keyed by user message id, as in
   * `snapshot.versions`. With `onSelectVersion`, a user message with an entry
   * shows a `MessageVersions` switcher under it. Custom renderMessage retains
   * full ownership.
   */
  readonly versions?: Readonly<Record<string, AgentMessageVersions>>;
  /**
   * Called with a user message id and the 0-based version the person asked
   * for. Without it no switcher shows, and editing a user message that has
   * later user messages warns "Later messages will be removed". Keep stable.
   */
  readonly onSelectVersion?: (messageId: string, index: number) => void;
  /**
   * Shows the reasoning of a multi-step turn once, on its first step, with the
   * step count and total duration. Defaults to true; false shows each step's
   * reasoning on its own message. Custom renderMessage retains full row ownership.
   */
  readonly mergeReasoning?: boolean;
  /**
   * Shows a user message that is a serialized A2UI action as the pressed
   * control's label ("Search flights") in place of its JSON. Without a label
   * the action name is put in plain words. Defaults to true; false shows the
   * JSON as sent. Other messages are unchanged, and custom renderMessage
   * retains full row ownership.
   */
  readonly a2uiActionLabels?: boolean;
  /** Typesets math in message text; see `MarkdownProps.math`. Keep stable; custom renderMessage retains full ownership. */
  readonly math?: MarkdownProps['math'];
  /**
   * Renders generated UI carried by an assistant message in place of its text: a json-render spec through
   * `registry`, A2UI content through `renderA2ui`, with a "Building UI…" placeholder while it streams. A message
   * shown as a surface gets no built-in message actions. Interactive blocks inside Markdown answers need no
   * configuration; `answerUi: false` turns them off. Keep the object stable; custom renderMessage retains full
   * ownership.
   */
  readonly generativeUi?: MessageGenerativeUi;
  /**
   * Replaces how chosen Markdown node types render in message text; see `MarkdownProps.components`.
   * Define it outside render. Custom renderMessage retains full ownership.
   */
  readonly markdownComponents?: MarkdownProps['components'];
  /** Application-owned content after the rows, such as a pending approval, in the same scrollable transcript. */
  readonly children?: ReactNode;
  /** Render a sibling control; attach actions to explicit event handlers. */
  readonly renderScrollControl?: (
    controls: MessageListScrollControls
  ) => ReactNode;
}

const PIN_THRESHOLD = 32;
declare const process:
  | { readonly env: { readonly NODE_ENV?: string } }
  | undefined;
/** A throwing app hook must not break the transcript; the call keeps its core phase. */
function safeOutcome(
  toolOutcome: (activity: ToolActivityInfo) => ToolActivityOutcome | undefined,
  activity: ToolActivityInfo
): ToolActivityOutcome | undefined {
  try {
    return toolOutcome(activity);
  } catch (error) {
    if (
      typeof process === 'undefined' ||
      process.env.NODE_ENV !== 'production'
    ) {
      console.error(
        'toolOutcome threw; the tool call keeps its core phase.',
        error
      );
    }
    return undefined;
  }
}
/**
 * @internal True when `message` is word for word the failure a call already shows through `toolOutcome`.
 * Lets a composition skip a run-error notice that would only say the same thing twice.
 */
export function repeatsToolFailure(
  message: string,
  rows: readonly MessageRow[],
  toolOutcome:
    | ((activity: ToolActivityInfo) => ToolActivityOutcome | undefined)
    | undefined
): boolean {
  const text = message.trim();
  if (!toolOutcome || !text) return false;
  return rows.some((row) =>
    row.toolCalls.some((call) => {
      if (call.status !== 'complete') return false;
      const activity: ToolActivityInfo = {
        id: call.id,
        name: call.name,
        phase: toolActivityPhase(call.status, row.message.delivery),
        argumentsText: literal(call.args),
        resultText: literal(call.result),
      };
      const resolved = resolveToolOutcome(
        activity,
        safeOutcome(toolOutcome, activity)
      );
      return (
        resolved.outcome?.status === 'failed' && resolved.errorSummary === text
      );
    })
  );
}
const NONE: ReadonlySet<string> = new Set();
/**
 * Dispatcher tools whose calls produce a generated UI surface instead of visible text: the A2UI and
 * json-render schema tools. Chat hides their tool rows by default, like the Angular chat.
 */
const DEFAULT_GENUI_TOOL_NAMES: readonly string[] = Object.freeze([
  'generate_a2ui_schema',
  'generate_json_render_spec',
  'render_spec',
]);
/**
 * Tool rows whose call an earlier row already shows. That row's activity, or the subagent card in its place,
 * carries the result, so the default rendering skips the literal tool row instead of printing it twice.
 * A tool row whose call no earlier row shows keeps its literal row, so no result goes missing.
 */
function toolRowsShownElsewhere(
  rows: readonly MessageRow[]
): ReadonlySet<string> {
  const shown = new Set<string>();
  let hidden: Set<string> | undefined;
  for (const row of rows) {
    if (row.role !== 'tool') {
      // A hidden dispatcher call counts as shown here, so the row that answers it hides too.
      for (const call of row.toolCalls) shown.add(call.id);
      continue;
    }
    const answered = row.message.toolCallId;
    if (answered !== undefined && shown.has(answered))
      (hidden ??= new Set()).add(row.id);
  }
  return hidden ?? NONE;
}
const NO_CITATIONS: readonly never[] = [];
const NO_SUBAGENTS: readonly SubagentInfo[] = Object.freeze([]);
/**
 * Each row's children by spawning call. With `unanchored`, a child that names
 * no call belongs to the first assistant message of the latest turn, so its
 * card keeps its place as the turn goes on. Rows without one share a constant
 * so their memo stays stable.
 */
function subagentsByRow(
  rows: readonly MessageRow[],
  subagents: readonly SubagentInfo[],
  unanchored: boolean
): readonly (readonly SubagentInfo[])[] {
  const loose = unanchored
    ? subagents.filter((subagent) => subagent.toolCallId === undefined)
    : [];
  let home = -1;
  if (loose.length)
    for (let index = rows.length - 1; index >= 0; index--) {
      if (rows[index].role === 'user') break;
      if (rows[index].role === 'assistant') home = index;
    }
  return rows.map((row, index) => {
    const own = subagents.filter(
      (subagent) =>
        subagent.toolCallId !== undefined &&
        row.toolCalls.some((call) => call.id === subagent.toolCallId)
    );
    if (index === home) own.push(...loose);
    return own.length ? own : NO_SUBAGENTS;
  });
}
type Call = MessageRow['toolCalls'][number];
/** Calls with the same key repeat each other: same tool and arguments. */
const callKey = (call: Call) => call.name + '\0' + literal(call.args);
const isWorking = (row: MessageRow, call: Call) =>
  ['pending', 'running'].includes(
    toolActivityPhase(call.status, row.message.delivery)
  );
/** Per row, the IDs of the calls `match` picks. Joined IDs keep the row memo stable. */
const idsByRow = (
  rows: readonly MessageRow[],
  match: (call: Call) => boolean
): readonly string[] =>
  rows.map((row) =>
    row.toolCalls
      .filter(match)
      .map((call) => call.id)
      .join('\n')
  );
/** Per-row retry staleness across the whole transcript: every call while work is active, else calls a later one repeats. */
function staleRetriesByRow(rows: readonly MessageRow[]): readonly string[] {
  const busy =
    rows.at(-1)?.message.delivery.phase === 'streaming' ||
    rows.some((row) => row.toolCalls.some((call) => isWorking(row, call)));
  if (busy) return rows.map((row) => (row.toolCalls.length ? '*' : ''));
  const last = new Map<string, string>();
  for (const row of rows)
    for (const call of row.toolCalls) last.set(callKey(call), call.id);
  return idsByRow(rows, (call) => last.get(callKey(call)) !== call.id);
}
/** Per row, the finished calls a later call is repeating right now, still pending or running. */
function retryingByRow(rows: readonly MessageRow[]): readonly string[] {
  // From the end, so what is working already is what comes later.
  const working = new Set<string>();
  const repeating = new Set<string>();
  for (const row of [...rows].reverse())
    for (const call of [...row.toolCalls].reverse()) {
      const key = callKey(call);
      if (call.status !== 'error' && call.status !== 'complete') {
        if (isWorking(row, call)) working.add(key);
      } else if (working.has(key)) repeating.add(call.id);
    }
  return idsByRow(rows, (call) => repeating.has(call.id));
}
/** "Retrying toSorted read" from a declared label such as "Retry toSorted read". */
function retryingText(label: string): string {
  const rest = /^retry\b\s*(.*)$/i.exec(label.trim())?.[1];
  return rest ? `Retrying ${rest}` : 'Retrying';
}

function RowView<TRow extends MessageRow>({
  row,
  current,
  prevRole,
  renderMessage,
  groupRelatedTools,
  genuiToolNames,
  toolLabel,
  toolOutcome,
  renderToolCall,
  renderToolCallPrompt,
  renderToolResult,
  onToolRetry,
  staleRetries,
  subagents = NO_SUBAGENTS,
  retrying,
  plan,
  onStop,
  running,
  busy,
  messageActions,
  math,
  generativeUi,
  markdownComponents,
  mergeReasoning,
  a2uiActionLabels,
  renderMessageActivity,
  userControls,
  editing = false,
  editNotice,
  editDraft,
  pendingText,
  versions,
  locked = false,
}: {
  /** Edit and version handlers shared by every user row; stable. */
  readonly userControls?: UserRowControls;
  /** This user row's inline editor is open. */
  readonly editing?: boolean;
  /** The notice under this row's open editor. */
  readonly editNotice?: string;
  /** Text this row's editor opens with in place of the message: the draft of a refused edit. */
  readonly editDraft?: string;
  /** The text of an edit sent from this row and not yet settled, shown in place of the message. */
  readonly pendingText?: string;
  /** This user row's versions entry. */
  readonly versions?: AgentMessageVersions;
  /** The agent is running or blocking input. Applies to user controls and interactive A2UI. */
  readonly locked?: boolean;
  readonly a2uiActionLabels?: boolean;
  readonly renderMessageActivity?: (
    context: MessageActivityContext<TRow>
  ) => ReactNode;
  readonly math?: MarkdownProps['math'];
  readonly generativeUi?: MessageGenerativeUi;
  readonly markdownComponents?: MarkdownProps['components'];
  readonly mergeReasoning: boolean;
  readonly messageActions?: BuiltInMessageActions;
  readonly row: TRow;
  readonly current: boolean;
  readonly prevRole?: ChatMessageRole;
  readonly renderMessage?: (
    row: TRow,
    context: MessageListRowContext
  ) => ReactNode;
  readonly groupRelatedTools?: boolean;
  readonly genuiToolNames: ReadonlySet<string>;
  readonly toolLabel?: (name: string, args?: unknown) => string | undefined;
  readonly toolOutcome?: (
    activity: ToolActivityInfo
  ) => ToolActivityOutcome | undefined;
  readonly renderToolCall?: (
    call: TRow['toolCalls'][number],
    activity: ToolActivityInfo
  ) => ReactNode;
  readonly renderToolCallPrompt?: (
    call: TRow['toolCalls'][number],
    activity: ToolActivityInfo
  ) => ReactNode;
  readonly renderToolResult?: (activity: ToolActivityInfo) => ReactNode;
  readonly onToolRetry?: (activity: ToolActivityInfo) => void;
  /** "*" while work is active, otherwise the row's superseded call IDs joined by newlines. A string keeps the memo stable. */
  readonly staleRetries?: string;
  /** Children started by this row's tool calls. */
  readonly subagents?: readonly SubagentInfo[];
  /** Failed call IDs a later running call is repeating, joined by newlines. */
  readonly retrying?: string;
  readonly plan?: readonly AgentPlanStep[];
  readonly onStop?: () => void;
  /** True only for a row holding a running call while the session runs, so other rows keep their memo. */
  readonly running?: boolean;
  /** The session is running and the built-in actions include Regenerate, which a run disables. */
  readonly busy?: boolean;
}) {
  // One decision for what the row shows, what a failure falls back to, which
  // actions it has and what Copy copies. A custom renderMessage owns all of it.
  const shown = useRowPresentation(
    row,
    renderMessage ? undefined : generativeUi
  );
  if (renderMessage) {
    const contexts = current ? CURRENT_ROW_CONTEXTS : HISTORICAL_ROW_CONTEXTS;
    return <>{renderMessage(row, contexts[prevRole ?? 'first'])}</>;
  }
  const stale = new Set(staleRetries?.split('\n'));
  // A call that started a child is shown as that child's card, not as a tool row.
  const delegated = new Set(subagents.map((subagent) => subagent.toolCallId));
  // A dispatcher call is shown as the generated surface it produces, not as a tool row.
  const calls =
    delegated.size || genuiToolNames.size
      ? row.toolCalls.filter(
          (call) => !delegated.has(call.id) && !genuiToolNames.has(call.name)
        )
      : row.toolCalls;
  const repeating = new Set(retrying?.split('\n'));
  // Read the declared label before a running retry withdraws it.
  const retryingLeads = new Map<string, string>();
  const activities: ToolActivityInfo[] = calls.map((call) => {
    const delivery = row.message.delivery;
    // A call the session answered for a stop was stopped; it did not fail.
    const phase = isStoppedToolCall(call)
      ? 'stopped'
      : toolActivityPhase(call.status, delivery, running);
    const activity: ToolActivityInfo = {
      id: call.id,
      name: call.name,
      label: toolLabel?.(call.name, call.args),
      phase,
      argumentsText: literal(call.args),
      resultText: call.status === 'complete' ? literal(call.result) : undefined,
      errorText: call.status === 'error' ? call.error : undefined,
    };
    const resolved = resolveToolOutcome(
      activity,
      toolOutcome ? safeOutcome(toolOutcome, activity) : undefined
    );
    if (
      repeating.has(call.id) &&
      resolved.outcome?.status === 'failed' &&
      resolved.outcome.retry?.label.trim()
    )
      retryingLeads.set(call.id, retryingText(resolved.outcome.retry.label));
    return staleRetries === '*' || stale.has(call.id)
      ? withoutStaleRetry(resolved, NONE)
      : resolved;
  });
  // Sources a tool call declares join the message's one Sources panel instead of
  // repeating as links under the activity.
  const assistant = row.role === 'assistant';
  // Undefined keeps the built-in reasoning and tool area for this message.
  const ownActivity =
    assistant && renderMessageActivity
      ? renderMessageActivity({ row, toolCalls: row.toolCalls, subagents })
      : undefined;
  const sourcePlacement = assistant ? 'panel' : 'links';
  // What a child read counts as a source of the message that delegated to it.
  const childActivities = subagents.flatMap((subagent) =>
    subagent.messages.flatMap((message) => message.activities ?? [])
  );
  // Consecutive built-in calls share one run; an app-rendered call sits alone, in transcript order.
  // A child's card sits where the call that started it was, between the calls around it.
  const runs: Array<
    | { readonly custom: ReactNode; readonly id: string }
    | { readonly activities: ToolActivityInfo[] }
    | { readonly child: SubagentInfo }
  > = [];
  // Controls for calls that wait on the person follow the runs, so no group is split.
  const prompts: Array<{ readonly prompt: ReactNode; readonly id: string }> =
    [];
  const activityById = new Map(
    activities.map((activity) => [activity.id, activity])
  );
  row.toolCalls.forEach((call) => {
    if (delegated.has(call.id)) {
      for (const child of subagents)
        if (child.toolCallId === call.id) runs.push({ child });
      return;
    }
    const activity = activityById.get(call.id);
    if (!activity) return;
    const prompt = renderToolCallPrompt?.(call, activity);
    if (prompt != null && prompt !== false)
      prompts.push({ prompt, id: activity.id });
    if (ownActivity !== undefined) return;
    const custom = renderToolCall?.(call, activity);
    if (custom !== undefined) {
      runs.push({ custom, id: activity.id });
      return;
    }
    const last = runs.at(-1);
    if (last && 'activities' in last) last.activities.push(activity);
    else runs.push({ activities: [activity] });
  });
  // A child that names no call follows the message's own calls.
  for (const child of subagents)
    if (child.toolCallId === undefined) runs.push({ child });
  const onEdit =
    typeof messageActions === 'object' ? messageActions.onEdit : undefined;
  if (editing && userControls && row.role === 'user') {
    // One editor at a time, in place of the message.
    return (
      <MessageEditor
        content={editDraft ?? row.message.content}
        notice={editNotice}
        disabled={locked}
        onSend={(text) => userControls.send(row.message.id, text)}
        onCancel={() => userControls.cancel(row.message.id)}
      />
    );
  }
  const editable =
    row.role === 'user' &&
    onEdit !== undefined &&
    userControls !== undefined &&
    canEditMessage(row.message);
  const switcher =
    row.role === 'user' && versions && userControls?.select ? versions : undefined;
  // The plan and Stop belong to the row's last built-in group, the one the turn is still running.
  const planGroup = [...runs].reverse().find((run) => 'activities' in run);
  const actionLabel =
    a2uiActionLabels !== false && row.role === 'user'
      ? a2uiActionLabel(row.message.content)
      : null;
  const text =
    pendingText !== undefined ? (
      <div className="tp-markdown" data-pending-edit="">
        <p style={{ whiteSpace: 'pre-wrap' }}>{pendingText}</p>
      </div>
    ) : actionLabel !== null ? (
      <div className="tp-markdown" data-a2ui-action="">
        <p>{actionLabel}</p>
      </div>
    ) : (
      // Ordered Markdown slices and blocks, also before the first block
      // arrives: a slice keeps its key, so the prose is not remounted when a
      // block appears after it, and the fence of an arriving block is never
      // shown as code. A block keeps `part.key`, and so its mounted renderer,
      // for as long as its content is only extended; its place outlasts that.
      (shown.inline
        ? shown.presentation.parts
        : [{ type: 'markdown', key: 'md:0', markdown: row.markdown } as const]
      ).map((part, _at, all) =>
        part.type === 'markdown' ? (
          <Markdown
            key={part.key}
            snapshot={part.markdown}
            citations={assistant ? row.message.citations : undefined}
            math={math}
            components={markdownComponents}
          />
        ) : part.type === 'answer-ui' ? (
          <AnswerUiMessageBlock
            key={part.index}
            part={part}
            message={row.message}
            several={all.some((each) => 'index' in each && each.index > 0)}
            options={generativeUi}
          />
        ) : null
      )
    );
  const reasoning = mergeReasoning
    ? row.reasoningRun
    : row.reasoning && {
        snapshot: row.reasoning,
        durationMs: row.message.reasoningDurationMs,
      };
  const message = (
    <ChatMessage
      role={row.role}
      prevRole={prevRole}
      current={current}
      streaming={row.message.delivery.phase === 'streaming'}
      beforeContent={
        ownActivity !== undefined
          ? ownActivity
          : assistant && reasoning && <Reasoning {...reasoning} />
      }
      afterContent={
        <>
          {assistant && (
            <Citations
              citations={citationsWithToolSources(
                row.message.citations ?? NO_CITATIONS,
                [...activities, ...childActivities],
                row.markdown
              )}
              snapshot={row.markdown}
              collapsible
            />
          )}
          {row.role !== 'tool' &&
            ownActivity === undefined &&
            runs.map((run) =>
              'child' in run ? (
                <SubagentCard
                  key={run.child.id}
                  subagent={run.child}
                  sources={sourcePlacement}
                />
              ) : 'custom' in run ? (
                run.custom != null &&
                run.custom !== false && (
                  <div
                    key={run.id}
                    className="tp-chat-tool-call"
                    data-tool-id={run.id}
                  >
                    {run.custom}
                  </div>
                )
              ) : groupRelatedTools ? (
                <ToolActivityGroup
                  key={run.activities[0].id}
                  activities={run.activities}
                  renderResult={renderToolResult}
                  plan={run === planGroup ? plan : undefined}
                  onStop={run === planGroup ? onStop : undefined}
                  onRetry={onToolRetry}
                  sources={sourcePlacement}
                  retrying={run.activities
                    .map((activity) => retryingLeads.get(activity.id))
                    .find(Boolean)}
                />
              ) : (
                run.activities.map((activity) => (
                  <ToolActivity
                    key={activity.id}
                    activity={activity}
                    onRetry={onToolRetry}
                    sources={sourcePlacement}
                    retrying={retryingLeads.get(activity.id)}
                  >
                    {renderToolResult?.(activity)}
                  </ToolActivity>
                ))
              )
            )}
          {row.role !== 'tool' &&
            prompts.map(({ prompt, id }) => (
              <div
                key={`prompt:${id}`}
                className="tp-chat-tool-call"
                data-tool-prompt={id}
              >
                {prompt}
              </div>
            ))}
          {assistant &&
            messageActions &&
            row.message.delivery.phase === 'complete' &&
            row.message.content.trim() &&
            !shown.surface && (
              <BuiltInActions
                messageId={row.message.id}
                content={shown.copyText}
                options={messageActions}
                running={busy}
              />
            )}
        </>
      }
    >
      {row.role === 'tool' ? (
        <pre className="tp-chat-message__literal">{row.message.content}</pre>
      ) : generativeUi && assistant ? (
        <GenerativeUiContent
          row={row}
          options={generativeUi}
          view={shown.view}
          onSurfaceError={shown.onSurfaceError}
          text={text}
          locked={locked}
        />
      ) : (
        text
      )}
    </ChatMessage>
  );
  if (!editable && !switcher) return message;
  // Below the bubble, not inside it: the switcher stays visible, and Edit
  // shows on hover and focus.
  return (
    <>
      {message}
      <div
        className="tp-chat-message-controls tp-chat-message-controls--user"
        data-message-id={row.message.id}
      >
        {switcher && (
          <MessageVersions
            index={switcher.index}
            count={switcher.count}
            disabled={locked}
            onSelect={(index) => userControls?.select?.(row.message.id, index)}
          />
        )}
        {editable && (
          <BuiltInUserActions
            disabled={locked}
            onEdit={() => userControls?.open(row.message.id)}
          />
        )}
      </div>
    </>
  );
}

/** Edit and version handlers a user row calls with its message id. */
interface UserRowControls {
  readonly open: (messageId: string) => void;
  readonly cancel: (messageId: string) => void;
  readonly send: (messageId: string, content: string) => void;
  readonly select?: (messageId: string, index: number) => void;
}

/**
 * True when a user message can be edited: it is finished and its content is
 * text alone, with no image or other non-text part and no A2UI action shown
 * as a label.
 */
function canEditMessage(message: Message): boolean {
  if (message.delivery.phase === 'streaming') return false;
  if (typeof message.content !== 'string') return false;
  if (message.blocks?.some((block) => block.type !== 'text')) return false;
  return a2uiActionLabel(message.content) === null;
}

/** The rendered user message at a position among the user messages. */
function userRowAt(
  rows: HTMLElement | null,
  position: number
): HTMLElement | undefined {
  return rows?.querySelectorAll<HTMLElement>(
    ':scope > .tp-chat-message--user'
  )[position];
}

/** A control under one user message. */
function userControl(
  rows: HTMLElement | null,
  messageId: string,
  selector: string
): HTMLElement | null | undefined {
  return Array.from(
    rows?.querySelectorAll<HTMLElement>('.tp-chat-message-controls--user') ?? []
  )
    .find((element) => element.dataset['messageId'] === messageId)
    ?.querySelector<HTMLElement>(selector);
}

/** Which version of which user message a position shows, to tell when a switch lands. */
function versionKey(
  id: string | undefined,
  versions: Readonly<Record<string, AgentMessageVersions>> | undefined
): string {
  return `${id ?? ''}:${id === undefined ? '' : versions?.[id]?.index ?? ''}`;
}

/** Focuses a transcript element that is not focusable by itself, such as a message. */
function focusElement(element: HTMLElement | null | undefined): void {
  if (!element) return;
  if (!element.hasAttribute('tabindex')) element.tabIndex = -1;
  element.focus();
}

const LATER_MESSAGES_REMOVED = 'Later messages will be removed';

/** True for a value with a `then` method, such as the promise an `onEdit` returns. */
function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

// memo erases generic component signatures; restore the unchanged row contract.
const Row = memo(RowView) as typeof RowView;

/** Transcript rows with memoized rendering and bottom-pinned scrolling. */
export function MessageList<TRow extends MessageRow = MessageRow>({
  rows,
  renderMessage,
  label = 'Conversation',
  className,
  groupRelatedTools = true,
  genuiToolNames,
  toolLabel,
  toolOutcome,
  renderToolCall,
  renderToolCallPrompt,
  renderToolResult,
  onToolRetry,
  plan,
  onStop,
  running = false,
  subagents,
  placeUnanchoredSubagents = false,
  approvalRecords,
  typingIndicator = true,
  messageActions,
  math,
  generativeUi,
  markdownComponents,
  mergeReasoning,
  a2uiActionLabels,
  renderMessageActivity,
  versions,
  onSelectVersion,
  children,
  renderScrollControl,
}: MessageListProps<TRow>) {
  const last = rows.at(-1);
  const typing =
    running &&
    typingIndicator !== false &&
    isTyping({ status: 'running', messages: last ? [last.message] : [] });
  const typingOptions =
    typeof typingIndicator === 'object' ? typingIndicator : undefined;
  const recordsAfter = useMemo(
    () =>
      approvalRecordsByRow(
        approvalRecords,
        rows.map((row) => row.id)
      ),
    [approvalRecords, rows]
  );
  const staleRetries = useMemo(
    () => (onToolRetry ? staleRetriesByRow(rows) : undefined),
    [onToolRetry, rows]
  );
  const rowSubagents = useMemo(
    () =>
      subagents?.length
        ? subagentsByRow(rows, subagents, placeUnanchoredSubagents)
        : undefined,
    [rows, subagents, placeUnanchoredSubagents]
  );
  const retrying = useMemo(
    () => (toolOutcome ? retryingByRow(rows) : undefined),
    [toolOutcome, rows]
  );
  // A custom renderMessage owns every row, tool results included.
  const hidden = useMemo(
    () => (renderMessage ? NONE : toolRowsShownElsewhere(rows)),
    [renderMessage, rows]
  );
  const genuiNames = useMemo<ReadonlySet<string>>(
    () => new Set(genuiToolNames ?? DEFAULT_GENUI_TOOL_NAMES),
    [genuiToolNames]
  );
  // Position and the preceding role count only the rows that render.
  let lastShown = rows.length - 1;
  while (lastShown >= 0 && hidden.has(rows[lastShown].id)) lastShown--;
  let prevShownRole: ChatMessageRole | undefined;
  const container = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [isPinned, setIsPinned] = useState(true);
  const lastScrollTop = useRef(0);
  const use = useRef<ReturnType<typeof trackTranscriptUse> | null>(null);
  const setPinned = useCallback((value: boolean) => {
    if (pinned.current !== value) {
      pinned.current = value;
      setIsPinned(value);
    }
  }, []);
  /** The person asked for the latest content: follow it, whatever they were using. */
  const pin = useCallback(() => {
    use.current?.end();
    setPinned(true);
  }, [setPinned]);
  /**
   * Goes to the latest content while pinned. A control in use stays where it
   * is, and the pin then says whether anything worth a scroll is left below.
   */
  const follow = useCallback(() => {
    const el = container.current;
    if (!el) return;
    const below = el.scrollHeight - el.clientHeight - el.scrollTop;
    if (use.current?.active()) {
      if (el.clientHeight) setPinned(below <= PIN_THRESHOLD);
      return;
    }
    // Content that got shorter can leave nothing to scroll, and no scroll says so.
    if (el.clientHeight && below < 1) setPinned(true);
    if (!pinned.current) return;
    el.scrollTop = el.scrollHeight;
    lastScrollTop.current = el.scrollTop;
  }, [setPinned]);
  const scrollToLatest = useCallback(() => {
    pin();
    follow();
  }, [pin, follow]);
  const focus = useCallback(() => {
    container.current?.focus({ preventScroll: true });
  }, []);
  const controls = useMemo<MessageListScrollControls>(
    () => ({ pinned: isPinned, scrollToLatest, focus }),
    [isPinned, scrollToLatest, focus]
  );
  // Editing a sent user message: one editor at a time, by message id.
  const host = useContext(TranscriptHostContext);
  const onEdit =
    typeof messageActions === 'object' ? messageActions.onEdit : undefined;
  const locked = running || host?.inputBlocked === true;
  const [editing, setEditing] = useState<string | null>(null);
  const userIds = useMemo(
    () =>
      rows.filter((row) => row.role === 'user').map((row) => row.message.id),
    [rows]
  );
  const editingShown =
    editing !== null && userIds.includes(editing) ? editing : null;
  // The draft of a refused edit, for the editor opened again on its message.
  const [draft, setDraft] = useState<{
    readonly messageId: string;
    readonly content: string;
  } | null>(null);
  // An edit sent and not yet settled: its row shows the edited text until the
  // session replaces the transcript.
  const [pendingEdit, setPendingEdit] = useState<{
    readonly messageId: string;
    readonly content: string;
  } | null>(null);
  // Focus follows the user message at the edited position while the edit is
  // pending: a session may replace the transcript well after Send (LangGraph
  // reads its history first), and the focused row goes away with it.
  const editFollow = useRef<{
    readonly position: number;
    rowId: string | undefined;
    settled: boolean;
  } | null>(null);
  // A version switch can replace the switcher it was made from (the version
  // starts with another user message) or disable the button that made it (the
  // last version), and focus falls to the page; it follows the switch.
  const versionFollow = useRef<{
    readonly position: number;
    readonly key: string;
    readonly direction: 'previous' | 'next';
    readonly button: Element | null;
  } | null>(null);
  const state = {
    editing: editingShown,
    userIds,
    onEdit,
    locked,
    host,
    focus,
    versions,
  };
  const latest = useRef(state);
  latest.current = state;
  const pendingFocus = useRef<(() => void) | null>(null);
  const userControls = useMemo<UserRowControls | undefined>(() => {
    if (!onEdit && !onSelectVersion) return undefined;
    return {
      open: (messageId) => {
        setDraft(null);
        setEditing(messageId);
      },
      cancel: (messageId) => {
        if (latest.current.editing !== messageId) return;
        setEditing(null);
        setDraft(null);
        // Back to the Edit button the editor was opened from.
        pendingFocus.current = () =>
          focusElement(
            userControl(
              content.current,
              messageId,
              'button[aria-label="Edit message"]'
            )
          );
      },
      send: (messageId, text) => {
        const { onEdit, locked, userIds } = latest.current;
        // Refused while a run is active or input is blocked; the editor stays.
        if (!onEdit || locked) return;
        // A session may give the new message a new id, so focus follows the
        // row's position among the user messages.
        const position = userIds.indexOf(messageId);
        setEditing(null);
        setDraft(null);
        pin();
        pendingFocus.current = () =>
          focusElement(userRowAt(content.current, position));
        const result = onEdit(messageId, text);
        if (!isPromiseLike(result)) return;
        const pending = { messageId, content: text };
        const follow = {
          position,
          rowId: messageId as string | undefined,
          settled: false,
        };
        editFollow.current = follow;
        setPendingEdit(pending);
        const settle = () => {
          // Kept to the next commit, which may still bring the new row.
          follow.settled = true;
          setPendingEdit((current) => (current === pending ? null : current));
        };
        result.then(settle, () => {
          settle();
          // A refused edit opens the editor again on the message, holding
          // the text, so nothing typed is lost.
          const { editing, userIds } = latest.current;
          if (editing !== null || !userIds.includes(messageId)) return;
          setDraft({ messageId, content: text });
          setEditing(messageId);
        });
      },
      select: onSelectVersion
        ? (messageId, index) => {
            const { userIds, versions } = latest.current;
            const current = versions?.[messageId]?.index ?? index;
            versionFollow.current = {
              position: userIds.indexOf(messageId),
              key: versionKey(messageId, versions),
              direction: index < current ? 'previous' : 'next',
              button: document.activeElement,
            };
            onSelectVersion(messageId, index);
          }
        : undefined,
    };
  }, [onEdit, onSelectVersion, pin]);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    target();
  });
  useEffect(() => {
    const follow = editFollow.current;
    if (!follow) return;
    if (follow.settled) editFollow.current = null;
    const id = userIds[follow.position];
    if (id === undefined || id === follow.rowId) return;
    follow.rowId = id;
    // Focus the person moved elsewhere stays there.
    if (focusLost()) focusElement(userRowAt(content.current, follow.position));
  });
  useEffect(() => {
    const follow = versionFollow.current;
    if (!follow) return;
    const id = userIds[follow.position];
    const active = document.activeElement;
    const lost = focusLost() || (active as HTMLButtonElement).disabled;
    if (versionKey(id, versions) === follow.key) {
      // Still waiting for the switch, unless the person moved focus elsewhere.
      if (!lost && active !== follow.button) versionFollow.current = null;
      return;
    }
    versionFollow.current = null;
    if (!lost || id === undefined) return;
    const group = userControl(content.current, id, '.tp-message-versions');
    const names = ['Previous version', 'Next version'];
    if (follow.direction === 'next') names.reverse();
    focusElement(
      names
        .map((name) =>
          group?.querySelector<HTMLElement>(
            `button[aria-label="${name}"]:enabled`
          )
        )
        .find(Boolean) ??
        group ??
        userRowAt(content.current, follow.position)
    );
  });
  // An open editor closes when its message leaves the transcript (another
  // thread, another version), so it never reopens when the id comes back.
  useEffect(() => {
    if (editing === null || editingShown !== null) return;
    setEditing(null);
    // Focus inside the removed editor fell to the page; continue in the composer.
    if (!focusLost()) return;
    const { host, focus } = latest.current;
    if (host) host.focusComposer();
    else focus();
  }, [editing, editingShown]);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const tracked = (use.current = trackTranscriptUse(el));
    const onScroll = () => {
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      if (el.scrollTop < Math.min(lastScrollTop.current, max) - 1) {
        // While pinned the last position is the end. When the end is far below
        // it, content changed: it got shorter, which moved the reader up, and
        // then longer. That is no scroll.
        if (pinned.current && max - lastScrollTop.current > PIN_THRESHOLD)
          return follow();
        setPinned(false);
      } else if (max - el.scrollTop <= PIN_THRESHOLD) {
        tracked.atEnd();
        setPinned(true);
      }
      lastScrollTop.current = el.scrollTop;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      tracked.stop();
      el.removeEventListener('scroll', onScroll);
    };
  }, [setPinned, follow]);
  useIsomorphicLayoutEffect(() => {
    const el = container.current;
    const body = content.current;
    if (!el || !body || typeof ResizeObserver === 'undefined') return;
    let active = true;
    const observer = new ResizeObserver(() => {
      if (active) follow();
    });
    observer.observe(body);
    observer.observe(el);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [follow]);
  const seen = useRef({ rows, userIds, running });
  // A reply that so far only reasoned keeps its row, and what the reader did to
  // it, when its answer arrives under another id.
  const rowKeys = useRef(new Map<string, string>());
  const shown = seen.current.rows;
  const tail = shown.at(-1);
  if (tail && !rows.some((row) => row.id === tail.id)) {
    const next = rows[shown.length - 1];
    if (ɵcontinuesReasoning(tail.message, next?.message))
      rowKeys.current.set(next.id, rowKeys.current.get(tail.id) ?? tail.id);
  }
  useIsomorphicLayoutEffect(() => {
    const before = seen.current;
    seen.current = { rows, userIds, running };
    const starts = running && !before.running;
    if (starts) use.current?.runStarts();
    // The run took the control in use with it, as a failed answer does its blocks.
    if (before.running && !running && use.current?.left() && focusLost())
      latest.current.host?.focusComposer();
    // The person's own turn comes into view: one more prompt, or a last answer
    // that gave way to its prompt (Regenerate, Retry). So does a loaded thread.
    // Older history, another version, or a new id for the prompt already here
    // is no new turn.
    if (
      (userIds.length > before.userIds.length &&
        userIds.at(-1) !== before.userIds.at(-1) &&
        (running || !before.userIds.length)) ||
      (last?.role === 'user' &&
        (starts ||
          (rows.length !== before.rows.length &&
            last.id !== before.rows.at(-1)?.id)))
    )
      pin();
    follow();
  }, [
    rows,
    last,
    userIds,
    children,
    approvalRecords,
    typing,
    running,
    pin,
    follow,
  ]);
  const scrollControl = renderScrollControl?.(controls);
  return (
    <>
      <div
        ref={container}
        role="region"
        tabIndex={0}
        aria-label={label}
        className={classNames('tp-chat-list', className)}
      >
        <div ref={content}>
          {rows.map((row, index) => {
            if (hidden.has(row.id))
              return (
                <Fragment key={row.id}>
                  {renderApprovalRecords(recordsAfter, row.id)}
                </Fragment>
              );
            const prevRole = prevShownRole;
            prevShownRole = row.role;
            const { id } = row.message;
            const editing = id === editingShown;
            return (
              <Fragment key={rowKeys.current.get(row.id) ?? row.id}>
                <Row
                  row={row}
                  current={index === lastShown}
                  prevRole={prevRole}
                  renderMessage={renderMessage}
                  groupRelatedTools={groupRelatedTools}
                  genuiToolNames={genuiNames}
                  toolLabel={toolLabel}
                  toolOutcome={toolOutcome}
                  renderToolCall={renderToolCall}
                  renderToolCallPrompt={renderToolCallPrompt}
                  renderToolResult={renderToolResult}
                  onToolRetry={onToolRetry}
                  staleRetries={staleRetries?.[index]}
                  subagents={rowSubagents?.[index]}
                  retrying={retrying?.[index]}
                  plan={index === lastShown ? plan : undefined}
                  onStop={index === lastShown ? onStop : undefined}
                  running={
                    running &&
                    row.toolCalls.some((call) => call.status === 'running')
                  }
                  busy={
                    running &&
                    typeof messageActions === 'object' &&
                    messageActions.onRegenerate !== undefined
                  }
                  messageActions={messageActions}
                  math={math}
                  generativeUi={generativeUi}
                  locked={locked && carriesA2ui(row, generativeUi)}
                  markdownComponents={markdownComponents}
                  mergeReasoning={mergeReasoning !== false}
                  a2uiActionLabels={a2uiActionLabels}
                  renderMessageActivity={renderMessageActivity}
                  {...(row.role === 'user' &&
                    userControls && {
                      userControls,
                      editing,
                      editDraft:
                        editing && draft?.messageId === id
                          ? draft.content
                          : undefined,
                      pendingText:
                        pendingEdit?.messageId === id
                          ? pendingEdit.content
                          : undefined,
                      editNotice:
                        editing &&
                        onEdit &&
                        !onSelectVersion &&
                        userIds.indexOf(id) < userIds.length - 1
                          ? LATER_MESSAGES_REMOVED
                          : undefined,
                      versions: versions?.[id],
                      locked,
                    })}
                />
                {renderApprovalRecords(recordsAfter, row.id)}
              </Fragment>
            );
          })}
          {renderApprovalRecords(recordsAfter, undefined)}
          <TypingIndicator
            active={typing}
            label={typingOptions?.label}
            announce={typingOptions?.announce}
          />
          {children}
        </div>
        {/* Chat floats its control over the transcript, so showing or removing
            it never moves the messages. A span, because apps style the div. */}
        {host && scrollControl ? (
          <span className="tp-chat-list__scroll-control">{scrollControl}</span>
        ) : null}
      </div>
      {host ? null : scrollControl}
    </>
  );
}
