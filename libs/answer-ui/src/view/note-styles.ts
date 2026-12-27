/** The part of the default style sheet for callouts. It is placed inside `answerUiStyles`. */
export const noteStyles = `/* A callout. Its edge and its sign have the color of its tone, and its words that of the page. */
.tp-answer-ui-view [data-primitive='note'] {
  display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; min-width: 0; padding: 12px 14px; box-sizing: border-box; line-height: 1.45;
  border-radius: 10px; border-inline-start: 4px solid var(--paint); background: color-mix(in srgb, var(--paint) 12%, var(--tp-answer-ui-paper-used));
}
.tp-answer-ui-view [data-primitive='note'] > svg { grid-row: 1 / span 2; width: 18px; height: 1.45em; fill: var(--paint); fill-rule: evenodd; }
.tp-answer-ui-view [data-primitive='note'] > :is(b, span) { grid-column: 2; }
.tp-answer-ui-view [data-primitive='note'] > b { font-weight: 650; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='note'] { flex: 1 1 12em; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='note'] { border: 1px solid CanvasText; border-inline-start-width: 4px; }
}
`;
