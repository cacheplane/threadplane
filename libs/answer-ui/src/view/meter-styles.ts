// The four colors with a meaning come from the theme. Each has a color of its
// own for a page whose style sheet does not have them yet.
import { tonePaints } from './tone-styles.js';
const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const paints: Record<string, string> = {
  ink: used('ink'),
  muted: used('muted'),
  signal: used('mark'),
  tint: `color-mix(in srgb, ${used('ink')} 22%, ${used('paper')})`,
  paper: used('paper'),
  ...Object.fromEntries(Object.keys(tonePaints).map((name) => [name, `var(--meter-${name})`])),
};
const each = (rule: (name: string, color: string) => string) =>
  Object.entries(paints)
    .map(([name, color]) => rule(name, color))
    .join('\n');
const m = '.tp-answer-ui-view .meter';
const small = 'font-size: max(12px, 0.75em)';

/** The part of the default style sheet that meters use. It goes inside `answerUiStyles`. */
export const meterStyles = `${m} {
  ${Object.entries(tonePaints)
    .map(([name, color]) => `--meter-${name}: ${color};`)
    .join(' ')}
  width: 100%; min-width: 0; margin: 0; box-sizing: border-box;
}
${m}-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 12px; margin-bottom: 8px; font-weight: 600; }
/* An amount that leaves no room for the longest word of the name goes below it. */
${m}-head > :first-child { flex: 1 1 min-content; min-width: 0; overflow-wrap: break-word; }
${m}-scale { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 8px; }
${m}-end { grid-row: 2; ${small}; color: ${used('muted')}; white-space: nowrap; }
/* The value stands over the pointer and stops at the ends of the scale. The page says how wide it is. */
${m}-scale > .meter-value { left: clamp(0px, calc(var(--at) * 1% - var(--w, 0) * 0.5px), calc(100% - var(--w, 0) * 1px)); }
${m}-scale > .meter-value { grid-column: 2; position: relative; justify-self: start; margin-bottom: 10px; line-height: 1.15; white-space: nowrap; }
${m}-value b { font-size: 1.45em; font-weight: 700; letter-spacing: -0.02em; }
${m}-value span { font-size: max(13px, 0.8125em); font-weight: 500; color: ${used('muted')}; }
${Object.keys(tonePaints)
  .map((name) => `${m} [data-zone='${name}'] b { color: color-mix(in srgb, var(--meter-${name}) 82%, ${used('ink')}); }`)
  .join('\n')}
${m}-sum[data-over] b { color: color-mix(in srgb, var(--meter-bad) 82%, ${used('ink')}); }
${m}-track { grid-column: 2; grid-row: 2; position: relative; height: 12px; }
${m}-zones { position: absolute; inset: 0; overflow: hidden; border-radius: 4px; background: ${used('tint')}; box-shadow: inset 0 0 0 1px ${used('line')}; }
${m}-zones > * { position: absolute; top: 0; height: 100%; }
${m}-zones > .meter-fill { background: ${used('mark')}; }
/* Paper between two colors, for readers who cannot tell them apart. */
${m}-zones > :not(:last-child, .meter-fill) { box-shadow: inset -2px 0 0 ${used('paper')}; }
${each((name, color) => `${m} [data-paint='${name}']:not(path, line) { background-color: ${color}; }
${m}-face :is(path, line)[data-paint='${name}'] { stroke: ${color}; }`)}
/* A color of the page itself keeps an edge. */
${m}-zones > [data-paint='paper'] { outline: 1px solid ${used('muted')}; outline-offset: -1px; }
${m}-face path[data-paint='paper'] { filter: drop-shadow(0 0 0.6px ${used('ink')}); }
${m}-pointer {
  position: absolute; left: calc(var(--at) * 1%); top: -4px; bottom: -4px; width: 3px; margin-left: -1.5px; border-radius: 2px;
  background: ${used('ink')}; box-shadow: 0 0 0 1.5px ${used('paper')};
}
${m}-pointer::before { content: ''; position: absolute; left: 50%; bottom: 100%; margin-left: -5px; border: 5px solid transparent; border-bottom: 0; border-top-color: ${used('ink')}; }
/* A value past an end: the pointer stays at the end and points on. */
${m}[data-beyond] .meter-pointer { top: 50%; bottom: auto; width: 0; background: none; box-shadow: none; filter: drop-shadow(0 0 1px ${used('paper')}) drop-shadow(0 0 1px ${used('paper')}); }
${m}[data-beyond] .meter-pointer::before { bottom: auto; top: -8px; margin: 0; border: 8px solid transparent; }
${m}[data-beyond='high'] .meter-pointer::before { left: -11px; border-right: 0; border-left: 11px solid ${used('ink')}; }
${m}[data-beyond='low'] .meter-pointer::before { left: 0; border-left: 0; border-right: 11px solid ${used('ink')}; }
${m}-ticks { position: absolute; inset: 0; }
${m}-ticks > .meter-tick {
  position: absolute; left: calc(var(--at) * 1%); top: -3px; width: 1.5px; margin-left: -0.75px; height: 22px;
  background: ${used('ink')}; box-shadow: 0 0 0 1px ${used('paper')};
}
/* A line the answer gave a color is one to notice, such as a red line. */
${m}-ticks > .meter-tick[data-paint] { width: 3px; margin-left: -1.5px; }
${m}-scale:has(> .meter-marks[data-list]) .meter-tick { height: 18px; }
${m}-scale > .meter-marks { grid-column: 2; grid-row: 3; position: relative; height: 18px; margin-top: 9px; }
${m}-scale > .meter-marks:empty { height: 0; }
${m}-scale .meter-mark {
  position: absolute; top: 0; display: flex; gap: 4px; box-sizing: border-box; padding-inline: 3px;
  ${small}; line-height: 18px; white-space: nowrap; background: ${used('paper')};
}
${m}-mark i { display: none; background-color: ${used('ink')}; }
${m}-mark b { flex: none; font-weight: 400; color: ${used('muted')}; }
${m}-mark :empty:not(i) { display: none; }
/* Names without room at their places: in order, each after a piece of its tick, on as many lines as they take. */
${m} > .meter-marks[data-list], ${m}-scale > .meter-marks[data-list] { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 2px 16px; height: auto; margin-top: 7px; }
${m} [data-list] .meter-mark { position: static; display: block; max-width: 100%; padding: 0; ${small}; line-height: 1.5; background: none; white-space: normal; overflow-wrap: anywhere; }
${m} [data-list] .meter-mark i { display: inline-block; width: 3px; height: 0.95em; margin-inline-end: 6px; vertical-align: -0.12em; }
${m} [data-list] .meter-mark b { margin-inline-start: 4px; }
/* A dial. The drawing has one size. Its names are words of the page. */
${m}-dial { position: relative; height: 162px; }
${m}-face { position: absolute; left: 50%; top: 0; width: 220px; height: 100%; margin-left: -110px; overflow: visible; }
${m}-face path { fill: none; stroke-width: 12; }
${m}-face .meter-arc { stroke: ${used('tint')}; }
${m}-face .meter-fill { stroke: ${used('mark')}; }
${m}-face .meter-tick { stroke: ${used('ink')}; stroke-width: 1.5; }
${m}-face .meter-tick[data-paint] { stroke-width: 3.5; }
${m}-face .meter-halo { stroke: ${used('paper')}; stroke-width: 7.5; stroke-linecap: round; }
${m}-face .meter-hand { stroke: ${used('ink')}; stroke-width: 3.5; stroke-linecap: round; }
${m}-face .meter-past { display: none; fill: ${used('ink')}; stroke: ${used('paper')}; stroke-width: 1.5; stroke-linejoin: round; paint-order: stroke; }
${m}[data-beyond] .meter-past { display: inline; }
${m}[data-beyond='low'] .meter-past { transform: scaleX(-1); }
${m}-dial > .meter-value { position: absolute; left: 50%; top: calc(var(--cy, 92) * 1px); display: grid; justify-items: center; transform: translate(-50%, -56%); line-height: 1.15; text-align: center; white-space: nowrap; }
${m}-dial > .meter-value b { font-size: 1.9em; letter-spacing: -0.03em; }
${m}-dial :is(.meter-end, .meter-mark) { position: absolute; top: calc((var(--cy, 92) + var(--y, 0)) * 1px); }
${m}-dial > .meter-end { transform: translateX(-50%); }
/* Two lines at most beside a dial. The words have all of it. */
${m}-dial .meter-mark { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; ${small}; line-height: 15px; overflow-wrap: break-word; }
${m}-dial .meter-mark b { margin-inline-start: 0.3em; }
${m}-dial .meter-mark[data-side='left'] { transform: translate(-100%, -50%); text-align: end; }
${m}-dial .meter-mark[data-side='right'] { transform: translateY(-50%); }
${m}-dial .meter-mark[data-side='top'] { transform: translate(-50%, -100%); white-space: nowrap; }
/* Parts of an amount. */
${m}[data-kind='stack'] .meter-scale { display: block; }
${m}[data-kind='stack'] .meter-track { height: 16px; }
${m} :is(.meter-part, .meter-entry i)[data-series] { background-color: var(--series); }
/* More parts than colors: the same colors again, paler each time. */
${[58, 34, 20].map((share, i) => `${m} :is(.meter-part, .meter-entry i)[data-series][data-shade='${i + 1}'] { background-color: color-mix(in srgb, var(--series) ${share}%, ${used('paper')}); }`).join('\n')}
${m}-sum { flex: none; max-width: 100%; font-size: max(13px, 0.8125em); font-weight: 400; color: ${used('muted')}; }
${m}-sum b { font-size: 1.25em; font-weight: 700; color: ${used('ink')}; }
/* Past what there is room for. The stripes say so without the color. */
${m}-over, ${m}-cap { display: none; position: absolute; }
${m}-track[data-over] :is(.meter-over, .meter-cap) { display: block; }
${m}-over {
  top: 0; height: 100%; border-radius: 0 4px 4px 0; background-color: var(--meter-bad);
  background-image: repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, ${used('paper')} 45%, transparent) 4px 6px);
}
${m}-cap { top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: ${used('ink')}; box-shadow: 0 0 0 1.5px ${used('paper')}; }
${m}-names { position: relative; height: 2.5em; margin-top: 5px; overflow: hidden; ${small}; line-height: 1.25; }
/* Measured where it is not shown, so it comes back when there is room. */
${m}-names[data-none] { height: 0; margin: 0; overflow: hidden; }
${m}-name { position: absolute; top: 0; display: grid; padding-left: 1px; white-space: nowrap; }
${m}-name[data-off] { visibility: hidden; }
${m}-name span { color: ${used('muted')}; }
${m}-name b, ${m}-entry b { font-weight: 600; }
/* The number of a part, over it and in the key. */
${m}-tags { position: relative; height: 16px; margin-bottom: 3px; }
${m}-tags:empty, ${m}-tag:empty { display: none; }
${m}-tag { display: inline-block; width: 16px; height: 16px; box-sizing: border-box; border: 1px solid ${used('muted')}; border-radius: 8px; font-size: 11px; font-style: normal; font-weight: 600; line-height: 14px; letter-spacing: -0.03em; text-align: center; color: ${used('ink')}; }
${m}-tags > .meter-tag { position: absolute; top: 0; }
${m}-entry .meter-tag { margin-inline-end: 5px; }
${m}-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 8px; font-size: max(13px, 0.8125em); }
${m}-key:empty { display: none; }
${m}-entry i { display: inline-block; width: 10px; height: 10px; margin-inline-end: 6px; border-radius: 3px; }
${m}-entry b { margin-inline-start: 5px; font-variant-numeric: tabular-nums; }
@media (forced-colors: active) {
  ${m} { --meter-good: var(--tp-answer-ui-good-used, Highlight); --meter-warn: var(--tp-answer-ui-warn-used, GrayText); --meter-bad: var(--tp-answer-ui-bad-used, CanvasText); --meter-info: var(--tp-answer-ui-info-used, LinkText); }
  ${m} :is(.meter-zones, .meter-zones > *, .meter-over, .meter-cap, .meter-pointer, .meter-tick, .meter-entry i, .meter-mark i) { forced-color-adjust: none; }
  ${m}-zones { outline: 1px solid CanvasText; }
  ${m} [data-zone] b, ${m}-sum[data-over] b { color: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${m}-pointer, ${m}-scale > .meter-value { transition: left 0.18s ease-out; }
  ${m}-zones > * { transition: left 0.18s ease-out, width 0.18s ease-out; }
  ${m}-needle { transition: transform 0.18s ease-out; }
}
`;
