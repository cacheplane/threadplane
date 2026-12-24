import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ClientToolViewProps } from '@threadplane/angular/chat';
import { airportInfoSchema } from '../schemas';

type Props = ClientToolViewProps<typeof airportInfoSchema>;

/** Facts about one airport. Inputs are optional while arguments stream. */
@Component({
  selector: 'app-airport-info',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-component': 'airport_info' },
  template: `
    <div class="card">
      <div class="card__title">{{ code() ?? 'Airport' }}</div>
      <div class="card__name">{{ name() }}</div>
      <div class="card__sub">{{ city() }}</div>
      <dl class="card__meta">
        <div><dt>Elevation</dt><dd>{{ elevationFt() ?? '—' }} ft</dd></div>
        <div><dt>Runways</dt><dd>{{ runways() ?? '—' }}</dd></div>
      </dl>
    </div>
  `,
  styles: [`
    .card { max-width: 320px; padding: 16px; border-radius: var(--tplane-chat-radius-card); border: 1px solid color-mix(in srgb, var(--tplane-chat-text) 15%, transparent); background: var(--tplane-chat-surface); color: var(--tplane-chat-text); }
    .card__title { font-size: 24px; font-weight: 700; }
    .card__name { font-weight: 600; }
    .card__sub { color: var(--tplane-chat-text-muted); }
    .card__meta { display: flex; gap: 24px; margin: 12px 0 0; }
    .card__meta dt { font-size: 11px; text-transform: uppercase; color: var(--tplane-chat-text-muted); }
    .card__meta dd { margin: 0; font-weight: 600; }
  `],
})
export class AirportInfoComponent {
  readonly code = input<Props['code']>();
  readonly name = input<Props['name']>();
  readonly city = input<Props['city']>();
  readonly elevationFt = input<Props['elevationFt']>();
  readonly runways = input<Props['runways']>();
  readonly status = input<Props['status']>();
  readonly clientTool = input<Props['clientTool']>();
}
