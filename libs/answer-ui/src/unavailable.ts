/**
 * A file of this package did not arrive. Browsers remember a failed import
 * until the page is loaded again, so a retry of the block cannot help.
 */
export class Unavailable extends Error {}

/** Wait for a file of this package that is an import of its own. */
export const arrives = <T>(file: Promise<T>): Promise<T> =>
  file.catch((cause) => {
    throw new Unavailable('A file did not load', { cause });
  });

/** How a block fails that could not start, by the reason it could not. */
export const startFailure = (reason: unknown) =>
  reason instanceof Unavailable ? 'runtime-unavailable' : 'worker-failed';
