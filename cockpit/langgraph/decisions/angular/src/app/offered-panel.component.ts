import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AgentDecision } from '@threadplane/core';
import { offeredView } from './offered';

/**
 * Shows which components the decision model offered for the latest message,
 * with the probability it gave each one.
 */
@Component({
  selector: 'app-offered-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="op" aria-labelledby="op-heading">
      <h3 id="op-heading" class="op__heading">Offered components</h3>
      @if (view().status === 'none') {
        <p class="op__note">Send a message to see which components the decision model offers.</p>
      } @else {
        @if (view().status === 'abstained') {
          <p class="op__note">No component was a confident match, so every component was offered.</p>
        } @else if (view().status === 'failed') {
          <p class="op__note">The decision failed ({{ view().reason }}), so every component was offered.</p>
        }
        <ul class="op__rows">
          @for (row of view().rows; track row.name) {
            <li class="op__row" [attr.data-offered]="row.offered">
              <code class="op__name" [attr.title]="row.name">{{ row.name }}</code>
              <span class="op__prob">{{ row.probability === undefined ? '—' : percent(row.probability) }}</span>
              <span class="op__label">{{ row.offered ? 'Offered' : 'Held back' }}</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: [`
    .op { color: var(--tplane-chat-text); }
    .op__heading { margin: 0 0 12px; font-size: 14px; font-weight: 600; }
    .op__note { margin: 0 0 12px; font-size: 13px; color: var(--tplane-chat-text-muted); }
    .op__rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .op__row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border: 1px solid color-mix(in srgb, var(--tplane-chat-text) 15%, transparent);
      border-radius: var(--tplane-chat-radius-card);
      background: var(--tplane-chat-surface);
    }
    /* The inspector breaks words anywhere; keep each name on one line and end a long one in an ellipsis. */
    .op__name {
      min-width: 0;
      overflow: hidden;
      overflow-wrap: normal;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-size: 12px;
    }
    .op__prob { font-size: 13px; font-variant-numeric: tabular-nums; color: var(--tplane-chat-text-muted); }
    .op__label { font-size: 12px; font-weight: 600; min-width: 64px; text-align: right; }
    .op__row[data-offered='false'] { opacity: 0.6; }
    .op__row[data-offered='false'] .op__label { color: var(--tplane-chat-text-muted); }
  `],
})
export class OfferedPanelComponent {
  readonly decisions = input<readonly AgentDecision[] | undefined>();
  readonly catalog = input.required<readonly string[]>();

  protected readonly view = computed(() => offeredView(this.decisions(), this.catalog()));

  protected percent(probability: number): string {
    return `${Math.round(probability * 100)}%`;
  }
}
