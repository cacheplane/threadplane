export const tableStyles = `
.tp-answer-ui-view table { width: 100%; margin: 0; border: 0; border-collapse: collapse; font-size: inherit; }
.tp-answer-ui-view details table { width: auto; }
.tp-answer-ui-view :is(thead, tbody, tr, th, td) { background: none; }
.tp-answer-ui-view :is(th, td) {
  padding: 8px 4px;
  border: 0;
  border-bottom: 1px solid var(--tp-answer-ui-line-used);
  vertical-align: middle;
  overflow-wrap: break-word;
}
.tp-answer-ui-view tbody tr:last-child > :is(th, td) { border-bottom: 0; }
.tp-answer-ui-view :is(th, td)[data-long] { min-width: 12em; overflow-wrap: anywhere; }
.tp-answer-ui-view .table-title { display: block; margin-bottom: 8px; font-weight: 600; overflow-wrap: anywhere; }
.tp-answer-ui-view .table-title[hidden] { display: none; }
.tp-answer-ui-view .sheet { overflow: auto; }
.tp-answer-ui-view [data-primitive='table'] { min-width: 0; }
.tp-answer-ui-view details .sheet { contain: inline-size; }
.tp-answer-ui-view .sheet[data-more]:not(:focus-within) { --end: left; mask-image: linear-gradient(to var(--end), #0000, #000 32px); }
.tp-answer-ui-view .sheet[data-more]:dir(rtl) { --end: right; }
.tp-answer-ui-view th { font-weight: 450; text-align: start; }
.tp-answer-ui-view td { text-align: end; font-weight: 600; }
.tp-answer-ui-view [data-primitive='table'] table { border-collapse: separate; border-spacing: 0; font-size: max(13px, 0.875em); }
.tp-answer-ui-view thead th { font-size: max(12px, 0.857em); color: var(--tp-answer-ui-muted-used); vertical-align: bottom; }
.tp-answer-ui-view [data-primitive='table'] :is(th, td) { padding: 8px; }
/* The card already provides a gutter around its table. */
.tp-answer-ui-view [data-primitive='box'] [data-primitive='table'] :is(th, td) { padding-inline: var(--ds-space-1, 4px); }
.tp-answer-ui-view [data-primitive='table'] :is(th, td):not([data-number]) { text-align: start; }
.tp-answer-ui-view [data-primitive='table'] tbody :is(th, td):not([data-number]) { font-weight: 450; }
.tp-answer-ui-view [data-primitive='table'] thead th {
  background: var(--tp-answer-ui-tint-used); color: color-mix(in srgb, var(--tp-answer-ui-muted-used) 75%, var(--tp-answer-ui-ink-used)); font-weight: 600;
}
.tp-answer-ui-view [data-primitive='table'] thead th:first-child { border-start-start-radius: var(--tp-answer-ui-radius-used); }
.tp-answer-ui-view [data-primitive='table'] thead th:last-child { border-start-end-radius: var(--tp-answer-ui-radius-used); }
.tp-answer-ui-view [data-number] { text-align: end; }
.tp-answer-ui-view [data-primitive='table'] :is(thead, tbody) :is(th, td)[data-strong] { font-weight: 700; }
.tp-answer-ui-view [data-primitive='table'] thead [data-strong] { color: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view [data-primitive='table'] tr:has([data-strong]) > [data-number]:not([data-strong]) { font-weight: 450; }
`;

const off = `:is(:disabled, [aria-disabled='true'])`;
const row = `.tp-answer-ui-view [data-primitive='table'] tbody button`;
// Place row controls after the shared button rules.
export const tableMarkStyles = `
.tp-answer-ui-view tr[aria-current='true'] > * { background-color: color-mix(in srgb, var(--tp-answer-ui-mark-used) 16%, transparent); }
.tp-answer-ui-view tr[aria-current='true'] { outline: 1px solid color-mix(in srgb, var(--tp-answer-ui-mark-used) 65%, var(--tp-answer-ui-ink-used)); outline-offset: -1px; }
.tp-answer-ui-view [data-primitive='table'] tbody :is(th, td)[data-tone] { font-weight: 600; }
${row} { display: inline; width: auto; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 4px; font: inherit; text-align: inherit; color: inherit; background: none; box-shadow: none; cursor: pointer; }
${row}[aria-pressed]${off} { color: inherit; background: none; box-shadow: none; cursor: default; }
${row}[aria-pressed]:active:not(:disabled) { transform: none; }
.tp-answer-ui-view table[data-press] tbody tr { cursor: pointer; }
@media (hover: hover) {
  .tp-answer-ui-view table[data-press] tbody tr:hover > * { background-color: var(--tp-answer-ui-tint-used); }
  .tp-answer-ui-view table[data-press] tbody tr[aria-current='true']:hover > * { background-color: color-mix(in srgb, var(--tp-answer-ui-mark-used) 26%, transparent); }
}
@supports selector(:has(a)) {
  .tp-answer-ui-view [data-primitive='table'] tbody tr:has(button:focus-visible) { outline: 2px solid var(--tp-answer-ui-ink-used); outline-offset: -2px; }
  ${row}:focus-visible { outline: none; }
}
@media (pointer: coarse) {
  .tp-answer-ui-view table[data-press] tbody :is(th, td) { padding-block: 12px; }
}
@media (forced-colors: active) {
  .tp-answer-ui-view tr[aria-current='true'] { outline: 2px solid Highlight; outline-offset: -2px; }
}
`;
