import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: runs the example's own spec validator on the figure's elements; no production dependency.
import { dashboardSpec } from '../../../../../../../cockpit/ag-ui/json-render/react/src/dashboard-spec';
import { releaseScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

const dashboardTools = read('cockpit/ag-ui/json-render/python/src/dashboard_tools.py');
const approval = read('examples/strands/src/approval.ts');
const strandsPage = read('examples/strands/index.html');
const post = read('apps/website/content/blog/2026-12-18-threadplane-0-4-0.mdx').split('\n---\n').slice(1).join('\n---\n');

describe('0.4.0 release figures scenario', () => {
  it("matches the dashboard example's trend", () => {
    const months = [...dashboardTools.matchAll(/\{"month": "(\d{4}-\d{2})", "on_time_pct": ([\d.]+)\}/g)].map(
      ([, month, pct]) => ({ month, onTimePct: Number(pct) }),
    );
    expect(months).toHaveLength(12);
    expect(s.dashboard.trend).toEqual(months);
  });

  it("matches the example's latest snapshot", () => {
    expect(dashboardTools).toContain('"on_time_pct": 84.2');
    expect(dashboardTools).toContain('"on_time_delta": "+1.4%"');
    expect(s.dashboard.latest).toEqual({ month: '2026-04', value: '84.2%', delta: '+1.4%' });
    expect(s.dashboard.trend.at(-1)?.month).toBe(s.dashboard.latest.month);
  });

  it('uses element types and props the example accepts', () => {
    for (const element of [s.dashboard.rateElement, s.dashboard.trendElement]) {
      const spec = { root: 'shown', elements: { shown: element } };
      expect(dashboardSpec(spec)).toEqual(spec);
    }
  });

  it('matches the Strands example', () => {
    expect(approval).toContain(`'${s.approval.slot}'`);
    const { booked, declined, unavailable } = s.approval.receipts;
    expect(approval).toContain(`type Receipt = '${booked}' | '${declined}' | '${unavailable}';`);
    expect(strandsPage).toContain(s.approval.meeting);
    expect(strandsPage).toContain(s.approval.length);
  });

  it('matches the post', () => {
    expect(post).toContain('A percentage answers that for April.');
    expect(post).toContain('Tuesday at ten');
    expect(post).toContain(`**${s.approval.receipts.unavailable}**`);
    expect(post).toContain('`@json-render/core` 0.16.0');
    expect(post).not.toMatch(/June|January/);
  });
});
