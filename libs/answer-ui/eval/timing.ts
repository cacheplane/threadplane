/** When a saved answer reached the person, from the marks kept with it. */
import type { Turn } from './generate.mts';
import { blocksOf } from './reply';

type Timed = Pick<Turn, 'text' | 'marks' | 'ms'> &
  Partial<Pick<Turn, 'effort' | 'reasoning' | 'acceptedMs' | 'cached'>>;

/** When the text first held this many characters. */
export const reached = (marks: Turn['marks'], length: number) =>
  marks.find(([, n]) => n >= length)?.[0];

/** The first word to read, the opening of the first block, and the end. */
export function moments({ text, marks, ms }: Timed) {
  const word = text.search(/\S/);
  const block = blocksOf(text)[0]?.opening;
  return {
    word: word < 0 ? undefined : reached(marks, word + 1),
    // The first characters of the fence. Chat shows its placeholder soon after.
    block: block === undefined ? undefined : reached(marks, block + 3),
    end: ms,
  };
}

const at = (list: readonly number[], part: number) =>
  [...list].sort((a, b) => a - b)[
    Math.min(list.length - 1, Math.floor(list.length * part))
  ];
export const middle = (list: readonly number[]) => at(list, 0.5);
/** Percentiles say how many values they stand on. */
export const spread = (list: readonly number[]) =>
  list.length
    ? { p50: at(list, 0.5), p90: at(list, 0.9), of: list.length }
    : undefined;

/** Waiting times of many replies. What nobody measured is left out. */
export function summarize(
  replies: readonly Timed[],
  firstControl: readonly number[]
) {
  const all = replies.map(moments);
  const known = (list: (number | undefined)[]) =>
    spread(list.filter((n) => n !== undefined));
  const efforts = [...new Set(replies.flatMap((r) => r.effort ?? []))];
  const summary = {
    effort: efforts.length ? efforts : undefined,
    acceptedMs: known(replies.map((r) => r.acceptedMs)),
    firstWordMs: known(all.map((m) => m.word)),
    blockStartMs: known(all.map((m) => m.block)),
    firstControlMs: spread(firstControl),
    endMs: known(all.map((m) => m.end)),
    reasoningTokens: known(replies.map((r) => r.reasoning)),
    cachedInputTokens: known(replies.map((r) => r.cached)),
  };
  return Object.fromEntries(
    Object.entries(summary).filter(([, value]) => value !== undefined)
  );
}
