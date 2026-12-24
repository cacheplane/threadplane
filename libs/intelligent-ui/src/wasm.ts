import { wasmUrl, compactUrl } from './assets';

export type WasmMode = 'inline' | 'local' | 'shared' | 'compact';

export async function compileQuickJS(asset = wasmUrl) {
  const response = await fetch(asset);
  if (!response.ok) throw Error('Cannot load QuickJS');
  if (
    WebAssembly.compileStreaming &&
    response.headers.get('content-type') === 'application/wasm'
  ) {
    return WebAssembly.compileStreaming(response);
  }
  return WebAssembly.compile(await response.arrayBuffer());
}

export function moduleCache(compile: typeof compileQuickJS) {
  let pending: Promise<WebAssembly.Module> | undefined;
  return () =>
    (pending ??= compile().catch((error) => {
      pending = undefined;
      throw error;
    }));
}

// Only the immutable compiled code is cached in the page. Workers instantiate it.
const pageModules = {
  shared: moduleCache(compileQuickJS),
  compact: moduleCache(() => compileQuickJS(compactUrl)),
};

/** Fetch and compile the engine ahead of the first worker that needs it. */
export const warm = (mode: 'shared' | 'compact') => pageModules[mode]();

export async function postStartup(
  worker: Pick<Worker, 'postMessage'>,
  request: object,
  current: () => boolean,
  mode: 'shared' | 'compact' = 'shared',
  get = pageModules[mode]
): Promise<WasmMode | undefined> {
  let wasm: WebAssembly.Module;
  try {
    wasm = await get();
  } catch {
    if (!current()) return;
    worker.postMessage(request);
    return 'inline';
  }
  if (!current()) return;
  try {
    // Structured clone. The original module must remain available for later workers.
    worker.postMessage({
      ...request,
      wasm,
      ...(mode === 'compact' ? { compact: true } : {}),
    });
    return mode;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'DataCloneError'))
      throw error;
    worker.postMessage(request);
    return 'inline';
  }
}
