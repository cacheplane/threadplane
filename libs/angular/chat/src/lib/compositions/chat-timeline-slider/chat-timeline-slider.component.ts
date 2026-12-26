// libs/angular/chat/src/lib/compositions/chat-timeline-slider/chat-timeline-slider.component.ts
import {
  Component, computed, input, linkedSignal, output,
  ChangeDetectionStrategy,
} from '@angular/core';
import type { Agent, AgentCheckpoint } from '../../agent';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Lists agent checkpoints, newest first, and emits replay or fork requests for their identifiers. */
@Component({
  selector: 'chat-timeline-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, `
    :host { display: block; padding: var(--tplane-chat-space-2); }
    .timeline-slider__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 var(--tplane-chat-space-1) var(--tplane-chat-space-2);
    }
    .timeline-slider__title {
      font-size: var(--tplane-chat-font-size-sm);
      font-weight: 500;
      color: var(--tplane-chat-text);
      margin: 0;
    }
    .timeline-slider__count {
      font-size: var(--tplane-chat-font-size-xs);
      color: var(--tplane-chat-text-muted);
    }
    .timeline-slider__empty {
      text-align: center;
      padding: var(--tplane-chat-space-4);
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
    }
    .timeline-slider__list {
      list-style: none;
      padding-inline-start: 12px;
      margin: 0;
      border-inline-start: 1px solid var(--tplane-chat-separator);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .timeline-slider__entry {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 6px 8px;
      margin-inline-start: -1px;
      border-inline-start: 2px solid transparent;
      border-radius: var(--tplane-chat-radius-button);
      cursor: default;
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-sm);
      transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    }
    .timeline-slider__entry:hover { background: color-mix(in srgb, var(--tplane-chat-text) 5%, transparent); }
    .timeline-slider__entry[data-active="true"] {
      border-inline-start-color: var(--tplane-chat-primary);
      color: var(--tplane-chat-text);
    }
    .timeline-slider__index {
      width: 22px;
      height: 22px;
      border-radius: var(--tplane-chat-radius-launcher);
      background: var(--tplane-chat-surface-alt);
      color: var(--tplane-chat-text-muted);
      font-size: var(--tplane-chat-font-size-xs);
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .timeline-slider__entry[data-active="true"] .timeline-slider__index {
      background: var(--tplane-chat-primary);
      color: var(--tplane-chat-on-primary);
    }
    .timeline-slider__body { flex: 1 1 8rem; min-width: 0; }
    .timeline-slider__label {
      font-weight: 500;
      color: var(--tplane-chat-text);
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--tplane-chat-font-size-sm);
    }
    .timeline-slider__id {
      font-family: var(--tplane-chat-font-mono);
      font-size: var(--tplane-chat-font-size-xs);
      color: var(--tplane-chat-text-muted);
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .timeline-slider__actions { display: flex; gap: 8px; flex-wrap: wrap; margin-inline-start: auto; }
    .timeline-slider__btn {
      min-height: 32px;
      padding: 4px 12px;
      font: inherit;
      font-size: var(--tplane-chat-font-size-xs);
      border-radius: var(--tplane-chat-radius-button);
      background: var(--tplane-chat-surface-alt);
      color: var(--tplane-chat-text);
      border: 1px solid var(--tplane-chat-separator);
      cursor: pointer;
      transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    }
    .timeline-slider__btn:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
    @media (pointer: coarse) { .timeline-slider__btn { min-height: 44px; } }
    .timeline-slider__btn:enabled:hover { background: color-mix(in srgb, var(--tplane-chat-text) 8%, transparent); }
    .timeline-slider__btn:disabled { opacity: .6; cursor: default; }
  `],
  template: `
    <div class="timeline-slider__header">
      <h3 class="timeline-slider__title">Timeline</h3>
      <span class="timeline-slider__count">{{ history().length }} {{ history().length === 1 ? 'checkpoint' : 'checkpoints' }}</span>
    </div>

    @if (history().length === 0) {
      <p class="timeline-slider__empty">No checkpoints yet.</p>
    } @else {
      <ul class="timeline-slider__list">
        @for (cp of history(); track cp.id ?? $index; let i = $index) {
          @let label = cp.label || 'Step ' + (i + 1);
          <li
            class="timeline-slider__entry"
            [attr.data-active]="i === selectedIndex() ? 'true' : null"
          >
            <span class="timeline-slider__index">{{ i + 1 }}</span>
            <div class="timeline-slider__body">
              <p class="timeline-slider__label">{{ label }}</p>
              @if (cp.id) {
                <p class="timeline-slider__id">{{ cp.id }}</p>
              }
            </div>
            <div class="timeline-slider__actions">
              <button type="button" class="timeline-slider__btn" [disabled]="!cp.id"
                      [attr.aria-label]="'Replay from ' + label" (click)="replay(cp)">Replay</button>
              <button type="button" class="timeline-slider__btn" [disabled]="!cp.id"
                      [attr.aria-label]="'Fork from ' + label" (click)="fork(cp, i)">Fork</button>
            </div>
          </li>
        }
      </ul>
    }
  `,
})
export class ChatTimelineSliderComponent {
  protected readonly chatRuntime = injectChatRuntime();
  readonly agent = input.required<Agent>();

  /**
   * The checkpoints as listed: newest first, numbered from 1 at the latest. A
   * checkpoint without a label is named `Step n` by that number.
   * `agent.checkpoints()` itself is oldest first.
   */
  readonly history = computed<readonly AgentCheckpoint[]>(() => [...(this.agent().checkpoints() ?? [])].reverse());

  /** Keep the same checkpoint highlighted when new entries move it down the list. */
  readonly selectedIndex = linkedSignal<readonly AgentCheckpoint[], number>({
    source: this.history,
    computation: (history, previous) => {
      const id = previous?.source[previous.value]?.id;
      return id ? history.findIndex(cp => cp.id === id) : -1;
    },
  });

  readonly replayRequested = output<string>();
  readonly forkRequested = output<string>();

  replay(cp: AgentCheckpoint): void {
    if (cp.id) this.replayRequested.emit(cp.id);
  }

  fork(cp: AgentCheckpoint, index: number): void {
    if (!cp.id) return;
    this.selectedIndex.set(index);
    this.forkRequested.emit(cp.id);
  }
}
