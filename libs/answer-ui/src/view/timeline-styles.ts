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
  ...Object.fromEntries(
    Object.keys(tonePaints).map((name) => [name, [`var(--timeline-${name})`, used('paper')]])
  ),
};
const t = '.tp-answer-ui-view .timeline';
const small = 'font-size: max(12px, 0.75em)';
/** At its place, and no further than the ends of the axis. The page says how wide it is. */
const within = (centered: boolean) =>
  `clamp(0px, calc(var(--at, 0) * 1%${centered ? ' - var(--w, 0) * 0.5px' : ''}), calc(100% - var(--w, 0) * 1px))`;

/** The part of the default style sheet that timelines use. It goes inside `answerUiStyles`. */
export const timelineStyles = `${t} {
  ${Object.entries(tonePaints)
    .map(([name, color]) => `--timeline-${name}: ${color};`)
    .join(' ')}
  width: 100%; min-width: 0; margin: 0; box-sizing: border-box;
}
${t}-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 10px; font-weight: 600; }
${t}-head > :first-child { min-width: 0; overflow-wrap: break-word; }
${t}-unit { flex: none; ${small}; font-weight: 400; color: ${used('muted')}; }
/* Leave room at both ends for a point, or for the handle and its focus ring. */
${t}-plot { position: relative; padding-inline: 8px; }
${t}-plot:has(.timeline-input) { padding: 20px 16px 0; }
${t}-plot[data-slide] { touch-action: pan-y; user-select: none; cursor: ew-resize; }
${t}-rows { position: relative; padding-block: 3px; border-block: 1px solid ${used('line')}; }
${t}-grid { position: absolute; inset: 0; }
/* The line of a tick whose name is on a lower line goes down to it. */
${t}-grid span { position: absolute; top: 0; bottom: calc(var(--drop, 0) * -1px); width: 1px; margin-left: -0.5px; background: ${used('line')}; }
${t}-list { position: relative; }
/* A name above its row starts where the row's first span does. What is said about it follows, or goes below where the row is too narrow for both. */
${t}-title {
  position: relative; left: ${within(false)}; display: flex; align-items: baseline; gap: 0 6px; width: max-content; max-width: 100%; box-sizing: border-box;
  z-index: 2; margin-top: 5px; ${small}; line-height: 1.3;
}
${t}-title[data-stack] { flex-direction: column; }
${t}-title[data-off] { display: none; }
${t}-title b, ${t}-title small { min-width: 0; overflow-wrap: anywhere; }
${t}-title small:empty { display: none; }
/* A span, and its name on it or beside it, share one cell. The taller of them gives the row its height. */
${t}-line { display: grid; align-items: center; min-height: 28px; }
${t}-line > * { grid-area: 1 / 1; min-width: 0; }
${t}-bar { align-self: stretch; box-sizing: border-box; min-width: 3px; min-height: 22px; margin-block: 3px; border-radius: 4px; background-color: ${used('mark')}; }
${t}-point { justify-self: start; width: 11px; height: 11px; border-radius: 2px; transform: rotate(45deg); background-color: ${used('mark')}; box-shadow: 0 0 0 1.5px ${used('paper')}; }
${Object.entries(paints)
  .map(
    ([name, [color, words]]) => `${t} [data-paint='${name}'] { background-color: ${color}; }
