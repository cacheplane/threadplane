/** The part of the default style sheet for pills. It is placed inside `answerUiStyles`. */
export const badgeStyles = `/* A pill is as wide as its words, also where it is alone on a line. The edge shows where themes take the color away. */
.tp-answer-ui-view [data-primitive='badge'] {
  display: inline-block; flex: none; align-self: flex-start; width: fit-content; max-width: 100%; padding: 2px 10px; box-sizing: border-box; border: 1px solid transparent; border-radius: 999px;
  font-size: max(12px, 0.8125em); font-weight: 650; line-height: 1.5; color: var(--on-paint); background: var(--paint);
}
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='badge'] { align-self: center; }
/* Pills alone in a row are one set: keep them together. */
.tp-answer-ui-view [data-primitive='row']:has(> [data-primitive='badge']):not(:has(> :not([data-primitive='badge']))) { justify-content: flex-start; gap: 8px; }
`;
