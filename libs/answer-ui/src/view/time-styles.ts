/** The part of the default style sheet for a time of day. It is placed inside `answerUiStyles`. */
export const timeStyles = `/* A time of day has the box of a number field. The browser draws what is in it. */
.tp-answer-ui-view .choice input[type='time'] {
  width: auto; height: auto; min-height: 36px; padding: 6px 8px; box-sizing: border-box; font: inherit; font-weight: 500; border-radius: 6px; cursor: text;
  color: inherit; background: var(--tp-answer-ui-paper-used); border: 1px solid var(--tp-answer-ui-field-edge);
}
@media (pointer: coarse) {
  .tp-answer-ui-view .choice input[type='time'] { min-height: 44px; font-size: max(16px, 1em); }
}
`;
