// The four colors with a meaning come from the theme. Each has a color of its
// own for a page whose style sheet does not have them yet.
import { tonePaints } from './tone-styles.js';
const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
/** Each paint, and the color of words on it. */
const paints: Record<string, [color: string, words: string]> = {
  ink: [used('ink'), used('paper')],
  muted: [used('muted'), used('paper')],
  signal: [used('mark'), used('on-mark')],
  tint: [`color-mix(in srgb, ${used('ink')} 16%, ${used('paper')})`, used('ink')],
  paper: [used('paper'), used('ink')],
  ...Object.fromEntries(Object.keys(tonePaints).map((name) => [name, [`var(--runway-${name})`, used('paper')]])),
};
const r = '.tp-answer-ui-view .runway';
const small = 'font-size: max(12px, 0.75em)';
/** At its place, and no further than the ends of the strip. The page says how wide it is. */
const within = (start: string) =>
  `clamp(0px, calc(var(--at, 0) * 1% - ${start}), calc(100% - var(--w, 0) * 1px))`;
/** Stripes over a color: this stretch is what is left, not what is used. */
const hatch = `repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, ${used('paper')} 55%, transparent) 4px 7px)`;

/**
 * The part of the default style sheet that runways use. It goes inside
 * `answerUiStyles`. The pavement is dark and its paint white on a light page
 * and on a dark one, as on a runway: both come from the muted color of the theme.
 */
export const runwayStyles = `${r} {
  ${Object.entries(tonePaints)
    .map(([name, color]) => `--runway-${name}: ${color};`)
    .join(' ')}
  --runway-pavement: color-mix(in srgb, ${used('muted')} 68%, #000); --runway-paint: #fff;
  width: 100%; min-width: 0; margin: 0; box-sizing: border-box;
}
${r} [hidden] { display: none; }
${r}-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; font-weight: 600; }
${r}-head > :first-child { min-width: 0; overflow-wrap: break-word; }
${r}-unit { flex: none; ${small}; font-weight: 400; color: ${used('muted')}; white-space: nowrap; }
/* Room at both ends for an aircraft that stands there. */
${r}-plot { position: relative; padding-inline: 16px; }
/* Names stand above the strip in lanes, the nearest lowest. Each is over its place and stops at the ends. */
${r}-names { position: relative; z-index: 2; height: calc(var(--tall, 0) * 1px); margin-bottom: 5px; pointer-events: none; }
${r}-name {
  position: absolute; left: calc(var(--x, 0) * 1px); bottom: calc(var(--up, 0) * 1px); box-sizing: border-box; max-width: 100%; padding-inline: 3px;
  ${small}; line-height: 15px; white-space: nowrap; background: ${used('paper')};
}
/* Two lines at most. The words below the picture have all of it. */
${r}-name[data-wrap] { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; width: calc(var(--w) * 1px); white-space: normal; overflow-wrap: break-word; }
${r}-name b { font-weight: 400; color: ${used('muted')}; white-space: nowrap; }
${r}-name span:not(:empty) + b:not(:empty) { margin-inline-start: 0.35em; }
${r}-strip { position: relative; height: 40px; }
${r}-strip[data-slide] { touch-action: pan-y; user-select: none; cursor: ew-resize; }
${r}-road { position: absolute; inset: 0; display: block; width: 100%; height: 100%; overflow: visible; }
${r}-road [data-none] { display: none; }
${r}-pavement { fill: var(--runway-pavement); }
${r}-stopway { fill: color-mix(in srgb, ${used('muted')} 34%, ${used('paper')}); }
${r}-chevrons { fill: none; stroke: var(--runway-pavement); stroke-width: 2; stroke-linejoin: miter; }
${r}-clearway { fill: none; stroke: ${used('muted')}; stroke-width: 1.5; stroke-dasharray: 5 4; }
${r}-paint { fill: var(--runway-paint); }
${r}-center { fill: none; stroke: var(--runway-paint); stroke-width: 1.6; stroke-dasharray: 10 8; }
${r}-hold { fill: none; stroke: var(--runway-paint); stroke-width: 1.6; stroke-dasharray: 4 3; }
${r}-road text { fill: var(--runway-paint); font: 700 14px/1 var(--tp-answer-ui-sans-used, system-ui, sans-serif); text-anchor: middle; dominant-baseline: central; }
${r}-road text.runway-letter { font-size: 10px; }
/* A line from each name down to its place. One of a mark goes on across the runway. */
${r}-leads { position: absolute; inset: 0; pointer-events: none; }
${r}-leads > span {
  position: absolute; left: calc(var(--at, 0) * 1%); bottom: 100%; width: 1.5px; margin-left: -0.75px; height: calc(8px + var(--up, 0) * 1px);
  background: ${used('ink')}; box-shadow: 0 0 0 1px ${used('paper')};
}
${r}-leads > span[data-across] { bottom: -3px; height: calc(51px + var(--up, 0) * 1px); }
/* A line the answer gave a color is one to notice. */
${r}-leads > span[data-paint] { width: 2.5px; margin-left: -1.25px; }
/* The aircraft, over all that is painted. One that can be moved sits on a knob, as the thumb of a slider does. */
${r}-plane { position: absolute; left: calc(var(--at, 0) * 1%); top: 50%; width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 50%; pointer-events: none; }
${r}-craft { display: block; width: 100%; height: 100%; overflow: visible; }
${r}-craft path { fill: ${used('mark')}; stroke: ${used('paper')}; stroke-width: 1.5; stroke-linejoin: round; paint-order: stroke; }
${r}-strip:has(.runway-input) .runway-plane { background: ${used('paper')}; box-shadow: 0 0 0 1.5px ${used('ink')}, 0 1px 4px rgb(0 0 0 / 0.45); }
${r}-strip:has(.runway-input) .runway-craft path { fill: ${used('ink')}; stroke: none; }
${r}-strip:has(.runway-input:disabled) .runway-plane { box-shadow: 0 0 0 1.5px ${used('muted')}; }
${r}-strip:has(.runway-input:disabled) .runway-craft path { fill: ${used('muted')}; }
${r}-strip:has(.runway-input:focus-visible) .runway-plane { outline: 2px solid ${used('signal')}; outline-offset: 0; box-shadow: 0 0 0 1.5px ${used('paper')}; }
${r} input.runway-input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
/* Bars beside the runway, each on a row of its own, with the lines of the axis behind them. */
${r}-rows { position: relative; }
${r}-grid { position: absolute; inset: 0; }
${r}-grid span { position: absolute; left: calc(var(--at, 0) * 1%); top: 0; bottom: 0; width: 1px; margin-left: -0.5px; background: ${used('line')}; }
${r}-list { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); padding-top: 4px; }
${r}-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; min-height: 24px; padding-block: 2px; box-sizing: border-box; }
${r}-row > * { grid-area: 2 / 1; min-width: 0; }
${r}-bar { box-sizing: border-box; min-width: 3px; height: 20px; border-radius: 4px; background-color: ${used('mark')}; }
${Object.entries(paints)
  .map(
    ([name, [color, words]]) => `${r} [data-paint='${name}'] { background-color: ${color}; }
