import { tonePaints } from './tone-styles.js';

// The paints an answer can name. The first five are the theme of the page. The
// other four say what something means, and stand apart from the paper on a
// light page and on a dark one until the theme has a color of its own for them.
const paints = {
  ink: 'var(--tp-answer-ui-ink-used)',
  muted: 'var(--tp-answer-ui-muted-used)',
  signal: 'var(--tp-answer-ui-mark-used)',
  tint: 'var(--tp-answer-ui-muted-used)',
  paper: 'var(--tp-answer-ui-paper-used)',
  ...tonePaints,
};
// The fifth and sixth line. The first four have the colors of a chart.
const more = ['#d1477a', '#6f7f1f'];
const ink = 'var(--tp-answer-ui-ink-used)';
const paper = 'var(--tp-answer-ui-paper-used)';
const muted = 'var(--tp-answer-ui-muted-used)';
const line = 'var(--tp-answer-ui-line-used)';
const accent = 'var(--tp-answer-ui-mark-used)';

/** The part of the default style sheet that plots use. It goes inside `answerUiStyles`. */
export const plotStyles = `.tp-answer-ui-view .xy { display: block; width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
.tp-answer-ui-view .xy-title { display: block; margin-bottom: 10px; font-weight: 600; overflow-wrap: break-word; }
.tp-answer-ui-view .xy-y, .tp-answer-ui-view .xy-x { font-size: max(12px, 0.75em); line-height: 1.3; color: ${muted}; overflow-wrap: break-word; }
.tp-answer-ui-view .xy-y { margin-bottom: 2px; }
/* Under the middle of the axis, not of the whole picture. */
.tp-answer-ui-view .xy-x { margin-top: 2px; padding-left: var(--xy-left, 0px); padding-right: var(--xy-right, 0px); text-align: center; }
.tp-answer-ui-view .xy-pic { position: relative; }
.tp-answer-ui-view .xy-svg { display: block; width: 100%; height: auto; overflow: visible; user-select: none; -webkit-user-select: none; }
.tp-answer-ui-view .xy-svg text { font: 500 12px/1 var(--tp-answer-ui-sans-used, system-ui, sans-serif); font-variant-numeric: tabular-nums; fill: ${ink}; }
.tp-answer-ui-view .xy-svg text.xy-tick { font-size: 11px; font-weight: 500; fill: ${muted}; }
.tp-answer-ui-view .xy-field { overflow: hidden; }
.tp-answer-ui-view .xy-grid line { stroke: ${line}; stroke-width: 1; shape-rendering: crispEdges; }
.tp-answer-ui-view .xy-grid line.xy-up { stroke-opacity: 0.8; }
.tp-answer-ui-view .xy-grid line:is(.xy-foot, .xy-zero) { stroke: ${muted}; stroke-opacity: 0.7; }
/* Every painted thing has one color, in --paint. */
.tp-answer-ui-view .xy [data-series] { --paint: var(--series, ${accent}); }
${more.map((color, i) => `.tp-answer-ui-view .xy [data-series='${i + 4}'] { --series: ${color}; }`).join('\n')}
${Object.entries(paints)
  .map(([name, color]) => `.tp-answer-ui-view .xy [data-paint='${name}'] { --paint: ${color}; }`)
  .join('\n')}
.tp-answer-ui-view .xy [data-paint='own'] { --paint: var(--own); }
.tp-answer-ui-view .xy-lines polyline { fill: none; stroke: var(--paint); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.tp-answer-ui-view .xy-lines circle { fill: var(--paint); }
/* Lines that only a key names also differ in dash, for readers who cannot tell the colors apart. */
.tp-answer-ui-view .xy-lines polyline[data-dash='1'] { stroke-dasharray: 7 4; }
.tp-answer-ui-view .xy-lines polyline[data-dash='2'] { stroke-dasharray: 2 4; }
.tp-answer-ui-view .xy-lines polyline[data-dash='3'] { stroke-dasharray: 10 4 2 4; }
.tp-answer-ui-view .xy-lines polyline[data-dash='4'] { stroke-dasharray: 14 5; }
.tp-answer-ui-view .xy-lines polyline[data-dash='5'] { stroke-dasharray: 5 3 1 3 1 3; }
/* A region is a wash of its color with an edge. One without a color is a shade of the ink, so that regions on top of each other show. */
.tp-answer-ui-view .xy-areas polygon { fill: ${ink}; fill-opacity: 0.07; stroke: ${muted}; stroke-width: 1.25; stroke-linejoin: round; }
.tp-answer-ui-view .xy-areas polygon[data-paint] { fill: var(--paint); fill-opacity: 0.16; stroke: var(--paint); stroke-width: 1.5; }
.tp-answer-ui-view .xy-areas polygon[data-paint='tint'] { fill: ${ink}; fill-opacity: 0.07; stroke: ${muted}; stroke-width: 1.25; }
.tp-answer-ui-view .xy-areas polygon[data-paint='ink'] { fill-opacity: 0.22; }
.tp-answer-ui-view .xy-areas polygon[data-paint='paper'] { fill-opacity: 1; stroke: ${muted}; }
.tp-answer-ui-view .xy-rules line { stroke: var(--paint, ${muted}); stroke-width: 1.5; stroke-dasharray: 5 4; }
.tp-answer-ui-view .xy-dots circle, .tp-answer-ui-view .xy-at circle { fill: var(--paint, ${ink}); stroke: ${paper}; stroke-width: 1.5; }
/* From a point to its name, where that stands away. */
.tp-answer-ui-view .xy-leads line { stroke: color-mix(in srgb, var(--paint, ${muted}) 70%, ${paper}); stroke-width: 1; }
/* Names stay readable over a line or a region. A name has the color of its line, nearer to the ink, as words need. */
.tp-answer-ui-view .xy-svg text.xy-name { stroke: ${paper}; stroke-width: 3px; stroke-linejoin: round; paint-order: stroke; }
.tp-answer-ui-view .xy-svg text.xy-name:is([data-paint], [data-series]) { fill: color-mix(in srgb, var(--paint) 55%, ${ink}); }
.tp-answer-ui-view .xy-svg text.xy-name[data-kind='area'] { fill: ${ink}; }
.tp-answer-ui-view .xy-svg text.xy-name[data-kind='line'] { font-weight: 600; }
/* The name of a point can be over the mark or over a line that moves. Its edge is wide enough to close the gaps between its letters and its words. */
.tp-answer-ui-view .xy-svg text.xy-name[data-kind='dot'] { stroke-width: 5px; }
.tp-answer-ui-view .xy-svg text.xy-name[data-kind='gap'] { font-weight: 600; }
/* The mark. */
.tp-answer-ui-view .xy-pole { stroke: ${ink}; stroke-width: 1.5; }
.tp-answer-ui-view .xy-gap { fill: none; stroke: ${ink}; stroke-width: 1.5; }
.tp-answer-ui-view .xy-flag rect { fill: ${ink}; }
.tp-answer-ui-view .xy-svg .xy-flag text { fill: ${paper}; font-weight: 600; }
.tp-answer-ui-view .xy-thumb { fill: ${accent}; stroke: ${paper}; stroke-width: 2.5; filter: drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.35)); }
.tp-answer-ui-view .xy-ring { fill: none; stroke: ${ink}; stroke-width: 2; opacity: 0; }
.tp-answer-ui-view .xy-svg[data-scrub] { cursor: ew-resize; touch-action: pan-y; }
.tp-answer-ui-view input.xy-slide[type='range'] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; opacity: 0; pointer-events: none; }
.tp-answer-ui-view .xy-pic:has(.xy-slide:focus-visible) .xy-knob .xy-ring { opacity: 1; }
/* The handle. */
.tp-answer-ui-view .xy-handle { outline: none; }
.tp-answer-ui-view .xy-reach { fill: transparent; }
.tp-answer-ui-view .xy-grip { fill: ${muted}; stroke: ${paper}; stroke-width: 2.5; }
.tp-answer-ui-view .xy-handle[data-move] { cursor: grab; touch-action: none; }
.tp-answer-ui-view .xy-handle[data-move]:active { cursor: grabbing; }
.tp-answer-ui-view .xy-handle[data-move] .xy-grip { fill: ${accent}; filter: drop-shadow(0 1.5px 1.5px rgb(0 0 0 / 0.45)); }
.tp-answer-ui-view .xy-handle:focus-visible .xy-ring { opacity: 1; }
/* The key, and the values at the mark. */
.tp-answer-ui-view .xy-key, .tp-answer-ui-view .xy-read { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 10px; font-size: max(13px, 0.8125em); overflow-wrap: anywhere; }
.tp-answer-ui-view .xy :is(.xy-key, .xy-read, .xy-y, .xy-x)[hidden] { display: none; }
.tp-answer-ui-view .xy-key span { display: inline-flex; align-items: baseline; gap: 6px; min-width: 0; }
.tp-answer-ui-view .xy-read { padding: 8px 12px; border-radius: var(--tp-answer-ui-radius-used); box-shadow: inset 0 0 0 1px ${line}; background: ${paper}; }
.tp-answer-ui-view .xy-read .xy-where b { padding: 0 5px; border-radius: 4px; color: ${paper}; background: ${ink}; box-sizing: border-box; }
/* A name and its amount are words on a line. Where both have no room the amount goes on to the next line as one piece, so the name keeps its words. */
.tp-answer-ui-view .xy-read > span { --dash: 14px; position: relative; min-width: 0; line-height: 1.5; }
.tp-answer-ui-view .xy-read > span:not(.xy-where) { padding-left: calc(var(--dash) + 6px); }
.tp-answer-ui-view .xy-read > span:not(.xy-where)::before { position: absolute; left: 0; top: calc(0.75em - 1px); }
.tp-answer-ui-view .xy-key span::before, .tp-answer-ui-view .xy-read > span:not(.xy-where)::before { content: ''; flex: none; align-self: center; width: 14px; height: 0; border-top: 3px solid var(--paint, ${ink}); border-radius: 2px; }
.tp-answer-ui-view .xy :is(.xy-key, .xy-read) > span:is([data-dash='1'], [data-dash='3'], [data-dash='4'])::before { width: 18px; border-top-style: dashed; }
.tp-answer-ui-view .xy :is(.xy-key, .xy-read) > span:is([data-dash='2'], [data-dash='5'])::before { width: 18px; border-top-style: dotted; }
.tp-answer-ui-view .xy :is(.xy-key, .xy-read) > span:is([data-dash='3'], [data-dash='4'], [data-dash='5'])::before { width: 24px; }
.tp-answer-ui-view .xy-key [data-kind='area']::before { width: 10px; height: 10px; box-sizing: border-box; border: 1.5px solid var(--paint, ${muted}); border-radius: 3px; background: color-mix(in srgb, var(--paint, ${ink}) 16%, transparent); }
.tp-answer-ui-view .xy-read > span:is([data-dash='1'], [data-dash='2']) { --dash: 18px; }
.tp-answer-ui-view .xy-read > span:is([data-dash='3'], [data-dash='4'], [data-dash='5']) { --dash: 24px; }
.tp-answer-ui-view .xy-read b { display: inline-block; max-width: 100%; font-weight: 650; }
.tp-answer-ui-view .xy-read > span > span:not(:empty) { margin-right: 6px; color: ${muted}; }
.tp-answer-ui-view .xy-said { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.tp-answer-ui-view .xy { position: relative; }
/* The colors a person picked for all pages. A drawing keeps the ones it is given, so each is named here. */
@media (forced-colors: active) {
  .tp-answer-ui-view .xy [data-paint] { --paint: CanvasText; }
  .tp-answer-ui-view .xy [data-paint='muted'], .tp-answer-ui-view .xy [data-paint='tint'] { --paint: GrayText; }
  .tp-answer-ui-view .xy [data-paint='paper'] { --paint: Canvas; }
  .tp-answer-ui-view .xy [data-paint='signal'] { --paint: Highlight; }
  .tp-answer-ui-view .xy [data-series='4'] { --series: CanvasText; }
  .tp-answer-ui-view .xy [data-series='5'] { --series: GrayText; }
  .tp-answer-ui-view .xy-svg text.xy-name, .tp-answer-ui-view .xy-svg text.xy-tick { fill: CanvasText; }
  .tp-answer-ui-view .xy-leads line { stroke: CanvasText; }
  .tp-answer-ui-view .xy-read .xy-where b { outline: 1px solid CanvasText; }
  .tp-answer-ui-view .xy-y, .tp-answer-ui-view .xy-x, .tp-answer-ui-view .xy-read > span > span { color: CanvasText; }
  .tp-answer-ui-view .xy-thumb, .tp-answer-ui-view .xy-handle[data-move] .xy-grip { fill: Highlight; stroke: Canvas; filter: none; }
}
@media (prefers-reduced-motion: no-preference) {
  .tp-answer-ui-view .xy-ring { transition: opacity 0.12s ease-out; }
}
`;
