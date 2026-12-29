// Only renderer-owned labels use .amount. Host controls keep their own layout.
export const rangeStyles = `.tp-answer-ui-view output { font-size: 1.35em; }
/* Reserve room for the value to keep the thumb stationary as digits change. */
.tp-answer-ui-view label.amount { display: flex; flex-wrap: wrap; align-content: space-between; gap: 4px 12px; padding-block: 12px 8px; }
/* A box containing just a slider already supplies its frame and inset. */
.tp-answer-ui-view [data-primitive='box'] > label.amount:only-child { padding: 0; box-shadow: none; background: none; }
.tp-answer-ui-view label.amount > span { font-size: max(14px, 0.9375em); flex: 0 1 auto; min-width: 0; }
.tp-answer-ui-view .amount output { font-size: 1em; container-type: inline-size; flex: 1 1 7em; min-height: max(29px, 2.1em); display: grid; align-items: center; text-align: end; }
.tp-answer-ui-view .amount output[data-compact] { flex-basis: 5em; }
.tp-answer-ui-view .amount output span { font-size: clamp(max(12px, 0.857em), 100cqi / var(--length, 1) / 0.72, 1.2em); letter-spacing: -0.015em; line-height: 1.2; }
.tp-answer-ui-view .amount > input[type='range'] { flex: none; }
/* Match the label inset for a bare host range so dragging past either end stays on the page. */
.tp-answer-ui-view div[data-primitive='input']:has(> input[type='range']:only-child) { box-sizing: border-box; padding-inline: 16px; }
/* Align adjacent tracks even when a label wraps. */
.tp-answer-ui-view [data-primitive='row'] > label.amount { align-self: stretch; }
/* A changing result beside a slider must not shift its track. */
.tp-answer-ui-view :is([data-primitive='row'], [data-primitive='grid']):has(> :not(label.amount)) > label.amount, .tp-answer-ui-view [data-primitive='row'] > :has(label.amount) { align-self: flex-start; }
.tp-answer-ui-view input[type='range'] {
  grid-column: 1 / -1; width: 100%; height: 34px; margin: 0; cursor: pointer; border-radius: 8px; accent-color: var(--tp-answer-ui-mark-used);
}
/* Keep the native range in forced-colors mode. */
@media (forced-colors: none) {
  .tp-answer-ui-view :is(label, [data-node], .player-rail) > input[type='range'] {
    appearance: none; background: none; --thumb: 20px; --to: right;
    --done: calc(var(--thumb) / 2 + var(--filled, 0) * (100% - var(--thumb)));
    --bar: linear-gradient(to var(--to), var(--tp-answer-ui-mark-used) var(--done), color-mix(in srgb, var(--tp-answer-ui-ink-used) 22%, var(--tp-answer-ui-tint-used)) 0);
  }
  .tp-answer-ui-view input[type='range']:dir(rtl) { --to: left; }
  .tp-answer-ui-view :is(label, .player-rail) > input[type='range']::-webkit-slider-runnable-track { height: 5px; border-radius: 6px; background: var(--bar); }
  .tp-answer-ui-view :is(label, .player-rail) > input[type='range']::-moz-range-track { height: 5px; border-radius: 6px; background: var(--bar); }
  .tp-answer-ui-view :is(label, .player-rail) > input[type='range']::-webkit-slider-thumb {
    appearance: none; width: var(--thumb); height: var(--thumb); margin-top: calc(2.5px - var(--thumb) / 2); box-sizing: border-box; border-radius: 50%;
    background: var(--tp-answer-ui-paper-used); border: 2px solid var(--tp-answer-ui-ink-used);
  }
  .tp-answer-ui-view :is(label, .player-rail) > input[type='range']::-moz-range-thumb {
    width: var(--thumb); height: var(--thumb); box-sizing: border-box; border-radius: 50%;
    background: var(--tp-answer-ui-paper-used); border: 2px solid var(--tp-answer-ui-ink-used);
  }
}
`;
