export const detailsStyles = `
.tp-answer-ui-view [data-primitive='details'] {
  min-width: 0;
  margin: 0;
  box-sizing: border-box;
  font-size: inherit;
  border: 1px solid var(--tp-answer-ui-line-used);
  border-radius: var(--tp-answer-ui-radius-used);
  color: var(--tp-answer-ui-ink-used);
  background: var(--tp-answer-ui-paper-used);
}
.tp-answer-ui-view [data-primitive='details'] > summary {
  min-height: 44px;
  padding: 12px 16px;
  box-sizing: border-box;
  font-weight: 600;
  border-radius: inherit;
}
.tp-answer-ui-view [data-primitive='details'] > summary::marker { color: var(--tp-answer-ui-muted-used); }
@media (hover: hover) {
  .tp-answer-ui-view [data-primitive='details'] > summary:hover { background: var(--tp-answer-ui-tint-used); }
}
.tp-answer-ui-view [data-primitive='details'] > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 0 16px 16px;
}
.tp-answer-ui-view [data-primitive='details'] > div:empty { display: none; }
.tp-answer-ui-view [data-primitive='details'] [data-primitive='table'] table { width: 100%; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='details'] { flex: 1 1 100%; }
`;
