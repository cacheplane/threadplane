export const factsStyles = `
.tp-answer-ui-view [data-primitive='facts'] {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
}
.tp-answer-ui-view [data-primitive='facts'] > p { margin: 0; font-weight: 600; }
.tp-answer-ui-view [data-primitive='facts'] > dl {
  display: grid;
  grid-template-columns: fit-content(45%) minmax(0, 1fr);
  margin: 0;
  font-size: max(13px, 0.875em);
}
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd) { min-width: 0; margin: 0; padding: 8px 0; overflow-wrap: anywhere; }
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd):nth-child(-n + 2) { padding-block-start: 0; }
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd):nth-last-child(-n + 2) { padding-block-end: 0; }
.tp-answer-ui-view [data-primitive='facts'] :is(dt, dd):nth-child(n + 3) { border-top: 1px solid var(--tp-answer-ui-line-used); }
.tp-answer-ui-view [data-primitive='facts'] dt { padding-inline-end: 12px; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view [data-primitive='facts'] dd { font-weight: 600; text-align: end; text-wrap: balance; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='facts'] { flex: 1 1 12em; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='facts'] :is(p, dt) { color: CanvasText; }
}
`;
