export const noteStyles = `
.tp-answer-ui-view [data-primitive='note'] {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  gap: 4px 8px;
  min-width: 0;
  padding: 12px 16px;
  box-sizing: border-box;
  line-height: 1.5;
  color: var(--tp-answer-ui-ink-used);
  background: color-mix(in srgb, var(--paint) 8%, var(--tp-answer-ui-paper-used));
  border: 1px solid color-mix(in srgb, var(--paint) 16%, var(--tp-answer-ui-line-used));
  border-radius: var(--tp-answer-ui-radius-used);
}
.tp-answer-ui-view [data-primitive='note'] > svg {
  width: 16px;
  height: 1.5em;
  fill: var(--paint);
  fill-rule: evenodd;
}
.tp-answer-ui-view [data-primitive='note'] > :is(b, span) { grid-column: 2; }
.tp-answer-ui-view [data-primitive='note'] > b { font-weight: 600; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='note'] { flex: 1 1 12em; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='note'] { border-color: CanvasText; }
}
`;
