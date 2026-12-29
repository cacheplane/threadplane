import type { Paint, ViewItem } from '../api.js';
import { toneName } from './sign.js';

/**
 * The colors that say what a thing means, on a light page and on a dark one.
 * Each is at least 4.5:1 from the paper of its page, so it also does as words.
 */
export const tones = {
  good: ['#15803d', '#4ade80'],
  warn: ['#b45309', '#fbbf24'],
  bad: ['#b42318', '#ff8a80'],
  info: ['#1d4ed8', '#93c5fd'],
} as const;

// Threadplane's colors, as plain attributes. The package style sheet
// repaints `data-fill`, `data-stroke` and `data-tone` from the theme tokens.
export const palette = {
  ink: '#0a0a0a',
  signal: '#cb7800',
  muted: '#5b626d',
  tint: '#f6f7f9',
  paper: '#fff',
  good: tones.good[0],
  warn: tones.warn[0],
  bad: tones.bad[0],
  info: tones.info[0],
} as const;

const isToken = (paint: string): paint is keyof typeof palette =>
  Object.hasOwn(palette, paint);
/** What an attribute or a style takes. */
export const cssColor = (paint: Paint) =>
  isToken(paint) ? palette[paint] : paint;
/** The name of a theme color, or `own` for a color the answer chose. */
export const paintName = (paint: Paint) => (isToken(paint) ? paint : 'own');

/** A color in the style sheet, where a theme color is the one of the page. */
export const usedColor = (paint: Paint) =>
  isToken(paint) ? `var(--tp-answer-ui-${paint === 'signal' ? 'mark' : paint}-used)` : paint;
/** The color of words on a paint, as on a card of it. */
export const usedOn = (paint: Paint) =>
  !isToken(paint)
    ? wordsOn(paint)
    : paint === 'paper' || paint === 'tint'
    ? usedColor('ink')
    : paint === 'ink' || paint === 'muted'
    ? usedColor('paper')
    : `var(--tp-answer-ui-on-${paint === 'signal' ? 'mark' : paint}-used)`;

/** The amounts of red, green and blue light in a `#rrggbb`. */
export const linear = (color: string) =>
  [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
/** Dark or white words, whichever is easier to read on a color. */
export function wordsOn(color: string) {
  const [r, g, b] = linear(color);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Where both have the same contrast, for black and white words.
  return light > 0.179 ? '#000' : '#fff';
}

/**
 * The color of words that show themselves: a color the answer chose, right on
 * a card of a color it chose too. That pair is what the reader is to see.
 * Anywhere else words keep to the colors that read well.
 */
export function sampleTone(items: readonly ViewItem[], at: number) {
  const { tone, depth } = items[at];
  if (!tone || isToken(tone)) return undefined;
  let up = depth;
  for (let i = at - 1; i >= 0 && up > 0; i--) {
    if (items[i].depth >= up) continue;
    up = items[i].depth;
    if (items[i].tag !== 'box') continue;
    const { fill } = items[i];
    return fill && !isToken(fill) ? tone : undefined;
  }
  return undefined;
}

/** A card, plain or one button, in a theme color or a color of its own. */
export function paintCard(el: HTMLElement, p: ViewItem) {
  const { fill } = p;
  const own = fill !== undefined && !isToken(fill);
  if (fill === undefined) el.removeAttribute('data-card');
  else el.setAttribute('data-card', paintName(fill));
  el.style.backgroundColor = own ? fill : '';
  el.style.color = own ? wordsOn(fill) : '';
}

/** What a card that is a button is called: its label, and what it says. */
export function cardName(items: readonly ViewItem[], at: number) {
  const { label, depth } = items[at];
  if (!label) return undefined;
  const words: string[] = [];
  for (let i = at + 1; items[i]?.depth > depth; i++) {
    const { text, label: name, tag, tone, detail } = items[i];
    // A metric says all of itself: its tone in a word, and the line under it.
    const said = [`${name} ${text}`, tone && toneName(tone), detail];
    const part = tag === 'metric' ? said.filter(Boolean).join(', ') : text ?? name;
    if (part?.trim()) words.push(part);
  }
  const said = words.join(', ');
  if (!said || label.includes(said)) return label;
  return said.includes(label) ? said : label + ', ' + said;
}
