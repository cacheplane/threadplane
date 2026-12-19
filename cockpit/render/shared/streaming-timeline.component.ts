import { Component, input } from '@angular/core';
import { StreamingSimulator } from './streaming-simulator';

@Component({
  selector: 'streaming-timeline',
  standalone: true,
  styles: ':host { display: block; }',
  template: `
    <section aria-label="Playback controls" class="playback">
      <div class="buttons">
        <button type="button" (click)="simulator().toggle()">
          {{ simulator().playing() ? 'Pause' : 'Play' }}
        </button>
        <button type="button" (click)="seek(simulator().total())">Finish</button>
        <button type="button" (click)="seek(0)">Reset</button>
      </div>

      <input
        #track
        type="range"
        aria-label="Playback position"
        min="0"
        [attr.max]="simulator().total()"
        step="1"
        [value]="simulator().position()"
        (input)="seek(track.valueAsNumber)"
      />

      <p role="status">
        {{ simulator().playing() ? 'Playing' : simulator().progress() === 1 ? 'Complete' : 'Paused' }}
        · <span aria-live="off">{{ simulator().position() }} {{ simulator().position() === 1 ? 'character' : 'characters' }}</span>
      </p>

      <div class="playback-speeds" role="group" aria-label="Playback speed">
        @for (s of speeds; track s) {
          <button
            type="button"
            [attr.aria-pressed]="simulator().speed() === s"
            (click)="simulator().setSpeed(s)">
            {{ s }}x
          </button>
        }
      </div>
    </section>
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
