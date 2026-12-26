// The paints an answer can name. The first five are the theme of the page. The
// four with a meaning have a color of their own for a page whose style sheet
// does not have them yet. An arrow in the color of the paper could not be seen.
const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const ink = used('ink');
const paper = used('paper');
const muted = used('muted');
const accent = `var(--tp-answer-ui-mark-used, ${used('signal')})`;
const paints: Record<string, string> = {
  ink,
  muted,
  signal: accent,
  tint: muted,
  paper: muted,
  good: 'var(--tp-answer-ui-good-used, #1a7f4b)',
  warn: 'var(--tp-answer-ui-warn-used, #b25e00)',
  bad: 'var(--tp-answer-ui-bad-used, #c62f2f)',
  info: 'var(--tp-answer-ui-info-used, #2563c9)',
};
const v = '.tp-answer-ui-view .vectors';
const small = 'font-size: 12px; line-height: 15px';

/**
 * The part of the default style sheet that arrows use. It goes inside
 * `answerUiStyles`. Nothing here moves by itself: an arrow is where its
 * numbers put it at once, so a reader who asked for less motion gets the same.
 */
export const vectorsStyles = `${v} { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
${v}-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; font-weight: 600; }
${v}-head > :first-child { min-width: 0; overflow-wrap: break-word; }
${v}-unit { flex: none; font-size: max(12px, 0.75em); font-weight: 400; color: ${muted}; }
/* The page says how high the picture is, and where each name goes. */
${v}-box { position: relative; height: 200px; }
${v}-pic { display: block; width: 100%; height: 100%; overflow: visible; user-select: none; -webkit-user-select: none; }
${Object.entries(paints)
  .map(([name, color]) => `${v} [data-paint='${name}'] { --paint: ${color}; }`)
  .join('\n')}
${v} [data-paint='own'] { --paint: var(--own); }
${v}-drawn { pointer-events: none; }
${v}-axis { fill: none; stroke: color-mix(in srgb, ${ink} 30%, ${paper}); stroke-width: 1; }
${v}-corner, ${v}-angle { fill: none; stroke: ${ink}; stroke-width: 1.25; }
${v}-leaders path { fill: none; stroke: color-mix(in srgb, var(--paint, ${muted}) 70%, ${paper}); stroke-width: 1; }
/* Each arrow keeps an edge of paper, so that one can be told from what it crosses. */
${v}-halo { fill: none; stroke: ${paper}; stroke-width: 6.5; stroke-linecap: round; }
${v}-shaft { fill: none; stroke: var(--paint, ${ink}); stroke-width: 2.5; stroke-linecap: round; }
${v}-tip { fill: var(--paint, ${ink}); stroke: ${paper}; stroke-width: 1.5; stroke-linejoin: round; paint-order: stroke; }
/* What the answer did not write but follows from it is dashed: the sum, and the two parts of an arrow. */
${v}-arrow[data-kind='sum'] .vectors-shaft { stroke-dasharray: 7 5; stroke-linecap: butt; }
${v}-arrow[data-kind='part'] .vectors-shaft { stroke-width: 2; stroke-dasharray: 4 4; stroke-linecap: butt; }
${v}-arrow[data-kind='part'] .vectors-halo { stroke-width: 5; }
${v}-names { position: absolute; inset: 0; pointer-events: none; }
${v}-name { position: absolute; box-sizing: border-box; ${small}; font-variant-numeric: tabular-nums; font-weight: 600; text-align: center; overflow-wrap: break-word; text-wrap: balance; color: color-mix(in srgb, var(--paint, ${ink}) 62%, ${ink}); }
${v}-name[data-kind='part'] { font-weight: 500; }
${v}-name[data-kind='angle'] { font-weight: 700; color: ${ink}; }
/* The head a person moves has a ring around it, and room for a finger. */
${v}-handle { outline: none; }
${v}-handle[hidden] { display: none; }
${v}-reach { fill: transparent; }
${v}-ring { fill: color-mix(in srgb, ${accent} 12%, transparent); stroke: color-mix(in srgb, ${accent} 60%, transparent); stroke-width: 1.5; }
${v}-handle[data-move] { cursor: grab; touch-action: none; }
${v}[data-held] .vectors-handle { cursor: grabbing; }
${v}-handle:focus-visible .vectors-ring { stroke: ${ink}; stroke-width: 3; }
${v}-handle[aria-disabled='true'] .vectors-ring { stroke: ${muted}; fill: none; }
/* The scale all arrows are drawn to, and which way north is. */
${v}-foot { display: flex; align-items: center; gap: 6px; margin-top: 6px; ${small}; font-variant-numeric: tabular-nums; color: ${muted}; }
${v}-rule { flex: none; height: 5px; box-sizing: border-box; border: solid ${muted}; border-width: 0 1.5px 1.5px; }
${v}-foot:not([data-scale]) :is(.vectors-rule, .vectors-scale), ${v}-foot:not([data-north]) .vectors-north { display: none; }
${v}-north { display: inline-flex; align-items: center; gap: 3px; margin-inline-start: auto; font-weight: 600; }
${v}-north svg { width: 10px; height: 16px; }
${v}-north path { fill: ${muted}; stroke: ${muted}; stroke-width: 1.5; stroke-linejoin: round; }
/* The same in words, for a reader who does not see the picture. */
${v}-words { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  ${v} [data-paint] { --paint: CanvasText; }
  ${v}-axis, ${v}-corner, ${v}-angle, ${v}-leaders path { stroke: CanvasText; }
  ${v}-halo { stroke: Canvas; }
  ${v}-shaft { stroke: CanvasText; }
  ${v}-tip { fill: CanvasText; stroke: Canvas; }
  ${v}-ring, ${v}-handle:focus-visible .vectors-ring { fill: none; stroke: Highlight; }
  ${v}-name, ${v}-foot { color: CanvasText; }
  ${v}-rule { border-color: CanvasText; }
  ${v}-north path { fill: CanvasText; stroke: CanvasText; }
}
`;
