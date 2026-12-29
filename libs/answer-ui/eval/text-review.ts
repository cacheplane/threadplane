import { parse } from '@babel/parser';
import { createHash } from 'node:crypto';

// Keep the original warning rule for comparisons with earlier runs.
export function brokenText(source: string, words: readonly unknown[]) {
  const bad = words.find(
    (t) =>
      typeof t === 'string' &&
      !(t.includes(' ') && source.includes(t)) &&
      /\b(NaN|Infinity|undefined|\[object)\b/.test(t)
  );
  return typeof bad === 'string' ? bad.slice(0, 80) : undefined;
}

const marker = '\uE000';
const mask = (s: string) =>
  s.replace(/\b(?:NaN|Infinity|undefined)\b/g, (word) => marker.repeat(word.length));

/** Change only authored text. Expressions inside a template, identifiers
 * such as undefined, comments and numeric calculations stay untouched. */
function markLiterals(source: string) {
  const { tokens } = parse(source, { plugins: ['jsx'], tokens: true });
  let start = 0;
  const out: string[] = [];
  for (const { type, start: from, end } of tokens ?? []) {
    if (!['string', 'template', 'jsxText'].includes(type.label)) continue;
    out.push(source.slice(start, from), mask(source.slice(from, end)));
    start = end;
  }
  return out.join('') + source.slice(start);
}

interface Result {
  failure?: string;
  broken?: string;
  steps: number;
  refused: number;
}
export type Observe = (nodes: readonly unknown[]) => void;

/** Verify attribution with the same edits and clocks. Hash every frame in
 * order so no source or output needs to be saved for the comparison. A
 * matching word elsewhere in the source cannot clear a computed warning. */
export function reviewText<T extends Result>(
  source: string,
  run: (program: string, observe?: Observe) => T
): T & { literalOnly?: true } {
  if (source.includes(marker) || mask(source) === source) return run(source);
  const expected = createHash('sha256');
  let frames = 0;
  const original = run(source, (nodes) => {
    frames++;
    expected.update(mask(JSON.stringify(nodes)));
  });
  if (!frames || original.failure || !original.broken) return original;
  try {
    const marked = markLiterals(source);
    if (marked === source) return original;
    const observed = createHash('sha256');
    const replay = run(marked, (nodes) => observed.update(JSON.stringify(nodes)));
    if (
      !replay.failure &&
      !replay.broken &&
      replay.steps === original.steps &&
      replay.refused === original.refused &&
      expected.digest().equals(observed.digest())
    )
      return { ...original, literalOnly: true };
  } catch {
    // If the second program cannot run, keep the warning unresolved.
  }
  return original;
}
