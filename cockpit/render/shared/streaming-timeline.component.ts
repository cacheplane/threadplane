import { Component, input } from '@angular/core';
import { StreamingSimulator } from './streaming-simulator';

@Component({
  selector: 'streaming-timeline',
  standalone: true,
  styles: `
    :host {
      --tl-green: var(--ds-render-green, #1a7a40);
      --tl-green-bright: #35b06a;
      display: block;
    }
    .tl {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      background: var(--ds-surface, #1c1c1c);
      border-top: 1px solid var(--ds-border, #2d2d2d);
    }
    .tl__play {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      border: 0;
      flex-shrink: 0;
      color: #eafff2;
      background: var(--tl-green);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 2px 12px rgba(26, 122, 64, 0.5);
      transition: transform 0.1s ease, box-shadow 0.15s ease;
    }
    .tl__play:hover { box-shadow: 0 3px 16px rgba(53, 176, 106, 0.6); }
    .tl__play:active { transform: scale(0.94); }
    .tl__track {
      flex: 1;
      min-width: 0;
      width: 100%;
      height: 34px;
      accent-color: var(--tl-green-bright);
      cursor: pointer;
    }
    .tl__count {
      flex-shrink: 0;
      min-width: 100px;
      text-align: right;
      font-family: var(--ds-font-mono, ui-monospace, monospace);
      font-size: 11px;
      color: var(--ds-text-muted, #a0a0a0);
      font-variant-numeric: tabular-nums;
    }
    .tl__count b { color: var(--ds-text-primary, #f5f5f5); font-weight: 600; }
    .tl__speeds { display: flex; gap: 4px; flex-shrink: 0; }
    .tl__speed {
      font-size: 10.5px;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid var(--ds-border, #2d2d2d);
      background: var(--ds-surface-dim, #0a0a0a);
      color: var(--ds-text-muted, #a0a0a0);
      cursor: pointer;
      transition: color 0.12s ease, background 0.12s ease, border-color 0.12s ease;
    }
    .tl__speed:hover { color: var(--ds-text-secondary, #c8c8c8); }
    .tl__speed--on {
      color: var(--tl-green-bright);
      border-color: rgba(53, 176, 106, 0.35);
      background: rgba(53, 176, 106, 0.12);
      font-weight: 600;
    }
    .tl__action {
      font-size: 13px;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid var(--ds-border);
      background: var(--ds-surface);
      color: var(--ds-text-primary);
      cursor: pointer;
      min-height: 36px;
    }
    @container example (width < 620px) {
      /* Keep transport controls and the scrubber accessible at phone widths. */
      .tl {
        display: grid;
        grid-template-columns: auto 1fr auto;
        gap: 6px 12px;
      }
      .tl__track { grid-column: 1 / -1; }
      .tl__action { min-height: 44px; }
      .tl__count { grid-column: 1 / 3; text-align: start; }
      .tl__play, .tl__speed { width: 44px; height: 44px; }
    }
  `,
  template: `
    <div class="tl">
      <button class="tl__play" type="button" aria-label="Play or pause" (click)="simulator().toggle()">
        @if (simulator().playing()) {
          <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
            <rect x="3" y="2" width="3" height="10" rx="1" />
            <rect x="8" y="2" width="3" height="10" rx="1" />
          </svg>
        } @else {
          <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
            <polygon points="4,2 12,7 4,12" />
          </svg>
        }
      </button>

      <button type="button" class="tl__action" (click)="seek(simulator().total())">Finish</button>
      <button type="button" class="tl__action" (click)="seek(0)">Reset</button>

      <input
        #track
        type="range"
        class="tl__track"
        aria-label="Playback position"
        min="0"
        [attr.max]="simulator().total()"
        step="1"
        [value]="simulator().position()"
        (input)="seek(track.valueAsNumber)"
      />

      <div class="tl__count"><b>{{ simulator().position() }}</b> / {{ simulator().total() }} chars</div>

      <div class="tl__speeds">
        @for (s of speeds; track s) {
          <button
            type="button"
            class="tl__speed"
            [attr.aria-pressed]="simulator().speed() === s"
            [class.tl__speed--on]="simulator().speed() === s"
            (click)="simulator().setSpeed(s)">
            {{ s }}x
          </button>
        }
      </div>
    </div>
  `,
})
export class StreamingTimelineComponent {
  readonly simulator = input.required<StreamingSimulator>();
  protected readonly speeds = [1, 2, 4];

  protected seek(position: number): void {
    this.simulator().pause();
    this.simulator().seek(position);
  }
}
