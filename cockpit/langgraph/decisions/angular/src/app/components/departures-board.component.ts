import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ClientToolViewProps } from '@threadplane/angular/chat';
import { departuresBoardSchema } from '../schemas';

type Props = ClientToolViewProps<typeof departuresBoardSchema>;

/** The next departures from one airport. Inputs are optional while arguments stream. */
@Component({
  selector: 'app-departures-board',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-component': 'departures_board' },
  template: `
    <div class="card">
      <div class="card__title">Departures {{ airport() ? 'from ' + airport() : '' }}</div>
      <ul class="card__rows">
        @for (departure of departures() ?? []; track $index) {
          <li class="card__row">
            <span class="card__flight">{{ departure?.flight }}</span>
            <span>{{ departure?.destination }}</span>
            <span class="card__time">{{ departure?.time }}</span>
          </li>
        }
      </ul>
    </div>
  `,
  styles: [`
    .card { max-width: 360px; padding: 16px; border-radius: var(--tplane-chat-radius-card); border: 1px solid color-mix(in srgb, var(--tplane-chat-text) 15%, transparent); background: var(--tplane-chat-surface); color: var(--tplane-chat-text); }
    .card__title { font-weight: 600; }
    .card__rows { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
    .card__row { display: grid; grid-template-columns: 72px 1fr auto; gap: 12px; font-size: 14px; }
    .card__flight { font-weight: 600; }
    .card__time { font-variant-numeric: tabular-nums; color: var(--tplane-chat-text-muted); }
  `],
})
export class DeparturesBoardComponent {
  readonly airport = input<Props['airport']>();
  readonly departures = input<Props['departures']>();
  readonly status = input<Props['status']>();
  readonly clientTool = input<Props['clientTool']>();
}
