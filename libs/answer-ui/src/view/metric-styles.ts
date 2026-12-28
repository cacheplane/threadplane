const view = '.tp-answer-ui-view';
const row = `[data-primitive='row']`;
// A grid of one column is as wide as the answer.
const grid = `[data-primitive='grid']:not([style*='repeat(1,'])`;
const beside = `.metric:is([data-under], ${row} > :not(:only-child), ${row} > :not(:only-child) *, ${grid} > *, ${grid} > * *)`;
const alike = `:has(> .metric + .metric):not(:has(> :not(.metric)))`;

export const metricStyles = `
.tp-answer-ui-view svg.sign { display: inline-block; flex: none; width: 1em; height: 1em; margin-inline-end: 0.3em; vertical-align: -0.14em; fill: currentColor; fill-rule: evenodd; }
.tp-answer-ui-view .metric b > svg.sign { width: 0.6em; height: 0.6em; margin-inline-end: 0.22em; vertical-align: 0.08em; }
.tp-answer-ui-view .metric > small {
  flex: 1 0 100%;
  font-size: max(12px, 0.8125em);
  font-weight: 400;
  line-height: 1.4;
  text-align: end;
  overflow-wrap: break-word;
}
.tp-answer-ui-view .metric > small[data-tone] { color: color-mix(in srgb, var(--tp-answer-ui-muted-used) 75%, var(--tp-answer-ui-ink-used)); }
.tp-answer-ui-view .metric:has(> small) > b { margin-inline-start: auto; }
.tp-answer-ui-view .metric b[data-long], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long] { font-size: 1.3em; letter-spacing: -0.015em; }
.tp-answer-ui-view .metric b[data-long] { margin-inline-start: auto; text-align: end; text-wrap: balance; }
.tp-answer-ui-view .metric b[data-long='more'], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long='more'] { font-size: 1.05em; font-weight: 600; letter-spacing: 0; line-height: 1.3; }
/* Preserve the baseline while a measured value shrinks to fit. */
.tp-answer-ui-view .metric > b[style*='--was']::before { content: '\\2060'; font-size: calc(var(--was) * 1em); letter-spacing: 0; vertical-align: middle; }
.tp-answer-ui-view .metric > [data-measured] { width: max-content; max-width: none; white-space: nowrap; }
${view} ${beside} { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; justify-content: stretch; align-items: baseline; justify-items: start; gap: 4px; min-width: 0; }
${view} ${beside} > b { margin-inline-start: 0; text-align: start; }
${view} ${beside} > b:not([data-long]) { font-size: 1.35em; letter-spacing: -0.02em; }
${view} ${beside} > b[style*='--was']::before { vertical-align: baseline; }
${view} ${beside} > small { text-align: start; }
${view} :is(${row}, ${grid}) > button[data-primitive='box']:has(> .metric) { align-items: stretch; justify-content: flex-start; padding-inline: 16px; text-align: start; }
${view} ${row}${alike} { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 6em), 1fr)); align-items: start; }
/* Keep four metrics in balanced pairs on narrow screens. */
${view} ${row}${alike}:has(> :nth-child(4):last-child) { grid-template-columns: repeat(auto-fit, minmax(min(100%, clamp(6em, 34%, 9em)), 1fr)); }
${view} ${row} > .metric { flex: 1 1 6em; }
${view} ${row}:has(> .metric ~ .metric) { align-items: start; }
${view} ${row}:has(> [data-primitive='box'] > .metric) { align-items: stretch; }
${view} [data-primitive='grid']:has(> .metric) { column-gap: 12px; }
@supports (grid-template-rows: subgrid) {
  ${view} :is(${row}, ${grid})${alike} { row-gap: 4px; }
  ${view} :is(${row}, ${grid})${alike} > .metric { grid-row: span 3; grid-template-rows: subgrid; row-gap: 4px; }
}
`;
