import { Script, createContext } from 'node:vm';

// For the specs of what a page draws: stops a loop that never ends, which a
// timeout of the test runner cannot.

const script = new Script('answer = go()');
/** What a function returns. One that takes longer than `ms` is stopped, also in the middle of a loop, and throws. */
export function within<T>(ms: number, go: () => T): T {
  const context: { go: () => T; answer?: T } = { go };
  script.runInContext(createContext(context), { timeout: ms });
  return context.answer as T;
}
