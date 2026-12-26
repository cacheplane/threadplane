// The paints an answer can name. The first five are the theme of the page. The
// other four say what something means, and stand apart from the paper on a
// light page and on a dark one until the theme has a color of its own for them.
const ink = 'var(--tp-answer-ui-ink-used)';
const paper = 'var(--tp-answer-ui-paper-used)';
const muted = 'var(--tp-answer-ui-muted-used)';
const line = 'var(--tp-answer-ui-line-used)';
const accent = 'var(--tp-answer-ui-mark-used, var(--tp-answer-ui-signal-used))';
const paints = {
  ink,
  muted,
  signal: accent,
  tint: muted,
  paper,
  good: 'var(--tp-answer-ui-good-used, #2a9d5c)',
  warn: 'var(--tp-answer-ui-warn-used, #c77700)',
  bad: 'var(--tp-answer-ui-bad-used, #e5484d)',
  info: 'var(--tp-answer-ui-info-used, #3b82f6)',
};
const m = '.tp-answer-ui-view .map';
/** The ground of the map. Words on it have an edge of this color, so a line behind them stops short. */
const ground = 'var(--map-ground)';

/** The part of the default style sheet that maps use. It goes inside `answerUiStyles`. */
export const mapStyles = `${m} { --map-ground: color-mix(in srgb, ${ink} 3%, ${paper}); display: block; position: relative; width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
${m}-title { display: block; margin-bottom: 10px; font-weight: 600; overflow-wrap: break-word; }
${m}-pic { position: relative; }
${m}-svg { display: block; width: 100%; height: auto; overflow: visible; user-select: none; -webkit-user-select: none; }
${m}-svg text { font: 500 11px/1 system-ui, sans-serif; font-variant-numeric: tabular-nums; text-anchor: middle; fill: ${ink}; }
${m}-frame { fill: ${ground}; stroke: ${line}; stroke-width: 1; }
${m}-field { overflow: hidden; }
/* Every painted thing has one color, in --paint. */
${Object.entries(paints)
  .map(([name, color]) => `${m} [data-paint='${name}'] { --paint: ${color}; }`)
  .join('\n')}
${m} [data-paint='own'] { --paint: var(--own); }
/* A wedge is a wash of its color. Two on top of each other still show. */
${m}-sectors path { fill: var(--paint, ${ink}); fill-opacity: 0.1; stroke: var(--paint, ${muted}); stroke-opacity: 0.55; stroke-width: 1; stroke-linejoin: round; }
${m}-sectors path[data-paint] { fill-opacity: 0.16; }
/* A ring is an edge and no path: it is dashed. An arc is flown, and a ray is a thin line to read a bearing from. */
${m}-rings circle { fill: none; stroke: var(--paint, ${muted}); stroke-width: 1.25; stroke-dasharray: 5 4; }
${m}-rings circle[data-paint] { stroke-width: 1.75; }
${m}-arcs path { fill: none; stroke: var(--paint, ${ink}); stroke-width: 1.75; }
${m}-rays line { stroke: var(--paint, ${muted}); stroke-width: 1.25; }
${m}-strip { fill: ${ink}; stroke: ${ground}; stroke-width: 1; stroke-linejoin: round; paint-order: stroke; }
${m}-disc { fill: ${ground}; stroke: ${ink}; stroke-width: 1.6; }
${m}-track { fill: none; stroke: var(--paint, ${ink}); stroke-width: 2; stroke-linejoin: round; }
${m}-head { fill: var(--paint, ${ink}); }
/* What is planned is dashed. What was, or would be, is faint. Neither needs its color to say so. */
${m}-tracks [data-style='dash'] .map-track { stroke-dasharray: 7 4; }
${m}-tracks [data-style='ghost'] { opacity: 0.42; }
${m}-tracks [data-style='ghost'] .map-track { stroke-dasharray: 2 3; }
${m}-rings circle[data-far], ${m}-tracks [data-style] .map-track[data-far] { stroke-dasharray: none; }
${m}-leaders line { stroke: var(--paint, ${muted}); stroke-width: 1; }
${m}-place, ${m}-mover { transform-box: view-box; transform-origin: 0 0; }
${m}-line { fill: ${ground}; stroke: ${ink}; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
${m}-solid { fill: ${ink}; stroke: ${ground}; stroke-width: 1.25; stroke-linejoin: round; paint-order: stroke; }
/* Words stay readable over a line: they have an edge of the ground. */
${m}-svg text:is(.map-name, .map-note, .map-number) { stroke: ${ground}; stroke-width: 3.5px; stroke-linejoin: round; paint-order: stroke; }
${m}-svg text.map-name { font-size: 12px; font-weight: 650; }
${m}-svg text.map-note[data-paint] { fill: color-mix(in srgb, var(--paint) 60%, ${ink}); }
${m}-svg text.map-number { font-weight: 700; }
/* North, the scale and the wind. */
${m}-north path, ${m}-scale path, ${m}-wind path { fill: none; stroke: ${ink}; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
${m}-north text { font-weight: 700; }
${m}-svg text.map-foot { text-anchor: start; }
/* The aircraft a reader moves. */
${m}-mover { outline: none; }
${m}-reach { fill: transparent; }
${m}-ring { fill: none; stroke: ${ink}; stroke-width: 2; opacity: 0; }
${m}-mover[data-move] { cursor: grab; touch-action: none; }
${m}-mover[data-move]:active { cursor: grabbing; }
${m}-mover[data-move] .map-solid { fill: ${accent}; stroke: ${ink}; stroke-width: 1; filter: drop-shadow(0 1.5px 1.5px rgb(0 0 0 / 0.4)); }
${m}-mover:focus-visible .map-ring { opacity: 1; }
/* The key, for a name that found no room in the picture. */
${m}-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 8px; font-size: max(13px, 0.8125em); }
${m}-key[hidden] { display: none; }
${m}-key > span { display: inline-flex; align-items: baseline; gap: 6px; min-width: 0; }
${m}-key b { font-weight: 700; font-variant-numeric: tabular-nums; }
${m}-key b:empty { flex: none; align-self: center; width: 16px; height: 0; border-top: 2px solid var(--paint, ${ink}); }
${m}-key [data-look='dash'] b:empty, ${m}-key [data-look='ring'] b:empty { border-top-style: dashed; }
${m}-key [data-look='ghost'] b:empty { border-top-style: dotted; opacity: 0.6; }
${m}-key [data-look='sector'] b:empty { width: 10px; height: 10px; box-sizing: border-box; border: 1.5px solid var(--paint, ${muted}); border-radius: 3px; background: color-mix(in srgb, var(--paint, ${ink}) 16%, transparent); }
${m}-said { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* The colors a person picked for all pages. A drawing keeps the ones it is given, so each is named here. */
@media (forced-colors: active) {
  ${m} { --map-ground: Canvas; }
  ${m} [data-paint] { --paint: CanvasText; }
  ${m} [data-paint='muted'], ${m} [data-paint='tint'] { --paint: GrayText; }
  ${m} [data-paint='paper'] { --paint: Canvas; }
  ${m} [data-paint='signal'] { --paint: Highlight; }
  ${m}-frame { stroke: CanvasText; }
  ${m}-svg text, ${m}-svg text.map-note[data-paint] { fill: CanvasText; }
  ${m}-rings circle, ${m}-rays line, ${m}-leaders line { stroke: CanvasText; }
  ${m}-mover[data-move] .map-solid { fill: Highlight; stroke: Canvas; filter: none; }
}
@media (prefers-reduced-motion: no-preference) {
  ${m}-place, ${m}-mover { transition: transform 0.18s ease-out; }
  /* What a hand holds keeps up with it. */
  ${m}-svg[data-held] :is(.map-place, .map-mover) { transition: none; }
  ${m}-ring { transition: opacity 0.12s ease-out; }
}
`;
