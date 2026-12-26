import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  linkedSignal,
} from '@angular/core';
import type { AgentPlanStep } from '../../agent';
import { CitationsResolverService } from '@threadplane/angular/chat/shared';
import {
  ChatStatusPanelComponent,
  STATUS_PANEL_ERROR_STYLES,
  STATUS_PANEL_RETRY_STYLES,
  STATUS_PANEL_TEXT_STYLES,
} from '../chat-status-panel/chat-status-panel.component';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import {
  activityFailures,
  activityProgress,
  confirmedOutcomes,
  outcomeSources,
  receiptOutcomes,
  resolveToolOutcome,
} from './tool-outcome';
import { activitySummary, formatElapsed, toolActivityHeading, workingLabel } from './activity-summary';
import { ChatTraceComponent } from '../chat-trace/chat-trace.component';
import { ACTIVITY_SUMMARY_STYLES } from './activity-summary-styles';
import { injectChatRuntime } from '../../styles/chat-runtime';
export type {
  ToolActivityOutcome,
  ToolActivityRetry,
  ToolActivitySource,
  ToolOutcomeCall,
  ToolOutcomeDecoder,
} from './tool-outcome';

// Defined beside the outcome helpers, so code that needs only the types never
// loads this component.
export type { ToolActivityInfo, ToolActivityPhase } from './tool-outcome';
import type { ToolActivityInfo, ToolActivityPhase } from './tool-outcome';
/** Observed response delivery facts; a pause does not establish approval. */
export type ToolActivityDelivery =
  | { readonly phase: 'streaming' }
  | {
      readonly phase: 'complete';
      readonly outcome:
        | 'success'
        | 'error'
        | 'aborted'
        | 'interrupted'
        | 'paused';
    };
/**
 * Display-only reconciliation. Completed tools retain their outcome after a later Stop.
 * `sessionRunning` says the agent is still working: a call still running after its message
 * completed, such as a browser client tool, is then running rather than unknown.
 */
