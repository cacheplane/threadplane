import { createHash } from 'node:crypto';
import { BaseTracer, type Run } from '@langchain/core/tracers/base';
import type { MemorySaver } from '@langchain/langgraph';

export function digest(value: number | string) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export class Audit {
  private readonly candidates = new Map<string, Set<string>>();
  private traces = 0;

  localTracer() {
    const record = (run: Run) => {
      this.inspect('trace', run);
      this.traces++;
    };
    return new (class extends BaseTracer {
      name = 'local-probe';
      protected async persistRun(run: Run) {
        record(run);
      }
    })();
  }

  // This detector is intentionally limited to the harness's eight-digit markers.
  // Never store callback inputs, prompts or serialized graph events in the audit.
  inspect(surface: string, value: unknown) {
    const text =
      value instanceof Uint8Array
        ? Buffer.from(value).toString()
        : JSON.stringify(value);
    for (const match of text?.matchAll(/(?=(\d{8}))/g) ?? []) {
      const key = digest(match[1]);
      const hits = this.candidates.get(key) ?? new Set<string>();
      hits.add(surface);
      this.candidates.set(key, hits);
    }
  }

  async report(saver: MemorySaver, thread: string, key: string) {
    let checkpoints = 0;
    let starts = 0;
    let writes = 0;
    for (const namespace of Object.values(saver.storage[thread] ?? {})) {
      for (const [raw, metadata] of Object.values(namespace)) {
        this.inspect('raw checkpoint', raw);
        this.inspect('raw metadata', metadata);
      }
    }
    for (const [id, entries] of Object.entries(saver.writes)) {
      if (JSON.parse(id)[0] !== thread) continue;
      for (const [task, channel, raw] of Object.values(entries)) {
        this.inspect('raw writes', [task, channel]);
        this.inspect('raw writes', raw);
      }
    }
    for await (const tuple of saver.list({
      configurable: { thread_id: thread },
    })) {
      const { checkpoint, pendingWrites } = tuple;
      checkpoints++;
      if ('__start__' in checkpoint.channel_values) {
        starts++;
        this.inspect('__start__', checkpoint.channel_values.__start__);
      }
      this.inspect('checkpoint', tuple);
      this.inspect('pending writes', pendingWrites);
      writes += pendingWrites?.length ?? 0;
    }
    return {
      checkpoints,
      starts,
      writes,
      traces: this.traces,
      leaks: [...(this.candidates.get(key) ?? [])],
    };
  }
}
