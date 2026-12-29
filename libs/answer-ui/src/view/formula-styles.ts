const formula = `.tp-answer-ui-view [data-primitive='formula']`;
/** Small words on the tint, where the muted color alone is too pale to read. */
const quiet = 'color-mix(in srgb, var(--tp-answer-ui-muted-used) 65%, var(--tp-answer-ui-ink-used))';

/**
 * The part of the default style sheet for formulas. It is placed inside
 * `answerUiStyles`. The browser typesets the MathML.
 */
export const formulaStyles = `${formula} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; padding: 12px 16px; box-sizing: border-box; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-tint-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
${formula} .formula-label { font-size: max(13px, 0.8125em); font-weight: 600; color: ${quiet}; }
${formula} [hidden] { display: none; }
/* A long line goes on below, before a sign, and the renderer sets a piece that is wider than the page smaller or breaks it inside its brackets. What is still too wide scrolls in here, up to the edges of the card. */
${formula} .formula-box { overflow: auto hidden; margin: -4px -16px; padding: 4px 16px; }
${formula} .formula-box[data-more]:not(:focus-visible) { --end: left; mask-image: linear-gradient(to var(--end), #0000, #000 32px); }
${formula} .formula-box[data-more]:dir(rtl) { --end: right; }
/* Formulas read from left to right on every page. The lines of a derivation share two columns, so that they line up on their first sign. */
${formula} .formula-lines { display: grid; grid-template-columns: auto minmax(0, 1fr); row-gap: 2px; direction: ltr; }
${formula} .formula-line { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: baseline; padding: 8px; margin-inline: -8px; border-radius: 6px; }
${formula} .formula-left { display: flex; justify-content: flex-end; align-items: baseline; }
${formula} .formula-right { display: flex; flex-wrap: wrap; align-items: baseline; row-gap: 4px; min-width: 0; }
/* A line without a sign to line up on has the width of both columns. What goes on below starts further in. */
${formula} [data-whole] > .formula-right { grid-column: 1 / -1; padding-inline-start: 1.5em; }
${formula} [data-whole] > .formula-right > math:first-child { margin-inline-start: -1.5em; }
/* One formula is one run of pieces. What goes on below starts further in. */
${formula} [data-flow] > .formula-line { display: flex; flex-wrap: wrap; row-gap: 4px; padding-inline-start: calc(8px + 1.5em); }
${formula} [data-flow] > .formula-line > span { display: contents; }
${formula} [data-flow] > .formula-line > span:first-child > math:first-child { margin-inline-start: -1.5em; }
/* Roots and brackets only grow in a font made for mathematics. A browser does not always pick one itself. */
${formula} math { flex: none; font-family: 'STIX Two Math', 'Cambria Math', 'Latin Modern Math', 'Noto Sans Math', 'STIX Math', 'Libertinus Math', math; font-size: calc(1.18em * var(--formula-scale, 1)); color: var(--tp-answer-ui-ink-used); }
/* Keep the current step visible without changing the equation columns. */
${formula} .formula-line[data-mark] { background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tp-answer-ui-mark-used) 60%, var(--tp-answer-ui-line-used)); }
@media (forced-colors: active) {
  ${formula} { border: 1px solid CanvasText; }
  ${formula} .formula-line[data-mark] { outline: 1px solid CanvasText; outline-offset: -1px; box-shadow: none; }
  ${formula} .formula-label, ${formula} math { color: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${formula} .formula-line { transition: background-color 0.16s ease-out, box-shadow 0.16s ease-out; }
}
`;
