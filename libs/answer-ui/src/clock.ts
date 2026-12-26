/**
 * How long generated code may run, and how long its page waits for it. All
 * the limits are here.
 *
 * Work is counted, not timed, so a slow or busy computer allows exactly what
 * a fast one does. QuickJS counts each call and each branch, and reports
 * every 10,000. Measured, an empty loop turn is 2 steps, a callback such as
 * `x => x` 1, `&&` 1 and `?:` 2. `guestWork` adds 2 or 3 to an operator that
 * might read a text, and makes long native calls take steps too. So an event
 * may make 1,000,000 empty turns, or 280,000 callbacks such as
 * `(t, x) => t + x * i`.
 * Time is the second limit, for a guest whose single steps are slow. It is
 * wide, because a wait for the processor passes for work.
 */
export const limits = {
  start: { steps: 2_000_000, ms: 2000 },
  // One edit or tick, with every control it pushes along. A key on a shape to
  // drag tries places until the shape moves: each try gets these steps, and
  // all of them share the time.
  event: { steps: 2_000_000, ms: 1000 },
  // An edit that failed is undone by a replay of the whole answer. The two
  // share this part of the wait for the reply, so that the page hears of it.
  // The rest is for the way there and back, and for work of the host.
  undo: 0.9,
  // The first reply waits for the worker to load.
  firstReplyMs: 30_000,
  replyMs: 5000,
  // A worker that may be dead must not hold the other answers in it so long.
  shared: { firstReplyMs: 10_000, replyMs: 1500 },
  // The compiler or the runtime, each one import.
  loadMs: 30_000,
};

// Nothing a guest runs can reach this object.
export const clock = { now: () => performance.now() };

/**
 * Call back once this page has waited so long. A page that slept or was busy
 * in between counts it as one slice, so that a reply which arrived meanwhile
 * is read before the wait is over.
 */
export function countdown(ms: number, expired: () => void) {
  const slices = 5;
  let left = slices;
  const timer = setInterval(() => {
    if (--left) return;
    clearInterval(timer);
    expired();
  }, ms / slices);
  return () => clearInterval(timer);
}
