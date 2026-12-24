import * as Effect from 'effect/Effect';
import type { Interpreter } from './effects.js';

/** Load this entry point only in hosts that opt into Effect. */
export const effectInterpreter: Interpreter = {
  sleep(ms, signal) {
    return Effect.runPromise(Effect.sleep(ms), { signal });
  },
  run(task, signal, timeoutMs) {
    return Effect.runPromise(
      Effect.tryPromise({ try: task, catch: (error) => error }).pipe(
        Effect.timeout(timeoutMs)
      ),
      { signal }
    );
  },
};
