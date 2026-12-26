// libs/angular/chat/src/lib/primitives/chat-reasoning/chat-reasoning.component.ts
import {
  Component, ChangeDetectionStrategy,
  computed, effect, input,
} from '@angular/core';
import { disclosureOverride } from '../disclosure-state';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { CHAT_REASONING_STYLES } from '../../styles/chat-reasoning.styles';
import type { MessageDelivery } from '../../agent';
import { ChatStreamingMdComponent, markdownDocument } from '../../streaming/streaming-markdown.component';
import { formatDuration } from '../../utils/format-duration';
import { injectChatRuntime } from '../../styles/chat-runtime';

/**
 * Renders an assistant's reasoning content as a compact pill that
 * expands to reveal the underlying text. Three visual states:
 *
 * - Thinking (streaming, not yet answered): pill shows "Thinking…" with a pulsing dot; auto-expanded
 *   so the user sees reasoning stream in real time, on the first step only.
 * - Idle, with durationMs known: pill shows `Thought for {duration}`, and the
 *   number of steps when there are several; collapsed by default, expand on click.
 * - Idle, no duration: pill shows "Show reasoning", or the number of steps;
 *   collapsed by default.
 *
 * The body re-uses chat-streaming-md so reasoning content gets the same
 * markdown rendering pipeline as the visible response (lists, code,
 * step labels often appear in reasoning output).
 *
 * Internal state: a tristate "expanded" — null means follow auto state-
 * driven logic (force-expand while thinking, otherwise honor
 * defaultExpanded), boolean is a manual user choice that wins for the
 * lifetime of the instance.
 */
@Component({
  selector: 'chat-reasoning',
  standalone: true,
  imports: [ChatStreamingMdComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, CHAT_REASONING_STYLES],
  host: {
    '[attr.data-has-content]': 'hasContent()',
    '[attr.data-expanded]': 'expandedStr()',
    '[attr.data-streaming]': 'isStreaming()',
  },
  template: `
    <button
      type="button"
      class="chat-reasoning__header tp-fold"
      [attr.aria-expanded]="expanded()"
      (click)="toggle()"
    >
      <svg class="chat-reasoning__chevron tp-turn" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5 3l5 5-5 5"/>
      </svg>
      @if (isStreaming()) {
        <span class="chat-reasoning__pulse tp-activity-dot" aria-hidden="true"></span>
      }
      <span class="chat-reasoning__label">{{ resolvedLabel() }}</span>
    </button>
    @if (expanded()) {
      <div class="chat-reasoning__body">
        <chat-streaming-md [document]="document()" />
      </div>
    }
  `,
})
export class ChatReasoningComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly content = input<string>('');
  readonly delivery = input.required<MessageDelivery>();
  /** The step went on to its answer or a tool call, so the thinking is over while `delivery` still streams. */
  readonly answered = input<boolean>(false);
  readonly durationMs = input<number | undefined>(undefined);
  /**
   * How many reasoning steps the content joins; more than one is named in the
   * label. From the second step on, the panel does not open by itself: what the
   * earlier steps showed is below it, and would move.
   */
  readonly steps = input<number>(1);
  readonly label = input<string | undefined>(undefined);
  readonly defaultExpanded = input<boolean>(false);

  readonly hasContent = computed(() => (this.content() ?? '').length > 0);
  readonly isStreaming = computed(() => !this.answered() && this.delivery().phase === 'streaming');
  readonly document = computed(() =>
    markdownDocument(this.content(), this.delivery(), ':reasoning')
  );

  /** null = follow auto logic (first step streaming → expanded, else defaultExpanded). */
  private readonly override = disclosureOverride();

  readonly expanded = computed(() => this.override() ?? ((this.isStreaming() && this.steps() < 2) || this.defaultExpanded()));

  readonly expandedStr = computed(() => String(this.expanded()));

  readonly resolvedLabel = computed(() => {
    const explicit = this.label();
    if (explicit) return explicit;
    if (this.isStreaming()) return 'Thinking…';
    const several = this.steps() > 1 ? `${this.steps()} steps` : '';
    // Only claim a duration when a step reported timing: "Thought for <1s"
    // would read as "fast" when it really means "unknown".
    const ms = this.durationMs();
    if (typeof ms !== 'number') return several || 'Show reasoning';
    return `Thought for ${formatDuration(ms)}${several && ` · ${several}`}`;
  });

  constructor() {
    // Reset a manual close when streaming re-engages from idle (e.g. a new
    // response) so the auto force-expand logic takes over again. A reader who
    // opened it keeps it open. Spec §3.3 bullet 3.
    let prevStreaming = false;
    effect(() => {
      const streaming = this.isStreaming();
      if (!prevStreaming && streaming) {
        this.override.update(open => open || null);
      }
      prevStreaming = streaming;
    });
  }

  toggle(): void {
    this.override.set(!this.expanded());
  }
}
