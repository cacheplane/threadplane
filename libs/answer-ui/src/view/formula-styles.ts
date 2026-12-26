const formula = `.tp-answer-ui-view [data-primitive='formula']`;
/** Small words on the tint, where the muted color alone is too pale to read. */
const quiet = 'color-mix(in srgb, var(--tp-answer-ui-muted-used) 65%, var(--tp-answer-ui-ink-used))';

/**
 * The part of the default style sheet for formulas. It is placed inside
 * `answerUiStyles`. The browser typesets the MathML.
 */
export const formulaStyles = `${formula} { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 16px; box-sizing: border-box; border-radius: 12px; background: var(--tp-answer-ui-tint-used); }
${formula} .formula-label { font-size: max(12px, 0.8125em); font-weight: 600; color: ${quiet}; }
${formula} [hidden] { display: none; }
/* A long line goes on below, before a sign, and the renderer sets a piece that is wider than the page smaller or breaks it inside its brackets. What is still too wide scrolls in here, up to the edges of the card. */
${formula} .formula-box { overflow: auto hidden; margin: -4px -16px; padding: 4px 16px; }
${formula} .formula-box[data-more]:not(:focus-visible) { --end: left; mask-image: linear-gradient(to var(--end), #0000, #000 32px); }
${formula} .formula-box[data-more]:dir(rtl) { --end: right; }
/* Formulas read from left to right on every page. The lines of a derivation share two columns, so that they line up on their first sign. */
${formula} .formula-lines { display: grid; grid-template-columns: auto minmax(0, 1fr); row-gap: 2px; direction: ltr; }
${formula} .formula-line { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: baseline; padding: 6px 10px; margin-inline: -10px; border-radius: 8px; border-inline-start: 3px solid transparent; }
${formula} .formula-left { display: flex; justify-content: flex-end; align-items: baseline; }
${formula} .formula-right { display: flex; flex-wrap: wrap; align-items: baseline; row-gap: 6px; min-width: 0; }
/* A line without a sign to line up on has the width of both columns. What goes on below starts further in. */
${formula} [data-whole] > .formula-right { grid-column: 1 / -1; padding-inline-start: 1.5em; }
${formula} [data-whole] > .formula-right > math:first-child { margin-inline-start: -1.5em; }
/* One formula is one run of pieces. What goes on below starts further in. */
${formula} [data-flow] > .formula-line { display: flex; flex-wrap: wrap; row-gap: 6px; padding-inline-start: calc(10px + 1.5em); }
${formula} [data-flow] > .formula-line > span { display: contents; }
${formula} [data-flow] > .formula-line > span:first-child > math:first-child { margin-inline-start: -1.5em; }
/* Roots and brackets only grow in a font made for mathematics. A browser does not always pick one itself. */
${formula} math { flex: none; font-family: 'STIX Two Math', 'Cambria Math', 'Latin Modern Math', 'Noto Sans Math', 'STIX Math', 'Libertinus Math', math; font-size: calc(1.18em * var(--formula-scale, 1)); color: var(--tp-answer-ui-ink-used); }
/* The line in hand: a band and a bar before it. */
${formula} .formula-line[data-mark] { background: var(--tp-answer-ui-paper-used); border-inline-start-color: var(--tp-answer-ui-ink-used); }
@media (forced-colors: active) {
  ${formula} { border: 1px solid CanvasText; }
  ${formula} .formula-line[data-mark] { outline: 1px solid CanvasText; outline-offset: -1px; border-inline-start-color: CanvasText; }
  ${formula} .formula-label, ${formula} math { color: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${formula} .formula-line { transition: background-color 0.16s ease-out, border-color 0.16s ease-out; }
}
`;
