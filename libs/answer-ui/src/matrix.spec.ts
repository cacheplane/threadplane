import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import * as z from 'zod';
import { independentSuites, isHeld, loadMatrix, questionsFor } from '../eval/matrix.mjs';
import { labeledSubjects } from '../eval/semantics.mjs';
import { reviewExpectations } from '../eval/expectations.mjs';
import {
  capabilityCatalog, planMessageInstructions, type AnswerUiFollowUp, type AnswerUiSemanticIntent,
} from '../eval/legacy/index';

const all = loadMatrix();
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Aggregate only. The two incompatible targets remain in the denominator.
function heldInventory(held: typeof all) {
  const ideals = held.flatMap(t => t.turns.map(turn => turn.ideal));
  return {
    split: digest(held.map(t => t.id)),
    rubric: digest(held),
    threads: held.length,
    formats: ['prose', 'prose+block', 'block'].map(format => ideals.filter(i => i.format === format).length),
    proseWithEdit: ideals.filter(i => i.format === 'prose' && i.interactions.length).length,
    review: reviewExpectations(held),
  };
}

test('pins the held split and rubric, including the two conflicting turns', () => {
  const held = all.filter(t => isHeld(t.id));
  const frozen = heldInventory(held);
  expect(frozen).toEqual({
    split: '72e86b140c97e42344dd44822e1e2544cba18dd02f2ad789e14b1fedbd86b649',
    rubric: '2ab8b607601d7fbf20e319efcb44997a1b9fb49affb73c1cc63ef413448d6193',
    threads: 234,
    formats: [199, 335, 66],
    proseWithEdit: 2,
    review: { turns: 600, conflicts: 2, ambiguous: 0 },
  });
  const changed = structuredClone(held);
  changed[0].turns[0].ideal.mustBeTrue.push('Changed requirement');
  expect(heldInventory(changed).rubric).not.toBe(frozen.rubric);
  changed[0].turns.shift();
  expect(heldInventory(changed).review.turns).toBe(599);
});

const everyday = all.filter((t) => t.suite === 'everyday');
const screened = all.filter((t) => t.suite !== undefined);
const turns = everyday.flatMap((t) => t.turns);
const text = z.string().trim().min(1);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const shape = z.object({
  id: slug,
  area: slug,
  persona: text,
  register: text,
  need: text,
  primitives: z.array(text).min(1),
  turns: z.array(z.object({
    say: text,
    intent: text,
    dependsOn: z.array(z.int().nonnegative()),
    ideal: z.object({
      format: z.enum(['prose', 'prose+block', 'block']),
      maxWords: z.int().positive().optional(),
      completionPrefix: text.optional(),
      maxCharacters: z.int().positive().optional(),
      exactText: text.optional(),
      why: text,
      layout: text,
      elements: z.array(z.object({ kind: text, purpose: text })).min(1),
      interactions: z.array(text),
      defaults: text,
      mustBeTrue: z.array(text.regex(/\S+\s+\S+/)).min(1),
      metricChecks: z.array(z.strictObject({
        control: text, from: z.number(), to: z.number(), metric: text, before: text, after: text,
      }).refine(check => check.from !== check.to)).min(1).optional(),
    }),
  })).min(1),
});

test('everyday covers the selected subjects, including both short answers and interactive follow-ups', () => {
  expect(new Set(everyday.map((t) => t.domain))).toEqual(
    new Set(['programming', 'math', 'science', 'writing'])
  );
  expect(turns.length).toBeGreaterThanOrEqual(200);
  expect(everyday.some((t) => t.turns.length === 1)).toBe(true);
  expect(turns.some((t) => t.dependsOn.length > 1 && t.ideal.interactions.length)).toBe(true);
  expect(new Set(turns.map((t) => t.ideal.format))).toEqual(new Set(['prose', 'prose+block', 'block']));
  const kinds = everyday.flatMap((t) => t.primitives);
  expect(kinds).toEqual(expect.arrayContaining(['code', 'player', 'number-line', 'fraction-strip']));
});

