import * as z from 'zod';
import {
  maxProgramSize,
  maxSourceSize,
  program,
  programLength,
  validTransition,
  type Program,
} from './protocol';

const event = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('delta'), text: z.string().max(maxSourceSize) }),
  z.strictObject({
    type: z.literal('program'),
    program: program.refine((p) => p.kind === 'append' || p.selective === true),
  }),
  z.strictObject({
    type: z.literal('done'),
    revision: z.int().positive().max(32),
  }),
  z.strictObject({ type: z.literal('error'), message: z.string().max(200) }),
]);
export type LiveEvent = z.infer<typeof event>;

export async function readLive(
  body: ReadableStream<Uint8Array>,
  receive: (message: LiveEvent) => void,
  signal?: AbortSignal
) {
  const reader = body.getReader();
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', abort, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '',
    done = false,
    count = 0,
    sourceSize = 0,
    programSize = 0;
  let previous: Program | undefined;
  try {
    signal?.throwIfAborted();
    while (true) {
      const part = await reader.read();
      signal?.throwIfAborted();
      if (part.done) break;
      const lines = (
        buffer + decoder.decode(part.value, { stream: true })
      ).split('\n');
      buffer = lines.pop() ?? '';
      if (buffer.length > 256000) throw Error('Oversize event');
      for (const line of lines) {
        signal?.throwIfAborted();
        if (done) throw Error('Event after completion');
        const data = event.parse(JSON.parse(line));
        if (data.type === 'program') {
          if (data.program.revision !== ++count)
            throw Error('Missing revision');
          if (!validTransition(previous, data.program))
            throw Error('Missing or unexpected continuation');
          previous = data.program;
          programSize += programLength(data.program);
          if (programSize > maxProgramSize) throw Error('Program too large');
        }
        if (data.type === 'delta') {
          sourceSize += data.text.length;
          if (sourceSize > maxSourceSize) throw Error('Source too large');
        }
        if (
          data.type === 'done' &&
          (data.revision !== count || previous?.early)
        )
          throw Error('Unexpected final revision');
        done = data.type === 'error' || data.type === 'done';
        receive(data);
      }
    }
    if (!done || buffer || decoder.decode()) throw Error('Incomplete stream');
  } finally {
    signal?.removeEventListener('abort', abort);
    try {
      await reader.cancel();
    } finally {
      reader.releaseLock();
    }
  }
}
