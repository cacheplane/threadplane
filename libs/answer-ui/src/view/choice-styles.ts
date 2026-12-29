/** The part of the default style sheet for a choice among a few. It is placed inside `answerUiStyles`. */
export const choiceStyles = `/* A choice among a few has the box of any other control. Its name is on the left, and the choices go below it where both have no room on one line. */
.tp-answer-ui-view [data-primitive='choice'] {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-width: 0; margin: 0; padding: 12px 16px; box-sizing: border-box;
  border-radius: var(--tp-answer-ui-radius-used); font-size: max(14px, 0.9375em); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); font-weight: 600; background: var(--tp-answer-ui-tint-used); color: var(--tp-answer-ui-ink-used);
}
.tp-answer-ui-view [data-primitive='choice'] > span { flex: 1 1 7em; min-width: 0; overflow-wrap: break-word; }
.tp-answer-ui-view [data-primitive='choice'] > [hidden] { display: none; }
/* Wrap until the resize observer switches a multi-line group to a select. */
.tp-answer-ui-view [role='radiogroup'] { display: flex; flex-wrap: wrap; flex: 0 1 auto; min-width: 0; max-width: 100%; padding: 3px; gap: 2px; box-sizing: border-box; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
/* Named by its group, so a grid of buttons around it does not size it. */
.tp-answer-ui-view [role='radiogroup'] > button[role='radio'] {
  flex: 1 0 auto; width: auto; max-width: 100%; min-height: 36px; min-width: 36px; padding: 6px 12px; border-radius: 6px; white-space: normal; overflow-wrap: anywhere; font-weight: 500;
  color: var(--tp-answer-ui-ink-used); background: none; box-shadow: none;
}
.tp-answer-ui-view button[role='radio'][aria-checked='true'] { font-weight: 600; color: var(--tp-answer-ui-on-signal-used); background: var(--tp-answer-ui-signal-used); }
.tp-answer-ui-view button[role='radio']:focus-visible { outline-offset: 1px; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='choice'] { flex: 1 1 8em; min-width: auto; }
/* Switched off, the chosen one is still the one that stands out. */
.tp-answer-ui-view [data-primitive='choice']:has(:disabled, [aria-disabled='true']) { color: var(--tp-answer-ui-muted-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
.tp-answer-ui-view button[role='radio']:is(:disabled, [aria-disabled='true']) { color: var(--tp-answer-ui-muted-used); background: none; box-shadow: none; }
.tp-answer-ui-view button[role='radio'][aria-checked='true']:is(:disabled, [aria-disabled='true']) { color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-muted-used); }
@media (pointer: coarse) {
  .tp-answer-ui-view [role='radiogroup'] > button[role='radio'] { min-height: 44px; }
}
@media (forced-colors: active) {
  .tp-answer-ui-view [role='radiogroup'] { border: 1px solid CanvasText; }
}
`;
