import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestResult,
} from '@playwright/test/reporter';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  requestAnnotation,
  smokeUserAgent,
  websiteRequests,
} from '../fixtures/website-requests';

function requestsFor(result: TestResult) {
  const annotation = result.annotations.find(
    ({ type }) => type === requestAnnotation
  );
  if (!annotation?.description) return null;
  const raw = JSON.parse(annotation.description);
  const { counts } = websiteRequests();
  for (const kind of ['browser', 'api'] as const) {
    for (const [origin, count] of Object.entries(raw[kind])) {
      if (
        typeof count === 'number' &&
        /^https?:\/\//.test(origin) &&
        new URL(origin).origin === origin
      ) {
        counts[kind][origin] = count;
      }
    }
  }
  return counts;
}

export function websiteReport(suite: Suite) {
  const cases = suite.allTests().map((test) => ({
    id: test.id,
    titlePath: test.titlePath().slice(1),
    outcome: test.outcome(),
    attempts: test.results.map((result) => ({
      retry: result.retry,
      worker: result.workerIndex,
      startedAt: result.startTime,
      durationMs: result.duration,
      status: result.status,
      requests: requestsFor(result),
      missingSteps: (test.annotations ?? [])
        .filter(
          (a) =>
            a.type === 'covers' &&
            !result.steps.some(
              (step) =>
                step.category === 'test.step' &&
                step.title === a.description &&
                !step.error
            )
        )
        .map((a) => a.description),
    })),
  }));
  const { counts } = websiteRequests();
  const attempts = cases.flatMap((test) => test.attempts);
  for (const { requests } of attempts) {
    if (!requests) continue;
    for (const kind of ['browser', 'api'] as const) {
      for (const [origin, count] of Object.entries(requests[kind])) {
        counts[kind][origin] = (counts[kind][origin] ?? 0) + count;
      }
    }
  }
  const totals = {
    passed: cases.filter((test) => test.outcome === 'expected').length,
    flaky: cases.filter((test) => test.outcome === 'flaky').length,
    failed: cases.filter((test) => test.outcome === 'unexpected').length,
    skipped: cases.filter((test) => test.outcome === 'skipped').length,
    retries: attempts.filter((attempt) => attempt.retry > 0).length,
    measured: attempts.filter((attempt) => attempt.requests).length,
    workerMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
  };
  return { totals, requests: counts, cases };
}

export default class WebsiteCost implements Reporter {
  private suite?: Suite;
  private shard: FullConfig['shard'] = null;

  onBegin(config: FullConfig, suite: Suite) {
    this.suite = suite;
    this.shard = config.shard;
  }

  async onEnd(result: FullResult) {
    const phase = process.env['WEBSITE_METRICS_PHASE']?.replace(
      /[^a-zA-Z0-9_-]/g,
      '-'
    );
    if (!phase || !this.suite) return;
    const report = websiteReport(this.suite);
    const userAgent = smokeUserAgent(process.env);
    const { totals, requests } = report;
    const shard = this.shard?.current ?? 1;
    const runAttempt = Number(process.env['GITHUB_RUN_ATTEMPT'] ?? 1);
    const directory = resolve(__dirname, '../../../../dist/website-metrics');
    const name = `${phase}-shard${shard}-attempt${runAttempt}-${randomUUID()}.json`;
    const missing = report.cases.filter(
      (test) =>
        !test.attempts.length ||
        test.attempts.some(
          (attempt) =>
            attempt.status === 'passed' &&
            (!attempt.requests || attempt.missingSteps.length)
        )
    );
    const fail = Boolean(
      process.env['CI'] && (totals.skipped || missing.length)
    );
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, name),
      JSON.stringify(
        {
          phase,
          userAgent,
          runId: process.env['GITHUB_RUN_ID'],
          revision: process.env['GITHUB_SHA'],
          shard: this.shard,
          runAttempt,
          startedAt: result.startTime,
          durationMs: result.duration,
          status: fail ? 'failed' : result.status,
          ...report,
        },
        null,
        2
      )
    );
    const summary = process.env['GITHUB_STEP_SUMMARY'];
    if (summary) {
      const lines = [
        `### Website ${phase} · shard ${shard}`,
        `${totals.passed} passed, ${totals.flaky} flaky, ${totals.failed} failed, ${totals.skipped} skipped, ${totals.retries} retries. ${result.duration} ms elapsed, ${totals.workerMs} ms across workers.`,
      ];
      if (totals.measured) {
        lines.push(
          '',
          'Origin | Browser requests | API calls',
          '--- | ---: | ---:'
        );
        const origins = new Set([
          ...Object.keys(requests.browser),
          ...Object.keys(requests.api),
        ]);
        for (const origin of origins) {
          lines.push(
            `\u0060${origin}\u0060 | ${requests.browser[origin] ?? 0} | ${
              requests.api[origin] ?? 0
            }`
          );
        }
      }
      if (phase === 'preview') {
        lines.push(
          '',
          'Historical website PR samples were 47,805 and 45,849 Playwright requests. For a 90% reduction from their mean, verify at most 4,682 website requests per successful run. Compare Vercel counts for the PR host, excluding the examples project.'
        );
      }
      if (userAgent) {
        lines.push(
          '',
          'Check actual website CDN requests in Vercel after ingestion (within 12 hours).',
          '```sh',
          `vercel metrics vercel.request.count --scope cacheplane --project threadplane --since 12h --group-by requestHostname --query 'clientUserAgent:"${userAgent}"' --json`,
          '```',
          'The browser counts include intercepted and aborted requests. Revision and cookie setup probes are recorded separately.'
        );
      }
      appendFileSync(summary, lines.join('\n') + '\n\n');
    }
    if (fail) {
      console.error(
        `Website ${phase} had ${totals.skipped} unexpected skipped tests and ${missing.length} cases without execution, step or request evidence.`
      );
      for (const test of missing) {
        console.error(
          test.titlePath.join(' › '),
          test.attempts.flatMap((a) => a.missingSteps)
        );
      }
      return { status: 'failed' as const };
    }
    return;
  }
}
