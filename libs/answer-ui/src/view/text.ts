import type { ViewItem } from '../api.js';

// The text of a field. No page and no schema library is needed here, so the
// renderer and the edit queue share one idea of what a field may hold.

/** The longest text one state slot holds, in UTF-16 code units. */
export const longest = 1024;
/** Line breaks, control characters and halves of a character. */
export const unfit = /[\p{Cc}\p{Cs}\u2028\u2029]+/gu;
export const isFit = (text: string) => text.search(unfit) < 0;

/** The minutes of a day. A time of day is a whole number of them after midnight. */
export const day = 1440;
/** A time of day as a clock and a time field write it: 14:30. */
export function timeText(minutes = 0) {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return two(minutes / 60) + ':' + two(minutes % 60);
}
/** The minutes after midnight that a time field holds, or NaN while it holds none. */
export function timeOf(text: string) {
  const parts = /^(\d\d):(\d\d)/.exec(text);
  return parts ? Number(parts[1]) * 60 + Number(parts[2]) : NaN;
}

/** How much a field takes. A longer text of the answer's own can stay. */
export const roomIn = ({ maxLength = longest, text = '' }: ViewItem) =>
  Math.max(maxLength, text.length);

/** Whole characters as a reader sees them, such as a family emoji. */
export function* characters(text: string) {
  if (typeof Intl.Segmenter === 'undefined') return yield* text;
  for (const { segment } of new Intl.Segmenter().segment(text)) yield segment;
}

/**
 * Make the change between two texts to a third one, `onto`: what a person
 * typed before they saw what the answer made of the text they typed it in.
 * `caret` is the end of what was added. Of that only as much is kept as fits
 * in `room`, so everything around it stays.
 */
export function mergeText(from: string, to: string, onto: string, room: number) {
  const least = Math.min(from.length, to.length);
  let p = 0;
  while (p < least && from[p] === to[p]) p++;
  let s = 0;
  while (s < least - p && from.at(-1 - s) === to.at(-1 - s)) s++;
  // Never between the two halves of a character.
  if (p && /[\ud800-\udbff]/.test(from[p - 1])) p--;
  if (s && /[\udc00-\udfff]/.test(from[from.length - s])) s--;
  const gone = from.length - p - s;
  const last = onto.length - s;
  const head = onto.startsWith(from.slice(0, p));
  const tail = onto.endsWith(from.slice(from.length - s));
  const within = (at: number) =>
    /[\ud800-\udbff]/.test(onto[at - 1] ?? '') &&
    /[\udc00-\udfff]/.test(onto[at] ?? '');
  let start = head ? p : tail ? Math.max(0, last - gone) : Math.min(p, onto.length);
  if (within(start)) start--;
  let end = !gone
    ? start
    : tail
    ? Math.max(start, last)
    : Math.min(start + gone, onto.length);
  if (within(end)) end++;
  const free = Math.max(room, onto.length) - onto.length + end - start;
  let added = '';
  for (const c of characters(to.slice(p, to.length - s).replace(unfit, ' '))) {
    if (added.length + c.length > free) break;
    added += c;
  }
  return {
    text: onto.slice(0, start) + added + onto.slice(end),
    caret: start + added.length,
  };
}
