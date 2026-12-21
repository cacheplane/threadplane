import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: runs the example's own spec validator on the figure's layouts; no production dependency.
import { dashboardSpec } from '../../../../../../../cockpit/ag-ui/json-render/react/src/dashboard-spec';
import { dashboardScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

const tools = read('cockpit/ag-ui/json-render/python/src/dashboard_tools.py');
const prompt = read('cockpit/ag-ui/json-render/python/prompts/json-render.md');
const reactViews = read('cockpit/ag-ui/json-render/react/src/dashboard-views.tsx');
const angularApp = read('cockpit/ag-ui/json-render/angular/src/app/json-render.component.ts');
const reactDocs = read('apps/website/content/docs/react/ag-ui/guides/json-render.mdx');
const backupTable = read('examples/chat/angular/src/app/backup-table.component.ts');
const post = read('apps/website/content/blog/2026-12-14-agent-ui-beyond-chat.mdx').split('\n---\n').slice(1).join('\n---\n');

/** The example layout the system prompt shows the agent. */
const exampleLayout = JSON.parse(prompt.split('## Example Spec')[1].match(/^\{.*\}$/m)![0]);

describe('Agent UI beyond chat figures scenario', () => {
  it("uses the example's fixed data", () => {
    const rows = [...tools.matchAll(/\{"flight_number": "(\w+)", "type": "(\w+)",\s+"minutes": (\d+),\s+"route": "([^"]+)", "date": "([^"]+)"\}/g)].map(
      ([, flight, type, minutes, route, date]) => ({ flight, type, minutes: Number(minutes), route, date }),
    );
    expect(s.disruptions).toEqual(rows);
    const trend = [...tools.matchAll(/\{"month": "\d{4}-\d{2}", "on_time_pct": ([\d.]+)\}/g)].map(([, pct]) => Number(pct));
    expect([...s.trend]).toEqual(trend);
    const airlines = [...tools.matchAll(/"count": (\d+)\}/g)].map(([, count]) => Number(count));
    expect([...s.byAirline]).toEqual(airlines);
    for (const [key, value] of [
      ['"on_time_pct": 84.2', '"on_time_delta": "+1.4%"'],
      ['"flights_today": 312', '"flights_today_delta": "+8"'],
      ['"avg_delay_min": 12', '"avg_delay_delta": "-2 min"'],
      ['"load_factor_pct": 78.5', '"load_factor_delta": "+0.6%"'],
    ]) {
      expect(tools).toContain(key);
      expect(tools).toContain(value);
    }
    expect(s.stats.map((stat) => [stat.value, stat.delta])).toEqual([
      ['84.2%', '+1.4%'],
      ['312', '+8'],
      ['12 min', '-2 min'],
      ['78.5%', '+0.6%'],
    ]);
  });

  it('filters the way query_recent_disruptions does', () => {
    expect(tools).toContain('def query_recent_disruptions(limit: int = 5, type: str | None = None');
    expect(tools).toContain('filtered = [d for d in filtered if d["type"] == type]');
    expect(tools).toContain('return _result("query_recent_disruptions", tool_call_id, filtered[:limit])');
    const [build, filter] = s.requests;
    expect(build.rows).toEqual(s.disruptions.slice(0, 5));
    expect(filter.rows.map((row) => row.flight)).toEqual(['AA456', 'UA204', 'UA640']);
  });

  it("draws the layout the agent's prompt shows it, and the example accepts both layouts", () => {
    expect(dashboardSpec(exampleLayout)).toBeTruthy();
    expect(Object.keys(exampleLayout.elements)).toHaveLength(10);
    const elements = exampleLayout.elements as Record<string, { type: string; props?: Record<string, unknown>; children?: string[] }>;
    const cards = elements.stats_row.children!.map((key) => elements[key].props!.label);
    expect(cards).toEqual(s.stats.map((stat) => stat.label));
    expect(elements.trend_chart.props!.title).toBe(s.trendTitle);
    expect(elements.airline_chart.props!.title).toBe(s.airlineTitle);
    expect(elements.table_section.props!.title).toBe(s.tableTitle);
    expect(elements.table_section.props!.columns).toEqual([...s.columns]);
    s.columns.forEach((column, index) => expect(reactViews).toContain(`${column}: '${s.columnLabels[index]}',`));
    expect(tools).toContain('{"month": "2025-05"');
    expect(tools).toContain('{"month": "2026-04", "on_time_pct": 84.2}');
    expect(s.byAirline).toHaveLength(4);
    expect(dashboardSpec(s.singleCard)).toEqual(s.singleCard);
    expect(s.singleCard.elements.flights_card.props.label).toBe(s.stats[1].label);
  });

  it('names the views both apps register', () => {
    for (const name of s.registry) {
      expect(reactViews).toMatch(new RegExp(`^\\s+${name}: \\w+,$`, 'm'));
      expect(angularApp).toMatch(new RegExp(`^\\s+${name}: \\w+Component,$`, 'm'));
    }
  });

  it("follows the prompt's rules and the docs' requests", () => {
    expect(prompt).toContain('call EXACTLY ONE data tool — the one that backs the affected component — with the new parameters. Do NOT call `render_spec`.');
    expect(prompt).toContain('call `render_spec` with the modified layout, then call data tools only for the NEW components.');
    for (const request of s.requests) expect(reactDocs).toContain(`**${request.message}**`);
    expect(reactDocs).toContain('Each accepted layout stays under the assistant message that requested it.');
  });

  it("draws the demo's backup table and decision", () => {
    expect(backupTable).toContain(
      '{{ backups().length }} of {{ total() ?? backups().length }} backups are older than {{ olderThanDays() }} days',
    );
    expect(s.surfaces.tableTitle).toBe(`${s.surfaces.rows.length} of 8 backups are older than 90 days`);
    expect(s.surfaces.rows.map((row) => row.id)).toEqual([
      'bk-2026-05-28-prod',
      'bk-2026-04-30-prod',
      'bk-2026-03-15-prod',
      'bk-2026-02-01-staging',
      'bk-2025-12-31-prod',
    ]);
    // The demo's table marks one thing per row: a retain hold. The figure
    // marks the same and nothing else; the decision names the rows to delete.
    const tbody = backupTable.split('<tbody>')[1].split('</tbody>')[0];
    expect([...tbody.matchAll(/@if \(([^)]*)\)/g)].map(([, test]) => test)).toEqual(['b.retain']);
    expect([...tbody.matchAll(/<span class="([^"]+)"/g)].map(([, name]) => name)).toEqual(['bt__retain']);
    const figure = readFileSync(join(__dirname, 'ActionSurfaceFigure.tsx'), 'utf8');
    const rows = figure.split('blog-surface-rows')[1].split('</ul>')[0];
    expect([...rows.matchAll(/<span className="([^"]+)"/g)].map(([, name]) => name)).toEqual([
      'blog-surface-retain',
      'blog-surface-date',
      'blog-surface-size',
    ]);
    expect(rows).toContain('{row.retain ? <span className="blog-surface-retain">retain</span> : null}');
    expect(backupTable).toContain('@if (b.retain) { <span class="bt__retain">retain</span> }');
    expect(s.surfaces.reason).toContain(s.surfaces.pending.join(', '));
  });

  it("copies the post's registries from the examples", () => {
    const fences = [...post.matchAll(/^```\w*\n([\s\S]*?)^```$/gm)].map(([, body]) => body.replace(/\n$/, ''));
    expect(fences).toHaveLength(2);
    expect(reactViews).toContain(fences[0]);
    expect(angularApp).toContain(fences[1]);
  });

  it('matches the post', () => {
    expect(post).toContain('ten elements');
    for (const message of ['No disruptions.', 'Waiting for dashboard data…']) {
      expect(reactViews).toContain(message);
      expect(post).toContain(`**${message}**`);
    }
    expect(post).toContain('three cancelled flights');
    expect(post).toContain('86.5 GB');
    for (const figure of ['DashboardUpdateFigure', 'ActionSurfaceFigure']) expect(post).toContain(`<${figure}`);
    expect(post).not.toMatch(/rebook/i);
    // The demo's table marks retain holds only, so the post doesn't claim it marks the pending rows.
    expect(post).not.toContain('The table marks the same rows.');
    expect(post).toContain('is a small workflow: ask, list, decide, delete.');
  });

  it('places each tool call under the message that made it, by call ID', () => {
    expect(post).toContain('Each tool call shows under the assistant message that made it, matched by its call ID');
    const resolve = read('libs/angular/chat/src/lib/primitives/chat-tool-calls/resolve-message-tool-calls.ts');
    expect(resolve).toContain(' * - Assistant message with `toolCallIds` → those ids, in order.');
    expect(read('examples/chat/angular/src/app/backup-table.component.ts')).toContain(
      "Tool view for the graph's `list_backups` call",
    );
  });

  it('the figures render scenario literals rather than building words around values', () => {
    for (const file of ['DashboardUpdateFigure.tsx', 'ActionSurfaceFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
