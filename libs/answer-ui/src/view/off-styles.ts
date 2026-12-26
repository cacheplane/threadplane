const off = `:is(:disabled, [aria-disabled='true'])`;
/**
 * The part of the default style sheet for controls that are switched off. It
 * is placed inside `answerUiStyles`, after the rules for buttons and cards.
 * They lose their fill, their accent and what one would take hold of. Their
 * words and values stay readable, so nothing is made transparent.
 */
export const offStyles = `.tp-answer-ui-view :is(button, input, select)${off} { cursor: default; opacity: 1; }
.tp-answer-ui-view :is(label, [data-range]):has(:disabled), .tp-answer-ui-view button${off}:not([data-card]) {
  color: var(--tp-answer-ui-muted-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used);
}
.tp-answer-ui-view button${off}:not([data-card])[aria-pressed='true'] { color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-muted-used); box-shadow: none; }
.tp-answer-ui-view button${off}:not([data-card]) [data-tone] { color: inherit; }
/* A card keeps the color the answer gave it, and most of its strength. */
.tp-answer-ui-view button${off}[data-card] { filter: saturate(0.3) opacity(0.85); }
.tp-answer-ui-view .choice :is(select, input):disabled { -webkit-text-fill-color: currentColor; border-color: var(--tp-answer-ui-line-used); }
@media (forced-colors: none) {
  .tp-answer-ui-view label > input[type='range']:disabled { --thumb: 14px; --tp-answer-ui-mark-used: var(--tp-answer-ui-muted-used); }
  .tp-answer-ui-view label > input[type='range']:disabled::-webkit-slider-thumb { border: 0; box-shadow: none; background: var(--tp-answer-ui-muted-used); }
  .tp-answer-ui-view label > input[type='range']:disabled::-moz-range-thumb { border: 0; box-shadow: none; background: var(--tp-answer-ui-muted-used); }
}
`;
