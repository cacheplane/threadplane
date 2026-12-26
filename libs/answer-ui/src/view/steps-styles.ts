const steps = `.tp-answer-ui-view [data-primitive='steps']`;
const step = `${steps} .steps-list .step`;
const good = 'var(--tp-answer-ui-good-used, #1a7f4b)';
/** Small words on the tint, where the muted color alone is too pale to read. */
const quiet = 'color-mix(in srgb, var(--tp-answer-ui-muted-used) 65%, var(--tp-answer-ui-ink-used))';
const off = `:is(:disabled, [aria-disabled='true'])`;

/**
 * The part of the default style sheet for steps. It is placed inside
 * `answerUiStyles`, after the rules for buttons, labels and controls that are
 * switched off: a row is a button or a label, and looks like neither.
 */
export const stepsStyles = `${steps} { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 12px 16px; box-sizing: border-box; border-radius: 12px; background: var(--tp-answer-ui-tint-used); }
${steps} .steps-label { font-weight: 600; }
/* A page often has a look for every list in its text. This one replaces it. Rows reach into the edge of the card, so that a number stands below the first letter of the name. */
${steps} .steps-list { display: flex; flex-direction: column; gap: 2px; margin: 0 -8px; padding: 0; list-style: none; }
${steps} .steps-list > li { position: relative; margin: 0; padding: 0; }
${steps} .steps-list > li::marker { content: none; }
/* Numbers stand in a column of their own, and the words wrap beside it. Both start on one line of text. */
${step} {
  display: grid; grid-template-columns: 26px minmax(0, 1fr); align-items: baseline; gap: 0 12px; width: 100%; min-width: 0; min-height: 0; margin: 0; padding: 7px 8px; box-sizing: border-box;
  font: inherit; text-align: start; border: 0; border-radius: 8px; color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none;
}
${steps} .step-mark {
  display: grid; place-items: center; width: 26px; height: 26px; box-sizing: border-box; border-radius: 50%; font-size: max(12px, 0.8125em); font-weight: 600; line-height: 1;
  color: ${quiet}; border: 1.5px solid color-mix(in srgb, var(--tp-answer-ui-muted-used) 60%, var(--tp-answer-ui-tint-used));
}
${steps} .step-words { min-width: 0; }
${steps} .step-text, ${steps} .step-detail { display: block; overflow-wrap: break-word; }
${steps} .step-detail { margin-top: 2px; font-size: max(12px, 0.8125em); font-weight: 400; color: ${quiet}; }
${steps} .step-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
${steps} [hidden] { display: none; }
/* A thin line from each number to the next says that they are one sequence. */
${steps} li:not(:last-child) > .step:not(label)::before { content: ''; position: absolute; left: 20.5px; top: 37px; bottom: -5px; width: 1px; background: color-mix(in srgb, var(--tp-answer-ui-muted-used) 40%, var(--tp-answer-ui-tint-used)); }
/* What is done has a check where its number was. */
${steps} [data-done] .step-mark { font-size: max(13px, 0.875em); font-weight: 700; color: ${good}; border-color: ${good}; }
/* The current step: a filled number, heavier words and a band behind all of it. */
${steps} [data-current] > .step { background: var(--tp-answer-ui-paper-used); }
${steps} [data-current] .step-text { font-weight: 650; }
${steps} [data-current] .step-mark { font-size: max(12px, 0.8125em); font-weight: 700; color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used); border-color: var(--tp-answer-ui-ink-used); }
${step}:is(button) { cursor: pointer; }
${step}:is(button):active { transform: none; }
${step}:is(button)${off} { cursor: default; color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none; }
${steps} [data-current] > button.step${off} { background: var(--tp-answer-ui-paper-used); }
${step}:focus-visible { outline-offset: -2px; }
/* A step to tick. The whole row is its label. */
${step}:is(label) { align-items: start; cursor: pointer; font-weight: inherit; }
${step}:is(label):has(:disabled) { cursor: default; color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none; }
${steps} [data-current] > label.step:has(:disabled) { background: var(--tp-answer-ui-paper-used); }
${steps} .step > input { justify-self: center; width: 20px; height: 20px; margin: 1px 0 0; cursor: inherit; accent-color: var(--tp-answer-ui-signal-used); }
@supports (height: 1lh) {
  ${steps} .step > input { margin-top: calc((1lh - 20px) / 2); }
}
${steps} li[data-done] > label.step .step-text { color: ${quiet}; }
${steps} .steps-count { margin: 0; padding-inline-start: 38px; font-size: max(12px, 0.8125em); color: ${quiet}; }
@media (hover: hover) {
  ${step}:is(button):not(${off}):hover, ${step}:is(label):not(:has(:disabled)):hover { background: color-mix(in srgb, var(--tp-answer-ui-paper-used) 55%, transparent); }
  ${steps} [data-current] > .step.step:hover { background: var(--tp-answer-ui-paper-used); }
}
/* Colors a person picked for all pages take the card and the band away. Frames stay. */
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
