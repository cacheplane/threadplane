import { postStartup, type WasmMode } from './wasm';
import { spawnWorker } from './spawn';
import type { WorkerPort } from './start-worker';
import { startFailure } from './unavailable';
import { countdown, limits } from './clock';

export type AnswerUiPort = {
  postMessage(request: object): void;
  terminate(): void;
};
type PoolFailure =
  | 'timeout'
  | 'worker-failed'
  | 'invalid-reply'
  | 'runtime-unavailable';
type Listener = {
  reply: (data: unknown) => void;
  fail: (code: PoolFailure) => void;
  recover?: () => void;
  onMode?: (mode: WasmMode) => void;
};
type Job = { id: number; seq: number; request: object; first: boolean };
type Options = {
  size?: number;
  idleMs?: number;
  mode?: WasmMode;
  create?: () => WorkerPort;
  onSize?: (count: number) => void;
};

export function createWorkerPool({
  size = 2,
  idleMs = 10000,
  mode = 'shared',
  create = spawnWorker,
  onSize,
}: Options = {}) {
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !Number.isFinite(idleMs) ||
    idleMs < 0
  )
    throw Error('Invalid pool limits');
  const slots = new Set<ReturnType<typeof spawn>>();
  function notifySize() {
    try {
      onSize?.(slots.size);
    } catch (error) {
      // A telemetry callback must not interrupt cleanup or recovery.
      globalThis.reportError?.(error);
    }
  }
  let closed = false,
    nextId = 0;
  function spawn() {
    const worker = create();
    const clients = new Map<number, Listener>();
    const queue: Job[] = [];
    let pending: Job | undefined;
    let actual: WasmMode | undefined;
    let sequence = 0;
    let stopWaiting: (() => void) | undefined;
    let idle: ReturnType<typeof setTimeout>;
    const slot = { clients, acquire, retire };
    slots.add(slot);
    notifySize();

    function retire(code: PoolFailure = 'worker-failed') {
      if (!slots.delete(slot)) return;
      stopWaiting?.();
      clearTimeout(idle);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      queue.length = 0;
      const suspect = pending?.id;
      pending = undefined;
      const lost = [...clients];
      clients.clear();
      notifySize();
      // A broken host callback must not prevent another answer seeing the loss.
      for (const [id, client] of lost) {
        try {
          // No other worker of this page can start either.
          if (code === 'runtime-unavailable') client.fail(code);
          else if (!closed && id !== suspect && client.recover)
            client.recover();
          else client.fail(id === suspect ? code : 'worker-failed');
        } catch (error) {
          globalThis.reportError?.(error);
        }
      }
    }

    // Queue at most one operation per active answer. Start the countdown
    // when dispatched, so queueing behind a sibling cannot consume an edit's budget.
    function pump() {
      if (pending || !slots.has(slot)) return;
      pending = queue.shift();
      if (!pending) {
        if (!clients.size) idle = setTimeout(retire, idleMs);
        return;
      }
      const others = clients.size - Number(clients.has(pending.id));
      const { firstReplyMs, replyMs } = others ? limits.shared : limits;
      const wait = pending.first ? firstReplyMs : replyMs;
      const packet = {
        type: 'pool',
        id: pending.id,
        seq: pending.seq,
        // An edit that has to be undone must fit in it.
        wait,
        request: pending.request,
      };
      stopWaiting = countdown(wait, () => retire('timeout'));
      try {
        if (actual) worker.postMessage(packet);
        else if (mode === 'shared' || mode === 'compact') {
          void postStartup(worker, packet, () => slots.has(slot), mode)
            .then((result) => {
              actual = result;
            })
            .catch((error) => retire(startFailure(error)));
        } else {
          actual = mode;
          worker.postMessage(packet);
        }
      } catch {
        retire();
      }
    }
    worker.onerror = ({ error }) => retire(startFailure(error));
    worker.onmessageerror = () => retire();
    worker.onmessage = ({ data }) => {
      if (!slots.has(slot)) return;
      if (
        !pending ||
        !data ||
        data.id !== pending.id ||
        data.seq !== pending.seq ||
        !('reply' in data)
      )
        return retire('invalid-reply');
      stopWaiting?.();
      const job = pending;
      pending = undefined;
      const client = clients.get(job.id);
      try {
        if (client) {
          if (job.first && actual) client.onMode?.(actual);
          client.reply(data.reply);
        }
      } finally {
        pump();
      }
    };

    function acquire(listener: Listener): AnswerUiPort {
      if (!slots.has(slot)) throw Error('Worker retired during startup');
      clearTimeout(idle);
      const id = ++nextId;
      clients.set(id, listener);
      let first = true;
      return {
        postMessage(request) {
          if (!clients.has(id)) throw Error('Released answer');
          if (pending?.id === id || queue.some((job) => job.id === id))
            throw Error('Request already pending');
          queue.push({ id, seq: ++sequence, request, first });
          first = false;
          pump();
        },
        terminate() {
          if (!clients.delete(id)) return;
          const index = queue.findIndex((job) => job.id === id);
          if (index !== -1) queue.splice(index, 1);
          if (!first)
            queue.push({
              id,
              seq: ++sequence,
              request: { type: 'close' },
              first: false,
            });
          pump();
        },
      };
    }
    return slot;
  }
  return {
    get size() {
      return slots.size;
    },
    acquire(listener: Listener) {
      if (closed) throw Error('Pool disposed');
      const least = [...slots].sort(
        (a, b) => a.clients.size - b.clients.size
      )[0];
      const slot =
        !least || (least.clients.size > 0 && slots.size < size)
          ? spawn()
          : least;
      return slot.acquire(listener);
    },
    dispose() {
      closed = true;
      for (const slot of [...slots]) slot.retire();
    },
  };
}
export type WorkerPool = ReturnType<typeof createWorkerPool>;