export function toolActivityPhase(
  phase: ToolActivityPhase | undefined,
  delivery?: ToolActivityDelivery,
  sessionRunning = false
): ToolActivityPhase {
  if (phase !== 'pending' && phase !== 'running') return phase ?? 'unknown';
  if (delivery?.phase !== 'complete') return phase;
  if (phase === 'running' && sessionRunning && delivery.outcome === 'success') return 'running';
  return delivery.outcome === 'aborted'
    ? 'stopped'
    : delivery.outcome === 'paused'
    ? 'waiting'
    : delivery.outcome === 'success' && phase === 'pending'
    ? 'pending'
    : 'unknown';
}
const labels: Record<ToolActivityPhase, string> = {
  pending: 'Pending',
  running: 'Running',
  complete: 'Complete',
  error: 'Failed',
  stopped: 'Stopped',
  waiting: 'Waiting',
  unknown: 'Status unavailable',
};
const phasePaths = {
  complete: 'M2.8 8.2 6.4 12 13.4 4.4',
  error: 'M8 4v5M8 12h.01',
  stopped: 'M5 5h6v6H5z',
  waiting: 'M6 4v8M10 4v8',
  pending: 'M8 2a6 6 0 1 0 0 12 6 6 0 1 0 0-12M8 4v4l3 1',
  unknown: 'M5 6a3 3 0 1 1 4 3l-1 1M8 13h.01',
};
const activityStyles = `
  :host { display: block; min-width: 0; container-type: inline-size; }
  :host(.tp-step) { position: relative; margin-inline-start: 6px; }
  :host(.tp-step) summary {
    position: relative;
    gap: 8px;
    min-height: 34px;
    padding: 6px 0;
    padding-inline-end: 7px;
    border: 0;
    border-radius: var(--tplane-chat-radius-card);
    background: transparent;
    font-size: var(--tplane-chat-font-size-sm);
    color: var(--tplane-chat-text);
  }
  :host(.tp-step) summary:hover { background: var(--tplane-chat-surface-alt); }
  :host(.tp-step) .tp-turn { order: 1; color: var(--tplane-chat-text-muted); }
  /* The last connector ends at its marker, even when its raw data is open. */
  :host(.tp-step):not(:last-of-type)::before, :host(.tp-step):last-of-type summary::before {
    content: '';
    position: absolute;
    pointer-events: none;
    inset-inline-start: 9px;
    inset-block: -4px 0;
    border-inline-start: 2px solid var(--tplane-chat-separator);
  }
  :host(.tp-step):last-of-type summary::before { inset-block-end: 50%; }
  .tp-mark { display: grid; place-items: center; flex: none; color: var(--tplane-chat-text-muted); }
  :host(.tp-step) .tp-mark {
    position: relative;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--tplane-chat-surface);
  }
  [data-phase=complete] .tp-mark { color: var(--tplane-chat-primary); }
  [data-phase=error] .tp-mark, [data-phase=error] .tp-tool-activity__label { color: var(--tplane-chat-error-text); }
  [data-phase=running] .tp-tool-activity__label { font-weight: 600; }
  .tp-tool-activity__phase, .tp-tool-activity__duration {
    color: var(--tplane-chat-text-muted);
    font-variant-numeric: tabular-nums;
  }
  .tp-tool-activity__duration { flex: none; max-inline-size: 35%; }
  [data-phase=complete] .tp-tool-activity__phase { position: absolute; clip-path: inset(50%); }
  .tp-raw { margin-inline-start: 15px; }
  :host(.tp-step) .tp-raw, :host(.tp-step) .tp-step-body { margin-inline-start: 28px; }
  .tp-tool-activity__error { color: var(--tplane-chat-error-text); font-size: 13px; margin: 8px 0; overflow-wrap: anywhere; }
  @media (forced-colors: active) { .tp-tool-activity__error { border: 1px solid CanvasText; padding: 8px; } }
  @container (max-width: 30rem) { :host(.tp-step) summary { gap: 6px; font-size: 13px; } }
  @media (pointer: coarse) { :host(.tp-step) summary { min-height: 44px; } }
`;
const groupStyles = `
  :host { display: block; min-width: 0; container-type: inline-size; }
  .tp-tool-activity-group { position: relative; }
  .tp-tool-activity-group__progress { position: absolute; inset-block-start: 0; inset-inline-end: 0; min-height: 26px; }
  @media (pointer: coarse) { .tp-tool-activity-group__progress { min-height: 44px; } }
  [data-active=true] summary { max-width: calc(100% - 8rem); }
  @container (width < 25rem) {
    [data-active=true] summary { max-width: calc(100% - 4rem); }
    [data-active=true]:has(.tp-group-stop) summary { max-width: 100%; }
    .tp-tool-activity-group__progress:has(button) { position: static; margin-top: 6px; }
  }
`;
const outcomeStyles = `
:host { display: block; }
summary { cursor: pointer; color: var(--tplane-chat-text-muted); padding: 6px 0; }
summary:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 3px; }

.tp-tool-outcomes { margin-block:8px 16px; overflow-wrap:anywhere; }
.tp-tool-outcomes p { margin:4px 0; }
.tp-tool-outcomes ul { display:flex; flex-wrap:wrap; gap:8px 16px; padding:0; list-style:none; margin:8px 0; }
.tp-tool-outcomes a { color:var(--tplane-chat-primary); text-decoration:underline; text-underline-offset:3px; }
.tp-tool-outcomes a:focus-visible { outline:2px solid var(--tplane-chat-focus-ring); outline-offset:3px; }
`;

