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

test('reject invalid traffic modes and reversed automation percentages', () => {
  const insight = { slug: 'share', posthog_id: null, name: 'Share', kind: 'trends' };
  const raw = { event: '$pageview', traffic: 'raw' };
  const suspected = { event: '$pageview', traffic: 'suspected' };
  assert.equal(InsightLocal.safeParse({ ...insight, events: [{ ...raw, traffic: 'unknown' }] }).success, false);
  assert.equal(InsightLocal.safeParse({ ...insight, automation_percentage: true, events: [raw, suspected] }).success, false);
});