test.each([
  ['semantic-intent', 'semantic'], ['interaction-evidence', 'interaction'], ['capability-evidence', 'capability'],
])('%s labels match the open panel and stay out of the question export', (area, name) => {
  const panel = everyday.filter(t => t.area === area);
  expect(panel).toHaveLength(12);
  expect(panel.every(t => !isHeld(t.id) && t.turns.length === 3)).toBe(true);
  const labels: { id: string; turn: number }[] = JSON.parse(
    readFileSync(new URL(`../eval/${name}-labels.json`, import.meta.url), 'utf8')
  );
  const exported = questionsFor(panel);
  expect(labels.map(l => l.id + '.' + l.turn).sort()).toEqual(
    exported.flatMap(t => t.turns.map((_, i) => t.id + '.' + (i + 1))).sort()
  );
  for (const thread of exported) {
    expect(Object.keys(thread).sort()).toEqual(['domain', 'id', 'need', 'turns']);
    expect(thread.turns.every(turn => typeof turn === 'string')).toBe(true);
  }
});

test('presentation cases exercise implicit examples, exact answers and standalone views', () => {
  const panel = everyday.filter(t => t.area === 'presentation-choice');
  expect(panel).toHaveLength(12);
  expect(panel.every(t => !isHeld(t.id) && t.turns.length === 3)).toBe(true);
  expect(new Set(panel.map(t => t.domain)).size).toBe(4);
  const targets = panel.flatMap(t => t.turns.map(turn => turn.ideal));
  expect(targets.filter(t => t.format === 'prose+block')).toHaveLength(16);
  expect(targets.filter(t => t.format === 'block')).toHaveLength(6);
  expect(targets.filter(t => t.exactText !== undefined)).toHaveLength(12);
  expect(targets.filter(t => t.interactions.length)).toHaveLength(22);
});

test('independent labels cover complete open trajectories without changing the export', () => {
  const labels: (AnswerUiSemanticIntent & { id: string; turn: number; followUps?: AnswerUiFollowUp[] })[] =
    JSON.parse(readFileSync(new URL('../eval/continuity-labels.json', import.meta.url), 'utf8'));
  const extra = ['grove-05', 'science-shadow-scale', 'science-spring-graph'];
  const panel = everyday.filter(t => t.area === 'intent-continuity' || extra.includes(t.id));
  expect(panel.every(t => !isHeld(t.id))).toBe(true);
  expect(panel).toHaveLength(11);
  const exported = questionsFor(panel);
  expect(labels.map(l => l.id + '.' + l.turn).sort()).toEqual(
    exported.flatMap(t => t.turns.map((_, i) => t.id + '.' + (i + 1))).sort()
  );
  const ids = { turnId: 'u', invocationId: 'i' };
  const relationships = new Set<AnswerUiFollowUp>();
  for (const { id, turn, followUps, ...facts } of labels) {
    const thread = panel.find(t => t.id === id)!;
    expect(planMessageInstructions({ ...ids, proposal: { ...ids, ...facts, version: 2 } }).semantic).toEqual(facts);
    expect(!!followUps).toBe(turn > 1 && thread.turns[turn - 2].ideal.format !== 'prose');
    for (const followUp of followUps ?? []) relationships.add(followUp);
  }
  expect(relationships).toEqual(new Set(['explain', 'inspect', 'modify', 'replace']));
  expect(JSON.stringify(exported)).not.toContain('followUps');
});

test('reviews impossible or ambiguous expectations separately and suppresses all held detail', () => {
  const source = everyday.find(t => !isHeld(t.id))!;
  const { ideal } = source.turns[0];
  const make = (id: string, say: string, change: Partial<typeof ideal>) => ({
    ...source, id, turns: [{ ...source.turns[0], say, ideal: { ...ideal, elements: [], interactions: [], ...change } }],
  });
  const open = [
    make('reference-0', 'Question A', { format: 'prose', interactions: ['edit'] }),
    make('reference-1', 'Question B', { format: 'block', elements: [{ kind: 'slider', purpose: 'change' }] }),
  ];
  expect(reviewExpectations(open)).toEqual({
    turns: 2, conflicts: 1, ambiguous: 1,
    details: [
      { id: 'reference-0', turn: 1, reasons: ['prose-requires-edit'] },
      { id: 'reference-1', turn: 1, reasons: ['control-without-edit-check'] },
    ],
  });
  const mixed = [...open, make('reference-2', 'Question B', { format: 'prose' })];
  expect(reviewExpectations(mixed)).toEqual({ turns: 3, conflicts: 1, ambiguous: 2 });
  expect(open[0].turns[0].ideal.interactions).toEqual(['edit']);
});

