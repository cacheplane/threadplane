// @vitest-environment node
import type { APIRequestContext, Browser } from '@playwright/test';
import type { FullConfig, FullResult, Suite } from '@playwright/test/reporter';
import { EventEmitter } from 'node:events';
import { appendFileSync, writeFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import {
  requestAnnotation,
  smokeUserAgent,
  websiteRequests,
} from '../e2e/fixtures/website-requests';
import WebsiteCost from '../e2e/reporters/website-cost';

vi.mock('node:fs', () => ({
  appendFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('tags only remote CI requests with numeric run metadata', () => {
  const env = {
    GITHUB_RUN_ID: '123',
    GITHUB_RUN_ATTEMPT: '2',
    WEBSITE_METRICS_PHASE: 'production',
  };
  expect(smokeUserAgent(env)).toMatch(/ ThreadplaneCI\/123\.2\.production$/);
  expect(
    smokeUserAgent({ ...env, WEBSITE_METRICS_PHASE: 'local-site-1' })
  ).toBeUndefined();
  expect(smokeUserAgent({ ...env, GITHUB_RUN_ID: 'invalid' })).toBeUndefined();
});

it('blocks external API calls before forwarding them in local coverage', () => {
  const fetch = vi.fn();
  const api = { fetch } as unknown as APIRequestContext;
  const metrics = websiteRequests('http://localhost:4308', true);
  metrics.watchApi(api);
  expect(() => api.fetch('https://threadplane.ai/')).toThrow(/external/);
  expect(fetch).not.toHaveBeenCalled();
  metrics.stop();
});

it('counts each browser context and API call by HTTP origin and stops between tests', async () => {
  const create = async () =>
    Object.assign(new EventEmitter(), { request: { fetch: vi.fn() } });
  const browser = { newContext: create } as unknown as Browser;
  const metrics = websiteRequests('https://site.test');
  metrics.watchBrowser(browser);
  const api = {
    fetch: vi.fn().mockRejectedValue(new Error('failure')),
  } as unknown as APIRequestContext;
  metrics.watchApi(api);
  await expect(
    api.fetch('/secret?key=private', { headers: { token: 'private' } })
  ).rejects.toThrow('failure');
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext({ baseURL: 'https://extra.test' });
    const events = context as unknown as EventEmitter;
    events.emit('request', {
      url: () => 'https://name:private@site.test/secret?key=private',
    });
    events.emit('request', { url: () => 'data:text/plain,private' });
    await context.request.fetch('/secret?key=private');
  }
  metrics.stop();
  expect(browser.newContext).toBe(create);
  await expect(api.fetch('/ignored')).rejects.toThrow('failure');
  expect(metrics.counts).toEqual({
    browser: { 'https://site.test': 2 },
    api: { 'https://site.test': 1, 'https://extra.test': 2 },
  });
});

it('requires every consolidated step on the passing attempt', async () => {
  vi.stubEnv('CI', 'true');
  vi.stubEnv('WEBSITE_METRICS_PHASE', 'local-site-1');
  vi.stubEnv('GITHUB_STEP_SUMMARY', '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const reporter = new WebsiteCost();
  const steps: { title: string; category: string }[] = [];
  const sample = {
    id: 'pricing',
    titlePath: () => ['', 'chromium', 'website.spec.ts', 'pricing'],
    outcome: () => 'expected',
    annotations: [{ type: 'covers', description: 'links' }],
    results: [
      {
        duration: 1,
        retry: 0,
        workerIndex: 0,
        status: 'passed',
        steps,
        annotations: [
          {
            type: requestAnnotation,
            description: JSON.stringify({ browser: {}, api: {} }),
          },
        ],
      },
    ],
  };
  reporter.onBegin(
    { shard: null } as FullConfig,
    { allTests: () => [sample] } as unknown as Suite
  );
  const result = { status: 'passed', duration: 1 } as FullResult;
  expect(await reporter.onEnd(result)).toEqual({ status: 'failed' });
  steps.push({ title: 'links', category: 'test.step' });
  expect(await reporter.onEnd(result)).toBeUndefined();
});

it('separates a flaky pass from failures and makes skipped CI cases fail the run', async () => {
  vi.stubEnv('CI', 'true');
  vi.stubEnv('WEBSITE_METRICS_PHASE', 'preview');
  vi.stubEnv('GITHUB_RUN_ATTEMPT', '2');
  vi.stubEnv('GITHUB_RUN_ID', '123');
  vi.stubEnv('GITHUB_STEP_SUMMARY', 'summary.md');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const reporter = new WebsiteCost();
  const attempt = (status: string, retry = 0) => ({
    status,
    retry,
    workerIndex: 3,
    duration: 10,
    annotations:
      status === 'skipped'
        ? []
        : [
            {
              type: requestAnnotation,
              description: JSON.stringify({
                browser: { 'https://site.test': 2 },
                api: { 'https://site.test': 1 },
              }),
            },
          ],
    error: { message: 'private' },
  });
  const sample = (
    outcome: string,
    ...results: ReturnType<typeof attempt>[]
  ) => ({
    id: outcome,
    titlePath: () => ['', 'chromium', 'website.spec.ts', 'group', outcome],
    outcome: () => outcome,
    results,
  });
  reporter.onBegin(
    { shard: { current: 1, total: 2 } } as FullConfig,
    {
      allTests: () => [
        sample('flaky', attempt('failed'), attempt('passed', 1)),
        sample('expected', attempt('passed')),
        sample('unexpected', attempt('failed')),
        sample('skipped', attempt('skipped')),
      ],
    } as unknown as Suite
  );
  expect(
    await reporter.onEnd({ status: 'passed', duration: 40 } as FullResult)
  ).toEqual({ status: 'failed' });
  const [path, json] = vi.mocked(writeFileSync).mock.calls[0];
  expect(path).toMatch(
    /dist\/website-metrics\/preview-shard1-attempt2-.*\.json$/
  );
  expect(json).not.toContain('private');
  expect(appendFileSync).toHaveBeenCalledWith(
    'summary.md',
    expect.stringContaining('ThreadplaneCI/123.2.preview')
  );
  const report = JSON.parse(String(json));
  expect(report.totals).toEqual({
    passed: 1,
    flaky: 1,
    failed: 1,
    skipped: 1,
    retries: 1,
    measured: 4,
    workerMs: 50,
  });
  expect(report.cases[0].titlePath).toEqual([
    'chromium',
    'website.spec.ts',
    'group',
    'flaky',
  ]);
  expect(report.cases[0].attempts[1]).toMatchObject({
    worker: 3,
    retry: 1,
    status: 'passed',
    durationMs: 10,
  });
  expect(appendFileSync).toHaveBeenCalledWith(
    'summary.md',
    expect.stringContaining('https://site.test` | 8 | 4')
  );
});
