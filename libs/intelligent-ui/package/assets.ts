// Distributed ESM uses sibling URLs, including when served under a base path.
export const wasmUrl = new URL('./engine.wasm', import.meta.url).href;
export const compactUrl = new URL('./quickjs-8m.wasm', import.meta.url).href;
export const spawnWorker = () =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