${r} [data-on='${name}'], ${r}-third[data-paint='${name}'] { color: ${words}; }`
  )
  .join('\n')}
/* A color of the page itself keeps an edge. */
${r}-bar:is([data-paint='tint'], [data-paint='paper']) { box-shadow: inset 0 0 0 1px ${used('muted')}; }
/* What is left is striped, so that it is not taken for a distance that is used. */
${r}-rest .runway-bar { background-image: ${hatch}; }
${r}-word { z-index: 1; box-sizing: border-box; ${small}; line-height: 1.25; white-space: nowrap; pointer-events: none; }
${r}-word b { font-weight: 600; }
${r}-word span { color: ${used('muted')}; }
${r}-word b:not(:empty) + span:not(:empty) { margin-inline-start: 0.35em; }
${r}-word i { display: inline-block; vertical-align: -0.14em; font-style: normal; }
${r}-rest[data-tone='good'] .runway-word i { color: color-mix(in srgb, var(--runway-good) 82%, ${used('ink')}); }
${r}-rest[data-tone='warn'] .runway-word i { color: color-mix(in srgb, var(--runway-warn) 82%, ${used('ink')}); }
${r}-rest[data-tone='bad'] .runway-word i { color: color-mix(in srgb, var(--runway-bad) 82%, ${used('ink')}); }
${r}-word[data-side='in'] { padding-inline: 6px; overflow: hidden; }
${r}-word[data-side='in'] span { color: inherit; opacity: 0.85; }
${r}-word[data-side='after'] { justify-self: start; }
${r}-word[data-side='before'] { justify-self: end; }
/* Beside its bar a name stands on paper, so no line of the axis runs through it. */
${r}-word:not([data-side='in']) { background: ${used('paper')}; box-shadow: 3px 0 0 ${used('paper')}, -3px 0 0 ${used('paper')}; }
/* On a line of its own it starts where its bar does, and takes two lines before it is cut. */
${r}-word[data-side='above'] { grid-area: 1 / 1; position: relative; left: ${within('0px')}; width: calc(var(--w) * 1px); max-width: 100%; margin-top: 2px; white-space: normal; overflow-wrap: break-word; }
/* Measured where it is not shown, so it comes back when there is room. */
${r}-word[data-side='none'] { width: 0; height: 0; overflow: hidden; }
/* The condition of each third, under it. */
${r}-note { justify-self: start; margin-top: 2px; ${small}; line-height: 1.35; color: ${used('muted')}; background: ${used('paper')}; }
${r}-thirds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; box-sizing: border-box; margin-block: 2px; }
${r}-third { display: flex; justify-content: center; align-items: center; gap: 0.35em; min-width: 0; height: 22px; border-radius: 4px; ${small}; line-height: 1; white-space: nowrap; overflow: hidden; }
${r}-third b { font-size: 1.15em; font-weight: 700; }
${r}-third[data-short] span { display: none; }
/* The scale: round distances, and the unit once. */
${r}-axis { position: relative; height: 24px; ${small}; line-height: 18px; color: ${used('muted')}; border-top: 1px solid ${used('line')}; }
${r}-ticks span { position: absolute; left: calc(var(--at, 0) * 1%); top: 0; width: 1px; height: 5px; margin-left: -0.5px; background: ${used('muted')}; }
${r}-numbers > span { position: absolute; top: 6px; left: ${within('var(--half, 0) * 1px')}; white-space: nowrap; }
${r}-numbers > span[data-off] { visibility: hidden; }
${r}-numbers i { display: none; font-style: normal; }
${r}-numbers > span[data-last] i { display: inline; }
/* Where the aircraft is, under it. */
${r}-here {
  position: relative; left: ${within('var(--w, 0) * 0.5px')}; display: flex; gap: 6px; width: max-content; max-width: 100%; box-sizing: border-box; margin-top: 2px; padding: 2px 8px; border-radius: 6px;
  font-size: max(12px, 0.8125em); line-height: 1.35; white-space: nowrap; background: ${used('tint')}; box-shadow: inset 0 0 0 1px ${used('line')};
}
${r}-here b { flex: none; font-weight: 650; }
${r}-here span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
${r}-said { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  ${r} {
    --runway-good: var(--tp-answer-ui-good-used, Highlight); --runway-warn: var(--tp-answer-ui-warn-used, GrayText); --runway-bad: var(--tp-answer-ui-bad-used, CanvasText); --runway-info: var(--tp-answer-ui-info-used, LinkText);
    --runway-pavement: CanvasText; --runway-paint: Canvas;
  }
  ${r} :is(.runway-road, .runway-plane, .runway-bar, .runway-leads span, .runway-grid span, .runway-ticks span) { forced-color-adjust: none; }
  ${r}-craft path { fill: Highlight; stroke: Canvas; }
  ${r}-strip:has(.runway-input) .runway-plane { background: Canvas; box-shadow: 0 0 0 2px CanvasText; }
  ${r}-strip:has(.runway-input) .runway-craft path { fill: CanvasText; }
  ${r}-strip:has(.runway-input:focus-visible) .runway-plane { outline-color: Highlight; }
  ${r}-bar { outline: 1px solid CanvasText; }
  /* Words on a bar get a ground of their own. */
  ${r}-word[data-side='in'], ${r}-third { color: Canvas; background: CanvasText; border-radius: 4px; forced-color-adjust: none; }
  ${r}-here { outline: 1px solid CanvasText; }
  ${r}-rest .runway-word i { color: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${r}-bar { transition: margin-left 0.18s ease-out, width 0.18s ease-out; }
  ${r}-strip:not(:has(.runway-input)) .runway-plane { transition: left 0.18s ease-out; }
  ${r}-plot:not(:has(.runway-input)) .runway-here { transition: left 0.18s ease-out; }
}
`;