test('capability questions cover every group and balance format order', () => {
  const panel = everyday.filter(t => t.area === 'capability-evidence');
  const orders = new Map<string, number>();
  const groups = new Set<string>();
  for (const thread of panel) {
    const formats = thread.turns.map(({ ideal }, i) => {
      for (const subject of labeledSubjects(thread.id + '.' + (i + 1)))
        for (const group of capabilityCatalog.semantic.subjects[subject]) groups.add(group);
      if (ideal.format === 'prose') expect(ideal.exactText).toBeTruthy();
      else expect(ideal.interactions.length).toBeGreaterThan(0);
      return ideal.format;
    });
    expect(new Set(formats).size).toBe(3);
    const order = formats.join(' ');
    orders.set(order, (orders.get(order) ?? 0) + 1);
  }
  expect([...orders.values()]).toEqual([2, 2, 2, 2, 2, 2]);
  expect(groups).toEqual(new Set(capabilityCatalog.groups.map(g => g.name)));
});

test('the interaction panel distinguishes explicit static, active and unstated preferences in all six orders', () => {
  const panel = everyday.filter(t => t.area === 'interaction-evidence');
  const labels: { id: string; turn: number; interaction: string; constraints: string[] }[] = JSON.parse(
    readFileSync(new URL('../eval/interaction-labels.json', import.meta.url), 'utf8')
  );
  expect(panel).toHaveLength(12);
  expect(labels).toHaveLength(36);
  const orders = new Map<string, number>();
  for (const thread of panel) {
    expect(isHeld(thread.id)).toBe(false);
    const order = thread.turns.map((_, i) => {
      const label = labels.find(l => l.id === thread.id && l.turn === i + 1);
      expect(label?.constraints).toBeInstanceOf(Array);
      const action = label?.interaction;
      return action === 'unspecified' || action === 'read' ? action : 'active';
    });
    expect(new Set(order)).toEqual(new Set(['read', 'unspecified', 'active']));
    const key = order.join(' ');
    orders.set(key, (orders.get(key) ?? 0) + 1);
  }
  expect([...orders.values()]).toEqual([2, 2, 2, 2, 2, 2]);
});

test('each local interaction has an open follow-up and a plain answer in its area', () => {
  const open = everyday.filter((t) => !isHeld(t.id));
  const plainAreas = new Set(open.filter(t => t.turns.length === 1 && t.turns[0].ideal.format === 'prose')
    .map(t => t.area));
  for (const name of ['lineage', 'equation', 'traces', 'edits', 'regions', 'slice', 'counterexample', 'balance', 'unicode', 'motion']) {
    expect(open.some(t => plainAreas.has(t.area) && t.turns.slice(1).some(({ ideal }) =>
      ideal.interactions.length && ideal.elements.some(e => e.kind === name))), name).toBe(true);
  }
});

test.each(independentSuites)('%s holds back every conversation across the same four subjects', (suite) => {
  const panel = all.filter((t) => t.suite === suite);
  expect(new Set(panel.map((t) => t.domain))).toEqual(new Set(everyday.map((t) => t.domain)));
  expect(panel.every((t) => isHeld(t.id))).toBe(true);
  expect(panel.filter((t) => t.turns.length > 1).length).toBeGreaterThanOrEqual(20);
  expect(panel.flatMap((t) => t.turns).length).toBeGreaterThanOrEqual(50);
});