${t}-name[data-on='${name}'] { color: ${words}; }`
  )
  .join('\n')}
/* A color of the page itself keeps an edge. */
${t} :is([data-paint='tint'], [data-paint='paper']) { box-shadow: inset 0 0 0 1px ${used('muted')}; }
${t}-name { z-index: 2; display: grid; justify-items: start; box-sizing: border-box; font-size: max(12px, 0.8125em); line-height: 1.25; white-space: nowrap; pointer-events: none; }
${t}-name b, ${t}-title b { font-weight: 600; }
${t} small { font-size: max(11px, 0.6875em); font-weight: 400; color: ${used('muted')}; }
/* The bar stands 3px in from its row, so its words stand clear of its edges. */
${t}-name[data-side='in'] { padding: 5px 6px; overflow: hidden; }
${t}-name[data-side='in'] small { color: inherit; opacity: 0.85; }
${t}-name[data-side='after'] { justify-self: start; }
${t}-name[data-side='before'] { justify-self: end; justify-items: end; }
/* Beside its span a name stands on paper, so no line of the picture runs through it. */
${t}-name:is([data-side='after'], [data-side='before']), ${t}-title, ${t}-key { background: ${used('paper')}; box-shadow: 3px 0 0 ${used('paper')}, -3px 0 0 ${used('paper')}; }
/* What the spans of a row say, each beside its color and where it lies. */
${t}-key { position: relative; z-index: 2; display: flex; flex-wrap: wrap; gap: 1px 12px; margin-bottom: 4px; padding-block: 1px; ${small}; line-height: 1.35; }
${t}-key:empty { display: none; }
${t}-key > span { min-width: 0; overflow-wrap: anywhere; }
${t}-key i { display: inline-block; width: 9px; height: 9px; margin-inline-end: 5px; border-radius: 2px; }
${t}-key b { margin-inline-end: 5px; font-weight: 600; white-space: nowrap; }
/* Measured where it is not shown, so it comes back when there is room. */
${t}-name[data-side='none'] { width: 0; height: 0; overflow: hidden; }
${t}-name[data-part='name'] small, ${t}-name[data-part='detail'] b { display: none; }
${t}-name[data-part='detail'] small { font-size: max(12px, 0.75em); }
${t}-name[data-part='detail']:not([data-side='in']) small { color: ${used('ink')}; }
${t}-rule { position: absolute; z-index: 1; top: -5px; bottom: -5px; width: 2px; margin-left: -1px; border-radius: 1px; background: ${used('ink')}; box-shadow: 0 0 0 1px ${used('paper')}; }
${t}-rule[hidden], ${t}-here[hidden] { display: none; }
${t}-knob {
  display: none; position: absolute; left: 50%; top: -10px; width: 18px; height: 18px; margin-left: -9px; box-sizing: border-box; border-radius: 50%;
  background: ${used('mark')}; border: 3px solid ${used('paper')}; box-shadow: 0 0 0 1.5px ${used('ink')}, 0 1px 3px rgb(0 0 0 / 0.18);
}
${t}-plot:has(.timeline-input) .timeline-knob { display: block; }
${t}-axis { position: relative; height: calc(var(--tall, 18) * 1px); margin-top: 4px; ${small}; line-height: 18px; color: ${used('muted')}; }
/* On paper, so the line of a tick named further down passes behind it. */
${t}-axis span { position: absolute; top: calc(var(--top, 0) * 1px); left: ${within(true)}; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; background: ${used('paper')}; }
/* When a tick with a name is, under the name. */
${t}-axis span small { display: block; margin-top: -4px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; }
${t}-axis span[data-off] { visibility: hidden; }
/* What the mark is at, under it. All of it: on more lines where one is too short. */
${t}-here {
  position: relative; left: ${within(true)}; width: max-content; max-width: 100%; box-sizing: border-box; margin-top: 2px; padding: 2px 8px; border-radius: 6px;
  font-size: max(12px, 0.8125em); line-height: 1.35; overflow-wrap: anywhere; background: ${used('tint')}; box-shadow: inset 0 0 0 1px ${used('line')};
}
${t}-here b { margin-inline-end: 6px; font-weight: 650; }
${t}-here span:empty { display: none; }
${t} input.timeline-input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
${t}-plot:has(.timeline-input:focus-visible) .timeline-knob { outline: 2px solid ${used('ink')}; outline-offset: 2px; }
${t}-said, ${t}-unit[data-off] { position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  ${t} { --timeline-good: var(--tp-answer-ui-good-used, Highlight); --timeline-warn: var(--tp-answer-ui-warn-used, GrayText); --timeline-bad: var(--tp-answer-ui-bad-used, CanvasText); --timeline-info: var(--tp-answer-ui-info-used, LinkText); }
  ${t} :is(.timeline-bar, .timeline-point, .timeline-rule, .timeline-knob, .timeline-grid span, .timeline-key i) { forced-color-adjust: none; }
  ${t}-bar, ${t}-point { outline: 1px solid CanvasText; }
  /* Words on a span get a ground of their own. */
  ${t}-name[data-side='in'] { color: Canvas; background: CanvasText; border-radius: 4px; forced-color-adjust: none; }
  ${t}-here { outline: 1px solid CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${t}-bar, ${t}-point { transition: margin-left 0.18s ease-out, width 0.18s ease-out; }
  /* Move the line only. The readout is measured at zero width first.
     Animating from that position pushes its text past the end of the axis. */
  ${t}-plot:not(:has(.timeline-input)) .timeline-rule { transition: left 0.18s ease-out; }
}
`;
