// Every actor has a lane. The lanes share the column down to a width that
// still holds a name, and past that the picture scrolls sideways in its own
// box. `--a` and `--b` are the lanes a row runs between, and all places are
// worked out from them here, so nothing is measured.
const view = '.tp-answer-ui-view';
const rows = `${view} .sequence-rows`;
const ink = 'var(--tp-answer-ui-ink-used)';
const paper = 'var(--tp-answer-ui-paper-used)';
const mark = 'var(--tp-answer-ui-mark-used)';
const line = 'var(--tp-answer-ui-line-used)';

// Lanes that cannot share the column are not squeezed: the picture scrolls
// anyway, so each gets the width a name and a few words need.
const roomy = [2, 3, 4, 5, 6]
  .map(
    (lanes) =>
      `@container (max-width: ${lanes * 64 - 0.02}px) { ${view} .sequence[data-lanes='${lanes}'] > :is(.sequence-actors, .sequence-box) { --lane: 88px; } }`
  )
  .join('\n');

/** The part of the default style sheet that sequences use. It is placed inside `answerUiStyles`. */
export const sequenceStyles = `${view} .sequence { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; container-type: inline-size; }
${view} .sequence-name { margin-bottom: 12px; font-weight: 600; }
${view} .sequence > :is(.sequence-actors, .sequence-box) { --lane: clamp(64px, calc(100cqw / var(--lanes)), 220px); --all: calc(var(--lanes) * var(--lane)); }
/* One actor alone has the room for what it tells itself. */
${view} .sequence[data-lanes='1'] > :is(.sequence-actors, .sequence-box) { --lane: min(100cqw, 320px); }
${roomy}
/* The names stay in sight while a long exchange scrolls past. */
${view} .sequence-actors {
  position: sticky; top: 0; z-index: 1; display: flex; margin: 0; padding: 0 max(0px, calc((100% - var(--all)) / 2)) 6px; overflow: hidden; list-style: none;
  background: ${paper};
}
${view} .sequence-actors li {
  flex: 0 0 calc(var(--lane) - 4px); display: grid; align-content: center; box-sizing: border-box; margin: 0 2px; padding: 7px 3px; border-radius: var(--tp-answer-ui-radius-used);
  box-shadow: inset 0 0 0 1px ${line}; font-size: max(12px, 0.8em); font-weight: 650; line-height: 1.2; text-align: center; overflow-wrap: anywhere;
  background: var(--tp-answer-ui-tint-used);
}
${view} .sequence-box { overflow: auto hidden; }
/* More to see at the end. */
${view} .sequence:has(> .sequence-box[data-more]) > :is(.sequence-actors, .sequence-box:not(:focus-visible)) { mask-image: linear-gradient(to left, #0000, #000 32px); }
${view} .sequence-field { position: relative; width: var(--all); min-height: 28px; margin-inline: auto; }
${view} .sequence-lives { position: absolute; inset: 0; pointer-events: none; }
${view} .sequence-lives span { position: absolute; top: 0; bottom: 0; left: calc((var(--at) + 0.5) * var(--lane) - 0.5px); border-left: 1px dashed color-mix(in srgb, var(--tp-answer-ui-muted-used) 65%, ${paper}); }
${rows} { position: relative; display: grid; gap: 2px; margin: 0; padding: 4px 0 12px; list-style: none; font-size: max(12.5px, 0.8125em); line-height: 1.3; }
${rows} li { --mid: calc((var(--a) + var(--b) + 1) / 2 * var(--lane)); --span: calc((var(--b) - var(--a)) * var(--lane)); padding: 5px 0 7px; border-radius: var(--tp-answer-ui-radius-used); }
${rows} li[data-press] { cursor: pointer; }
/* The words stand over their arrow, all of them, on as many lines as they take. Between two close lanes they may be wider than it, a long message more so, and never leave the picture. */
${rows} .words {
  --w: max(calc(var(--span) - 14px), min(var(--least, 9.5em), 100%));
  display: block; box-sizing: border-box; width: var(--w); margin: 0 0 3px clamp(0px, calc(var(--mid) - var(--w) / 2), calc(100% - var(--w))); text-align: center;
}
${rows} li[data-long] { --least: 17em; }
${rows} .words:has(> span:empty) { display: none; }
/* They stand on one plate of paper, so a lane they cross runs behind them and never through them. */
${rows} .words > span { display: inline-block; box-sizing: border-box; max-width: 100%; padding: 1px 4px; border-radius: 4px; background: ${paper}; overflow-wrap: anywhere; text-wrap: balance; vertical-align: top; }
${rows} .arrow { display: block; position: relative; box-sizing: border-box; width: var(--span); height: 9px; margin-left: calc((var(--a) + 0.5) * var(--lane)); color: color-mix(in srgb, ${ink} 78%, ${paper}); }
${rows} .arrow::before { content: ''; position: absolute; top: 3.75px; left: 0; right: 0; border-top: 1.5px solid; }
${rows} .arrow::after { content: ''; position: absolute; top: 0; right: 0; width: 9px; height: 9px; background: currentColor; clip-path: polygon(0 0, 100% 50%, 0 100%); }
${rows} [data-way='right'] .arrow::before { right: 5px; }
${rows} [data-way='left'] .arrow::before { left: 5px; }
${rows} [data-way='left'] .arrow::after { right: auto; left: 0; transform: scaleX(-1); }
/* A reply: a broken line with an open head. */
${rows} [data-kind='reply'] .arrow::before { left: 1px; right: 1px; border-top-style: dashed; }
${rows} [data-kind='reply'] .arrow::after { top: 1px; right: 1.5px; width: 6px; height: 6px; clip-path: none; background: none; border: solid; border-width: 1.5px 1.5px 0 0; transform: rotate(45deg); }
${rows} [data-kind='reply'][data-way='left'] .arrow::after { right: auto; left: 1.5px; transform: rotate(-135deg); }
/* An actor that sends to itself: a loop beside its line, with the words next to it. */
${rows} li[data-way^='self'] { display: flex; align-items: center; }
${rows} [data-way^='self'] .arrow { order: -1; flex: none; width: 26px; height: 24px; border: 1.5px solid; border-left: 0; border-radius: 0 9px 9px 0; }
${rows} [data-way^='self'] .arrow::before { content: none; }
${rows} [data-way^='self'] .arrow::after { top: auto; bottom: -5.25px; right: auto; left: -1px; transform: scaleX(-1); }
${rows} [data-way^='self'] .words { flex: 1 1 0; width: auto; min-width: 0; margin: 0 6px 0 8px; text-align: start; }
${rows} li[data-way='self-left'] { flex-direction: row-reverse; }
${rows} [data-way='self-left'] .arrow { margin-left: 0; margin-right: calc((var(--lanes) - var(--a) - 0.5) * var(--lane)); border-left: 1.5px solid; border-right: 0; border-radius: 9px 0 0 9px; }
${rows} [data-way='self-left'] .arrow::after { left: auto; right: -1px; transform: none; }
${rows} [data-way='self-left'] .words { margin: 0 8px 0 6px; text-align: end; }
${rows} [data-kind='reply'][data-way^='self'] .arrow { border-style: dashed; }
${rows} [data-kind='reply'][data-way='self'] .arrow { border-left: 0; }
${rows} [data-kind='reply'][data-way='self-left'] .arrow { border-right: 0; }
${rows} [data-kind='reply'][data-way^='self'] .arrow::after { top: auto; bottom: -3.75px; left: 0.5px; transform: rotate(-135deg); }
${rows} [data-kind='reply'][data-way='self-left'] .arrow::after { left: auto; right: 0.5px; transform: rotate(45deg); }
/* A note lies over the lanes of its actors. */
${rows} [data-kind='note'] .words {
  width: calc(var(--span) - 12px); margin: 0 0 0 calc(var(--a) * var(--lane) + 6px); padding: 8px 12px; border-radius: var(--tp-answer-ui-radius-used);
  background: var(--tp-answer-ui-tint-used); box-shadow: inset 0 0 0 1px ${line};
}
${rows} [data-kind='note'] .words > span { display: block; padding: 0; background: none; }
${rows} [data-kind='note'] .arrow { display: none; }
/* What happens now, and what has not happened yet, which is quieter and still easy to read. */
${rows} li[data-at='next'] { color: color-mix(in srgb, ${ink} 74%, ${paper}); }
${rows} li[data-at='next'] .arrow { color: color-mix(in srgb, ${ink} 55%, ${paper}); }
${rows} li[data-at='next'][data-kind='note'] .words { background: color-mix(in srgb, var(--tp-answer-ui-tint-used) 50%, ${paper}); }
${rows} li[data-at='now'] { background: color-mix(in srgb, ${mark} 15%, ${paper}); box-shadow: inset 0 0 0 1px color-mix(in srgb, ${mark} 60%, ${paper}); }
${rows} [data-at='now'] .words { font-weight: 650; }
${rows} [data-at='now']:not([data-kind='note']) .words > span { background: none; }
${rows} [data-at='now'] .arrow { color: ${ink}; }
${view} .sequence-steps { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; }
${view} .sequence-steps button { padding: 8px 12px; font-size: max(13px, 0.875em); color: ${ink}; background: var(--tp-answer-ui-tint-used); box-shadow: inset 0 0 0 1px ${line}; }
${view} .sequence-step { min-width: 0; font-size: max(13px, 0.8125em); text-align: center; }
${view} .sequence-step b { font-weight: 600; font-variant-numeric: tabular-nums; }
${view} .sequence-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  ${view} .sequence-actors li, ${rows} [data-kind='note'] .words { outline: 1px solid CanvasText; outline-offset: -1px; }
  ${rows} .arrow { color: CanvasText; }
  ${rows} li[data-at='next'], ${rows} li[data-at='next'] .arrow { color: GrayText; }
  ${rows} li:not([data-kind='reply']) .arrow::after { forced-color-adjust: none; background: CanvasText; }
  ${rows} li[data-at='next']:not([data-kind='reply']) .arrow::after { background: GrayText; }
  ${rows} li[data-at='now'] { outline: 2px solid Highlight; outline-offset: -2px; }
  ${view} .sequence-steps button { box-shadow: none; outline: 1px solid ButtonText; outline-offset: -1px; color: ButtonText; background: ButtonFace; }
  ${view} .sequence-steps button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
}
@media (prefers-reduced-motion: no-preference) {
  ${rows} li, ${rows} .arrow { transition: color 0.2s ease-out, background-color 0.2s ease-out; }
  ${view} .sequence-box { scroll-behavior: smooth; }
}
`;
