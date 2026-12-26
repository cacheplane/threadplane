import { engineBytes } from './assets';

export type WasmMode = 'inline' | 'shared' | 'compact';
/** The compiled engine, or its bytes for the worker to compile. */
export type Engine = WebAssembly.Module | Uint8Array<ArrayBuffer>;

export async function loadEngine(compact = false): Promise<Engine> {
  const bytes = await engineBytes(compact);
  try {
    // A clone, because some browsers compile a module that they cannot send.
    return structuredClone(await WebAssembly.compile(bytes));
  } catch {
    // The page may not compile, and a worker from a file has its own policy.
    return bytes;
  }
}

export function moduleCache(load: () => Promise<Engine>) {
  let pending: Promise<Engine> | undefined;
  return () =>
    (pending ??= load().catch((error) => {
      pending = undefined;
      throw error;
    }));
}

// Only the immutable compiled code is cached in the page. Workers instantiate it.
const pageModules = {
  shared: moduleCache(() => loadEngine()),
  compact: moduleCache(() => loadEngine(true)),
};

/** Load and compile the engine ahead of the first worker that needs it. */
export const warm = (mode: 'shared' | 'compact') => pageModules[mode]();

export async function postStartup(
  worker: Pick<Worker, 'postMessage'>,
  request: object,
  current: () => boolean,
  mode: 'shared' | 'compact' = 'shared',
  get = pageModules[mode]
): Promise<WasmMode | undefined> {
  const wasm = await get();
  if (!current()) return;
  // A structured clone. The original must remain available for later workers.
  worker.postMessage({
    ...request,
    wasm,
    ...(mode === 'compact' ? { compact: true } : {}),
  });
  return mode;
}
