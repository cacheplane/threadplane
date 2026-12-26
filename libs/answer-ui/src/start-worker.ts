import { Unavailable } from './unavailable';

/** What the page and the pool use of a worker. */
export type WorkerPort = Pick<
  Worker,
  'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>;

/**
 * Start workers by the first of these ways that works, and by that one from
 * then on. A worker's first message says only that its script runs. One that
 * fails before gives way to the next, and one that fails later is lost as any
 * other: what it ran is not run again.
 */
export function workerStarter(
  ways: readonly (() => Worker | Promise<Worker>)[],
  report?: (reasons: readonly unknown[]) => void
): () => WorkerPort {
  let known = 0;
  return () => {
    const reasons: unknown[] = [];
    const waiting: unknown[] = [];
    let worker: Worker | undefined;
    let ready = false;
    let closed = false;
    const port: WorkerPort = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(message: unknown) {
        if (ready) worker?.postMessage(message);
        else waiting.push(message);
      },
      terminate() {
        closed = true;
        waiting.length = 0;
        worker?.terminate();
      },
    };
    const handler = port as Worker;
    async function open(way: number): Promise<void> {
      if (closed) return;
      if (way >= ways.length) {
        report?.(reasons);
        const error = reasons.find((reason) => reason instanceof Unavailable);
        return handler.onerror?.({ error } as ErrorEvent);
      }
      const next = (reason: unknown) => {
        reasons.push(reason);
        return open(way + 1);
      };
      let started: Worker;
      try {
        started = await ways[way]();
      } catch (error) {
        return next(error);
      }
      if (closed) return started.terminate();
      worker = started;
      started.onmessage = (event) => {
        if (ready) return handler.onmessage?.(event);
        ready = true;
        known = way;
        for (const message of waiting.splice(0)) started.postMessage(message);
      };
      started.onmessageerror = (event) => handler.onmessageerror?.(event);
      started.onerror = (event) => {
        if (ready) return handler.onerror?.(event);
        started.terminate();
        // A file that is missing or blocked says nothing.
        void next(event.message || 'A worker did not start');
      };
    }
    // Once the caller listens: a browser can refuse at once.
    void Promise.resolve().then(() => open(known));
    return port;
  };
}
