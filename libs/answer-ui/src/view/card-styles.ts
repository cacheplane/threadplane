import { tones } from './color.js';

/** The part of the default style sheet for cards, boards and tiles. It is placed inside `answerUiStyles`. */
export const cardStyles = `/* A card. As a button it is a tile: its words are centered, and a ring says which one is chosen. */
.tp-answer-ui-view [data-primitive='box'] { min-width: 0; padding: 16px; border-radius: 14px; box-sizing: border-box; background-color: var(--tp-answer-ui-tint-used); }
.tp-answer-ui-view button[data-primitive='box'] {
  align-items: center; justify-content: center; gap: 4px; min-height: 52px; padding: 10px 8px; text-align: center; line-height: 1.3;
  color: var(--tp-answer-ui-ink-used); border: 1px solid color-mix(in srgb, var(--tp-answer-ui-ink-used) 16%, transparent);
}
/* Cards side by side have one width, and none is too narrow for a word or a number in it. */
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='box'] { flex: 1 1 84px; min-width: auto; overflow-wrap: break-word; }
.tp-answer-ui-view [data-primitive='row']:has(> button[data-primitive='box']) { gap: 8px; align-items: stretch; }
.tp-answer-ui-view button[data-primitive='box'][aria-pressed='true'] { box-shadow: 0 0 0 2px var(--tp-answer-ui-paper-used), 0 0 0 4.5px var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view button[data-primitive='box'][aria-pressed='true']:not([data-card]) { color: var(--tp-answer-ui-on-signal-used); background-color: var(--tp-answer-ui-signal-used); box-shadow: none; }
.tp-answer-ui-view button[data-primitive='box']:focus-visible { outline-offset: 6px; }
${[
  ['ink', 'paper'],
  ['paper', 'ink'],
  ['mark', 'on-mark', 'signal'],
  ['muted', 'paper'],
  ['tint', 'ink'],
  ...Object.keys(tones).map((name) => [name, `on-${name}`]),
]
  .map(
    ([fill, words, name = fill]) =>
      `.tp-answer-ui-view [data-primitive='box'][data-card='${name}'] { background-color: var(--tp-answer-ui-${fill}-used); color: var(--tp-answer-ui-${words}-used); }`
  )
  .join('\n')}
/* A color the answer asked for, not the quiet back of a card. */
.tp-answer-ui-view [data-primitive='box'][data-card='tint'] { background-color: var(--tp-answer-ui-tint, var(--tp-answer-ui-line-used)); }
.tp-answer-ui-view [data-primitive='box']:is([data-card='paper'], [data-card='own']) { border: 1px solid color-mix(in srgb, var(--tp-answer-ui-ink-used) 22%, transparent); }
.tp-answer-ui-view [data-primitive='grid']:has(> [data-primitive='box']) { gap: 6px; }
/* A cell with one short text is a place on a board. */
.tp-answer-ui-view [data-primitive='grid'] > [data-primitive='box']:has(> [data-primitive='text']:only-child) { align-items: center; justify-content: center; min-height: 48px; padding: 8px; text-align: center; border-radius: 10px; }
.tp-answer-ui-view [data-primitive='grid'] > button[data-primitive='box'] { min-height: 56px; border-radius: 10px; font-size: max(14px, 0.875em); }
.tp-answer-ui-view [data-primitive='input'], .tp-answer-ui-view [data-primitive='select'] { min-width: 0; margin: 0; padding: 10px 12px; gap: 6px; font-size: max(14px, 0.875em); }
.tp-answer-ui-view [data-primitive='grid'] button { min-width: 0; width: 100%; padding: 8px 4px; }
`;

/** Placed after the rules for the color of words, which it overrides. */
export const cardWordStyles = `/* Words on a colored card take the color that reads best there. */
.tp-answer-ui-view [data-card]:not([data-card='tint'], [data-card='paper']) [data-tone], .tp-answer-ui-view button[data-primitive='box'][aria-pressed='true']:not([data-card]) [data-tone] { color: inherit; }
`;
