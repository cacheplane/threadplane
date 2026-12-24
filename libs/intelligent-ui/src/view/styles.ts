// The look of the default renderer. Six tokens theme it. Each defaults to
// the chat theme of the page, React (`--tp-chat-*`) or Angular
// (`--tplane-chat-*`), and then to Threadplane's own colors. Nothing a model
// writes reaches a style sheet.
const token = (name: string, react: string, angular: string, color: string) =>
  `var(--tp-answer-${name}, var(--tp-chat-${react}, var(--tplane-chat-${angular}, ${color})))`;

/** The style sheet of the default renderer, scoped to `.tp-answer` and `.tp-answer-view`. */
export const answerStyles = `
.tp-answer, .tp-answer-view {
  --tp-answer-ink-used: ${token('ink', 'text', 'text', '#15253e')};
  --tp-answer-paper-used: ${token('paper', 'surface', 'surface', '#fff')};
  --tp-answer-signal-used: var(--tp-answer-signal, var(--tp-chat-accent, var(--a2ui-primary, var(--tplane-chat-primary, #ffaf00))));
  --tp-answer-on-signal-used: var(--tp-answer-on-signal, var(--tp-chat-on-accent, var(--a2ui-on-primary, var(--tplane-chat-on-primary, #15253e))));
  --tp-answer-muted-used: ${token('muted', 'muted', 'text-muted', '#606e82')};
  --tp-answer-tint-used: ${token('tint', 'surface-alt', 'surface-alt', '#e6ebf2')};
}
.tp-answer { display: block; margin-block: 12px; color: var(--tp-answer-ink-used); }
.tp-answer-view {
  display: flex; flex-wrap: wrap; gap: 12px; align-items: center;
  color: var(--tp-answer-ink-used); font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
}
.tp-answer-view > [data-node] > * { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; }
.tp-answer-view label, .tp-answer-view [data-range] {
  display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 10px;
  padding: 14px 16px 10px; border-radius: 12px; font-weight: 600;
  background: var(--tp-answer-tint-used); color: var(--tp-answer-ink-used);
}
.tp-answer-view label.choice { padding-block: 11px; grid-template-columns: minmax(0, 1fr) minmax(0, 48%); }
.tp-answer-view output { font-size: 1.35em; }
.tp-answer-view input[type='range'] {
  grid-column: 1 / -1; width: 100%; height: 30px; margin: 0; cursor: pointer; border-radius: 8px;
  accent-color: var(--tp-answer-signal-used);
}
.tp-answer-view .choice select, .tp-answer-view .choice input { justify-self: end; }
.tp-answer-view .choice input { width: 20px; height: 20px; cursor: pointer; accent-color: var(--tp-answer-signal-used); }
.tp-answer-view select {
  font: inherit; max-width: 100%; padding: 7px 9px; border-radius: 8px; cursor: pointer;
  color: inherit; background: var(--tp-answer-paper-used); border: 1px solid var(--tp-answer-muted-used);
}
.tp-answer-view button, .tp-answer__retry {
  font: inherit; font-weight: 600; min-height: 44px; min-width: 44px; padding: 10px 22px;
  border: 0; border-radius: 10px; cursor: pointer;
  color: var(--tp-answer-on-signal-used); background: var(--tp-answer-signal-used);
}
.tp-answer-view > [data-node] > button { width: auto; }
.tp-answer-view button:disabled { opacity: 0.55; cursor: default; }
.tp-answer-view :focus-visible, .tp-answer__retry:focus-visible { outline: 2px solid var(--tp-answer-ink-used); outline-offset: 2px; }
.tp-answer-view .metric, .tp-answer-view figcaption, .tp-answer-view .axis {
  display: flex; justify-content: space-between; align-items: center; gap: 12px;
}
.tp-answer-view .metric { flex-wrap: wrap; font-weight: 600; }
.tp-answer-view .metric b { font-size: 1.9em; line-height: 1.15; letter-spacing: -0.03em; }
.tp-answer-view strong { font-weight: 500; }
.tp-answer-view figure { padding: 16px 0 0; border-top: 1px solid var(--tp-answer-tint-used); }
.tp-answer-view figcaption { font-weight: 600; margin-bottom: 14px; }
.tp-answer-view figcaption span, .tp-answer-view .axis, .tp-answer-view .ticks { font-size: 12px; font-weight: 400; color: var(--tp-answer-muted-used); }
.tp-answer-view .bars { display: grid; gap: 10px; }
.tp-answer-view .bar-row { display: grid; grid-template-columns: 26% minmax(0, 1fr) 23%; align-items: center; gap: 10px; font-size: 13px; }
.tp-answer-view .bar-row b { text-align: right; font-weight: 600; }
.tp-answer-view .track { height: 12px; position: relative; border-radius: 3px; background: var(--tp-answer-tint-used); }
.tp-answer-view .track::before { content: ''; position: absolute; left: var(--zero); top: -2px; bottom: -2px; width: 1px; background: var(--tp-answer-muted-used); }
.tp-answer-view .track span { position: absolute; top: 0; height: 100%; border-radius: 3px; background: var(--tp-answer-signal-used); }
.tp-answer-view .track span.negative { background: var(--tp-answer-ink-used); }
.tp-answer-view .plot { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; padding-right: 6px; }
.tp-answer-view .ticks { display: flex; flex-direction: column; justify-content: space-between; text-align: right; }
.tp-answer-view .field { position: relative; height: 134px; margin: 7px 0; border-block: 1px solid var(--tp-answer-tint-used); }
.tp-answer-view .field svg { width: 100%; height: 100%; overflow: visible; }
.tp-answer-view .field polyline, .tp-answer-view .field line { fill: none; stroke: var(--tp-answer-signal-used); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
.tp-answer-view .field line { stroke: var(--tp-answer-muted-used); stroke-width: 1; }
.tp-answer-view .field polygon { fill: var(--tp-answer-tint-used); fill-opacity: 0.65; }
.tp-answer-view .dot { position: absolute; transform: translate(-50%, -50%); width: 9px; height: 9px; border-radius: 50%; background: var(--tp-answer-signal-used); border: 1.5px solid var(--tp-answer-paper-used); }
.tp-answer-view .axis { grid-column: 2; }
.tp-answer-view details { margin-top: 10px; font-size: 13px; }
.tp-answer-view summary { cursor: pointer; font-weight: 550; }
.tp-answer-view table { border-collapse: collapse; }
.tp-answer-view th, .tp-answer-view td { padding: 10px 2px; border-bottom: 1px solid var(--tp-answer-tint-used); }
.tp-answer-view th { font-weight: 450; text-align: left; }
.tp-answer-view td { text-align: right; font-weight: 600; }
.tp-answer-view [data-primitive='grid'] { display: grid; gap: 8px; }
.tp-answer-view [data-primitive='row'], .tp-answer-view [data-primitive='stack'], .tp-answer-view [data-primitive='box'] { display: flex; flex-direction: column; gap: 12px; }
.tp-answer-view [data-primitive='row'] { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
/* Buttons alone in a row are one set of choices: keep them together. */
.tp-answer-view [data-primitive='row']:not(:has(> :not(button))) { justify-content: flex-start; gap: 8px; }
/* The first plain button leads. The ones after it, such as Reset, step back. */
.tp-answer-view [data-primitive='row'] > button:not([aria-pressed]) ~ button:not([aria-pressed]) { color: var(--tp-answer-ink-used); background: var(--tp-answer-tint-used); }
.tp-answer-view [data-primitive='box'] { padding: 16px; border-radius: 14px; background: var(--tp-answer-tint-used); }
.tp-answer-view [data-primitive='input'] { min-width: 0; margin: 0; padding: 10px 12px; gap: 6px; font-size: 14px; }
.tp-answer-view [data-primitive='grid'] button { min-width: 0; width: 100%; padding: 8px 4px; }
.tp-answer-view button[aria-pressed='false'] { color: var(--tp-answer-ink-used); background: var(--tp-answer-tint-used); }
.tp-answer-view [data-size='large'] { font-size: clamp(20px, 3vw, 27px); font-weight: 650; letter-spacing: -0.025em; }
.tp-answer-view [data-size='small'] { font-size: 13px; }
.tp-answer-view .primitive-view svg { display: block; width: 100%; height: auto; max-height: 330px; }
.tp-answer-view .primitive-view svg text { font: 500 12px/1 system-ui, sans-serif; }
.tp-answer-view [data-pointer] { touch-action: none; user-select: none; cursor: grab; }
.tp-answer-view svg[data-pointer] { cursor: crosshair; }
.tp-answer-view [data-pointer]:active { cursor: grabbing; }
.tp-answer-view svg [role='button'] { cursor: pointer; }
${['ink', 'paper', 'signal', 'muted', 'tint']
  .map(
    (name) => `.tp-answer-view [data-fill='${name}'] { fill: var(--tp-answer-${name}-used); }
