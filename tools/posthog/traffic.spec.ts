import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { InsightLocal } from './schema.js';
import { toPostHogInsight } from './sync.js';
import { trafficProperties } from './traffic.js';

function source(slug: string) {
  const json = readFileSync(new URL(`./insights/${slug}.json`, import.meta.url), 'utf8');
  return toPostHogInsight(InsightLocal.parse(JSON.parse(json))).query.source;
}

test('managed browser trends exclude the same sessions as the quality comparison', () => {
  const [raw, filtered] = source('quality-pageviews').series;
  assert.deepEqual(raw.properties, []);
  assert.equal(filtered.properties.length, 1);
  assert.deepEqual(source('pageviews-by-landing').series[0].properties, filtered.properties);
  const [cta, filter] = source('growth-install-intent').series[0].properties;
  assert.equal(cta.key, 'cta_id');
  assert.deepEqual(filter, filtered.properties[0]);
  assert.deepEqual(source('runtime-requests-by-transport').series[0].properties, []);
  assert.deepEqual(source('cockpit-recipe-completion').series[0].properties, []);
});

test('quality rules require a production profile, one page and no interaction', () => {
  const [google, direct] = source('quality-rules').series.map((s: any) => s.properties[0].key);
  for (const rule of [google, direct]) {
    assert.match(rule, /threadplane\.ai/);
    assert.match(rule, /countIf\(event = '\$pageview'\) = 1/);
    assert.match(rule, /event NOT IN/);
  }
  assert.match(google, /uniqExact\(properties.\$pathname\) >= 100/);
  assert.doesNotMatch(google, /zh-CN/);
  assert.match(direct, /\$browser_version/);
  assert.match(direct, /\$direct/);
  assert.doesNotMatch(direct, /google\.com/);
  const percent = source('quality-automation-share');
  assert.equal(percent.series.length, 2);
  assert.deepEqual(percent.series[1].properties, []);
  assert.equal(percent.trendsFilter.formula, '100 * A / B');
});

test('AI discovery stays raw and passive docs metadata follows the website session', () => {
  assert.deepEqual(trafficProperties('marketing:ai_crawler_visit'), []);
  assert.deepEqual(trafficProperties('marketing:ai_referral_visit'), []);
  assert.deepEqual(trafficProperties('docs:workspace_runtime_status_changed'), trafficProperties('$pageview'));
});

test('production audience uses the same automation exclusion as existing website trends', () => {
  const production = "properties.$host IN ('threadplane.ai', 'www.threadplane.ai')";
  const [filtered] = trafficProperties('$pageview', 'filtered');
  const [raw] = trafficProperties('$pageview', 'production');
  assert.equal(raw.key, production);
  for (const event of ['$pageview', '$pageleave', '$web_vitals', 'marketing:engaged_time']) {
    const [audience] = trafficProperties(event, 'audience');
    assert.equal(audience.key, `${production} AND ${filtered.key}`);
    assert.deepEqual(trafficProperties(event), [filtered]);
  }
});

test('context monitoring distinguishes incomplete tags from events predating attribution', () => {
  const production = trafficProperties('$pageview', 'production')[0].key;
  const valid = "properties.project = 'threadplane' AND properties.environment = 'production' AND toString(properties.schema_version) = '2'";
  const tagged = 'isNotNull(properties.project) OR isNotNull(properties.environment) OR isNotNull(properties.schema_version)';
  assert.equal(trafficProperties('$pageview', 'current')[0].key, `${production} AND ${valid}`);
  assert.equal(
    trafficProperties('$pageview', 'invalid-context')[0].key,
    `${production} AND (${tagged}) AND NOT coalesce((${valid}), false)`,
  );
});

test('website dashboards use separate insights for audience and operational metrics', () => {
  const slugs = new Set<string>();
  for (const dashboard of ['website-overview', 'website-health']) {
    const file = new URL(`./dashboards/${dashboard}.json`, import.meta.url);
    const { tiles } = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(tiles.length, 6);
    for (const { insight } of tiles) {
      const { series } = source(insight);
      assert.ok(series.length > 0);
      const audience = dashboard === 'website-overview' && insight !== 'website-copies';
      for (const event of series) {
        const filter = event.properties.find((p: { type: string }) => p.type === 'hogql');
        assert.ok(filter, insight);
        if (audience) assert.deepEqual(filter, trafficProperties(event.event, 'audience')[0]);
        else assert.doesNotMatch(filter.key, /SELECT properties.\$session_id/);
      }
      slugs.add(insight);
    }
  }
  assert.equal(slugs.size, 12);
});

test('percentiles and sample counts use the same weekly Web Vitals measurements', () => {
  const samples = source('health-samples');
  assert.equal(samples.interval, 'week');
  for (const metric of ['lcp', 'inp', 'cls']) {
    const trend = source(`health-${metric}`);
    const [vital] = trend.series;
    const key = `$web_vitals_${metric.toUpperCase()}_value`;
    assert.equal(trend.interval, samples.interval);
    assert.equal(vital.math, 'p75');
    assert.equal(vital.math_property, key);
    assert.deepEqual(vital.properties, [
      { type: 'event', key, operator: 'is_set' },
      ...trafficProperties('$web_vitals', 'production'),
    ]);
    const sample = samples.series.find((s: any) => s.properties[0].key === key);
    assert.equal(sample.event, '$web_vitals');
    assert.equal(sample.math, 'total');
    assert.deepEqual(sample.properties, vital.properties);
  }
});

test('reject invalid traffic modes and reversed automation percentages', () => {
  const insight = { slug: 'share', posthog_id: null, name: 'Share', kind: 'trends' };
  const raw = { event: '$pageview', traffic: 'raw' };
  const suspected = { event: '$pageview', traffic: 'suspected' };
  assert.equal(InsightLocal.safeParse({ ...insight, events: [{ ...raw, traffic: 'unknown' }] }).success, false);
  assert.equal(InsightLocal.safeParse({ ...insight, automation_percentage: true, events: [raw, suspected] }).success, false);
});
