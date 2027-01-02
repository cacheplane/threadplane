import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { manifest, matchesSelection, replay, score } from '../eval/trajectory.mjs';
import { isHeld, loadMatrix } from '../eval/matrix.mjs';
import { scripts } from '../eval/open-replies.mjs';
import { agentCatalog } from '../server/agent-catalog';

test('the open selection panel lists complete targets independently of the subject mapping', () => {
  const panel = loadMatrix().filter(t => t.area === 'capability-evidence' && !isHeld(t.id));
  const keys = panel.flatMap(t => t.turns.map((_, i) => t.id + '.' + (i + 1)));
  const file = new URL('../eval/selection-labels.json', import.meta.url);
  const catalog = agentCatalog.groups.map(g => g.id);
  const offer = z.array(z.string()).refine(ids =>
    JSON.stringify(ids) === JSON.stringify(catalog.filter(id => ids.includes(id))));
  const { targets } = z.strictObject({
    status: z.string().min(1),
    targets: z.record(z.string(), z.array(offer).min(1)),
  }).parse(JSON.parse(readFileSync(file, 'utf8')));
  expect(keys).toHaveLength(36);
  expect(Object.keys(targets).sort()).toEqual(keys.sort());
  expect(new Set(Object.values(targets).flat(2))).toEqual(new Set(catalog));
  expect(matchesSelection(targets['ant-grid.1'], ['direction'])).toBe(true);
  expect(matchesSelection(targets['ant-grid.1'], ['geometry', 'direction'])).toBe(true);
  expect(matchesSelection(targets['ant-grid.1'], ['geometry'])).toBe(false);
  expect(matchesSelection(targets['ant-grid.2'], [])).toBe(true);
  expect(matchesSelection(targets['ant-grid.2'], ['direction'])).toBe(false);
  expect(matchesSelection(targets['ant-grid.2'], undefined)).toBe(false);
});

test('each open conversation reaches the writer once per turn with the expected fragments and effects', async () => {
  const expected = manifest();
  expect(expected).toHaveLength(36);
  expect(new Set(expected.flatMap(t => t.selection)).size).toBe(9);
  expect(new Set(expected.map(t => t.source))).toEqual(new Set(['plan', 'tool', 'default', 'core']));
  expect(new Set(expected.map(t => t.format))).toEqual(new Set(['prose', 'block', 'prose+block']));
  const results = score(expected, await replay(expected));
  expect(results.flatMap(t => t.failures.map(reason => [t.key, reason]))).toEqual([]);
  expect(results.flatMap(t => t.actions)).toHaveLength(25);
}, 60_000);

test('the existing planner and writer replay the same panel without an extra selector', async () => {
  const expected = manifest();
  const rows = await replay(expected, scripts, 'agent');
  const results = score(expected, rows, 'agent');
  expect(results.flatMap(t => t.failures.map(reason => [t.key, reason]))).toEqual([]);
  expect(results).toHaveLength(36);
  expect(results.flatMap(t => t.actions)).toHaveLength(25);
  expect(results.every(t => t.plannerCalls === 1 && t.calls === 1)).toBe(true);
  expect(score(expected, rows, 'node')[0].failures).toContain('calls');
  expect(score(expected, [{ ...rows[0], plannerCalls: 2 }], 'agent')[0].failures).toContain('calls');
}, 60_000);

test('unknown cases, repeated attempts, skipped conversations and missing rows cannot inflate coverage', async () => {
  expect(() => manifest('missing')).toThrow(/unknown/i);
  expect(() => score([], [])).toThrow(/empty/i);
  const expected = manifest('crate-orders');
  const rows = await replay(expected);
  expect(() => score(expected, [...rows, ...rows])).toThrow(/duplicate/i);
  expect(() => score(expected, [{ ...rows[0], attempt: 2 }])).toThrow(/unexpected/i);
  expect(score(expected, [])).toHaveLength(3);
  expect(score(expected, []).every(t => t.status === 'missing')).toBe(true);
  expect(score(expected, rows.slice(1))[0].status).toBe('missing');
});

test('a compilation failure is recorded and dependent turns stay missing', async () => {
  const expected = manifest('crate-orders');
  const script = structuredClone(scripts);
  script['crate-orders'][0].text = script['crate-orders'][0].text.replace('<metric', '<bogus');
  const results = score(expected, await replay(expected, script));
  expect(results[0].compiler).toBe('failed');
  expect(results.map(t => t.status)).toEqual(['failed', 'missing', 'missing']);
});

test.each([
  ['wrong calculation', 'n * jars', 'n * jars + 1', 'initial result'],
  ['wrong starting value', 'useState(2)', 'useState(4)', 'initial value'],
  ['wrong control moves', 'onChange={setN}', 'onChange={setJars}', 'Crates'],
  ['required idle control', 'n * jars', 'n * 3', 'Per crate'],
  ['wrong result after an edit', 'n * jars', 'n * jars + (n === 5 ? 1 : 0)', 'Crates'],
])('rejects an executed but broken block (%s)', async (_, find, replace, failure) => {
  const expected = manifest('crate-orders');
  const script = structuredClone(scripts);
  const first = script['crate-orders'][0];
  first.text = first.text.replace(find, replace);
  const [result] = score(expected, await replay(expected, script));
  expect(result.failures.join()).toContain(failure);
  expect(result.compiler).toBe('pass');
});

test('reports a catalog revision separately from a changed writer prompt', async () => {
  const expected = manifest('trace-sum');
  const rows = await replay(expected);
  const diagnostics = rows[0].diagnostics;
  if (!diagnostics) throw new Error('Expected preparation diagnostics');
  rows[0].diagnostics = { ...diagnostics, digest: 'older' };
  rows[1].prompt = 'Different writer instructions';
  const [catalog, prompt] = score(expected, rows);
  expect(catalog.failures).toEqual(['catalog']);
  expect(prompt.failures).toEqual(['prompt']);
});

test('checks extra prose, the raw selection, prepared prompt and exact request count separately', async () => {
  const expected = manifest('trace-sum');
  const script = structuredClone(scripts);
  script['trace-sum'][0].plan = ['kinematics'];
  script['trace-sum'][1].text += ' items';
  script['trace-sum'][2].text = 'Here you go.\n\n' + script['trace-sum'][2].text;
  const rows = await replay(expected, script);
  rows[1].calls++;
  const [wrong, literal, extra] = score(expected, rows);
  expect(wrong.failures).toEqual(expect.arrayContaining(['selection', 'prompt']));
  expect(literal.failures).toEqual(expect.arrayContaining(['wrong value', 'calls']));
  expect(extra.failures).toContain('wrong format');
});
