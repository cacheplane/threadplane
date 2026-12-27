/**
 * The test matrix: conversation threads in aviation and programming, each
 * turn with a written description of the ideal answer. This file reads the
 * matrix and writes the questions of one part of it for generate.mts.
 *
 *   npx tsx eval/matrix.mts stats
 *   npx tsx eval/matrix.mts questions <out.json> [--part open|held|all] [--domain aviation|programming]
 *       [--area slug,slug] [--ids id,id] [--every n] [--offset k] [--limit n]
 *
 * One thread in five is held back: its questions are asked and scored like
 * the others, but nobody reads its answers while changing the instructions,
 * the language or the renderer. `--part open`, the default, leaves them out.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Question } from './generate.mts';

export interface Ideal {
  format: 'prose' | 'prose+block' | 'block';
  why: string;
  layout: string;
  elements: { kind: string; purpose: string }[];
  interactions: string[];
  defaults: string;
  mustBeTrue: string[];
}
export interface MatrixTurn {
  say: string;
  intent: string;
  dependsOn: number[];
  ideal: Ideal;
}
export interface Thread {
  id: string;
  domain: 'aviation' | 'programming';
  area: string;
  persona: string;
  register: string;
  need: string;
  turns: MatrixTurn[];
  primitives: string[];
}

const root = resolve(import.meta.dirname, 'matrix');

/** A fifth of the threads, chosen by their names alone, so the choice never moves. */
export function isHeld(id: string) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 5 === 0;
}

export function loadMatrix(): Thread[] {
  const threads: Thread[] = [];
  for (const domain of ['aviation', 'programming'] as const) {
    if (!existsSync(resolve(root, domain))) continue;
    for (const name of readdirSync(resolve(root, domain)).filter((f) => f.endsWith('.json')).sort()) {
      const file = JSON.parse(readFileSync(resolve(root, domain, name), 'utf8'));
      for (const t of file.threads) threads.push({ ...t, domain, area: file.area ?? name.replace(/\.json$/, '') });
    }
  }
  const seen = new Set<string>();
  for (const t of threads) {
    if (seen.has(t.id)) throw Error('Two threads are named ' + t.id);
    seen.add(t.id);
  }
  return threads;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      part: { type: 'string', default: 'open' },
      domain: { type: 'string' },
      area: { type: 'string' },
      ids: { type: 'string' },
      every: { type: 'string' },
      offset: { type: 'string' },
      limit: { type: 'string' },
    },
  });
  const [command, out] = positionals;
  const all = loadMatrix();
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
        (!values.domain || t.domain === values.domain) &&
        (!areas || areas.includes(t.area)) &&
        (!ids || ids.includes(t.id))
    );
    const every = Number(values.every ?? 1);
    // --offset k takes the k-th of every n, so that two samples share no thread.
    const offset = Number(values.offset ?? 0);
    if (every > 1) chosen = chosen.filter((_, i) => i % every === offset % every);
    if (values.limit) chosen = chosen.slice(0, Number(values.limit));
    const questions: Question[] = chosen.map((t) => ({
      id: t.id,
      domain: t.domain,
      need: t.need,
      turns: t.turns.map((turn) => turn.say),
    }));
    writeFileSync(out, JSON.stringify(questions, null, 1));
    console.log(`${questions.length} threads, ${questions.reduce((n, q) => n + q.turns.length, 0)} turns (${values.part})`);
  } else {
    console.error('Usage: matrix.mts stats | questions <out.json> [--part open|held|all] …');
    process.exit(1);
  }
}
