/** The part of the default style sheet for tables. It is placed inside `answerUiStyles`. */
export const tableStyles = `/* A host often has a style for every table in its text: a grid, shaded headings, a margin. This look replaces it. */
.tp-answer-ui-view table { width: 100%; margin: 0; border: 0; border-collapse: collapse; font-size: inherit; }
.tp-answer-ui-view details table { width: auto; }
.tp-answer-ui-view :is(thead, tbody, tr, th, td) { background: none; }
/* Whole words set the width of a column. What is then too wide scrolls in a box of its own. */
.tp-answer-ui-view th, .tp-answer-ui-view td {
  padding: 10px 2px; border: 0; border-bottom: 1px solid var(--tp-answer-ui-line-used); vertical-align: middle; overflow-wrap: break-word;
}
.tp-answer-ui-view [data-long] { min-width: 12em; overflow-wrap: anywhere; }
.tp-answer-ui-view .sheet { overflow: auto hidden; }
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
`;
