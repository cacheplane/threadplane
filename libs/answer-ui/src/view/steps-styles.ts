const steps = `.tp-answer-ui-view [data-primitive='steps']`;
const step = `${steps} .steps-list .step`;
const good = 'var(--tp-answer-ui-good-used)';
// Muted alone falls below text contrast on a tinted step.
const quiet = 'color-mix(in srgb, var(--tp-answer-ui-muted-used) 65%, var(--tp-answer-ui-ink-used))';
const off = `:is(:disabled, [aria-disabled='true'])`;

/** Step rows share a grid across static text, buttons and checkboxes. */
export const stepsStyles = `${steps} {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
  padding: 12px 16px;
  box-sizing: border-box;
  border-radius: var(--tp-answer-ui-radius-used);
  box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used);
  color: var(--tp-answer-ui-ink-used);
  background: var(--tp-answer-ui-tint-used);
}
${steps} .steps-label { font-weight: 600; }
/* Align the markers with the title while keeping the entire row clickable. */
${steps} .steps-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  margin: 0 -8px;
  padding: 0;
  list-style: none;
}
${steps} .steps-list > li { position: relative; margin: 0; padding: 0; }
${steps} .steps-list > li::marker { content: none; }
${step} {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: baseline;
  column-gap: 12px;
  width: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 8px;
  box-sizing: border-box;
  font: inherit;
  text-align: start;
  border: 0;
  border-radius: var(--tp-answer-ui-radius-used);
  color: var(--tp-answer-ui-ink-used);
  background: none;
  box-shadow: none;
}
${step}:is(button, label) { min-height: 44px; }
${steps} .step-mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  box-sizing: border-box;
  border-radius: var(--tp-answer-ui-radius-used);
  font-size: max(12px, 0.8125em);
  font-weight: 600;
  line-height: 1;
  color: ${quiet};
  border: 1px solid color-mix(in srgb, var(--tp-answer-ui-muted-used) 60%, var(--tp-answer-ui-tint-used));
}
${steps} .step-words { min-width: 0; }
${steps} .step-text, ${steps} .step-detail { display: block; overflow-wrap: break-word; }
${steps} .step-detail { margin-top: 4px; font-size: max(12px, 0.8125em); font-weight: 400; color: ${quiet}; }
${steps} .step-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
${steps} [hidden] { display: none; }
${steps} [data-done] .step-mark { font-size: max(13px, 0.875em); font-weight: 700; color: ${good}; border-color: ${good}; }
${steps} [data-current] > .step { background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
${steps} [data-current] .step-text { font-weight: 600; }
${steps} [data-current] .step-mark { font-size: max(12px, 0.8125em); font-weight: 700; color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used); border-color: var(--tp-answer-ui-ink-used); }
${step}:is(button) { cursor: pointer; }
${step}:is(button):active { transform: none; }
${step}:is(button)${off} { cursor: default; color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none; }
${steps} [data-current] > button.step${off} { background: var(--tp-answer-ui-paper-used); }
${step}:focus-visible { outline-offset: -2px; }
${step}:is(label) { align-items: start; cursor: pointer; font-weight: inherit; }
${step}:is(label):has(:disabled) { cursor: default; color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none; }
${steps} [data-current] > label.step:has(:disabled) { background: var(--tp-answer-ui-paper-used); }
${steps} .step > input { justify-self: center; width: 20px; height: 20px; margin: 1px 0 0; cursor: inherit; accent-color: var(--tp-answer-ui-signal-used); }
@supports (height: 1lh) {
  ${steps} .step > input { margin-top: calc((1lh - 20px) / 2); }
}
${steps} li[data-done] > label.step .step-text { color: ${quiet}; }
${steps} .steps-count { margin: 0; padding-inline-start: 36px; font-size: max(12px, 0.8125em); color: ${quiet}; }
@media (hover: hover) {
  ${step}:is(button):not(${off}):hover, ${step}:is(label):not(:has(:disabled)):hover { background: color-mix(in srgb, var(--tp-answer-ui-paper-used) 55%, transparent); }
  ${steps} [data-current] > .step.step:hover { background: var(--tp-answer-ui-paper-used); }
}
@media (forced-colors: active) {
  ${steps} { border: 1px solid CanvasText; }
  ${steps} [data-current] > .step { outline: 2px solid CanvasText; outline-offset: -2px; }
  ${steps} .step-mark, ${steps} [data-done] .step-mark { color: CanvasText; border-color: CanvasText; }
  ${steps} [data-current] .step-mark { forced-color-adjust: none; color: Canvas; background: CanvasText; }
  ${steps} .step-detail, ${steps} .steps-count, ${steps} li[data-done] > label.step .step-text { color: CanvasText; }
  ${step}:is(button) { forced-color-adjust: auto; }
}
@media (prefers-reduced-motion: no-preference) {
  ${step} { transition: background-color 0.16s ease-out; }
  ${steps} .step-mark { transition: background-color 0.16s ease-out, color 0.16s ease-out, border-color 0.16s ease-out; }
}
`;
