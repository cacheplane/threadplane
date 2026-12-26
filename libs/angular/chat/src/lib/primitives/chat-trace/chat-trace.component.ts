// libs/angular/chat/src/lib/primitives/chat-trace/chat-trace.component.ts
import { Component, ChangeDetectionStrategy, input, effect, computed } from '@angular/core';
import { disclosureOverride } from '../disclosure-state';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_TRACE_STYLES } from '../../styles/chat-trace.styles';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** The visual execution state used by a collapsible chat trace. */
export type TraceState = 'pending' | 'running' | 'done' | 'error';

/** Provides a collapsible trace section that expands automatically for running or error states. */
@Component({
  selector: 'chat-trace',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_TRACE_STYLES],
  host: {
    '[attr.data-state]': 'state()',
    '[attr.data-expanded]': 'expandedStr()',
  },
  template: `
    <button
      type="button"
      class="chat-trace__header tp-fold"
      [attr.aria-expanded]="expanded()"
      (click)="toggle()"
    >
      <svg class="chat-trace__chevron tp-turn" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5 3l5 5-5 5"/>
      </svg>
      @if (state() === 'running') {
        <span class="tp-activity-dot" aria-hidden="true"></span>
      }
      <span class="chat-trace__label">
        <ng-content select="[traceIcon]" />
        <ng-content select="[traceLabel]" />
      </span>
      <span class="tp-meta"><ng-content select="[traceMeta]" /></span>
    </button>
    @if (expanded()) {
      <div class="chat-trace__content"><ng-content /></div>
    }
  `,
})
export class ChatTraceComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly state = input<TraceState>('pending');
  /** Allow running or failed traces to open automatically when details are available. */
  readonly autoExpand = input(true);
  /** Default expansion when automatic expansion does not apply. */
  readonly defaultExpanded = input<boolean>(false);

  /** null = follow auto state-driven logic; non-null = manual override (user click). */
  private readonly override = disclosureOverride();

  readonly expanded = computed(() => {
    const state = this.state();
    const auto = this.autoExpand() && (state === 'running' || state === 'error');
    return this.override() ?? (auto || this.defaultExpanded());
  });

  readonly expandedStr = computed(() => String(this.expanded()));

  constructor() {
    let prevState: TraceState | undefined;
    effect(() => {
      const s = this.state();
      // Re-entering running/error from a terminal state: clear manual override
      // so auto-expand kicks in. (Not on done → done, not on user-toggled state.)
      if ((s === 'running' || s === 'error') && prevState && prevState !== s) {
        this.override.set(null);
      }
      prevState = s;
    });
  }

  toggle(): void {
    this.override.set(!this.expanded());
  }
}
