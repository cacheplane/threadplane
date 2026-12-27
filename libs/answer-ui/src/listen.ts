import { emptyModule } from './empty-module';
import { createGuests, type Request } from './guests';
import { createRuntime } from './runtime';
import type { Engine } from './wasm';

type Startup = { wasm?: Engine; compact?: boolean };
type Packet = Startup &
  (
    | Request
    | { type: 'pool'; id: number; seq: number; wait: number; request: Request }
  );

/**
 * WebKit can sleep through the end of a WebAssembly call in a worker, until
 * anything else happens there. https://webkit.org/b/325822 fixed it in December
 * 2026, for later versions. A timer is something else, so the worst is a wait
 * this long.
 */
const wakeMs = 50;

async function open(startup: Startup) {
  const awake = setInterval(() => undefined, wakeMs);
  try {
    return await prepare(startup);
  } finally {
    clearInterval(awake);
  }
}

async function prepare({ wasm, compact }: Startup) {
  // Safari compiles a module under a policy that forbids Wasm and refuses only
  // to run it, and the engine's loader never settles then. Ask first.
  try {
    await WebAssembly.instantiate(emptyModule);
  } catch (error) {
    console.error(
      "Interactive blocks need WebAssembly, and this page does not allow it. With a Content Security Policy, add 'wasm-unsafe-eval' to script-src.",
      error
    );
    throw error;
  }
  return createGuests(
    await createRuntime(
      wasm && !(wasm instanceof WebAssembly.Module)
        ? await WebAssembly.compile(wasm)
        : wasm,
      compact
    )
  );
}

/** Be the worker. */
export function listen() {
  let instance: ReturnType<typeof open> | undefined;
  self.onmessage = async ({ data }: MessageEvent<Packet>) => {
    try {
      instance ??= open(data);
      const guests = await instance;
      if (data.type === 'pool') {
        const { id, seq, wait, request } = data;
        self.postMessage({
          id,
          seq,
          reply: guests.run(id, request, true, wait),
        });
      } else self.postMessage(guests.run(0, data));
    } catch {
      // A missing envelope is fatal for the whole worker. Never forward guest errors.
      self.postMessage(null);
    }
  };
  // See `workerStarter`.
  self.postMessage('ready');
}
