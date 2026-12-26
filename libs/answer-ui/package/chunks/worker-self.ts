import { listen } from '../../src/listen';

/**
 * Where this module is, for the page to start it as a worker. Only a bundler
 * that keeps it in a file of its own gives an address that can be used.
 */
export const url = import.meta.url;
if ('WorkerGlobalScope' in globalThis) listen();
