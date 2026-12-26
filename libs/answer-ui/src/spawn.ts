import { workerStarter } from './start-worker';

export const spawnWorker = workerStarter([
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
]);
/** The package has a file to load here. */
export const prepareWorker = () => undefined;
