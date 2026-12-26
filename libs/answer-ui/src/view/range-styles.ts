/**
 * The part of the default style sheet for ranges. It is placed inside
 * `answerUiStyles`. An `amount` is a label this renderer made: a component of the
 * host lays out its own.
 */
export const rangeStyles = `.tp-answer-ui-view output { font-size: 1.35em; }
/* A range keeps its size and its place whatever its value is. The room for the value depends on the name alone: beside a short one, below a long one. A long value gets smaller, down to two lines of small text. */
.tp-answer-ui-view label.amount { display: flex; flex-wrap: wrap; align-content: space-between; }
.tp-answer-ui-view label.amount > span { flex: 0 1 auto; min-width: 0; }
.tp-answer-ui-view .amount output { font-size: 1em; container-type: inline-size; flex: 1 1 7em; min-height: 1.9em; display: grid; align-items: center; text-align: end; }
.tp-answer-ui-view .amount output span { font-size: clamp(max(12px, 0.857em), 100cqi / var(--length, 1) / 0.65, 1.35em); line-height: 1.1; }
.tp-answer-ui-view .amount > input[type='range'] { flex: none; }
/* Side by side their tracks are on one line, also when one name is longer. */
.tp-answer-ui-view [data-primitive='row'] > label.amount { align-self: stretch; }
/* Beside anything else they stay at the top: words there may grow as the range moves. */
.tp-answer-ui-view :is([data-primitive='row'], [data-primitive='grid']):has(> :not(label.amount)) > label.amount, .tp-answer-ui-view [data-primitive='row'] > :has(label.amount) { align-self: flex-start; }
.tp-answer-ui-view input[type='range'] {
  grid-column: 1 / -1; width: 100%; height: 34px; margin: 0; cursor: pointer; border-radius: 8px; accent-color: var(--tp-answer-ui-mark-used);
}
/* One look in every browser. Colors a person picked for all pages keep the browser's own. */
@media (forced-colors: none) {
  .tp-answer-ui-view :is(label, [data-node]) > input[type='range'] {
    appearance: none; background: none; --thumb: 26px; --to: right;
    --done: calc(var(--thumb) / 2 + var(--filled, 0) * (100% - var(--thumb)));
    --bar: linear-gradient(to var(--to), var(--tp-answer-ui-mark-used) var(--done), color-mix(in srgb, var(--tp-answer-ui-ink-used) 22%, var(--tp-answer-ui-tint-used)) 0);
  }
  .tp-answer-ui-view input[type='range']:dir(rtl) { --to: left; }
  .tp-answer-ui-view label > input[type='range']::-webkit-slider-runnable-track { height: 8px; border-radius: 4px; background: var(--bar); }
  .tp-answer-ui-view label > input[type='range']::-moz-range-track { height: 8px; border-radius: 4px; background: var(--bar); }
  .tp-answer-ui-view label > input[type='range']::-webkit-slider-thumb {
    appearance: none; width: var(--thumb); height: var(--thumb); margin-top: calc(4px - var(--thumb) / 2); box-sizing: border-box; border-radius: 50%;
    background: var(--tp-answer-ui-paper-used); border: 1.5px solid var(--tp-answer-ui-ink-used); box-shadow: 0 2px 5px rgb(0 0 0 / 0.22);
  }
  .tp-answer-ui-view label > input[type='range']::-moz-range-thumb {
    width: var(--thumb); height: var(--thumb); box-sizing: border-box; border-radius: 50%;
    background: var(--tp-answer-ui-paper-used); border: 1.5px solid var(--tp-answer-ui-ink-used); box-shadow: 0 2px 5px rgb(0 0 0 / 0.22);
  }
}
`;
