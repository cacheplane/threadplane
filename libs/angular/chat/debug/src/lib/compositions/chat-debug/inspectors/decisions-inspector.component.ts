import {
  Component,
  ChangeDetectionStrategy,
  input,
  computed,
} from '@angular/core';
import type { AgentDecision } from '@threadplane/core';
import { CHAT_DEBUG_TOKENS } from '../chat-debug-tokens';

interface AnswerLine {
  readonly id: string;
  readonly text: string;
}

interface DecisionRow {
  readonly key: string;
  readonly heading: string;
  readonly status: string;
  readonly detail: string;
  readonly answers: readonly AnswerLine[];
  readonly meta: readonly string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function percent(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value * 100)}%`
    : '—';
}

function json(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** `id percent` for each entry, in key order. */
function levels(probabilities: Record<string, unknown>): string[] {
  return Object.entries(probabilities).map(([id, p]) => `${id} ${percent(p)}`);
}

/** The line for one answer. Stored state may come from another build, so any shape is read defensively. */
function answerText(answer: unknown): string {
  if (!isObject(answer)) return json(answer);
  const type = answer['type'];
  if (type === 'yesNo' && Object.hasOwn(answer, 'probability'))
    return percent(answer['probability']);
  if (
    type === 'choice' &&
    typeof answer['choice'] === 'string' &&
    isObject(answer['probabilities'])
  ) {
    return [answer['choice'], ...levels(answer['probabilities'])].join(' · ');
  }
  if (
    type === 'score' &&
    typeof answer['score'] === 'number' &&
    Number.isFinite(answer['score']) &&
    isObject(answer['probabilities'])
  ) {
    return [
      answer['score'].toFixed(2),
      ...levels(answer['probabilities']),
    ].join(' · ');
  }
  return json(answer);
}

function toRow(record: AgentDecision, index: number): DecisionRow {
  const outcome: Partial<AgentDecision['outcome']> = isObject(record.outcome)
    ? record.outcome
    : {};
  const status =
    typeof outcome.status === 'string' ? outcome.status : 'unknown';
  const detail: string[] = [];
  if (Array.isArray(outcome.selected) && outcome.selected.length > 0)
    detail.push(outcome.selected.join(', '));
  if (
    status !== 'acted' &&
    typeof outcome.reason === 'string' &&
    outcome.reason
  )
    detail.push(outcome.reason);
  const answers = isObject(record.answers)
    ? Object.entries(record.answers)
    : [];
  const meta: string[] = [];
  if (record.model) meta.push(String(record.model));
  if (record.requestId) meta.push(String(record.requestId));
  if (typeof record.latencyMs === 'number' && Number.isFinite(record.latencyMs))
    meta.push(`${record.latencyMs} ms`);
  if (record.at) meta.push(String(record.at));
  return {
    key: `${record.id ?? ''}:${index}`,
    heading: record.version
      ? `${record.name} v${record.version}`
      : String(record.name),
    status,
    detail: detail.join(' · '),
    answers: answers.map(([id, answer]) => ({ id, text: answerText(answer) })),
    meta,
  };
}

@Component({
  selector: 'chat-debug-decisions-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    CHAT_DEBUG_TOKENS,
    `
      :host {
        display: block;
        height: 100%;
        overflow-y: auto;
        background: var(--tplane-chat-debug-bg);
        color: var(--tplane-chat-debug-text);
      }
      .decisions__empty {
        padding: 16px;
        font-size: 12px;
        color: var(--tplane-chat-debug-text-muted);
      }
      .decisions__list {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .decisions__row {
        padding: 10px 16px;
        border-bottom: 1px solid var(--tplane-chat-debug-border);
        font-size: 12px;
      }
      .decisions__name {
        font-weight: 600;
      }
      .decisions__outcome {
        margin-top: 2px;
        color: var(--tplane-chat-debug-text-muted);
      }
      .decisions__status {
        font-weight: 600;
        color: var(--tplane-chat-debug-text);
      }
      .decisions__answers {
        margin: 6px 0 0;
        padding: 0;
        list-style: none;
        font-family: var(--tplane-chat-debug-font-mono);
      }
      .decisions__qid {
        color: var(--tplane-chat-debug-text-subtle);
      }
      .decisions__meta {
        margin-top: 6px;
        font-size: 11px;
        color: var(--tplane-chat-debug-text-subtle);
      }
    `,
  ],
  template: `
    @if (rows().length === 0) {
    <p class="decisions__empty">No model decisions recorded on this thread.</p>
    } @else {
    <ul class="decisions__list">
      @for (row of rows(); track row.key) {
      <li class="decisions__row">
        <div class="decisions__name">{{ row.heading }}</div>
        <div class="decisions__outcome">
          <span class="decisions__status">{{ row.status }}</span>
          @if (row.detail) { <span> · {{ row.detail }}</span> }
        </div>
        @if (row.answers.length > 0) {
        <ul class="decisions__answers">
          @for (a of row.answers; track a.id) {
          <li>
            <span class="decisions__qid">{{ a.id }}</span> {{ a.text }}
          </li>
          }
        </ul>
        } @if (row.meta.length > 0) {
        <div class="decisions__meta">{{ row.meta.join(' · ') }}</div>
        }
      </li>
      }
    </ul>
    }
  `,
})
export class DecisionsInspectorComponent {
  /** Recorded decisions, oldest first. */
  readonly decisions = input.required<readonly AgentDecision[]>();

  /** Rows newest first; the input is not mutated. */
  protected readonly rows = computed((): DecisionRow[] =>
    this.decisions()
      .map((record, index) => toRow(record, index))
      .reverse()
  );
}
