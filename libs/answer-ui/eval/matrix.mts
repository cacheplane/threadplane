/**
 * The test matrix: conversation threads grouped by subject, each
 * turn with a written description of the ideal answer. This file reads the
 * matrix and writes the questions of one part of it for generate.mts.
 *
 *   npx tsx eval/matrix.mts stats
 *   npx tsx eval/matrix.mts questions <out.json> [--part open|held|all] [--domain subject] [--suite name]
 *       [--area slug,slug] [--ids id,id] [--every n] [--offset k] [--limit n]
 *
 * The hash holds back about a fifth of everyday and all independent panels.
 * Held questions are asked and scored like
 * the others, but nobody reads its answers while changing the instructions,
 * the language or the renderer. `--part open`, the default, leaves them out.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Question } from './generate.mts';
import { isHeld } from './partition.ts';
export { isHeld };

/** An independent numeric edit from the opening frame. Match full labels and displayed values. */
export interface MetricCheck {
  control: string;
  from: number;
  to: number;
  metric: string;
  before: string;
  after: string;
}

export interface Ideal {
  format: 'prose' | 'prose+block' | 'block';
  maxWords?: number;
  /** For a sentence completion, exclude this supplied opening from maxWords if repeated. */
  completionPrefix?: string;
  maxCharacters?: number;
  /** Only for requests with a single literal response, after trimming outer whitespace. */
  exactText?: string;
  why: string;
  layout: string;
  elements: { kind: string; purpose: string }[];
  interactions: string[];
  defaults: string;
  mustBeTrue: string[];
  /** Optional executable examples. The written requirements still need review. */
  metricChecks?: MetricCheck[];
}
export interface MatrixTurn {
  say: string;
  intent: string;
  dependsOn: number[];
  ideal: Ideal;
}
export const domains = ['aviation', 'programming', 'math', 'science', 'writing'] as const;
export const independentSuites = ['challenge', 'validation', 'acceptance', 'transfer'] as const;
const suites = ['everyday', ...independentSuites] as const;
export interface Thread {
  id: string;
  domain: (typeof domains)[number];
  suite?: (typeof suites)[number];
  area: string;
  persona: string;
  register: string;
  need: string;
  turns: MatrixTurn[];
  primitives: string[];
}

const root = resolve(import.meta.dirname, 'matrix');

export function loadMatrix(): Thread[] {
  const threads: Thread[] = [];
  for (const domain of domains) {
    for (const name of readdirSync(resolve(root, domain)).filter((f) => f.endsWith('.json')).sort()) {
      const file = JSON.parse(readFileSync(resolve(root, domain, name), 'utf8'));
      if (file.domain !== domain || name !== file.area + '.json' ||
          (file.suite !== undefined && !suites.includes(file.suite)))
        throw Error('Check matrix metadata in ' + domain + '/' + name);
      for (const t of file.threads) threads.push({ ...t, domain, area: file.area, suite: file.suite });
    }
  }
  const seen = new Set<string>();
  for (const t of threads) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.id)) throw Error('Invalid thread name ' + t.id);
    if (seen.has(t.id)) throw Error('Two threads are named ' + t.id);
    if (t.suite !== undefined && t.suite !== 'everyday' && !isHeld(t.id))
      throw Error('Independent evaluation threads must be held');
    seen.add(t.id);
  }
  return threads;
}

export function questionsFor(threads: Thread[]): Question[] {
  return threads.map((t) => ({
    id: t.id,
    domain: t.domain,
    need: t.need,
    turns: t.turns.map((turn) => turn.say),
  }));
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      part: { type: 'string', default: 'open' },
      domain: { type: 'string' },
      suite: { type: 'string' },
      area: { type: 'string' },
      ids: { type: 'string' },
      every: { type: 'string' },
      offset: { type: 'string' },
      limit: { type: 'string' },
    },
  });
  const [command, out] = positionals;
  if (!['open', 'held', 'all'].includes(values.part)) throw Error('Expected --part open, held or all');
  if (values.suite !== undefined && !suites.some((s) => s === values.suite))
    throw Error('Expected --suite ' + suites.join(' or '));
  const all = loadMatrix().filter((t) =>
    (!values.suite || t.suite === values.suite) &&
    (!values.domain || t.domain === values.domain)
  );
  if (!all.length) throw Error('No threads for this suite and domain');
  if (command === 'stats') {
    const count = <T,>(list: T[], key: (x: T) => string) => {
      const n: Record<string, number> = {};
      for (const x of list) n[key(x)] = (n[key(x)] ?? 0) + 1;
      return Object.fromEntries(Object.entries(n).sort((a, b) => b[1] - a[1]));
    };
    const turns = all.flatMap((t) => t.turns);
    console.log(
      JSON.stringify(
        {
          threads: all.length,
          turns: turns.length,
          held: all.filter((t) => isHeld(t.id)).length,
          byDomain: count(all, (t) => t.domain),
          turnsByDomain: count(all.flatMap((t) => t.turns.map(() => t.domain)), (domain) => domain),
          byArea: count(all, (t) => `${t.domain}/${t.area}`),
          byLength: count(all, (t) => String(t.turns.length)),
          byFormat: count(turns, (t) => t.ideal.format),
          byIntent: count(turns, (t) => t.intent),
          byRegister: count(all, (t) => t.register),
          kinds: count(turns.flatMap((t) => t.ideal.elements), (e) => e.kind),
        },
        null,
        1
      )
    );
  } else if (command === 'questions' && out) {
    const areas = values.area?.split(',');
    const ids = values.ids?.split(',');
    let chosen = all.filter(
      (t) =>
        (values.part === 'all' || (values.part === 'held') === isHeld(t.id)) &&
        (!areas || areas.includes(t.area)) &&
        (!ids || ids.includes(t.id))
    );
    const every = Number(values.every ?? 1);
    // --offset k takes the k-th of every n, so that two samples share no thread.
    const offset = Number(values.offset ?? 0);
    if (every > 1) chosen = chosen.filter((_, i) => i % every === offset % every);
    if (values.limit) chosen = chosen.slice(0, Number(values.limit));
    const questions = questionsFor(chosen);
    writeFileSync(out, JSON.stringify(questions, null, 1));
    console.log(`${questions.length} threads, ${questions.reduce((n, q) => n + q.turns.length, 0)} turns (${values.part})`);
  } else {
    console.error('Usage: matrix.mts stats | questions <out.json> [--part open|held|all] …');
    process.exit(1);
  }
}