test('only paired routing follow-ups repeat and links point to earlier turns in the same thread', () => {
  expect(new Set(all.map((t) => t.id)).size).toBe(all.length);
  const key = (say: string) => say.trim().toLowerCase().replace(/\s+/g, ' ');
  const seen = new Set(all.filter((t) => !t.suite).flatMap((t) => t.turns.map((q) => key(q.say))));
  const pairs = new Map<string, { thread: string; format: string }[]>();
  for (const t of screened) {
    const parsed = shape.safeParse(t);
    if (!parsed.success) throw Error(t.id + ' ' + parsed.error.message);
    const kinds = new Set(t.turns.flatMap((q) => q.ideal.elements.map((e) => e.kind)));
    expect([...t.primitives].sort(), t.id).toEqual([...kinds].sort());
    for (const [i, { say, dependsOn, ideal }] of t.turns.entries()) {
      const where = t.id + ' turn ' + i;
      const question = key(say);
      expect(seen.has(question), where).toBe(false);
      if (t.area === 'conversation-routing' && i === t.turns.length - 1) {
        expect(i, where).toBeGreaterThan(0);
        expect(isHeld(t.id), where).toBe(false);
        const pair = pairs.get(question) ?? [];
        pair.push({ thread: t.id, format: ideal.format });
        pairs.set(question, pair);
      } else {
        expect(pairs.has(question), where).toBe(false);
        seen.add(question);
      }
      expect(dependsOn.length > 0, where).toBe(i > 0);
      expect(new Set(dependsOn).size, where).toBe(dependsOn.length);
      expect(dependsOn.every((n) => n < i), where).toBe(true);
      expect(new Set(ideal.mustBeTrue).size, where).toBe(ideal.mustBeTrue.length);
      if (ideal.metricChecks) {
        expect(isHeld(t.id), where).toBe(false);
        expect(ideal.interactions.length, where).toBeGreaterThan(0);
        expect(ideal.elements.some(e => e.kind === 'metric'), where).toBe(true);
      }
      if (ideal.format === 'prose') expect(ideal.interactions, where).toEqual([]);
      if (ideal.maxWords || ideal.maxCharacters) expect(ideal.format, where).toBe('prose');
      if (ideal.completionPrefix !== undefined) {
        expect(ideal.maxWords, where).toBeDefined();
        expect(ideal.completionPrefix.trim(), where).toBe(ideal.completionPrefix);
        expect(say, where).toContain(ideal.completionPrefix);
      }
      if (ideal.exactText !== undefined) {
        expect(ideal.format, where).toBe('prose');
        expect(ideal.exactText, where).toBe(ideal.exactText.trim());
        if (ideal.maxCharacters) expect(Array.from(ideal.exactText).length, where).toBeLessThanOrEqual(ideal.maxCharacters);
      }
    }
  }
  expect(pairs.size).toBe(3);
  for (const [question, pair] of pairs) {
    expect(pair, question).toHaveLength(2);
    expect(pair[0].thread).not.toBe(pair[1].thread);
    expect(pair[0].format, question).not.toBe(pair[1].format);
  }
});

test('the generator receives only the question fields and complete turns in order', () => {
  expect(questionsFor(screened)).toStrictEqual(screened.map(({ id, domain, need, turns }) => ({
    id, domain, need, turns: turns.map((q) => q.say),
  })));
});

test('the CLI holds back whole conversations by default and exports them separately on request', () => {
  // Pin the split independently of the growing corpus.
  expect(['reference-0', 'reference-1', 'reference-2'].map(isHeld)).toEqual([false, false, true]);
  const dir = mkdtempSync(join(tmpdir(), 'answer-ui-questions-'));
  try {
    for (const held of [false, true]) {
      const out = join(dir, held ? 'held.json' : 'open.json');
      const selected = everyday.filter((t) => isHeld(t.id) === held);
      expect(selected.length).toBeGreaterThan(0);
      execFileSync(process.execPath, [
        '--import', 'tsx', 'eval/matrix.mts', 'questions', out, '--suite', 'everyday',
        ...(held ? ['--part', 'held'] : []),
      ], { cwd: resolve(import.meta.dirname, '..') });
      expect(JSON.parse(readFileSync(out, 'utf8'))).toStrictEqual(questionsFor(selected));
      for (const suite of independentSuites) {
        const panel = all.filter((t) => t.suite === suite);
        execFileSync(process.execPath, [
          '--import', 'tsx', 'eval/matrix.mts', 'questions', out, '--suite', suite,
          ...(held ? ['--part', 'held'] : []),
        ], { cwd: resolve(import.meta.dirname, '..') });
        expect(JSON.parse(readFileSync(out, 'utf8'))).toStrictEqual(questionsFor(held ? panel : []));
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
