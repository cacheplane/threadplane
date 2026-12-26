const mono = `ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`;
// The colors a part can take. The four with a meaning have a color to fall
// back on until the theme names its own.
const paints = [
  ['ink', 'var(--tp-answer-ui-ink-used)'],
  ['muted', 'var(--tp-answer-ui-muted-used)'],
  ['signal', 'var(--tp-answer-ui-mark-used)'],
  ['tint', 'var(--tp-answer-ui-tint-used)'],
  ['paper', 'var(--tp-answer-ui-paper-used)'],
  ['good', 'var(--tp-answer-ui-good-used, #1a7f4b)'],
  ['warn', 'var(--tp-answer-ui-warn-used, #b45309)'],
  ['bad', 'var(--tp-answer-ui-bad-used, #c0392b)'],
  ['info', 'var(--tp-answer-ui-info-used, #1d5fc4)'],
];

/** The part of the default style sheet for a string taken apart. It is placed inside `answerUiStyles`. */
export const tokensStyles = `.tp-answer-ui-view .tokens { display: flex; flex-direction: column; gap: 10px; width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; box-sizing: border-box; text-align: start; }
.tp-answer-ui-view .tokens [hidden] { display: none; }
.tp-answer-ui-view .tokens-name { font-weight: 600; }
/* The string runs on as a line of text does. A part with a meaning breaks inside only where it is wider than the page. */
.tp-answer-ui-view .tokens-row { margin: -3px -2px; }
.tp-answer-ui-view .token {
  --chip: var(--tp-answer-ui-tint-used); box-sizing: border-box; display: inline-block; vertical-align: baseline; min-width: 0; max-width: 100%; margin: 3px 2px; padding: 5px 8px;
  border: 1px solid transparent; border-radius: 7px; font: 500 max(14px, 0.9375em)/1.35 ${mono}; text-align: start; white-space: pre-wrap; overflow-wrap: anywhere;
  color: var(--tp-answer-ui-ink-used); background: var(--chip);
}
${paints.map(([name, color]) => `.tp-answer-ui-view .token[data-paint='${name}'] { --paint: ${color}; }`).join('\n')}
/* A light wash and a line below, so that the color is not all there is to see. */
.tp-answer-ui-view .token[data-paint] { --chip: color-mix(in srgb, var(--paint) 16%, var(--tp-answer-ui-paper-used)); box-shadow: inset 0 -2px 0 var(--paint); }
/* A separator or a literal is the string itself, with no box around it. However long, it wraps where a line ends, closer set than the lines that hold a box. */
.tp-answer-ui-view .token[data-plain]:not([data-paint]) { margin: 0; padding: 0 2px; background: none; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .token[data-plain]:not([data-paint], [hidden]) { display: inline; line-height: 1.8; }
.tp-answer-ui-view .token[data-mark] { border-color: var(--tp-answer-ui-ink-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-ink-used); font-weight: 700; }
.tp-answer-ui-view .tokens-row button.token {
  min-width: 0; min-height: 34px; cursor: pointer; border-color: color-mix(in srgb, var(--tp-answer-ui-ink-used) 24%, transparent);
  color: var(--tp-answer-ui-ink-used); background: var(--chip); box-shadow: none;
}
.tp-answer-ui-view .tokens-row button.token[data-paint] { box-shadow: inset 0 -2px 0 var(--paint); }
.tp-answer-ui-view .tokens-row button.token[aria-pressed='true'] { border-color: var(--tp-answer-ui-ink-used); color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used); }
/* Switched off, the marked one still says which it is. */
.tp-answer-ui-view .tokens-row button.token:is(:disabled, [aria-disabled='true']) { cursor: default; color: var(--tp-answer-ui-muted-used); background: var(--tp-answer-ui-paper-used); box-shadow: none; }
.tp-answer-ui-view .tokens-row button.token[aria-pressed='true']:is(:disabled, [aria-disabled='true']) { color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-muted-used); border-color: var(--tp-answer-ui-muted-used); }
@media (pointer: coarse) { .tp-answer-ui-view .tokens-row button.token { min-height: 40px; } }
/* The meaning of the marked part. Every other one is laid under it unseen, so the box keeps one height. */
.tp-answer-ui-view .tokens-meaning { display: grid; padding: 10px 12px; border-radius: 10px; border-inline-start: 3px solid var(--tp-answer-ui-ink-used); background: var(--tp-answer-ui-tint-used); }
.tp-answer-ui-view .tokens-meaning > * { grid-area: 1 / 1; min-width: 0; display: grid; gap: 2px; align-content: start; }
.tp-answer-ui-view .tokens-room { visibility: hidden; }
.tp-answer-ui-view .tokens-meaning b { font: 700 max(14px, 0.9375em)/1.35 ${mono}; white-space: pre-wrap; overflow-wrap: anywhere; unicode-bidi: plaintext; }
.tp-answer-ui-view .tokens-meaning b:empty::before { content: '\\00a0'; }
/* Every part and its meaning. The parts share a column no wider than they need. */
.tp-answer-ui-view .tokens-list { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); margin: 0; padding: 0; }
.tp-answer-ui-view .tokens-list > div { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; gap: 12px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--tp-answer-ui-line-used); }
.tp-answer-ui-view .tokens-list dt { min-width: 0; margin: 0; font-weight: inherit; }
.tp-answer-ui-view .tokens-list .token { margin: 0; }
/* A part too long for a narrow column has the line, and its meaning the next. */
.tp-answer-ui-view .tokens-list > [data-long] { row-gap: 4px; }
.tp-answer-ui-view .tokens-list > [data-long] > * { grid-column: 1 / -1; }
.tp-answer-ui-view .tokens-list dd { min-width: 0; margin: 0; }
.tp-answer-ui-view .tokens-list > [data-mark] dd { font-weight: 650; }
.tp-answer-ui-view .tokens-list > [data-mark] .token { border-color: var(--tp-answer-ui-ink-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-ink-used); font-weight: 700; }
@media (forced-colors: active) {
  .tp-answer-ui-view .token[data-mark], .tp-answer-ui-view .tokens-list > [data-mark] .token { outline: 2px solid Highlight; }
  .tp-answer-ui-view .token[data-plain] { border-color: Canvas; color: CanvasText; }
  .tp-answer-ui-view .tokens-row button.token { border-color: ButtonText; }
}
`;
