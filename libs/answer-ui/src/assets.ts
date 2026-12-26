import url from '@jitl/quickjs-wasmfile-release-sync/wasm?url';

/** The engine. The compact one starts with half the memory. */
export async function engineBytes(
  compact = false
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(
    compact ? new URL('../dist/quickjs-8m.wasm', import.meta.url).href : url
  );
  if (!response.ok) throw Error('Cannot load QuickJS');
  return new Uint8Array(await response.arrayBuffer());
}
