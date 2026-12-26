import {
  Component,
  ChangeDetectionStrategy,
  computed,
  input,
  output,
  linkedSignal,
  ElementRef,
  inject,
} from '@angular/core';
import type { DebugAgentCheckpoint, DebugAgentWithHistory } from '../debug-agent';
import { DebugCheckpointCardComponent, type DebugCheckpoint } from '../debug-checkpoint-card.component';
import { DebugStateDiffComponent } from '../debug-state-diff.component';
import { toDebugCheckpoint, extractStateValues } from '../debug-utils';

export type Direction = 'up' | 'down' | 'home' | 'end';

/**
 * Pure selection-step function. Exported for unit testing — the component's
 * keyboard handler delegates to it.
 */
export function stepSelection(dir: Direction, current: number, count: number): number {
  if (count === 0) return -1;
  switch (dir) {
    case 'down': return Math.min(current + 1, count - 1);
    case 'up':   return Math.max(current - 1, 0);
    case 'home': return 0;
    case 'end':  return count - 1;
  }
}

@Component({
  selector: 'chat-debug-timeline-inspector',
  standalone: true,
  imports: [DebugCheckpointCardComponent, DebugStateDiffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
    :host { display: flex; flex-direction: column; height: 100%; outline: none; }
    .timeline__header {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px;
      border-bottom: 1px solid var(--tplane-chat-debug-border);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--tplane-chat-debug-text-subtle);
      background: var(--tplane-chat-debug-bg);
    }
    .timeline__count { display: inline-flex; align-items: center; gap: 6px; }
    .timeline__count-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 18px;
      padding: 0 6px;
      border-radius: var(--tplane-chat-radius-card);
      background: var(--tplane-chat-debug-surface);
      border: 1px solid var(--tplane-chat-debug-border);
      color: var(--tplane-chat-debug-text);
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0;
      text-transform: none;
      font-variant-numeric: tabular-nums;
    }
    .timeline__clear {
      min-height: 24px;
      background: transparent;
      border: 0;
      cursor: pointer;
      color: var(--tplane-chat-debug-text-subtle);
      font: inherit;
      font-size: 11px;
      letter-spacing: 0;
      text-transform: none;
      padding: 2px 6px;
      border-radius: var(--tplane-chat-radius-card);
      transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    }
    .timeline__clear:hover:not(:disabled) {
      color: var(--tplane-chat-debug-text);
      background: var(--tplane-chat-debug-surface);
    }
    .timeline__clear:disabled { opacity: 0.4; cursor: default; }
    .timeline__list {
      flex: 1;
      overflow-y: auto;
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: var(--tplane-chat-debug-bg);
    }
    .timeline__empty {
      padding: 24px 16px;
      text-align: center;
      color: var(--tplane-chat-debug-text-subtle);
      font-size: 13px;
    }
    .timeline__row { display: flex; flex-direction: column; gap: 8px; }
    .timeline__row-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .timeline__row button.row-action {
      min-height: 24px;
      background: var(--tplane-chat-debug-bg-deep);
      border: 1px solid var(--tplane-chat-debug-border);
      border-radius: var(--tplane-chat-radius-card);
      padding: 3px 8px;
      font: inherit;
      font-size: 11px;
      color: var(--tplane-chat-debug-text-muted);
      cursor: pointer;
      transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), border-color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    }
    .timeline__row button.row-action:hover {
      color: var(--tplane-chat-debug-text);
      border-color: var(--tplane-chat-debug-border-strong);
    }
    .timeline__diff {
      padding: 12px;
      background: var(--tplane-chat-debug-bg-deep);
      border: 1px solid var(--tplane-chat-debug-border);
      border-radius: var(--tplane-chat-debug-radius-input);
      color: var(--tplane-chat-debug-text);
      overflow-wrap: anywhere;
    }
    @container (max-width: 240px) {
      .timeline__header, .timeline__list { padding-inline: 12px; }
      .timeline__diff { padding: 4px; }
    }
    @media (pointer: coarse) {
      .timeline__clear, .timeline__row button.row-action { min-height: 44px; }
    }
    `,
  ],
  template: `
    <div class="timeline__header">
      <span class="timeline__count">
        <span class="timeline__count-badge">{{ checkpoints().length }}</span>
        <span>checkpoint{{ checkpoints().length === 1 ? '' : 's' }}</span>
      </span>
      <button
        type="button"
        class="timeline__clear"
        [disabled]="selectedIndex() < 0"
        (click)="selectedIndex.set(-1)"
      >Clear selection</button>
    </div>
    <div
      class="timeline__list"
      role="group"
      aria-label="Checkpoint timeline"
    >
      @if (checkpoints().length === 0) {
        <div class="timeline__empty">No checkpoints yet. Send a message to populate the timeline.</div>
      }
      @for (cp of checkpoints(); let i = $index; track cp.checkpointId ?? i) {
        <div class="timeline__row">
          <chat-debug-checkpoint-card
            [checkpoint]="cp"
            [isSelected]="i === selectedIndex()"
            [tabStop]="i === selectedIndex() || (i === 0 && selectedIndex() < 0)"
            (keydown)="onKey($event, i)"
            (selected)="selectedIndex.set(i)"
          />
          @if (i === selectedIndex() && cp.checkpointId) {
            <div class="timeline__row-actions">
              <button class="row-action" type="button" (click)="replayRequested.emit(cp.checkpointId!)">Replay</button>
              <button class="row-action" type="button" (click)="forkRequested.emit(cp.checkpointId!)">Fork</button>
            </div>
          }
          @if (i === selectedIndex()) {
            <div class="timeline__diff">
              <chat-debug-state-diff
                [before]="previousStateAt(i)"
                [after]="currentStateAt(i)"
              />
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class TimelineInspectorComponent {
  readonly agent = input.required<DebugAgentWithHistory>();
  readonly replayRequested = output<string>();
  readonly forkRequested = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * The agent's history as the timeline lists it: newest first. The agent
   * reports `checkpoints()` oldest first; rows, their positional `Step n`
   * labels and the diffs all follow the listed order, so `Step 1` is the
   * newest checkpoint.
   */
  private readonly listed = computed((): readonly DebugAgentCheckpoint[] =>
    [...(this.agent().checkpoints() ?? [])].reverse(),
  );

  readonly checkpoints = computed((): DebugCheckpoint[] =>
    this.listed().map((cp, i) => toDebugCheckpoint(cp, i)),
  );

  // A new checkpoint pushes every older row down. Keep actions tied to
  // the original checkpoint, clearing selection if it no longer exists.
  readonly selectedIndex = linkedSignal<readonly DebugAgentCheckpoint[], number>({
    source: this.listed,
    computation: (rows, previous) => {
      const selected = previous?.source[previous.value];
      if (!selected) return -1;
      return selected.id ? rows.findIndex(row => row.id === selected.id) : rows.indexOf(selected);
    },
  });

  currentStateAt(i: number): Record<string, unknown> {
    return extractStateValues(this.listed()[i]);
  }

  /** The state of the row listed above row `i`; empty for the first row. */
  previousStateAt(i: number): Record<string, unknown> {
    if (i <= 0) return {};
    return extractStateValues(this.listed()[i - 1]);
  }

  protected onKey(ev: KeyboardEvent, index: number): void {
    if (ev.defaultPrevented || ev.isComposing) return;
    const map: Record<string, Direction | undefined> = {
      ArrowDown: 'down',
      ArrowUp: 'up',
      Home: 'home',
      End: 'end',
    };
    const dir = map[ev.key];
    if (!dir) return;
    ev.preventDefault();
    const next = stepSelection(dir, index, this.checkpoints().length);
    this.selectedIndex.set(next);
    this.host.nativeElement.querySelectorAll<HTMLButtonElement>('chat-debug-checkpoint-card button')[next]?.focus();
  }
}
