import { createAnswerUi, createWorkerPool, type Program } from '../src/index';
import {
  roomInterpreter,
  roomService,
  roomWorkflow,
  type RoomState,
} from '../demo/room-service';

declare global {
  interface Window {
    startProfile: typeof startProfile;
    finishProfile: () => Promise<{ lateMs: number }>;
    dispatchProfile: typeof dispatchProfile;
  }
}

// Each browser context runs exactly one trial. No framework or paint on the measured path.
async function startProfile({
  count,
  effect,
  programs,
}: {
  count: number;
  effect: boolean;
  programs: Program[];
}) {
  const start = performance.now();
  const interpreter = await roomInterpreter(effect);
  const loaded = performance.now();
  const pool = createWorkerPool({ size: 2 });
  const service = roomService(5, 1250);
  const states: RoomState[] = [];
  let failure: (reason: unknown) => void;
  let check: (i: number) => void = () => undefined;
  let disposed = false;
  let lateEvents = 0;
  const failed = new Promise<never>((_, reject) => {
    failure = reject;
  });
  const deadline = setTimeout(
    () => failure(Error('Room planner timed out')),
    15000
  );
  function until(predicate: (state: RoomState) => boolean) {
    const done = new Promise<void>((resolve) => {
      const reached = new Set<number>();
      check = (i) => {
        if (predicate(states[i])) reached.add(i);
        else reached.delete(i);
        if (reached.size === count) resolve();
      };
      states.forEach((_, i) => check(i));
    });
    return Promise.race([done, failed]);
  }
  const answers = Array.from({ length: count }, (_, i) => {
    const flow = roomWorkflow(
      interpreter,
      (state) => {
        if (disposed) lateEvents++;
        states[i] = state;
        if (state.status === 'failed' || state.command === 'failed')
          failure(Error('Workflow failed'));
        check(i);
      },
      service
    );
    const answer = createAnswerUi({
      pool,
      onFrame: (frame) => flow.update(frame, 'active'),
      onError: failure,
      onInputRejected: failure,
    });
    programs.forEach((p) => answer.install(p));
    return { answer, flow };
  });
  await until((s) => s.canExecute);
  const started = performance.now();
  const edits: number[] = [];
  for (let wave = 0; wave < 5; wave++) {
    const rooms = wave % 2 === 0 ? 2 : 3;
    const before = performance.now();
    for (const { answer } of answers) answer.input(0, rooms);
    await until((s) => s.canExecute && s.value?.rooms === rooms);
    edits.push(performance.now() - before);
  }
  const before = performance.now();
  const results = await Promise.all(answers.map(({ flow }) => flow.execute()));
  if (
    !results.every(Boolean) ||
    !states.every((s) => s.secondsLeft && s.receipt?.quote.rooms === 2)
  )
    throw Error('Missing hold');
  const commandMs = performance.now() - before;
  const deadlines = states.map((s) => {
    if (!s.receipt) throw Error('Missing receipt');
    return s.receipt.expiresAt;
  });
  const ticking = until((s) => s.secondsLeft === 1);
  // Start observing before handing control to CDP for the active heap measurement.
  let lastExpiry = 0;
  const expired = ticking
    .then(() => until((s) => s.command === 'idle' && s.canExecute))
    .then(() => {
      lastExpiry = Date.now();
    });
  window.finishProfile = async () => {
    await expired;
    clearTimeout(deadline);
    const counts = service.counts();
    if (counts.checks !== count * 7 || counts.holds !== count)
      throw Error('Unexpected calls ' + JSON.stringify(counts));
    disposed = true;
    for (const { flow, answer } of answers) {
      flow.dispose();
      answer.dispose();
    }
    pool.dispose();
    Reflect.deleteProperty(window, 'finishProfile');
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (lateEvents) throw Error('Update after disposal');
    return { lateMs: lastExpiry - Math.max(...deadlines) };
  };
  return {
    loadMs: loaded - start,
    startMs: started - start,
    edits,
    commandMs,
    workers: pool.size,
  };
}
// Run only after both heap samples so the dispatch loop cannot affect them.
async function dispatchProfile(effect: boolean) {
  const interpreter = await roomInterpreter(effect);
  const task = async () => 1;
  const { signal } = new AbortController();
  for (let i = 0; i < 50; i++) await interpreter.run(task, signal, 10000);
  const begin = performance.now();
  for (let i = 0; i < 500; i++) await interpreter.run(task, signal, 10000);
  return performance.now() - begin;
}
window.startProfile = startProfile;
window.dispatchProfile = dispatchProfile;
