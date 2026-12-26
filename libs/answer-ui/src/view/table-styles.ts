/** The part of the default style sheet for tables. It is placed inside `answerUiStyles`. */
export const tableStyles = `/* A host often has a style for every table in its text: a grid, shaded headings, a margin. This look replaces it. */
.tp-answer-ui-view table { width: 100%; margin: 0; border: 0; border-collapse: collapse; font-size: inherit; }
.tp-answer-ui-view details table { width: auto; }
.tp-answer-ui-view :is(thead, tbody, tr, th, td) { background: none; }
/* Whole words set the width of a column. What is then too wide scrolls in a box of its own. */
.tp-answer-ui-view th, .tp-answer-ui-view td {
  padding: 10px 2px; border: 0; border-bottom: 1px solid var(--tp-answer-ui-line-used); vertical-align: middle; overflow-wrap: break-word;
}
.tp-answer-ui-view :is(th, td)[data-long] { min-width: 12em; overflow-wrap: anywhere; }
.tp-answer-ui-view .table-title { display: block; margin-bottom: 4px; font-weight: 600; overflow-wrap: break-word; }
.tp-answer-ui-view .table-title[hidden] { display: none; }
.tp-answer-ui-view .sheet { overflow: auto hidden; }
.tp-answer-ui-view [data-primitive='table'] { min-width: 0; }
.tp-answer-ui-view details .sheet { contain: inline-size; }
/* More to see at the end. */
.tp-answer-ui-view .sheet[data-more]:not(:focus-visible) { --end: left; mask-image: linear-gradient(to var(--end), #0000, #000 32px); }
.tp-answer-ui-view .sheet[data-more]:dir(rtl) { --end: right; }
.tp-answer-ui-view th { font-weight: 450; text-align: left; }
.tp-answer-ui-view td { text-align: right; font-weight: 600; }
.tp-answer-ui-view [data-primitive='table'] table { font-size: max(13px, 0.875em); }
.tp-answer-ui-view thead th { font-size: max(12px, 0.857em); color: var(--tp-answer-ui-muted-used); vertical-align: bottom; }
.tp-answer-ui-view [data-primitive='table'] :is(th, td) { padding: 8px 10px 8px 2px; }
.tp-answer-ui-view [data-primitive='table'] :is(th, td):not([data-number]) { text-align: left; font-weight: 450; }
.tp-answer-ui-view [data-number] { text-align: right; }
/* A column that stands out is heavy and has the color of the text in its heading. The numbers beside it step back, or it would look like one of them. */
.tp-answer-ui-view [data-primitive='table'] :is(th, td)[data-strong] { font-weight: 700; }
.tp-answer-ui-view [data-primitive='table'] thead [data-strong] { color: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view [data-primitive='table'] tr:has([data-strong]) > [data-number]:not([data-strong]) { font-weight: 450; }
`;

const off = `:is(:disabled, [aria-disabled='true'])`;
const row = `.tp-answer-ui-view [data-primitive='table'] tbody button`;
/**
 * Rows that are pointed out, rows to press and cells with a tone. It is placed
 * after the rules for buttons, which a row to press undoes.
 */
export const tableMarkStyles = `/* A row that is pointed out has a breath of the accent behind it and an edge in it where the row begins, so the color is not all that says it. Every row leaves room for that edge. */
.tp-answer-ui-view table[data-marks] :is(th, td):first-child { padding-inline-start: 12px; }
.tp-answer-ui-view tr[aria-current='true'] > * { background-color: color-mix(in srgb, var(--tp-answer-ui-mark-used) 16%, transparent); }
.tp-answer-ui-view tr[aria-current='true'] > :first-child { box-shadow: inset 4px 0 0 var(--tp-answer-ui-mark-used); }
.tp-answer-ui-view tr[aria-current='true'] > :first-child:dir(rtl) { box-shadow: inset -4px 0 0 var(--tp-answer-ui-mark-used); }
/* A cell that says what it means: the sign of its tone, and words as heavy as a number. */
.tp-answer-ui-view [data-primitive='table'] tbody :is(th, td)[data-tone] { font-weight: 600; }
/* A row to press. The button is the words of its first cell, and looks like them. */
${row} { display: inline; width: auto; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 4px; font: inherit; text-align: inherit; color: inherit; background: none; box-shadow: none; cursor: pointer; }
${row}[aria-pressed]${off} { color: inherit; background: none; box-shadow: none; cursor: default; }
${row}[aria-pressed]:active:not(:disabled) { transform: none; }
.tp-answer-ui-view table[data-press] tbody tr { cursor: pointer; }
.tp-answer-ui-view table[data-press] tbody tr:hover > * { background-color: color-mix(in srgb, var(--tp-answer-ui-ink-used) 7%, transparent); }
.tp-answer-ui-view table[data-press] tbody tr[aria-current='true']:hover > * { background-color: color-mix(in srgb, var(--tp-answer-ui-mark-used) 26%, transparent); }
/* The ring of the focus goes around all of the row. */
@supports selector(:has(a)) {
  .tp-answer-ui-view [data-primitive='table'] tbody tr:has(button:focus-visible) { outline: 2px solid var(--tp-answer-ui-ink-used); outline-offset: -2px; }
  ${row}:focus-visible { outline: none; }
}
@media (pointer: coarse) {
  .tp-answer-ui-view table[data-press] tbody :is(th, td) { padding-block: 12px; }
}
@media (forced-colors: active) {
  .tp-answer-ui-view tr[aria-current='true'] > * { border-block: 2px solid Highlight; }
}
`;
