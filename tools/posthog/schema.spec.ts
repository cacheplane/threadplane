import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DashboardLocal, InsightLocal, CohortLocal } from './schema.js';

const TOOLS_POSTHOG = new URL('.', import.meta.url).pathname;

test('InsightLocal retains descriptions, series labels and presence filters', () => {
  const value = InsightLocal.parse({ slug: 'quality', posthog_id: null, kind: 'trends', name: 'Quality', description: 'Observed events only', events: [{ event: 'tplane:stream_started', name: 'Transport missing', properties: [{ key: 'transport', operator: 'is_not_set' }] }] });
  assert.equal(value.description, 'Observed events only');
  assert.equal(value.events?.[0].name, 'Transport missing');
  assert.equal(value.events?.[0].properties?.[0].operator, 'is_not_set');
  assert.equal(InsightLocal.safeParse({ ...value, events: [{ event: 'x', properties: [{ key: 'surface', operator: 'exact' }] }] }).success, false);
});

test('DashboardLocal accepts minimal valid input', () => {
  const result = DashboardLocal.safeParse({
    slug: 'developer-funnel',
    posthog_id: null,
    name: 'GTM · Developer funnel',
    description: 'Pageview → install → activation.',
    tiles: [{ insight: 'pageviews-by-landing' }],
  });
  assert.equal(result.success, true);
  if (result.success) assert.deepEqual(result.data.tags, []);  // default
});

test('DashboardLocal rejects uppercase slug', () => {
  const result = DashboardLocal.safeParse({
    slug: 'Bad-Slug',
    posthog_id: null,
    name: 'x',
    description: 'x',
    tiles: [],
  });
  assert.equal(result.success, false);
});

test('InsightLocal accepts a trend with breakdown', () => {
  const result = InsightLocal.safeParse({
    slug: 'pageviews-by-landing',
    posthog_id: null,
    kind: 'trends',
    name: 'Pageviews by landing path',
    events: [{ event: '$pageview', math: 'total' }],
    breakdown: '$pathname',
    date_from: '-30d',
  });
  assert.equal(result.success, true);
});

test('only supported Web Vitals accept a p75 property aggregation', () => {
  const trend = { slug: 'vital', posthog_id: null, kind: 'trends', name: 'Vital' };
  const series = { event: '$web_vitals', math: 'p75', math_property: '$web_vitals_LCP_value' };
  for (const key of ['$web_vitals_LCP_value', '$web_vitals_INP_value', '$web_vitals_CLS_value']) {
    const events = [{ ...series, math_property: key }];
    assert.deepEqual(InsightLocal.parse({ ...trend, events }).events, events);
  }
  for (const invalid of [
    { ...series, math_property: undefined },
    { ...series, math_property: '$web_vitals_LCP_event' },
    { ...series, math_property: 'prompt' },
    { ...series, event: '$pageview' },
    { ...series, math: 'total' },
    { ...series, math: undefined },
  ]) {
    assert.equal(InsightLocal.safeParse({ ...trend, events: [invalid] }).success, false);
  }
});

test('existing dashboard IDs and specialized tiles survive website dashboard changes', async () => {
  const existing = [
    ['growth-overview', 2073577, [
      'pageviews-by-landing', 'growth-install-intent', 'growth-form-acceptance', 'growth-docs-engagement',
      'cockpit-recipe-completion', 'growth-runtime-surfaces', 'growth-telemetry-missing-transport',
    ]],
    ['developer-funnel', 1582272, [
      'pageviews-by-landing', 'growth-install-intent', 'install-command-clicks',
      'growth-form-acceptance', 'growth-docs-engagement', 'cockpit-recipe-completion',
    ]],
    ['runtime-telemetry', 1592941, [
      'runtime-instances-by-transport', 'runtime-requests-by-transport', 'runtime-stream-starts-by-transport',
      'runtime-stream-ends-by-transport', 'runtime-stream-errors-by-transport',
    ]],
    ['data-quality', 2576147, [
      'quality-pageviews', 'quality-automation-share', 'quality-rules',
      'quality-single', 'quality-coverage', 'quality-paths',
    ]],
  ] as const;
  for (const [slug, id, requiredTiles] of existing) {
    const file = join(TOOLS_POSTHOG, 'dashboards', `${slug}.json`);
    const dashboard = DashboardLocal.parse(JSON.parse(await readFile(file, 'utf8')));
    assert.equal(dashboard.posthog_id, id, slug);
    const tiles = new Set(dashboard.tiles.map(tile => tile.insight));
    for (const name of requiredTiles) assert.ok(tiles.has(name), `${slug} is missing ${name}`);
  }
});

test('InsightLocal funnel requires steps', () => {
  const result = InsightLocal.safeParse({
    slug: 'six-signal',
    posthog_id: null,
    kind: 'funnel',
    name: 'six',
    window_minutes: 30,
    date_from: '-30d',
  });
  assert.equal(result.success, false);
});

test('InsightLocal funnel with steps validates', () => {
  const result = InsightLocal.safeParse({
    slug: 'six-signal',
    posthog_id: null,
    kind: 'funnel',
    name: 'six',
    window_minutes: 30,
    steps: [{ event: 'cockpit:install_command_copied' }],
    date_from: '-30d',
  });
  assert.equal(result.success, true);
});

test('CohortLocal accepts pass-through query', () => {
  const result = CohortLocal.safeParse({
    slug: 'activated-developers',
    posthog_id: null,
    name: 'Activated developers',
    description: 'last 30d',
    query: { kind: 'ActorsQuery', source: {} },
  });
  assert.equal(result.success, true);
});

test('every committed JSON in dashboards/insights/cohorts parses', async () => {
  const root = TOOLS_POSTHOG;
  const checks = [
    { dir: 'dashboards', schema: DashboardLocal },
    { dir: 'insights', schema: InsightLocal },
    { dir: 'cohorts', schema: CohortLocal },
  ];
  for (const { dir, schema } of checks) {
    // readdir + filter is Node 20 compatible; fs.glob requires Node 22+.
    let files: string[];
    try {
      files = (await readdir(join(root, dir))).filter((f) => f.endsWith('.json'));
    } catch {
      continue;  // missing directory is fine
    }
    for (const f of files) {
      const path = join(root, dir, f);
      const json = JSON.parse(await readFile(path, 'utf8'));
      const result = schema.safeParse(json);
      assert.equal(result.success, true, `${path}: ${result.success ? '' : JSON.stringify(result.error.issues)}`);
    }
  }
});
