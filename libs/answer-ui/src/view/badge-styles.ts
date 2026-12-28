export const badgeStyles = `
.tp-answer-ui-view [data-primitive='badge'] {
  display: inline-block;
  flex: none;
  align-self: start;
  width: fit-content;
  max-width: 100%;
  padding: 4px 8px;
  box-sizing: border-box;
  border-radius: var(--tp-answer-ui-radius-used);
  font-size: max(12px, 0.8125em);
  font-weight: 600;
  line-height: 1.3;
  color: color-mix(in srgb, var(--paint) 35%, var(--tp-answer-ui-ink-used));
  background: color-mix(in srgb, var(--paint) 10%, var(--tp-answer-ui-paper-used));
  border: 1px solid color-mix(in srgb, var(--paint) 20%, var(--tp-answer-ui-line-used));
}
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='badge'] { align-self: center; }
.tp-answer-ui-view [data-primitive='row']:has(> [data-primitive='badge']):not(:has(> :not([data-primitive='badge']))) { justify-content: flex-start; gap: 8px; }
@media (forced-colors: active) {
  .tp-answer-ui-view [data-primitive='badge'] { color: CanvasText; background: Canvas; border-color: CanvasText; }
}
`;
