/** Normalize foreign promises and thenables without deferring synchronous handlers. */
export function handlerPromise(result: unknown): Promise<unknown> | undefined {
  if (typeof (result as PromiseLike<unknown> | null)?.then !== 'function') return undefined;
  return Promise.resolve(result);
}
