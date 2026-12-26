// A node of no color is a quiet box. One of a color is washed with it and
// keeps the page's ink for its words, so every color reads on a light and on
// a dark page alike. A marked node is the accent itself, with the accent's words.
const paints = [
  ['ink', 'var(--tp-answer-ui-ink-used)'],
  ['muted', 'var(--tp-answer-ui-muted-used)'],
  ['signal', 'var(--tp-answer-ui-mark-used, var(--tp-answer-ui-signal-used))'],
  ['good', 'var(--tp-answer-ui-good-used, #1a7f4b)'],
  ['warn', 'var(--tp-answer-ui-warn-used, #b26a00)'],
  ['bad', 'var(--tp-answer-ui-bad-used, #c9372c)'],
  ['info', 'var(--tp-answer-ui-info-used, #2f6fdb)'],
];
const mark = 'var(--tp-answer-ui-mark-used, var(--tp-answer-ui-signal-used))';
const moved = '.tp-answer-ui-view .graph :is(.node rect, .node text, .edge path, .edge polygon)';

/** The part of the default style sheet that graphs use. It is placed inside `answerUiStyles`. */
export const graphStyles = `.tp-answer-ui-view .graph { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
.tp-answer-ui-view .graph-name { margin-bottom: 10px; font-weight: 600; }
/* A picture too wide for the column scrolls here, and not the page. */
.tp-answer-ui-view .graph-box { overflow: auto hidden; padding-block: 2px; }
/* More to see at the end. */
.tp-answer-ui-view .graph-box[data-more]:not(:focus-visible) { mask-image: linear-gradient(to left, #0000, #000 32px); }
.tp-answer-ui-view .graph-box svg { display: block; max-width: 100%; height: auto; margin-inline: auto; overflow: visible; }
.tp-answer-ui-view .graph-box svg[data-wide] { max-width: none; }
.tp-answer-ui-view .graph text { font: 550 13px/1 system-ui, sans-serif; fill: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view .graph .node rect { fill: var(--tp-answer-ui-tint-used); stroke: color-mix(in srgb, var(--tp-answer-ui-ink-used) 24%, var(--tp-answer-ui-paper-used)); stroke-width: 1; }
${paints.map(([name, color]) => `.tp-answer-ui-view .graph [data-paint='${name}'] { --paint: ${color}; }`).join('\n')}
.tp-answer-ui-view .graph .node[data-paint]:not([data-paint='tint']) rect { fill: color-mix(in srgb, var(--paint) 17%, var(--tp-answer-ui-paper-used)); stroke: var(--paint); stroke-width: 1.5; }
.tp-answer-ui-view .graph .node[data-paint='paper'] rect { fill: var(--tp-answer-ui-paper-used); stroke: var(--tp-answer-ui-muted-used); stroke-width: 1; }
/* Also when it has a color of its own: its words are the accent's, and would not read on a wash. */
.tp-answer-ui-view .graph .node[data-mark][data-mark] rect { fill: ${mark}; stroke: ${mark}; }
.tp-answer-ui-view .graph .node[data-mark] text { fill: var(--tp-answer-ui-on-mark-used, #15253e); }
.tp-answer-ui-view .graph .edge path { fill: none; stroke: var(--tp-answer-ui-muted-used); stroke-width: 1.5; stroke-linecap: round; }
.tp-answer-ui-view .graph .edge polygon { fill: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .graph .edge[data-mark] path { stroke: ${mark}; stroke-width: 3; }
.tp-answer-ui-view .graph .edge[data-mark] polygon { fill: ${mark}; stroke: ${mark}; stroke-width: 1.5; stroke-linejoin: round; }
/* What a line says stays readable where the line passes behind it. */
.tp-answer-ui-view .graph .said rect { fill: var(--tp-answer-ui-paper-used); }
.tp-answer-ui-view .graph .said text { font-weight: 500; font-size: 12px; fill: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .graph .said[data-mark] text { font-weight: 650; fill: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view .graph .node[role='button'] { cursor: pointer; outline: none; }
.tp-answer-ui-view .graph .node[aria-disabled='true'] { cursor: default; }
.tp-answer-ui-view .graph .node[role='button']:focus-visible rect { stroke: var(--tp-answer-ui-ink-used); stroke-width: 3; }
@media (hover: hover) {
  .tp-answer-ui-view .graph .node[role='button']:not([aria-disabled]):hover rect { stroke: var(--tp-answer-ui-ink-used); }
}
/* The same in words, for a reader who does not see the picture. */
.tp-answer-ui-view .graph-words { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; list-style: none; }
@media (forced-colors: active) {
  .tp-answer-ui-view .graph [data-paint] { --paint: CanvasText; }
  .tp-answer-ui-view .graph .node rect, .tp-answer-ui-view .graph .node[data-paint] rect { fill: Canvas; stroke: CanvasText; }
  .tp-answer-ui-view .graph .node[data-mark] rect { fill: Highlight; stroke: Highlight; }
  .tp-answer-ui-view .graph .node[data-mark] text { fill: HighlightText; }
  .tp-answer-ui-view .graph .edge path { stroke: CanvasText; }
  .tp-answer-ui-view .graph .edge polygon { fill: CanvasText; }
  .tp-answer-ui-view .graph .edge[data-mark] path { stroke: Highlight; }
  .tp-answer-ui-view .graph .edge[data-mark] polygon { fill: Highlight; stroke: Highlight; }
  .tp-answer-ui-view .graph .said rect { fill: Canvas; }
  .tp-answer-ui-view .graph .said text { fill: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${moved} { transition: fill 0.2s ease-out, stroke 0.2s ease-out, stroke-width 0.2s ease-out; }
}
`;
