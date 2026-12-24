import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ClientToolViewProps } from '@threadplane/angular/chat';
import { weatherCardSchema } from '../schemas';

type Props = ClientToolViewProps<typeof weatherCardSchema>;

/** Current weather at one airport. Inputs are optional while arguments stream. */
@Component({
  selector: 'app-weather-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-component': 'weather_card' },
  template: `
    <div class="card">
      <div class="card__title">{{ airport() ?? 'Weather' }}</div>
      <div class="card__big">{{ temperatureC() ?? '—' }}°C</div>
      <div class="card__sub">{{ conditions() }}</div>
      <div class="card__meta">Wind {{ windKts() ?? '—' }} kt</div>
    </div>
  `,
  styles: [`
    .card { max-width: 320px; padding: 16px; border-radius: var(--tplane-chat-radius-card); border: 1px solid color-mix(in srgb, var(--tplane-chat-text) 15%, transparent); background: var(--tplane-chat-surface); color: var(--tplane-chat-text); }
    .card__title { font-weight: 600; }
    .card__big { margin-top: 8px; font-size: 32px; font-weight: 700; }
    .card__sub { color: var(--tplane-chat-text-muted); }
    .card__meta { margin-top: 12px; font-size: 13px; color: var(--tplane-chat-text-muted); }
  `],
})
export class WeatherCardComponent {
  readonly airport = input<Props['airport']>();
  readonly temperatureC = input<Props['temperatureC']>();
  readonly conditions = input<Props['conditions']>();
  readonly windKts = input<Props['windKts']>();
  readonly status = input<Props['status']>();
  readonly clientTool = input<Props['clientTool']>();
}
