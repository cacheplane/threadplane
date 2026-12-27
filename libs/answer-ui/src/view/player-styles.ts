const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const pl = '.tp-answer-ui-view .player';
const off = `:is(:disabled, [aria-disabled='true'])`;
/** The part of the track that is still to come. */
const ahead = `color-mix(in srgb, ${used('ink')} 24%, ${used('tint')})`;
const thumb = `width: var(--thumb); height: var(--thumb); box-sizing: border-box; border-radius: 50%; background: ${used('paper')}; border: 1.5px solid ${used('ink')}; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);`;

/**
 * The part of the default style sheet for a player. It goes inside
 * `answerUiStyles`, after the rules for buttons, ranges and controls that are
 * switched off: its buttons are small and carry a sign, not words.
 */
export const playerStyles = `${pl} {
  position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; width: 100%; min-width: 0; margin: 0; padding: 12px 14px; box-sizing: border-box; border-radius: 12px;
  color: ${used('ink')}; background: ${used('tint')};
}
${pl}-head { font-weight: 600; overflow-wrap: break-word; }
/* One row on a phone. The buttons keep their size, and where it is takes the room between them. */
${pl}-row { display: flex; align-items: center; gap: 6px; }
${pl}-at { flex: 1 1 0; min-width: 0; display: grid; justify-items: center; font-weight: 600; line-height: 1.2; text-align: center; text-wrap: balance; overflow-wrap: break-word; }
${pl}-at > * { grid-area: 1 / 1; }
/* As wide as the last step, so nothing moves when a number gets a digit more. */
${pl}-at > :first-child { visibility: hidden; }
${pl} .player-button {
  flex: none; display: grid; place-items: center; width: 40px; height: 40px; min-width: 0; min-height: 0; padding: 0; border-radius: 10px;
  color: ${used('ink')}; background: ${used('paper')}; box-shadow: inset 0 0 0 1px ${used('line')};
}
${pl} .player-button svg { display: block; width: 20px; height: 20px; fill: currentColor; }
/* Play is the one that sets it going, so it has the accent. */
${pl} .player-button[data-do='play'] { margin-inline-start: 6px; color: ${used('on-signal')}; background: ${used('signal')}; box-shadow: none; }
${pl} .player-button${off} { cursor: default; color: color-mix(in srgb, ${used('muted')} 55%, ${used('tint')}); background: none; box-shadow: inset 0 0 0 1px ${used('line')}; }
/* What an answer has no use for is not there: Play without a pace, the way back to the first of a few steps. */
${pl} :is(.player-head, .player-button, .player-rail)[hidden] { display: none; }
/* The track is thin to look at and 24 pixels to touch. */
${pl}-rail { --thumb: 16px; position: relative; height: 24px; margin-block: -4px; }
${pl}-ticks { position: absolute; inset: 0 calc(var(--thumb) / 2); pointer-events: none; }
${pl}-ticks > span { position: absolute; left: calc(var(--at) * 100%); top: 50%; width: 2px; height: 10px; margin: -5px 0 0 -1px; border-radius: 1px; background: ${ahead}; }
${pl}-ticks > span[data-done] { background: ${used('mark')}; }
${pl} input.player-track { position: relative; display: block; width: 100%; height: 24px; margin: 0; cursor: pointer; border-radius: 6px; accent-color: ${used('mark')}; }
${pl} input.player-track:disabled { cursor: default; }
/* One look in every browser. Colors a person picked for all pages keep the browser's own. */
@media (forced-colors: none) {
  ${pl} input.player-track {
    appearance: none; background: none;
    --done: calc(var(--thumb) / 2 + var(--filled, 0) * (100% - var(--thumb)));
    --bar: linear-gradient(to right, ${used('mark')} var(--done), ${ahead} 0);
  }
  ${pl} input.player-track::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: var(--bar); }
  ${pl} input.player-track::-moz-range-track { height: 4px; border-radius: 2px; background: var(--bar); }
  ${pl} input.player-track::-webkit-slider-thumb { appearance: none; margin-top: calc(2px - var(--thumb) / 2); ${thumb} }
  ${pl} input.player-track::-moz-range-thumb { ${thumb} }
  ${pl} input.player-track:disabled { --tp-answer-ui-mark-used: ${used('muted')}; }
  ${pl} input.player-track:disabled::-webkit-slider-thumb { border-color: ${used('muted')}; box-shadow: none; }
  ${pl} input.player-track:disabled::-moz-range-thumb { border-color: ${used('muted')}; box-shadow: none; }
  ${pl}-rail:has(:disabled) .player-ticks > span[data-done] { background: ${used('muted')}; }
}
/* What the step says. The longest of them holds the room, so the page below never jumps. */
${pl}-words { display: grid; min-width: 0; line-height: 1.4; }
${pl}-words[data-empty] { margin-top: -8px; }
${pl}-words > * { grid-area: 1 / 1; min-width: 0; margin: 0; overflow-wrap: break-word; }
${pl}-room { visibility: hidden; }
${pl}-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (hover: hover) {
  ${pl} .player-button:not(${off}, [data-do='play']):hover { background: color-mix(in srgb, ${used('paper')} 60%, ${used('tint')}); }
}
/* Colors a person picked for all pages take the card away. Its frame stays. */
@media (forced-colors: active) {
  ${pl} { border: 1px solid CanvasText; }
  ${pl} .player-button { box-shadow: none; border: 1px solid CanvasText; }
  ${pl} .player-button${off} { color: GrayText; border-color: GrayText; }
  ${pl}-ticks > span { forced-color-adjust: none; background: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${pl}-ticks > span { transition: background-color 0.16s ease-out; }
}
`;
