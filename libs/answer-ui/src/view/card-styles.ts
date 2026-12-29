import { tones } from './color.js';

export const cardStyles = `
.tp-answer-ui-view [data-primitive='box'] {
  min-width: 0;
  padding: 16px;
  border-radius: var(--tp-answer-ui-radius-used);
  box-sizing: border-box;
  color: var(--tp-answer-ui-ink-used);
  background-color: var(--tp-answer-ui-tint-used);
}
.tp-answer-ui-view [data-primitive='box']:not(button, [data-card]) { box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
.tp-answer-ui-view button[data-primitive='box'] {
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 48px;
  padding: 12px 8px;
  text-align: center;
  line-height: 1.3;
  border: 1px solid var(--tp-answer-ui-line-used);
}
/* Wrap a row before splitting a word or a number between tiles. */
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='box'] { flex: 1 1 84px; min-width: auto; overflow-wrap: break-word; }
/* Size single-label tiles from the text before flex decides where to wrap. */
.tp-answer-ui-view [data-primitive='row'] > button[data-primitive='box']:has(> [data-primitive='text']:only-child) { flex-basis: max-content; }
/* A row of captions should form equal tiles when it wraps. */
.tp-answer-ui-view [data-primitive='row']:not(:has(> :not(.box-label))) {
  display: grid; grid: auto-flow 1fr / repeat(auto-fit, minmax(min(100%, 8.5em), 1fr));
  align-items: stretch; gap: 8px;
}
.tp-answer-ui-view [data-primitive='row'] > .box-label {
  min-width: 0; padding: 12px; overflow-wrap: anywhere;
}
/* Wrap a table onto its own row before making its cells scroll. */
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='box']:has(table) { flex-basis: max-content; }
.tp-answer-ui-view [data-primitive='row']:has(> button[data-primitive='box']) { gap: 8px; align-items: stretch; }
.tp-answer-ui-view button[data-primitive='box'][aria-pressed='true'] { box-shadow: 0 0 0 1px var(--tp-answer-ui-paper-used), 0 0 0 3px var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view button[data-primitive='box'][aria-pressed='true']:not([data-card]) { color: var(--tp-answer-ui-on-signal-used); background-color: var(--tp-answer-ui-signal-used); box-shadow: none; }
.tp-answer-ui-view button[data-primitive='box']:focus-visible { outline-offset: 5px; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='box']:not(button) { border: 1px solid CanvasText; }
}
${[
  ['ink', 'paper'],
  ['paper', 'ink'],
  ['mark', 'on-mark', 'signal'],
  ['muted', 'paper'],
  ...Object.keys(tones).map((name) => [name, `on-${name}`]),
]
  .map(
    ([fill, words, name = fill]) =>
      `.tp-answer-ui-view [data-card='${name}'] { background-color: var(--tp-answer-ui-${fill}-used); color: var(--tp-answer-ui-${words}-used); }`
  )
  .join('\n')}
/* An explicit tint needs to remain visible against the default card. */
.tp-answer-ui-view [data-card='tint'] { background-color: var(--tp-answer-ui-tint, var(--tp-answer-ui-line-used)); color: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view :is([data-card='paper'], [data-card='own']) { border: 1px solid color-mix(in srgb, var(--tp-answer-ui-ink-used) 22%, transparent); }
.tp-answer-ui-view [data-primitive='grid'] > [data-primitive='box']:has(> :where([data-primitive='text']:only-child)) {
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 8px;
  text-align: center;
}
.tp-answer-ui-view .compact-grid:has(> div[data-primitive='box']) { gap: 4px; }
.tp-answer-ui-view .compact-grid > div[data-primitive='box'] {
  min-height: 32px; padding: 2px; border-radius: 4px;
}
.tp-answer-ui-view [data-primitive='grid'] > button[data-primitive='box'] { font-size: max(14px, 0.875em); }
.tp-answer-ui-view [data-primitive='grid'] > [data-primitive='button'] { min-width: 0; width: 100%; padding: 8px 4px; }
`;

/** Keep the card's contrast pair when a child requests a text tone. */
export const cardWordStyles = `
.tp-answer-ui-view [data-card]:not([data-card='tint'], [data-card='paper']) [data-tone], .tp-answer-ui-view button[data-primitive='box'][aria-pressed='true']:not([data-card]) [data-tone] { color: inherit; }
`;