.tp-answer-view [data-stroke='${name}'] { stroke: var(--tp-answer-${name}-used); }
.tp-answer-view [data-tone='${name}'] { color: var(--tp-answer-${name}-used); }`
  )
  .join('\n')}
.tp-answer__status { margin: 0 0 8px; color: var(--tp-answer-muted-used); }
.tp-answer__skeleton {
  height: 96px; border-radius: 12px; background: var(--tp-answer-tint-used);
  animation: tp-answer-pulse 1.4s ease-in-out infinite;
}
@keyframes tp-answer-pulse { 50% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) { .tp-answer__skeleton { animation: none; } }
`;

/**
 * Add the style sheet to a document once. The ready-made components call
 * this when they mount, and do nothing when the document already has an
 * element marked `data-tp-answer`. A Content Security Policy that forbids
 * inline styles blocks the element they would add. Then do one of two things
 * before the first block mounts: call this yourself with the `nonce` your
 * policy allows, or serve `answerStyles` from your own style sheet and mark
 * its `<link>` with `data-tp-answer`.
 */
export function installAnswerStyles(
  doc: Document = document,
  options: { readonly nonce?: string } = {}
) {
  if (doc.head.querySelector('[data-tp-answer]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-tp-answer', '');
  if (options.nonce) style.nonce = options.nonce;
  style.textContent = answerStyles;
  doc.head.append(style);
}
