// Adapted from Cinetic 3.0 (see CINETIC-LICENSE).
export { GrowIris } from './iris';
export const logMix = (p: number, from: number, to: number) => {
  const a = Math.max(1e-3, from);
  const b = Math.max(1e-3, to);
  return a * Math.pow(b / a, p);
};

/**
 * Exponential approach: progress 0..1 that covers half the remaining distance every `halfLife` frames from `start`.
 * It begins at full speed (for an arrival that is already moving) and never quite stops: after 4 half-lives it is at
 * 94 %, after 7 at 99 %. Half-life 3-4 f for small UI, 4-7 f for a card or a word (the speed then keeps 84-90 % a frame,
 * the soft tail of well-made motion), 8-14 f for the camera.
 */
export const approach = (frame: number, start: number, halfLife = 6) =>
  frame <= start
    ? 0
    : 1 - Math.pow(0.5, (frame - start) / Math.max(0.001, halfLife));

// (1 + x) e^-x = 0.5 at x = 1.6783: the critically damped curve's half-way point in units of 1/omega
const CRIT_HALF = 1.6783469900166608;

/**
 * Critically damped settle from rest: progress 0..1 from `start`, half-way after `halfLife` frames, no overshoot,
 * starts with zero speed and eases out on an exponential tail. The move from rest: a card that slides over, a camera
 * that reframes. 99 % at about 4 half-lives.
 */
export const settle = (frame: number, start: number, halfLife = 8) => {
  if (frame <= start) return 0;
  const x = ((frame - start) * CRIT_HALF) / Math.max(0.001, halfLife);
  return 1 - (1 + x) * Math.exp(-x);
};

/**
 * A value that follows targets set on frames, `[[frame, value], ...]` (the first is where it starts): each change of
 * target is a critically damped settle, added on top of the ones before, so a new target taken mid-move bends the path
 * with no jump in speed. A cursor, a camera that keeps re-aiming, a counter's bar.
 */
export const follow = (
  frame: number,
  targets: ReadonlyArray<readonly [number, number]>,
  halfLife = 8
) => {
  if (!targets.length) return 0;
  let v = targets[0][1];
  for (let i = 1; i < targets.length; i++)
    v +=
      (targets[i][1] - targets[i - 1][1]) *
      settle(frame, targets[i][0], halfLife);
  return v;
};
