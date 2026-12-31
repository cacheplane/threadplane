import { badgeStyles } from './badge-styles.js';
import { cardStyles, cardWordStyles } from './card-styles.js';
import { chartStyles } from './chart-styles.js';
import { choiceStyles } from './choice-styles.js';
import { tones } from './color.js';
import { detailsStyles } from './details-styles.js';
import { factsStyles } from './facts-styles.js';
import { metricStyles } from './metric-styles.js';
import { noteStyles } from './note-styles.js';
import { offStyles } from './off-styles.js';
import { rangeStyles } from './range-styles.js';
import { tableMarkStyles, tableStyles } from './table-styles.js';
import { tagStyles } from './tag-styles.js';
import { timeStyles } from './time-styles.js';
import { readable, relative, tokenStyles } from './token-styles.js';

// Register component rules after shared controls so they can override defaults.
const partStyles = [
  metricStyles,
  tableMarkStyles,
  timeStyles,
  noteStyles,
  badgeStyles,
  factsStyles,
  detailsStyles,
  choiceStyles,
  tagStyles,
].join('');
const toneNames = Object.keys(tones);

const plain = `button:not([aria-pressed], [data-primitive='box'])`;

/** The style sheet of the default renderer, scoped to `.tp-answer-ui` and `.tp-answer-ui-view`. */
export const answerUiStyles = `
/* Reserve space while streaming. The chat host supplies its own progress indicator. */
${tokenStyles}.tp-answer-ui { display: block; position: relative; margin-block: var(--ds-space-3, 12px); color: var(--tp-answer-ui-ink-used); }
.tp-answer-ui[aria-busy='true']:not([data-phase='closed']) { min-height: 96px; }
.tp-answer-ui[aria-busy='true']:not([data-phase='closed'], chat-message[data-streaming='true'] *):has(> .tp-answer-ui-view)::after {
  content: ''; position: absolute; bottom: -9px; width: 30px; height: 6px; color: var(--tp-answer-ui-muted-used);
  background: radial-gradient(circle, currentColor 2.5px, #0000 3px) 0 / 10px 6px;
}
.tp-answer-ui-view {
  position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ds-space-3, 12px); align-items: start; min-width: 0;
  color: var(--tp-answer-ui-ink-used); font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
.tp-answer-ui, .tp-answer-ui-view {
  font-family: var(--tp-answer-ui-sans-used);
  font-size: var(--tp-chat-font-size-base, var(--tplane-chat-font-size, var(--ds-body-size, 1rem)));
  line-height: 1.5;
  --tp-answer-ui-field-edge: color-mix(in srgb, var(--tp-answer-ui-muted-used) 86%, var(--tp-answer-ui-paper-used));
  --tp-answer-ui-focus: var(--tp-chat-focus-ring, var(--tplane-chat-focus-ring, var(--tp-answer-ui-ink-used)));
}
.tp-answer-ui-view :is(svg, figure) { --tp-answer-ui-tint-used: var(--tp-answer-ui-tint, var(--tp-answer-ui-line-used)); }
.tp-answer-ui-view > [data-node] > * { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
/* Allow intrinsic content to shrink in a host grid. */
.tp-answer-ui-view :is([data-node], .primitive-view) > :is(.sheet, [data-primitive='table']), .tp-answer-ui-view > [data-node] > .primitive-view:has(> div:only-child) { display: grid; grid-template-columns: minmax(0, 1fr); }
.tp-answer-ui-view :is(label, [data-range], [data-primitive='choice'], .steps, .player), .tp-answer-ui:has(> .tp-answer-ui__status) {
  gap: var(--ds-space-2, 8px); padding: var(--ds-space-3, 12px) var(--ds-space-4, 16px); border-radius: var(--tp-answer-ui-radius-used);
  box-sizing: border-box; box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used);
  background: var(--tp-answer-ui-tint-used); color: var(--tp-answer-ui-ink-used);
}
.tp-answer-ui-view label, .tp-answer-ui-view [data-range] {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; font-weight: 600;
}
.tp-answer-ui-view .choice, .tp-answer-ui:has(> .tp-answer-ui__status) {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
}
/* Wrap the field before breaking the label. */
.tp-answer-ui-view .choice:not(.words) > span { flex: 1 1 5em; min-width: 0; overflow-wrap: break-word; }
${rangeStyles}.tp-answer-ui-view .choice select, .tp-answer-ui-view .choice input { justify-self: end; min-width: 0; }
.tp-answer-ui-view .choice input { width: 20px; height: 20px; cursor: pointer; accent-color: var(--tp-answer-ui-signal-used); }
.tp-answer-ui-view .choice input:where([type='number'], [type='text'], [type='time']), .tp-answer-ui-view select {
  height: auto; min-height: 36px; padding: 6px 8px; box-sizing: border-box;
  font: inherit; font-weight: 500; border-radius: var(--ds-radius-sm, 6px);
  color: inherit; background: var(--tp-answer-ui-paper-used); border: 1px solid var(--tp-answer-ui-field-edge);
}
.tp-answer-ui-view .choice input:where([type='number'], [type='text']) {
  width: 100%; max-width: max(9em, var(--long, 0) * 1ch + 3.5em); text-align: end; cursor: text;
}
.tp-answer-ui-view label.words { display: grid; grid-template-columns: minmax(0, 1fr); }
.tp-answer-ui-view [data-primitive='row'] > .words { flex: 1 1 12em; }
.tp-answer-ui-view [data-primitive='row'] > label.choice:has(> input[type='checkbox']) {
  display: grid; padding-inline: var(--ds-space-3, 12px);
}
.tp-answer-ui-view .choice > input[type='checkbox'] { margin: 0; }
.tp-answer-ui-view [data-primitive='row'] > :is([data-primitive='input'], [data-primitive='select']):not(.words, :has([type='checkbox'])) { flex: 1 1 8em; min-width: auto; overflow-wrap: break-word; }
/* Align adjacent fields even when just one caption wraps. */
.tp-answer-ui-view [data-primitive='row'] > label.choice:not(:only-child, :has([type='checkbox'])) {
  display: grid; grid-template-columns: minmax(0, 1fr); align-self: stretch; align-content: space-between;
}
.tp-answer-ui-view [data-primitive='row'] > label.choice > :is(input:not([type='checkbox']), select) { width: 100%; max-width: 100%; }
.tp-answer-ui-view .words input[type='text'] { max-width: none; min-height: max(44px, var(--ds-control-lg, 44px)); font-size: max(16px, 1em); text-align: start; }
.tp-answer-ui-view figure[data-primitive='chart'] { width: 100%; margin: 0; box-sizing: border-box; }
/* Position validation feedback without shifting the input. */
.tp-answer-ui-view .tp-answer-ui__notice {
  position: absolute; z-index: 2; box-sizing: border-box; width: max-content; max-width: min(100%, 27em); padding: 6px 12px;
  font-size: max(13px, 0.8125em); font-weight: 450; line-height: 1.4; text-align: start; text-wrap: balance; pointer-events: none; border-radius: var(--tp-answer-ui-radius-used);
  color: var(--tp-answer-ui-ink-used); background: var(--tp-answer-ui-paper-used);
  border: 1px solid color-mix(in srgb, var(--tp-answer-ui-muted-used) 55%, var(--tp-answer-ui-paper-used)); box-shadow: 0 3px 10px rgb(0 0 0 / 0.14);
  opacity: 0;
}
.tp-answer-ui-view .tp-answer-ui__notice[data-shown] { opacity: 1; }
/* A condition that draws nothing leaves no gap. */
.tp-answer-ui-view [data-primitive='stack']:empty,
.tp-answer-ui-view .primitive-view:has(> [data-primitive='stack']:only-child:empty) { display: none; }
.tp-answer-ui-view select { max-width: 100%; cursor: pointer; }
/* A 16px minimum prevents zoom on focus in mobile browsers. */
@media (pointer: coarse) {
  .tp-answer-ui-view .choice :is(input, select) { font-size: max(16px, 1em); }
  .tp-answer-ui-view :is(select, input[type='number'], input[type='time'], label > input[type='range']) { min-height: max(44px, var(--ds-control-lg, 44px)); }
  .tp-answer-ui-view summary { padding-block: 12px; }
}
.tp-answer-ui-view button, .tp-answer-ui__retry {
  font: inherit; font-weight: 600; min-height: max(44px, var(--ds-control-lg, 44px)); min-width: 44px; padding: 10px 16px;
  border: 0; border-radius: var(--tplane-chat-radius-button, var(--tp-answer-ui-radius-used)); cursor: pointer;
  color: var(--tp-answer-ui-on-signal-used); background: var(--tp-answer-ui-signal-used);
}
.tp-answer-ui-view > [data-node] > button { width: auto; justify-self: start; }
.tp-answer-ui-view :focus-visible, .tp-answer-ui__retry:focus-visible { outline: 2px solid var(--tp-answer-ui-focus); outline-offset: 2px; }
@media (hover: hover) {
  .tp-answer-ui-view button:where(:hover:not(:disabled, [aria-disabled='true'], [data-primitive='box'])), .tp-answer-ui__retry:hover { filter: brightness(0.94); }
}
.tp-answer-ui-view button:where(:active:not(:disabled, [aria-disabled='true'], [data-primitive='box'])) { filter: brightness(0.88); }
.tp-answer-ui-view .metric, .tp-answer-ui-view figcaption, .tp-answer-ui-view .axis {
  display: flex; justify-content: space-between; align-items: center; gap: var(--ds-space-3, 12px);
}
.tp-answer-ui-view .metric { flex-wrap: wrap; row-gap: 4px; font-weight: 600; }
.tp-answer-ui-view .metric b { font-size: 1.75em; font-weight: 600; line-height: 1.15; letter-spacing: -0.025em; }
/* Keep later results subordinate to the first metric. */
.tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b { font-size: 1.35em; letter-spacing: -0.02em; }
.tp-answer-ui-view strong { font-weight: 500; }
.tp-answer-ui-view figure { margin: 0; min-width: 0; }
.tp-answer-ui-view figcaption { font-weight: 600; letter-spacing: -0.01em; margin-bottom: 12px; }
.tp-answer-ui-view figcaption span, .tp-answer-ui-view .axis, .tp-answer-ui-view .ticks { font-size: max(12px, 0.75em); font-weight: 400; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view figcaption span { flex: none; max-width: 50%; }
.tp-answer-ui-view .axis { position: relative; }
.tp-answer-ui-view .axis:has(.here) { padding-bottom: 1.5em; }
.tp-answer-ui-view .axis .between { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
.tp-answer-ui-view .axis .here { position: absolute; bottom: 0; white-space: nowrap; color: var(--tp-answer-ui-ink-used); }
${chartStyles}.tp-answer-ui-view details { margin-top: 12px; font-size: max(13px, 0.8125em); }
.tp-answer-ui-view summary { cursor: pointer; font-weight: 550; padding-block: 4px; }
${tableStyles}.tp-answer-ui-view [data-primitive='grid'] { display: grid; gap: var(--ds-space-2, 8px); }
.tp-answer-ui-view :is([data-primitive='stack'], [data-primitive='box']) {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ds-space-3, 12px);
}
.tp-answer-ui-view [data-primitive='row'] { display: flex; gap: var(--ds-space-3, 12px); align-items: center; justify-content: space-between; flex-wrap: wrap; }
.tp-answer-ui-view [data-primitive='row']:not(:has(> :not(button))) { justify-content: flex-start; gap: var(--ds-space-2, 8px); }
.tp-answer-ui-view [data-primitive='row']:has(> :nth-child(4):last-child):not(:has(> :not(${plain}))) {
  container: tp-answer-actions / inline-size; width: 100%;
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: stretch;
}
@container tp-answer-actions (max-width: 27em) {
  .tp-answer-ui-view button { grid-column: span 2; }
}
@container tp-answer-actions (max-width: 13em) {
  .tp-answer-ui-view button { grid-column: 1 / -1; }
}
.tp-answer-ui-view :is([data-primitive='row'], [data-primitive='box'], .metric) > * { max-width: 100%; }
/* Secondary actions and groups of peers share the neutral treatment. */
.tp-answer-ui-view button:where([data-primitive='row']:has(> [aria-pressed]) > ${plain}, [data-primitive='row']:has(> ${plain} ~ ${plain} ~ ${plain}) > ${plain}, [data-primitive='row'] > ${plain} ~ ${plain}) { color: var(--tp-answer-ui-ink-used); background: var(--tp-answer-ui-tint-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
${cardStyles}.tp-answer-ui-view button[aria-pressed='false'] { color: var(--tp-answer-ui-ink-used); background: var(--tp-answer-ui-tint-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
${offStyles}.tp-answer-ui-view [data-size='large'] { font-size: clamp(1.25em, 3vw, 1.7em); font-weight: 650; letter-spacing: -0.025em; }
.tp-answer-ui-view [data-size='small'] { font-size: max(12px, 0.8125em); }
.tp-answer-ui-view .primitive-view svg[data-primitive] { display: block; width: 100%; height: auto; aspect-ratio: 1 / var(--tall, 1); max-height: max(330px, 480px * var(--tall, 0)); }
.tp-answer-ui-view .primitive-view svg[data-primitive] text { --size: 1; font: 500 calc(var(--name, 12px) * var(--size) / var(--grown, 1))/1 var(--font-diagram, var(--tp-answer-ui-sans-used)); }
.tp-answer-ui-view .primitive-view svg[data-primitive] text[data-size='small'] { --size: 0.875; }
.tp-answer-ui-view .primitive-view svg[data-primitive] text[data-size='large'] { --size: 1.35; }
.tp-answer-ui-view .primitive-view svg[data-primitive] text[data-weight] { font-weight: 700; }
.tp-answer-ui-view .primitive-view svg[data-primitive] text[data-code] { font-family: var(--tp-answer-ui-mono-used); }
.tp-answer-ui-view span[data-primitive='text'][data-weight] { font-weight: 700; }
.tp-answer-ui-view span[data-primitive='text'][data-code] { font-family: var(--tp-answer-ui-mono-used); font-size: max(12px, 0.875em); white-space: pre-wrap; }
/* Names stay readable over a line or a dark shape. */
.tp-answer-ui-view svg text:is([data-fill='ink'], [data-fill='own'], [data-on]) { stroke: var(--halo, var(--tp-answer-ui-paper-used)); stroke-width: calc(3px / var(--grown, 1)); stroke-linejoin: round; paint-order: stroke; }
/* Use the underlying shape color to keep crossing strokes out of labels. */
.tp-answer-ui-view svg text[data-on] { fill: var(--words); stroke: var(--halo, none); }
@supports ${relative} {
  .tp-answer-ui-view svg text[data-asked] { fill: ${readable('var(--asked)', 'var(--behind)')}; }
}
.tp-answer-ui-view [data-pointer] { touch-action: none; user-select: none; cursor: grab; }
.tp-answer-ui-view svg[data-pointer] { cursor: crosshair; }
.tp-answer-ui-view [data-pointer]:active { cursor: grabbing; }
.tp-answer-ui-view svg [role='button'] { cursor: pointer; }
.tp-answer-ui-view [data-drag] { touch-action: none; user-select: none; -webkit-touch-callout: none; cursor: grab; }
/* A pale or a dark shape keeps an edge on any page. */
.tp-answer-ui-view svg :is([data-fill='own'], [data-fill='tint']):not(text, [data-stroke]) { stroke: color-mix(in srgb, var(--tp-answer-ui-ink-used) 30%, transparent); stroke-width: 1px; vector-effect: non-scaling-stroke; }
.tp-answer-ui-view [data-drag]:active { cursor: grabbing; }
.tp-answer-ui-view [data-drag='x'] { cursor: ew-resize; }
.tp-answer-ui-view [data-drag='y'] { cursor: ns-resize; }
/* Labels must not intercept dragging. */
.tp-answer-ui-view svg:has([data-drag]) text, .tp-answer-ui-view svg text[data-over] { pointer-events: none; }
.tp-answer-ui-view [data-drag]:not([data-stroke]) { stroke: var(--tp-answer-ui-paper-used); stroke-width: 2px; vector-effect: non-scaling-stroke; }
.tp-answer-ui-view [data-drag] { filter: drop-shadow(0 1.5px 1.5px rgb(0 0 0 / 0.45)); }
${['ink', 'paper', 'signal', 'muted', 'tint', ...toneNames]
  .map((name) => {
    const color = `var(--tp-answer-ui-${name === 'signal' ? 'mark' : name}-used)`;
    // As words the accent is darker on a light page, and lighter on a dark one. So is a color that means something.
    const words = name === 'signal' || toneNames.includes(name) ? `color-mix(in srgb, ${color} 60%, var(--tp-answer-ui-ink-used))` : color;
    return `.tp-answer-ui-view :is([data-fill='${name}'], [data-head='${name}']) { fill: ${color}; }
