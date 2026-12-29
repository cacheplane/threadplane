const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const pl = '.tp-answer-ui-view .player';
const off = `:is(:disabled, [aria-disabled='true'])`;
/** The part of the track that is still to come. */
const ahead = `color-mix(in srgb, ${used('ink')} 24%, ${used('tint')})`;

// Player icon buttons override the shared button and range styles.
export const playerStyles = `${pl} {
  container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; min-width: 0; margin: 0;
}
${pl}-head { font-weight: 600; font-size: max(14px, 0.9375em); overflow-wrap: break-word; }
/* Keep navigation buttons together even when the step label wraps. */
${pl}-row { display: flex; align-items: center; justify-content: center; gap: 8px; }
${pl}-at { flex: 1 1 0; min-width: 0; display: grid; justify-items: center; font-weight: 600; line-height: 1.2; text-align: center; text-wrap: balance; overflow-wrap: break-word; }
${pl}-at > * { grid-area: 1 / 1; }
/* As wide as the last step, so nothing moves when a number gets a digit more. */
${pl}-at > :first-child { visibility: hidden; }
${pl} .player-button {
  flex: none; display: grid; place-items: center; width: 40px; height: 40px; min-width: 0; min-height: 0; padding: 0; border-radius: min(6px, ${used('radius')});
  color: ${used('ink')}; background: ${used('paper')}; box-shadow: inset 0 0 0 1px ${used('line')};
}
${pl} .player-button svg { display: block; width: 20px; height: 20px; fill: currentColor; }
/* Put the count above the buttons before it gets squeezed between them. */
@container (width < 18em) {
  ${pl}-row { flex-wrap: wrap; }
  ${pl}-at { order: -1; flex-basis: 100%; }
  ${pl} .player-button { flex: 1 1 24px; max-width: 44px; height: 44px; }
}
/* Play is the one that sets it going, so it has the accent. */
${pl} .player-button[data-do='play'] { color: ${used('on-signal')}; background: ${used('signal')}; box-shadow: none; }
${pl} .player-button${off} { cursor: default; color: ${used('muted')}; background: none; box-shadow: inset 0 0 0 1px ${used('line')}; }
/* What an answer has no use for is not there: Play without a pace, the way back to the first of a few steps. */
${pl} :is(.player-head, .player-button, .player-rail)[hidden] { display: none; }
/* The track is thin to look at and 24 pixels to touch. */
${pl}-rail { --thumb: 16px; position: relative; height: 24px; margin-block: -4px; }
${pl}-ticks { position: absolute; inset: 0 calc(var(--thumb) / 2); pointer-events: none; }
${pl}-ticks > span { position: absolute; left: calc(var(--at) * 100%); top: 50%; width: 2px; height: 10px; margin: -5px 0 0 -1px; border-radius: 1px; background: ${ahead}; }
${pl}-ticks > span[data-done] { background: ${used('mark')}; }
${pl} input.player-track { position: relative; display: block; height: 24px; --thumb: inherit; }
/* Share the range's track and thumb. Muting the rail also mutes its ticks. */
@media (forced-colors: none) {
  ${pl}-rail:has(:disabled) { --tp-answer-ui-mark-used: ${used('muted')}; --tp-answer-ui-ink-used: ${used('muted')}; }
}
/* What the step says. The longest of them holds the room, so the page below never jumps. */
${pl}-words { display: grid; min-width: 0; line-height: 1.4; }
${pl}-words[data-empty] { margin-top: -8px; }
${pl}-words > * { grid-area: 1 / 1; min-width: 0; margin: 0; overflow-wrap: break-word; }
${pl}-room { visibility: hidden; }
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