/** @internal Readonly confirmed previews shared by default rows and grouped presentation. */
@Component({
  selector: 'chat-tool-outcomes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, outcomeStyles],
  template: `@if (outcomes().length || inlineSources().length) {
    <div class="tp-tool-outcomes">
      @for (outcome of outcomes().slice(0, 3); track outcome.text) {
      <p>{{ outcome.text }}</p>
      } @if (outcomes().length > 3) {
      <details>
        <summary>More results ({{ outcomes().length - 3 }})</summary>
        @for (outcome of outcomes().slice(3); track outcome.text) {
        <p>{{ outcome.text }}</p>
        }
      </details>
      } @if (inlineSources().length) {
      <ul aria-label="Tool sources">
        @for (source of inlineSources().slice(0, 3); track source.url) {
        <li>
          <a [href]="source.url" target="_blank" rel="noopener noreferrer">{{
            source.title
          }}</a>
        </li>
        }
      </ul>
      } @if (inlineSources().length > 3) {
      <details>
        <summary>More sources ({{ inlineSources().length - 3 }})</summary>
        <ul aria-label="More tool sources">
          @for (source of inlineSources().slice(3); track source.url) {
          <li>
            <a [href]="source.url" target="_blank" rel="noopener noreferrer">{{
              source.title
            }}</a>
          </li>
          }
        </ul>
      </details>
      }
    </div>
    }`,
})
export class ChatToolOutcomesComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly activities = input.required<readonly ToolActivityInfo[]>();
  /** An expanded group shows each call's sources under its row and keeps only the result text below the group. */
  readonly show = input<'all' | 'outcomes' | 'sources'>('all');
  readonly outcomes = computed(() => (this.show() === 'sources' ? [] : confirmedOutcomes(this.activities())));
  readonly sources = computed(() => (this.show() === 'outcomes' ? [] : outcomeSources(this.activities())));
  // Inside a message with a Sources panel, the panel lists these; standalone use keeps the links here.
  private readonly resolver = inject(CitationsResolverService, { optional: true });
  protected readonly inlineSources = computed(() => (this.resolver?.sourcesPanel() ? [] : this.sources()));

  constructor() {
    const resolver = this.resolver;
    if (!resolver) return;
    effect(() => resolver.setToolSources(this, this.sources()));
    inject(DestroyRef).onDestroy(() => resolver.setToolSources(this, []));
  }
}
/** @internal Confirmed-write receipts shared by default rows and grouped presentation. */
@Component({
  selector: 'chat-tool-receipts',
  standalone: true,
  imports: [ChatStatusPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: STATUS_PANEL_TEXT_STYLES,
  template: `@for (receipt of receipts(); track receipt.id) {
    <div chatStatusPanel tone="success" [lead]="receipt.lead" class="tp-tool-activity__receipt"><p>{{ receipt.text }}</p></div>
    }`,
})
export class ChatToolReceiptsComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly activities = input.required<readonly ToolActivityInfo[]>();
  readonly receipts = computed(() => receiptOutcomes(this.activities()));
}
/** Human-readable activity with expandable diagnostic details and an always-mounted rich-result slot. */
@Component({
  selector: 'chat-tool-activity',
  standalone: true,
  imports: [ChatToolOutcomesComponent, ChatToolReceiptsComponent],
  host: { '[class.tp-step]': 'grouped() || inTrace' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_HOST_TOKENS,
    activityStyles,
    STATUS_PANEL_RETRY_STYLES,
  ],
  template: ` <section
    class="tp-tool-activity"
    [attr.data-phase]="phase()"
    [attr.data-tool-id]="resolved().id"
  >
    <details class="tp-tool-activity__details" [open]="defaultExpanded()">
      <summary class="tp-tool-activity__heading tp-fold">
        <svg class="tp-turn" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 3l5 5-5 5"/>
        </svg>
        <i class="tp-mark" aria-hidden="true">
          @let state = phase();
          @if (state === 'running') {
            <i class="tp-activity-dot"></i>
          } @else {
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path [attr.d]="paths[state]"/>
            </svg>
          }
        </i>
        <span class="tp-tool-activity__label" [attr.data-active]="state === 'running'">{{ heading() }}</span>
        <span class="tp-tool-activity__phase">{{ phaseLabel() }}</span>
        @if (duration() !== undefined) {
          <span class="tp-tool-activity__duration">{{ duration() }} ms</span>
        }
      </summary>
      <dl class="tp-raw">
        <dt>Tool</dt><dd><code>{{ resolved().name }}</code></dd>
        <dt>Call ID</dt><dd><code>{{ resolved().id }}</code></dd>
        @if (resolved().argumentsText !== undefined) {
          <dt>Arguments</dt><dd><pre>{{ resolved().argumentsText }}</pre></dd>
        }
        @if (resolved().resultText !== undefined) {
          <dt>Result</dt><dd><pre>{{ resolved().resultText }}</pre></dd>
        }
        @if (resolved().errorText !== undefined) {
          <dt>Error</dt><dd><pre>{{ resolved().errorText }}</pre></dd>
        }
      </dl>
    </details>
    <div class="tp-step-body">
      @if (phase() === 'error' && !grouped()) {
        @if (retrying(); as retryingText) {
          <p class="tp-tool-activity__label tp-tool-activity__retrying" data-active="true"><i class="tp-activity-dot" aria-hidden="true"></i>{{ retryingText }}</p>
        }
        <p role="alert" class="tp-tool-activity__error">
          {{ resolved().errorSummary ?? 'This tool could not finish.' }}
        </p>
      }
      @if (retry(); as retry) {
        <button type="button" class="tp-tool-activity__retry" (click)="toolRetry.emit(retry.activity)">{{ retry.label }}</button>
      }
      <chat-tool-outcomes [activities]="[resolved()]" />
      <chat-tool-receipts [activities]="[resolved()]" />
      <ng-content />
    </div>
  </section>`,
})
export class ChatToolActivityComponent {
  protected readonly chatRuntime = injectChatRuntime();
  protected readonly inTrace = !!inject(ChatTraceComponent, { host: true, optional: true });
  protected readonly paths = phasePaths;
  readonly activity = input.required<ToolActivityInfo>();
  /** Expand the raw tool data on first render. Activity updates retain the user's choice. */
  readonly defaultExpanded = input(false);
  /** Set when an enclosing group shows the failure in its own panel; the row then names the failure only by its status word. */
  readonly grouped = input(false);
  /** Set by `chat-tool-calls` while a later call repeats this failed one: "Retrying toSorted read". */
  readonly retrying = input<string | undefined>(undefined);
  /** Direct primitive use gets the same failed-outcome display as projected rows. */
  protected readonly resolved = computed(() => {
    const activity = this.activity();
    return resolveToolOutcome(activity, activity.outcome);
  });
  readonly phase = computed(() => this.resolved().phase ?? 'unknown');
  readonly phaseLabel = computed(() => labels[this.phase()]);
  /** The app's label, else the tool name read as words. */
  protected readonly heading = computed(() => toolActivityHeading(this.resolved()));
  /** Emits the failed activity when its declared retry is activated. The application owns what a retry does. */
  readonly toolRetry = output<ToolActivityInfo>();
  protected readonly retry = computed(
    () => activityFailures([this.resolved()])[0]?.retry
  );
  readonly duration = computed(() => {
    const ms = this.resolved().durationMs;
    return ms !== undefined && Number.isFinite(ms) && ms >= 0 ? ms : undefined;
  });
}
/** Opt-in group for related tools; does not group custom views or manage their lifecycle. */
@Component({
  selector: 'chat-tool-activity-group',
  standalone: true,
  imports: [
    ChatToolActivityComponent,
    ChatToolOutcomesComponent,
    ChatToolReceiptsComponent,
    ChatStatusPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_HOST_TOKENS,
    groupStyles,
    ACTIVITY_SUMMARY_STYLES,
    STATUS_PANEL_TEXT_STYLES,
    STATUS_PANEL_ERROR_STYLES,
    STATUS_PANEL_RETRY_STYLES,
  ],
  template: ` <section
    class="tp-tool-activity-group"
    [attr.data-phase]="phase()"
    [attr.data-active]="summary().active"
  >
    @if (resolved().length) {
    <details class="tp-tool-activity-group__details" [open]="open()" (toggle)="open.set($any($event.target).open)">
      <summary class="tp-fold" [class.tp-group-error]="failed()">
        <svg class="tp-turn" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 3l5 5-5 5"/>
        </svg>
        @if (summary().active && !open()) { <i class="tp-activity-dot" aria-hidden="true"></i> }
        <span
          class="tp-tool-activity__label"
          [attr.data-active]="summary().active && !open()"
          >{{ summary().active && open() && label() === undefined ? working() : summary().label }}</span
        >
        @if (summary().cue) {<span class="tp-tool-activity__cue tp-meta">{{
          summary().cue
        }}</span
        >}
      </summary>
      <div class="tp-tool-activity-group__items tp-thread">
        @for (activity of resolved(); track activity.id) {
        <chat-tool-activity [activity]="withoutOutcome(activity)" [grouped]="true">
          @if (open()) { <chat-tool-outcomes [activities]="[activity]" show="sources" /> }
        </chat-tool-activity> }
        @for (step of upcomingSteps(); track $index) {
        <p class="tp-tool-activity-group__plan-step">{{ step.label }}</p>
        }
      </div>
    </details>
    }
    @if (summary().active && (elapsed() !== undefined || stoppable())) {
    <div class="tp-tool-activity-group__progress tp-group-bar">
      @if (elapsed() !== undefined) {
      <span class="tp-tool-activity-group__elapsed tp-group-elapsed">{{ elapsed() }}</span>
      }
      @if (stoppable()) {
      <button type="button" class="tp-tool-activity-group__stop tp-group-stop" (click)="stop.emit()">Stop</button>
      }
    </div>
    }
    @if (resolved().length) {
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      class="tp-tool-activity__status"
    >
      {{ summary().status }}{{ receiptStatus() }}
    </p>
    <chat-tool-outcomes [activities]="resolved()" [show]="open() ? 'outcomes' : 'all'" />
    } @if (failed()) {
    <div chatStatusPanel tone="danger" role="alert" class="tp-tool-activity__error">
      @for (failure of failures(); track failure.key) {
      <p>{{ failure.text }}</p>
      @if (failure.retry; as retry) {
      <button type="button" class="tp-tool-activity__retry" (click)="toolRetry.emit(retry.activity)">{{ retry.label }}</button>
      } } @empty {
      <p>Some tools could not finish.</p>
      }
    </div>
    }
    <chat-tool-receipts [activities]="resolved()" />
    <ng-content />
  </section>`,
})
export class ChatToolActivityGroupComponent {
  protected readonly chatRuntime = injectChatRuntime();
  protected withoutOutcome(activity: ToolActivityInfo): ToolActivityInfo {
    return { ...activity, outcome: undefined };
  }
  readonly activities = input.required<readonly ToolActivityInfo[]>();
  /** Resolved once so the label, cue, live region and rows agree on each phase. */
  protected readonly resolved = computed(() =>
    this.activities().map((activity) =>
      resolveToolOutcome(activity, activity.outcome)
    )
  );
  readonly label = input<string>();
  /** Open the group on first render. Subsequent user choices survive activity updates. */
  readonly defaultExpanded = input(false);
  /** Steps the agent declared, such as `agent.plan()`. While the group runs and is open, its pending steps follow the calls, dimmed. */
  readonly plan = input<readonly AgentPlanStep[] | undefined>(undefined);
  /** Offers a Stop button beside the elapsed time while the group runs. Pair it with `(stop)`. */
  readonly stoppable = input(false);
  /** Emits when Stop is activated. The application owns what stopping does, usually `agent.stop()`. */
  readonly stop = output<void>();
  /** Whether the group's details are open; open and running, the heading reads "Working · 1 of 3 done". */
  protected readonly open = linkedSignal(this.defaultExpanded);
  protected readonly working = computed(() => workingLabel(this.resolved()));
  protected readonly upcomingSteps = computed(() =>
    this.summary().active
      ? this.plan()?.filter((step) => step.status === 'pending') ?? []
      : []
  );
  /** Client-observed start of the running stretch, and a clock that ticks once a second only while it runs. */
  private readonly startedAt = signal<number | undefined>(undefined);
  private readonly now = signal(0);
  /** Time since the group last started running, as "45s" or "1m 05s"; undefined while idle. */
  protected readonly elapsed = computed(() => {
    const start = this.startedAt();
    return this.summary().active && start !== undefined
      ? formatElapsed(this.now() - start)
      : undefined;
  });
  constructor() {
    let timer: ReturnType<typeof setInterval> | undefined;
    const clear = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    inject(DestroyRef).onDestroy(clear);
    effect(() => {
      const active = this.summary().active;
      if (!active) {
        clear();
        this.startedAt.set(undefined);
        return;
      }
      if (timer !== undefined) return;
      const begun = Date.now();
      this.startedAt.set(begun);
      this.now.set(begun);
      timer = setInterval(() => this.now.set(Date.now()), 1000);
    });
  }
  readonly progress = computed(() => activityProgress(this.resolved()));
  readonly summary = computed(() =>
    activitySummary(this.resolved(), this.label())
  );
  readonly failed = computed(() =>
    this.resolved().some((item) => item.phase === 'error')
  );
  /** Emits the failed activity when its declared retry is activated. The application owns what a retry does. */
  readonly toolRetry = output<ToolActivityInfo>();
  /** Every observed call in transcript order, so a retry stops being offered once a later call repeats it or work is running. Defaults to this group's activities. */
  readonly context = input<readonly ToolActivityInfo[]>();
  protected readonly failures = computed(() =>
    activityFailures(this.resolved(), this.context())
  );
  protected readonly receiptStatus = computed(() =>
    receiptOutcomes(this.resolved())
      .map((receipt) => ` ${receipt.lead} ${receipt.text}`)
      .join('')
  );
  readonly phase = computed(() => this.summary().phase);
  readonly phaseLabel = computed(() => labels[this.phase()]);
}
