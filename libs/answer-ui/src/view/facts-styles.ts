/** The part of the default style sheet for lists of facts. It is placed inside `answerUiStyles`. */
export const factsStyles = `/* Names on the left, as wide as the longest of them and never more than close to half. Values on the right. Both break where they have to. */
.tp-answer-ui-view [data-primitive='facts'] { min-width: 0; }
.tp-answer-ui-view [data-primitive='facts'] > p { margin: 0 0 4px; font-size: max(12px, 0.8125em); font-weight: 600; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view [data-primitive='facts'] > dl { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); margin: 0; font-size: max(13px, 0.875em); }
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd) { margin: 0; padding: 8px 0; overflow-wrap: break-word; }
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd):nth-child(n + 3) { border-top: 1px solid var(--tp-answer-ui-line-used); }
.tp-answer-ui-view [data-primitive='facts'] dt { padding-inline-end: 16px; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view [data-primitive='facts'] dd { font-weight: 600; text-align: end; text-wrap: balance; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='facts'] { flex: 1 1 12em; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='facts'] :is(p, dt) { color: CanvasText; }
}
`;
