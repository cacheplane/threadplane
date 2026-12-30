import { Component, computed, input } from '@angular/core';
import { plot } from './flight-plot';

@Component({
  selector: 'flight-chart',
  template: `
    @if (chart(); as series) {
      <div class="flight-chart">
        <span>{{ label() }}</span>
        <div class="flight-count"><strong>{{ series.total }}</strong> this week</div>
        <div class="flight-plot">
          <svg viewBox="0 0 280 112" aria-hidden="true">
            @if (line()) {
              <polygon [attr.points]="'20,108 ' + series.line + ' 260,108'" />
              <polyline [attr.points]="series.line" />
              @for (p of series.points; track p.day) {
                <circle [attr.cx]="p.x" [attr.cy]="p.y" r="5" />
              }
            } @else {
              @for (p of series.points; track p.day) {
                <rect [attr.x]="p.x - 12" [attr.y]="p.y"
                      width="24" [attr.height]="108 - p.y" rx="4" />
              }
            }
          </svg>
          <div class="flight-days">
            @for (p of series.points; track p.day) {
              <span>{{ p.day }} <b>{{ p.value }}</b></span>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class Chart {
  readonly label = input.required<string>();
  readonly values = input.required<number[]>();
  readonly line = input(false);
  readonly chart = computed(() => plot(this.values()));
}

@Component({
  imports: [Chart],
  template: '<flight-chart [label]="label()" [values]="values()" />',
})
export class BarChart {
  readonly label = input.required<string>();
  readonly values = input.required<number[]>();
}

@Component({
  imports: [Chart],
  template:
    '<flight-chart [label]="label()" [values]="values()" [line]="true" />',
})
export class LineChart {
  readonly label = input.required<string>();
  readonly values = input.required<number[]>();
}
