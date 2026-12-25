import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ClientToolViewProps } from '@threadplane/angular/chat';
import { flightStatusSchema } from '../schemas';

type Props = ClientToolViewProps<typeof flightStatusSchema>;

/** The status of one flight. Inputs are optional while arguments stream. */
@Component({
  selector: 'app-flight-status',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-component': 'flight_status' },
  template: `
    <div class="card">
      <div class="card__title">{{ flight() ?? 'Flight' }}</div>
      <div class="card__route">{{ origin() ?? '—' }} → {{ destination() ?? '—' }}</div>
      <dl class="card__meta">
        <div><dt>Scheduled</dt><dd>{{ scheduled() ?? '—' }}</dd></div>
        <div><dt>Estimated</dt><dd>{{ estimated() ?? '—' }}</dd></div>
        <div><dt>Gate</dt><dd>{{ gate() ?? '—' }}</dd></div>
      </dl>
    </div>
  `,
  styles: [`
    .card { max-width: 360px; padding: 16px; border-radius: var(--tplane-chat-radius-card); border: 1px solid color-mix(in srgb, var(--tplane-chat-text) 15%, transparent); background: var(--tplane-chat-surface); color: var(--tplane-chat-text); }
    .card__title { font-weight: 600; }
    .card__route { margin-top: 4px; font-size: 20px; font-weight: 700; }
    .card__meta { display: flex; gap: 24px; margin: 12px 0 0; }
    .card__meta dt { font-size: 11px; text-transform: uppercase; color: var(--tplane-chat-text-muted); }
    .card__meta dd { margin: 0; font-weight: 600; }
  `],
})
export class FlightStatusComponent {
  readonly flight = input<Props['flight']>();
  readonly origin = input<Props['origin']>();
  readonly destination = input<Props['destination']>();
  readonly scheduled = input<Props['scheduled']>();
  readonly estimated = input<Props['estimated']>();
  readonly gate = input<Props['gate']>();
  readonly status = input<Props['status']>();
  readonly clientTool = input<Props['clientTool']>();
}
