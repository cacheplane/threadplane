import { createRuntime } from './runtime';
import { compileQuickJS } from './wasm';
import { createGuests, type Request } from './guests';

type Startup = { wasm?: WebAssembly.Module | 'local'; compact?: boolean };
type Packet = Startup &
  (Request | { type: 'pool'; id: number; seq: number; request: Request });

async function open({ wasm, compact }: Startup) {
  return createGuests(
    await createRuntime(
      wasm === 'local' ? await compileQuickJS() : wasm,
      compact
    )
  );
}

let instance: ReturnType<typeof open> | undefined;
self.onmessage = async ({ data }: MessageEvent<Packet>) => {
  try {
    instance ??= open(data);
    const guests = await instance;
    if (data.type === 'pool') {
      const { id, seq, request } = data;
      self.postMessage({ id, seq, reply: guests.run(id, request, true) });
    } else self.postMessage(guests.run(0, data));
  } catch {
    // A missing envelope is fatal for the whole worker. Never forward guest errors.
    self.postMessage(null);
  }
};
