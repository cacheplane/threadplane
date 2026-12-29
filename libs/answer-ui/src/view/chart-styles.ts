import { above, swap } from './token-styles.js';

// Avoid series colors that resemble the accent under common color vision deficiencies.
// The lines and legend also share dash patterns.
const near = (from: number, to: number) => `min(h - ${from}, ${to} - h)`;
const amber = [0.6728, 0.151, 65];
const blueish = above(near(232, 345));
const others = [
  ['#2f6fdb', [0.5608, 0.1782, 260.3], [[blueish, amber]]],
  [
    '#1a9a86',
    [0.6169, 0.1077, 178.7],
    [
      [above(`max(${near(152, 232)}, h - 345, 22 - h)`), amber],
      [above(near(110, 152)), [0.5977, 0.2111, 353.1]],
    ],
  ],
  ['#9457cf', [0.581, 0.1815, 304.8], [[blueish, [0.5832, 0.2055, 14]]]],
] as const;
export const chartStyles = `.tp-answer-ui-view .bars { display: grid; grid-template-columns: minmax(0, 1fr) minmax(calc(var(--held, 0ch) * 0.87), auto); gap: 10px; container-type: inline-size; }
.tp-answer-ui-view .bar-row { display: grid; grid-column: 1 / -1; grid-template-columns: 26% minmax(0, 1fr) max(23%, var(--amount, 0ch)); align-items: center; gap: 10px; font-size: max(13px, 0.8125em); }
/* Share tracks so wrapped labels cannot distort the scale. */
@container (max-width: 380px) {
  .tp-answer-ui-view .bar-row { grid-template-columns: subgrid; gap: 4px 12px; }
  .tp-answer-ui-view .bar-row > span { grid-column: 1 / -1; }
}
.tp-answer-ui-view .bar-row > span { min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
.tp-answer-ui-view .bar-row b { text-align: right; font-weight: 600; white-space: nowrap; }
.tp-answer-ui-view .track { height: 12px; position: relative; border-radius: 3px; background: var(--tp-answer-ui-tint-used); }
.tp-answer-ui-view .track::before { content: ''; position: absolute; left: var(--zero); top: -2px; bottom: -2px; width: 1px; background: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .track span { position: absolute; top: 0; height: 100%; border-radius: 3px; background: var(--tp-answer-ui-mark-used); }
.tp-answer-ui-view .track span.negative { background: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view .plot { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 12px; padding-right: 6px; }
.tp-answer-ui-view .ticks { display: flex; flex-direction: column; justify-content: space-between; text-align: right; }
.tp-answer-ui-view .field { position: relative; height: 134px; margin: 7px 0; border-block: 1px solid var(--tp-answer-ui-line-used); }
.tp-answer-ui-view .field svg { width: 100%; height: 100%; overflow: visible; }
.tp-answer-ui-view .field polyline, .tp-answer-ui-view .field line { fill: none; stroke: var(--tp-answer-ui-mark-used); stroke-width: 2.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.tp-answer-ui-view .field line { stroke: var(--tp-answer-ui-muted-used); stroke-width: 1; }
.tp-answer-ui-view .field polygon { fill: var(--tp-answer-ui-mark-used); fill-opacity: 0.09; }
.tp-answer-ui-view .dot { position: absolute; transform: translate(-50%, -50%); width: 9px; height: 9px; border-radius: 50%; background: var(--tp-answer-ui-mark-used); border: 1.5px solid var(--tp-answer-ui-paper-used); }
${['var(--tp-answer-ui-mark-used)', ...others.map(([color]) => color)]
  .map(
    (color, s) => `.tp-answer-ui-view [data-series='${s}'] { --series: ${color}; }`
  )
  .join('\n')}
@supports (color: oklch(from red calc(l - 0.1) c calc(h + 1))) {
${others
  .map(
    ([, usual, instead], s) =>
      `  .tp-answer-ui-view [data-series='${s + 1}'] { --series: ${swap('var(--tp-answer-ui-mark-used)', usual, ...instead)}; }`
  )
  .join('\n')}
}
.tp-answer-ui-view .track[data-series] span:not(.negative), .tp-answer-ui-view .dot[data-series] { background: var(--series); }
.tp-answer-ui-view .field polyline[data-series] { stroke: var(--series); }
.tp-answer-ui-view .field polyline[data-series='1'] { stroke-dasharray: 7 4; }
.tp-answer-ui-view .field polyline[data-series='2'] { stroke-dasharray: 2 4; }
.tp-answer-ui-view .field polyline[data-series='3'] { stroke-dasharray: 10 4 2 4; }
.tp-answer-ui-view .dot[data-mark] { width: 13px; height: 13px; box-shadow: 0 0 0 1.5px var(--series); }
.tp-answer-ui-view .bar-row[data-mark] > span, .tp-answer-ui-view .bar-row[data-mark] b { font-weight: 700; }
.tp-answer-ui-view .bar-row .track { grid-column: -3; }
.tp-answer-ui-view .legend { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 12px; font-size: max(13px, 0.8125em); }
.tp-answer-ui-view .legend span { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-weight: 500; }
.tp-answer-ui-view .legend span::before { content: ''; flex: none; width: 10px; height: 10px; border-radius: 3px; background: var(--series); }
.tp-answer-ui-view .legend:has(+ .plot) span::before { width: 26px; height: 3px; border-radius: 0; }
.tp-answer-ui-view .legend:has(+ .plot) [data-series='1']::before { background: repeating-linear-gradient(to right, var(--series) 0 7px, transparent 7px 11px); }
.tp-answer-ui-view .legend:has(+ .plot) [data-series='2']::before { background: repeating-linear-gradient(to right, var(--series) 0 2px, transparent 2px 6px); }
.tp-answer-ui-view .legend:has(+ .plot) [data-series='3']::before { background: repeating-linear-gradient(to right, var(--series) 0 10px, transparent 10px 14px, var(--series) 14px 16px, transparent 16px 20px); }
/* A chart whose values a person can move. Its range inputs are for keys. */
.tp-answer-ui-view .bars:has(.grip) { gap: 16px; }
.tp-answer-ui-view .track[data-at] { height: 16px; cursor: ew-resize; touch-action: pan-y; user-select: none; }
.tp-answer-ui-view .track[data-at]::after { content: ''; position: absolute; inset: -9px -10px; }
.tp-answer-ui-view .track[data-at] span { transition: none; }
.tp-answer-ui-view .track[data-at] span.grip {
  left: var(--at); top: 50%; width: 8px; height: 26px; box-sizing: border-box; border-radius: 4px; transform: translate(-50%, -50%);
  background: var(--tp-answer-ui-ink-used); border: 1.5px solid var(--tp-answer-ui-paper-used);
}
.tp-answer-ui-view .plot:has(.handles) { padding-right: 22px; }
.tp-answer-ui-view .handles { position: absolute; inset: 0; pointer-events: none; }
.tp-answer-ui-view .handle {
  position: absolute; transform: translate(-50%, -50%); width: min(44px, max(14px, var(--room))); height: 44px;
  pointer-events: auto; cursor: ns-resize; touch-action: none; user-select: none;
}
.tp-answer-ui-view .handle .dot { left: 50%; top: 50%; width: 15px; height: 15px; box-sizing: border-box; border: 2px solid var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view .handle[data-mark] .dot { width: 19px; height: 19px; }
.tp-answer-ui-view .handle:is(:hover, :focus-within) { z-index: 1; }
.tp-answer-ui-view .handle:is(:hover, :focus-within)::before {
  content: attr(data-tip); position: absolute; left: 50%; bottom: calc(50% + 15px); transform: translateX(calc(var(--across) * -1%));
  padding: 5px 9px; border-radius: 7px; font-size: max(12px, 0.75em); font-weight: 600; line-height: 1.2; white-space: nowrap; unicode-bidi: plaintext; pointer-events: none;
  color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used);
}
.tp-answer-ui-view [data-at] input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
.tp-answer-ui-view [data-at]:has(input:focus-visible) :is(.grip, .dot) { outline: 2px solid var(--tp-answer-ui-ink-used); outline-offset: 2px; }
.tp-answer-ui-view [data-slide] { touch-action: pan-y; user-select: none; cursor: ew-resize; }
.tp-answer-ui-view .bars[data-slide] { touch-action: none; cursor: ns-resize; }
.tp-answer-ui-view .bars { position: relative; }
.tp-answer-ui-view .handles[data-slide] { pointer-events: auto; inset: -14px -12px; margin: 14px 12px; }
.tp-answer-ui-view .handles[data-slide]::before { content: ''; position: absolute; inset: -14px -12px; }
.tp-answer-ui-view .plot:has(.mark-input) { padding-top: 34px; padding-right: 14px; }
.tp-answer-ui-view input.mark-input[type='range'] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
.tp-answer-ui-view .knob {
  position: absolute; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none;
  background: var(--tp-answer-ui-mark-used); border: 3px solid var(--tp-answer-ui-paper-used); box-shadow: 0 0 0 1.5px var(--tp-answer-ui-ink-used), 0 2px 6px rgb(0 0 0 / 0.3);
}
.tp-answer-ui-view .knob[data-tip]::before, .tp-answer-ui-view .handles[data-tip]::after {
  content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 9px); transform: translateX(calc(var(--across) * -1%));
  padding: 5px 9px; border-radius: 7px; font-size: max(12px, 0.75em); font-weight: 600; line-height: 1.2; white-space: nowrap; unicode-bidi: plaintext;
  color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used);
}
.tp-answer-ui-view .handles[data-tip]::after { left: calc(var(--across) * 1%); pointer-events: none; }
.tp-answer-ui-view .mark-input:focus-visible ~ .knob, .tp-answer-ui-view .bars:has(> .mark-input:focus-visible) .bar-row[data-mark] { outline: 2px solid var(--tp-answer-ui-ink-used); outline-offset: 3px; border-radius: 6px; }
.tp-answer-ui-view .mark-input:focus-visible ~ .knob { border-radius: 50%; }
.tp-answer-ui-view .bars:has(> .mark-input) .bar-row { padding: 4px 6px; border-radius: var(--tp-answer-ui-radius-used); }
.tp-answer-ui-view .bars:has(> .mark-input) .bar-row[data-mark] { background: var(--tp-answer-ui-tint-used); }
.tp-answer-ui-view .bars:has(> .mark-input) .bar-row[data-mark] .track { background: var(--tp-answer-ui-paper-used); }
.tp-answer-ui-view .axis { grid-column: 2; }
.tp-answer-ui-view .plot .axis .here { font-weight: 650; }
@media (forced-colors: active) {
  /* Series and marks resolve to system colors. Keep bar lengths, dots and key samples visible. */
  .tp-answer-ui-view .track > span, .tp-answer-ui-view .track::before, .tp-answer-ui-view .dot, .tp-answer-ui-view .knob, .tp-answer-ui-view .legend span::before { forced-color-adjust: none; }
  .tp-answer-ui-view .dot[data-mark] { outline: 1px solid CanvasText; outline-offset: 1px; }
  .tp-answer-ui-view .bar-row[data-mark] > span { text-decoration: underline; }
}
`;
