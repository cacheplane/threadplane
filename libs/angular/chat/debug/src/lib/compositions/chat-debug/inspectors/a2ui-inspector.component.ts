import {
  Component,
  ChangeDetectionStrategy,
  input,
  computed,
} from '@angular/core';
import type {
  ɵA2uiMessageReport,
  ɵA2uiReportFinding,
} from '@threadplane/angular/chat/shared';
import { CHAT_DEBUG_TOKENS } from '../chat-debug-tokens';

/** What became of a message, in a few words. */
export function a2uiOutcome(report: ɵA2uiMessageReport): string {
  if (report.status === 'streaming') return 'Streaming…';
  const errors = report.findings.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    // An error on a line, or about no surface, rejects the whole message.
    if (
      errors.some(
        ({ line, surfaceId }) => line !== undefined || surfaceId === undefined
      )
    )
      return 'Not drawn';
    const surfaces = new Set(errors.map(({ surfaceId }) => surfaceId)).size;
    return surfaces === 1
      ? '1 surface not drawn'
      : `${surfaces} surfaces not drawn`;
  }
  // Errors are listed first, so with none here the omitted are warnings too.
  const warnings = report.findings.length + report.omitted;
  if (warnings === 0) return 'Drawn';
  return warnings === 1 ? 'Drawn, 1 warning' : `Drawn, ${warnings} warnings`;
}

/** The first line of a finding, after its severity. */
function findingDetail(finding: ɵA2uiReportFinding): string {
  const { code, line, surfaceId, componentId } = finding;
  return [
    code,
    ...(line === undefined ? [] : [`line ${line}`]),
    ...(surfaceId === undefined ? [] : [`surface "${surfaceId}"`]),
    ...(componentId === undefined ? [] : [`component "${componentId}"`]),
  ].join(' · ');
}

interface ReportRow {
  readonly report: ɵA2uiMessageReport;
  readonly outcome: string;
  readonly findings: readonly {
    readonly finding: ɵA2uiReportFinding;
    readonly detail: string;
  }[];
}

@Component({
  selector: 'chat-debug-a2ui-tab',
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
      .a2ui__list,
      .a2ui__findings {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .a2ui__row {
        padding: 10px 16px;
        border-bottom: 1px solid var(--tplane-chat-debug-border);
        font-size: 12px;
        overflow-wrap: anywhere;
      }
      .a2ui__label {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
      }
      .a2ui__outcome,
      .a2ui__clean,
      .a2ui__omitted {
        margin: 2px 0 0;
        color: var(--tplane-chat-debug-text-muted);
      }
      .a2ui__finding {
        margin-top: 8px;
      }
      .a2ui__severity {
        font-weight: 600;
        color: var(--tplane-chat-warning-text);
      }
      .a2ui__severity--error {
        color: var(--tplane-chat-error-text);
      }
      .a2ui__detail,
      .a2ui__path {
        font-family: var(--tplane-chat-debug-font-mono);
      }
      .a2ui__path {
        color: var(--tplane-chat-debug-text-subtle);
      }
      .a2ui__source {
        margin: 4px 0 0;
        padding: 6px 8px;
        background: var(--tplane-chat-debug-bg-deep);
        border-radius: var(--tplane-chat-radius-card);
        font-family: var(--tplane-chat-debug-font-mono);
        font-size: 11px;
        white-space: pre-wrap;
      }
    `,
  ],
  template: `
    <ul class="a2ui__list">
      @for (row of rows(); track row.report.key) {
      <li class="a2ui__row">
        <h4 class="a2ui__label">{{ row.report.label }}</h4>
        <p class="a2ui__outcome">{{ row.outcome }}</p>
        @if (row.report.status === 'checked' && row.findings.length === 0) {
        <p class="a2ui__clean">No problems found.</p>
        } @if (row.findings.length > 0) {
        <ul class="a2ui__findings">
          @for (item of row.findings; track $index) {
          <li class="a2ui__finding">
            <div>
              <span
                class="a2ui__severity"
                [class.a2ui__severity--error]="
                  item.finding.severity === 'error'
                "
              >
                <span aria-hidden="true">{{
                  item.finding.severity === 'error' ? '✕' : '!'
                }}</span>
                {{ item.finding.severity === 'error' ? 'Error' : 'Warning' }}
              </span>
              <span class="a2ui__detail"> · {{ item.detail }}</span>
            </div>
            @if (item.finding.path !== '/') {
            <div class="a2ui__path">{{ item.finding.path }}</div>
            }
            <div>{{ item.finding.text }}</div>
            @if (item.finding.source !== undefined) {
            <pre class="a2ui__source">{{ item.finding.source }}</pre>
            }
          </li>
          }
        </ul>
        } @if (row.report.omitted > 0) {
        <p class="a2ui__omitted">
          {{ row.report.omitted }} more
          {{ row.report.omitted === 1 ? 'finding' : 'findings' }} not shown.
        </p>
        }
      </li>
      }
    </ul>
  `,
})
export class A2uiInspectorComponent {
  /** The record of this page's A2UI messages, oldest first. */
  readonly reports = input.required<readonly ɵA2uiMessageReport[]>();

  /** Rows newest first; the input is not mutated. */
  protected readonly rows = computed((): ReportRow[] =>
    this.reports()
      .map((report) => ({
        report,
        outcome: a2uiOutcome(report),
        findings: report.findings.map((finding) => ({
          finding,
          detail: findingDetail(finding),
        })),
      }))
      .reverse()
  );
}
