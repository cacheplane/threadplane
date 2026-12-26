import type { InputValue } from './api';
import type { Frame, Program } from './protocol';
import type { createRuntime } from './runtime';

export type Request = (
  | { type: 'close' }
  | { type: 'checkpoint' }
  | { type: 'tick'; revision: number; id: number }
  | {
      type: 'restore';
      checkpoint: unknown;
      programs: Program[];
      frame?: Frame;
    }
  | { type: 'install'; program: Program }
  | { type: 'input'; revision: number; index: number; value: InputValue }
) & { measure?: boolean; trace?: boolean };

type Engine = Awaited<ReturnType<typeof createRuntime>>;

/** One Emscripten instance per worker. Each lease opens and owns a QuickJS runtime. */
export function createGuests(engine: Engine) {
  const guests = new Map<
    number,
    {
      runtime: ReturnType<Engine['open']>;
      measure: boolean;
      hooks: boolean;
      trace: boolean;
    }
  >();
  function close(id: number) {
    const entry = guests.get(id);
    guests.delete(id);
    entry?.runtime.dispose();
  }
  return {
    get size() {
      return guests.size;
    },
    /** `wait` is how long the page waits for the reply. */
    run(id: number, data: Request, capture = false, wait?: number): unknown {
      if (data.type === 'close') {
        close(id);
        return null;
      }
      let entry = guests.get(id);
      if (!entry) {
        if (data.type !== 'restore' && data.type !== 'install') return null;
        entry = {
          runtime: engine.open(),
          measure: !!data.measure,
          trace: !!data.trace,
          hooks: !!(data.type === 'install' ? data.program : data.programs[0])
            ?.hooks,
        };
        guests.set(id, entry);
      }
      const { runtime, measure } = entry;
      try {
        let reply: unknown;
        switch (data.type) {
          case 'checkpoint':
            reply = runtime.checkpoint();
            break;
          case 'restore':
            reply = runtime.restore(
              data.checkpoint,
              data.programs,
              data.frame
            );
            break;
          case 'tick':
            reply = runtime.tick(data.revision, data.id, wait);
            break;
          case 'input':
            reply = runtime.inputMessage(
              data.revision,
              data.index,
              data.value,
              wait
            );
            break;
          case 'install': {
            const frame = runtime.install(data.program);
            reply =
              data.program.kind === 'append'
                ? { revision: frame.revision, node: frame.nodes.at(-1) }
                : frame;
            break;
          }
        }
        if (entry.hooks && data.type !== 'checkpoint')
          reply = {
            reply,
            clocks: runtime.clocks(),
            ...(entry.trace ? { trace: runtime.trace() } : {}),
          };
        const ack = measure ? { bytes: engine.wasmBytes(), reply } : reply;
        return capture ? { ack, checkpoint: runtime.checkpoint() } : ack;
      } catch (error) {
        // A Wasm trap can invalidate the shared instance. Escalate to worker retirement.
        if (error instanceof WebAssembly.RuntimeError) throw error;
        close(id);
        return null;
      }
    },
  };
}
