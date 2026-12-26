import { reportRuntime } from '../src/runtime-report';
import { arrives, Unavailable } from '../src/unavailable';

/**
 * The engine, unpacked. It is the text of a module, because every bundler
 * finds an import and few find a WebAssembly file.
 */
export async function engineBytes(
  compact = false
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const { packed, compactAt } = await arrives(import('./chunks/engine.js'));
    // A plain loop. Uint8Array.from with a callback takes ten times as long.
    const characters = atob(packed);
    const deflated = new Uint8Array(characters.length);
    for (let i = 0; i < characters.length; i++)
      deflated[i] = characters.charCodeAt(i);
    const bytes = new Uint8Array(
      await new Response(
        new Blob([deflated])
          .stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))
      ).arrayBuffer()
    );
    // The initial memory: 128 pages, not 256. See build-wasm.mts.
    if (compact) bytes[compactAt] = 1;
    return bytes;
  } catch (error) {
    reportRuntime(
      'the engine (chunks/engine.js)',
      error instanceof Unavailable ? error.cause : error
    );
    throw error;
  }
}