.tp-answer-ui-view [data-stroke='${name}'] { stroke: ${color}; }
.tp-answer-ui-view [data-tone='${name}'] { color: ${words}; }`;
  })
  .join('\n')}
${toneNames
  .map((name) => `.tp-answer-ui-view [data-paint='${name}'] { --paint: var(--tp-answer-ui-${name}-used); --on-paint: var(--tp-answer-ui-on-${name}-used); }`)
  .join('\n')}
${cardWordStyles}${partStyles}
/* Keep renderer descriptions and announcements in the accessibility tree. */
.tp-answer-ui-view :is(
  .tp-answer-ui__said, .series-name, .listing-said, .xy-said, .graph-words,
  .sequence-said, .timeline-said, .step-said, .map-said, .cell-said,
  .compass-words, .vectors-words, .runway-said, .player-said
), .tp-answer-ui-view .timeline-unit[data-off] {
  position: absolute; width: 1px; height: 1px; margin: 0; padding: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}
.tp-answer-ui__status { flex: 1 1 16em; margin: 0; overflow-wrap: anywhere; }
.tp-answer-ui__retry { overflow-wrap: anywhere; }
.tp-answer-ui__skeleton {
  position: relative; z-index: 0; display: grid; place-content: center; min-height: 96px; font-size: max(13px, 0.8125em); text-align: center;
  border-radius: var(--tp-answer-ui-radius-used); outline: 1px solid var(--tp-answer-ui-line-used);
}
.tp-answer-ui__skeleton::before {
  content: ''; position: absolute; z-index: -1; inset: 0; border-radius: inherit; background: var(--tp-answer-ui-tint-used);
}
@keyframes tp-answer-ui-pulse { 50% { opacity: 0.55; } }
/* Preserve system colors in forced-colors mode. */
@media (forced-colors: active) {
  .tp-answer-ui, .tp-answer-ui-view {
    --tp-answer-ui-ink-used: CanvasText; --tp-answer-ui-paper-used: Canvas; --tp-answer-ui-signal-used: Highlight; --tp-answer-ui-on-signal-used: HighlightText;
    --tp-answer-ui-mark-used: Highlight; --tp-answer-ui-on-mark-used: HighlightText; --tp-answer-ui-muted-used: GrayText; --tp-answer-ui-tint-used: color-mix(in srgb, CanvasText 25%, Canvas);
    ${toneNames.map((name) => `--tp-answer-ui-${name}-used: CanvasText; --tp-answer-ui-on-${name}-used: Canvas;`).join(' ')}
  }
  .tp-answer-ui-view { --tp-answer-ui-line-used: var(--tp-answer-ui-tint-used); }
  .tp-answer-ui-view :is(svg, figure) { --tp-answer-ui-tint-used: color-mix(in srgb, CanvasText 25%, Canvas); }
  .tp-answer-ui::after { forced-color-adjust: none; color: CanvasText !important; }
  .tp-answer-ui__status, .tp-answer-ui-view :is(figcaption span, .axis, .ticks, thead th, [data-tone]) { color: CanvasText; }
  .tp-answer-ui-view button, .tp-answer-ui__retry { forced-color-adjust: none; }
  .tp-answer-ui-view .track { outline: 1px solid CanvasText; }
  .tp-answer-ui-view [data-series='1'] { --series: CanvasText; }
  .tp-answer-ui-view [data-series='2'] { --series: GrayText; }
  .tp-answer-ui-view [data-series='3'] { --series: LinkText; }
  .tp-answer-ui-view path[data-fill]:not([data-stroke]) { stroke: Canvas; }
  .tp-answer-ui-view svg [data-fill='paper']:not(text, [data-stroke]) { stroke: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  .tp-answer-ui__skeleton::before, .tp-answer-ui::after { animation: tp-answer-ui-pulse 1.4s ease-in-out infinite; }
  .tp-answer-ui-view button { transition: background-color 0.16s ease-out, box-shadow 0.16s ease-out, transform 0.12s ease-out; }
  .tp-answer-ui-view button:active:not(:disabled, [aria-disabled='true']) { transform: scale(0.97); }
  .tp-answer-ui-view svg [data-fill] { transition: fill 0.2s ease-out; }
  .tp-answer-ui-view .track span { transition: left 0.18s ease-out, width 0.18s ease-out; }
  .tp-answer-ui-view .tp-answer-ui__notice { transition: opacity 0.15s ease-out; }
}
`;

/**
 * Add the style sheet to a document once. The ready-made components call
 * this when they mount, and do nothing when the document already has an
 * element marked `data-tp-answer-ui`. A Content Security Policy that forbids
 * inline styles blocks the element they would add. Then do one of two things
 * before the first block mounts: call this yourself with the `nonce` your
 * policy allows, or serve `answerUiStyles` from your own style sheet and mark
 * its `<link>` with `data-tp-answer-ui`.
 */
export function installAnswerUiStyles(
  doc: Document = document,
  options: { readonly nonce?: string } = {}
) {
  if (doc.head.querySelector('[data-tp-answer-ui]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-tp-answer-ui', '');
  if (options.nonce) style.nonce = options.nonce;
  style.textContent = answerUiStyles;
  doc.head.append(style);
}
