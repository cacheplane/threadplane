// The paints an answer can name. The first five are the theme of the page. The
// four with a meaning have a color of their own for a page whose style sheet
// does not have them yet. A needle in the color of the paper could not be seen.
const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const ink = used('ink');
const paper = used('paper');
const muted = used('muted');
const paints: Record<string, string> = {
  ink,
  muted,
  signal: `var(--tp-answer-ui-mark-used, ${used('signal')})`,
  tint: muted,
  paper: muted,
  good: 'var(--tp-answer-ui-good-used, #1a7f4b)',
  warn: 'var(--tp-answer-ui-warn-used, #b25e00)',
  bad: 'var(--tp-answer-ui-bad-used, #c62f2f)',
  info: 'var(--tp-answer-ui-info-used, #2563c9)',
};
const c = '.tp-answer-ui-view .compass';
// A sector in a color that is not one of the theme's grays.
const colored = `:where(:not([data-paint='tint'], [data-paint='muted'], [data-paint='paper']))`;
// What turns to its place: the card and all that has a bearing, and the numbers that stay upright on it.
const turning = ':is(.compass-card, .compass-needle, .compass-hold, .compass-wind, .compass-strip, .compass-numbers text, .compass-strip text)';

/** The part of the default style sheet that a compass uses. It goes inside `answerUiStyles`. */
export const compassStyles = `${c} { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
${c}-head { margin-bottom: 8px; font-weight: 600; overflow-wrap: break-word; }
/* The drawing has one size. The names around it are words of the page, and the page says where they go. */
${c}-box { position: relative; height: 224px; }
${c}-face { position: absolute; left: 50%; top: 0; width: 220px; height: 100%; transform: translateX(-50%); overflow: visible; outline: none; user-select: none; -webkit-user-select: none; }
${c}-face text { font: 500 calc(11px / var(--small, 1))/1 system-ui, sans-serif; font-variant-numeric: tabular-nums; text-anchor: middle; dominant-baseline: central; fill: ${muted}; }
${c}-face text.compass-point { font-size: calc(12px / var(--small, 1)); font-weight: 700; fill: ${ink}; }
${c}-rim { fill: none; stroke: color-mix(in srgb, ${ink} 45%, ${paper}); stroke-width: 1.5; }
${c}-ticks path { stroke: ${muted}; stroke-width: 1; }
${c}-ticks path:nth-child(3n + 1) { stroke: ${ink}; stroke-width: 1.5; }
${Object.entries(paints)
  .map(([name, color]) => `${c} [data-paint='${name}'] { --paint: ${color}; }`)
  .join('\n')}
${c} [data-paint='own'] { --paint: var(--own); }
/* A sector is a wash of its color with an edge, so that a needle and a name read on it. */
${c}-sectors path { fill: ${ink}; stroke: color-mix(in srgb, ${ink} 45%, ${paper}); stroke-width: 1; stroke-linejoin: round; }
${c}-sectors path[data-shade='0'] { fill-opacity: 0.05; }
${c}-sectors path[data-shade='1'] { fill-opacity: 0.14; }
${c}-sectors path[data-shade='2'] { fill-opacity: 0.24; }
${c}-sectors path[data-paint]${colored} { fill: var(--paint); fill-opacity: 0.2; stroke: color-mix(in srgb, var(--paint) 70%, ${paper}); }
/* Two of one color side by side: one of them is stronger. */
${c}-sectors path[data-paint][data-shade='1']${colored} { fill-opacity: 0.4; }
${c}-sectors path[data-paint][data-shade='2']${colored} { fill-opacity: 0.08; }
${c}-sectors path[data-paint='paper'] { fill: ${paper}; fill-opacity: 1; stroke: ${muted}; }
${c}-strip rect { fill: color-mix(in srgb, ${ink} 16%, ${paper}); stroke: ${ink}; stroke-width: 1.25; }
${c}-strip path { stroke: ${muted}; stroke-width: 1; stroke-dasharray: 6 5; }
${c}-face .compass-strip text { font-weight: 700; fill: ${ink}; stroke: ${paper}; stroke-width: 3px; stroke-linejoin: round; paint-order: stroke; }
/* The end to point out: its number on a ground of ink, and its runway in the accent. */
${c}-strip[data-mark] rect { fill: color-mix(in srgb, ${paints.signal} 38%, ${paper}); }
${c}-face .compass-strip text[data-mark] { fill: ${paper}; stroke: ${ink}; stroke-width: 7px; }
${c}-gap { fill: none; stroke: ${ink}; stroke-width: 1.5; }
/* Needles and winds. Each keeps an edge of paper, so that one can be told from what it crosses. */
${c}-needle, ${c}-hold, ${c}-wind { --paint: ${ink}; }
${c}-wind { --paint: ${paints.info}; }
${c}-halo { fill: none; stroke: ${paper}; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
${c}-shaft { fill: none; stroke: var(--paint); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
${c}-tip { fill: var(--paint); stroke: ${paper}; stroke-width: 1.5; stroke-linejoin: round; paint-order: stroke; }
${c}-needle[data-style='dash'] .compass-shaft { stroke-dasharray: 7 5; stroke-linecap: butt; }
${c}-needle[data-style='ghost'] { opacity: 0.45; }
${c}-hub { fill: ${ink}; stroke: ${paper}; stroke-width: 1.5; }
${c}-lubber { display: none; fill: ${ink}; }
${c}-lubber[data-on] { display: inline; }
${c}-leaders path { fill: none; stroke: color-mix(in srgb, var(--paint, ${muted}) 70%, ${paper}); stroke-width: 1; }
/* The needle to turn has a grip, and the whole rose takes the finger. */
${c}-grip { display: none; fill: ${paper}; stroke: var(--paint); stroke-width: 2.5; }
${c}-hold[data-on] .compass-grip { display: inline; }
${c}-reach { fill: transparent; stroke: none; pointer-events: none; }
${c}-face[data-turn] .compass-reach { pointer-events: all; cursor: grab; touch-action: none; }
${c}[data-held] .compass-reach { cursor: grabbing; }
${c}-face:focus-visible .compass-reach { stroke: ${ink}; stroke-width: 2; }
${c}-face:focus-visible .compass-grip { fill: var(--paint); }
${c}-names { position: absolute; inset: 0; pointer-events: none; }
${c}-name { position: absolute; box-sizing: border-box; font-size: 12px; line-height: 15px; font-variant-numeric: tabular-nums; text-align: center; overflow-wrap: break-word; text-wrap: balance; }
${c}-name[data-side='left'] { text-align: end; }
${c}-name[data-side='right'] { text-align: start; }
${c}-name:is([data-kind='needle'], [data-kind='wind']) { font-weight: 600; color: color-mix(in srgb, var(--paint, ${ink}) 62%, ${ink}); }
${c}-name[data-kind='sector'] { color: ${ink}; }
/* A runway end: its number, then the wind along it and across it, each on a line. */
${c}-name[data-kind='end'] { font-weight: 500; }
${c}-name[data-kind='end'] > span { display: block; }
${c}-name[data-kind='end'] > [data-paint] { font-weight: 600; color: color-mix(in srgb, var(--paint) 62%, ${ink}); }
${c}-name b { font-weight: 700; color: ${ink}; }
${c}-name b[data-mark] { padding: 0 4px; border-radius: 4px; background: ${ink}; color: ${paper}; }
${c}-name[data-kind='gap'] { font-weight: 700; }
/* A name inside the rose stays readable where a needle passes behind it. */
${c}-name[data-in] { text-shadow: ${[[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1, -1], [1, 1], [-1, 1], [1, -1]].map(([x, y]) => `${x}px ${y}px 0 ${paper}`).join(', ')}, 0 0 3px ${paper}; }
${c}-name[data-off] { display: none; }
${c}-foot { margin-top: 6px; font-size: 12px; line-height: 15px; text-align: center; color: ${muted}; }
${c}-foot[hidden] { display: none; }
${c}-foot b { display: block; font-weight: 600; text-wrap: balance; color: color-mix(in srgb, ${paints.info} 62%, ${ink}); }
/* The same in words, for a reader who does not see the picture. */
${c}-words { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  ${c} [data-paint], ${c}-needle, ${c}-wind { --paint: CanvasText; }
  ${c}-face text, ${c}-face text.compass-point { fill: CanvasText; }
  ${c}-rim, ${c}-ticks path, ${c}-gap, ${c}-leaders path, ${c}-strip path { stroke: CanvasText; }
  ${c}-sectors path, ${c}-sectors path[data-paint], ${c}-sectors path[data-shade], ${c}-sectors path[data-paint][data-shade] { fill: none; stroke: CanvasText; }
  ${c}-strip rect { fill: Canvas; stroke: CanvasText; }
  ${c}-strip[data-mark] rect { stroke: Highlight; stroke-width: 3; }
  ${c}-face .compass-strip text[data-mark] { fill: Canvas; stroke: CanvasText; }
  ${c}-name b, ${c}-name[data-kind='end'] > [data-paint], ${c}-foot, ${c}-foot b { color: CanvasText; }
  ${c}-name b[data-mark] { background: Highlight; color: HighlightText; forced-color-adjust: none; }
  ${c}-halo { stroke: Canvas; }
  ${c}-tip, ${c}-hub { stroke: Canvas; }
  ${c}-hub, ${c}-lubber { fill: CanvasText; }
  ${c}-grip { fill: Canvas; stroke: Highlight; }
  ${c}-face:focus-visible .compass-reach { stroke: Highlight; }
  ${c}-name, ${c}-name:is([data-kind='needle'], [data-kind='wind']) { color: CanvasText; }
  ${c}-name[data-in] { text-shadow: none; background: Canvas; }
}
@media (prefers-reduced-motion: no-preference) {
  ${c} ${turning} { transition: transform 0.18s ease-out; }
  /* Under a finger the needle is where the finger is. */
  ${c}[data-held] ${turning} { transition: none; }
}
`;
