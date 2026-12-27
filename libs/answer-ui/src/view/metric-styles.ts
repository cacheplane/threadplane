const view = '.tp-answer-ui-view';
const row = `[data-primitive='row']`;
// A grid of one column is as wide as the answer.
const grid = `[data-primitive='grid']:not([style*='repeat(1,'])`;
/** A metric that shares its line with something else, by itself or inside of a card, or whose value has no room beside its name. */
const beside = `.metric:is([data-under], ${row} > :not(:only-child), ${row} > :not(:only-child) *, ${grid} > *, ${grid} > * *)`;
/** A row or a grid of nothing but metrics. */
const alike = `:has(> .metric + .metric):not(:has(> :not(.metric)))`;

/** The part of the default style sheet for the tone, the detail and the place of a metric. It is placed inside `answerUiStyles`. */
export const metricStyles = `/* The sign of a tone, before the words in its color. It has their color and is as high as a letter. */
.tp-answer-ui-view svg.sign { display: inline-block; flex: none; width: 1em; height: 1em; margin-inline-end: 0.3em; vertical-align: -0.14em; fill: currentColor; fill-rule: evenodd; }
.tp-answer-ui-view .metric b > svg.sign { width: 0.6em; height: 0.6em; margin-inline-end: 0.22em; vertical-align: 0.08em; }
/* One quiet line under the value, at the same end as the value. */
.tp-answer-ui-view .metric > small { flex: 1 0 100%; margin-top: -8px; font-size: max(12px, 0.8125em); font-weight: 450; line-height: 1.35; text-align: end; overflow-wrap: break-word; }
/* Small words: a little darker than other quiet ones, so that they read on a card as well. On a colored card they have its color. */
.tp-answer-ui-view .metric > small[data-tone] { color: color-mix(in srgb, var(--tp-answer-ui-muted-used) 75%, var(--tp-answer-ui-ink-used)); }
.tp-answer-ui-view .metric:has(> small) > b { margin-inline-start: auto; }
/* A value of several words is no headline. It is smaller, also where a later rule sets the size of a supporting metric. */
.tp-answer-ui-view .metric b[data-long], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long] { font-size: 1.3em; letter-spacing: -0.015em; }
.tp-answer-ui-view .metric b[data-long] { margin-inline-start: auto; text-align: end; text-wrap: balance; }
.tp-answer-ui-view .metric b[data-long='more'], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long='more'] { font-size: 1.05em; font-weight: 600; letter-spacing: 0; line-height: 1.3; }
/* A value that is set smaller keeps the line of a headline, so that nothing below it moves, and stands in the middle of it as its name does. */
.tp-answer-ui-view .metric > b[style*='--was']::before { content: '\\2060'; font-size: calc(var(--was) * 1em); letter-spacing: 0; vertical-align: middle; }
.tp-answer-ui-view .metric > [data-measured] { width: max-content; max-width: none; white-space: nowrap; }
/* Beside something else there is no room for a name and its value on one line: the value is under its name, and both start at one edge. */
${view} ${beside} { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; justify-content: stretch; align-items: baseline; justify-items: start; gap: 2px; min-width: 0; }
${view} ${beside} > b { margin-inline-start: 0; text-align: start; }
${view} ${beside} > b:not([data-long]) { font-size: 1.5em; }
${view} ${beside} > b[style*='--was']::before { vertical-align: baseline; }
${view} ${beside} > small { margin-top: 0; text-align: start; }
/* The words of a tile are centered. A tile that holds a metric is read across to the next one, so it starts at its corner as a card does. */
${view} :is(${row}, ${grid}) > button[data-primitive='box']:has(> .metric) { align-items: stretch; justify-content: flex-start; padding-inline: 14px; text-align: start; }
/* Metrics alone in a row have columns of one width, as many as leave room for a figure. */
${view} ${row}${alike} { display: grid; grid-template-columns: repeat(auto-fit, minmax(6em, 1fr)); align-items: start; }
/* Four are two and two on a phone, not three and one. */
${view} ${row}${alike}:has(> :nth-child(4):last-child) { grid-template-columns: repeat(auto-fit, minmax(max(6em, min(34%, 9em)), 1fr)); }
${view} ${row} > .metric { flex: 1 1 6em; }
${view} ${row}:has(> .metric ~ .metric) { align-items: start; }
/* Cards beside each other are of one height, so that what they say starts at one. */
${view} ${row}:has(> [data-primitive='box'] > .metric) { align-items: stretch; }
${view} [data-primitive='grid']:has(> .metric) { column-gap: 12px; }
/* Names line up with names and values with values, also where one of them takes two lines. */
@supports (grid-template-rows: subgrid) {
  ${view} :is(${row}, ${grid})${alike} { row-gap: 4px; }
  ${view} :is(${row}, ${grid})${alike} > .metric { grid-row: span 3; grid-template-rows: subgrid; row-gap: 4px; }
}
`;
