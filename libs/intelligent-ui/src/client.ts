import {
  checkpoint,
  atomTrace,
  type AtomTrace,
  clocks,
  type Clocks,
  type Checkpoint,
  appended,
  maxProgramSize,
  programLength,
  validTransition,
  rejection,
  update,
  mergeUpdate,
  validateFrame,
  program,
  type Frame,
  type Program,
} from './protocol';
import { postStartup, type WasmMode } from './wasm';
import type { AnswerPort, WorkerPool } from './pool';
import { createFrameDelivery } from './delivery';
import { spawnWorker } from './spawn';
import type { AnswerError, InputRejection } from './api';

export type Phase =
  | 'idle'
  | 'starting'
  | 'active'
  | 'suspending'
  | 'suspended'
  | 'restoring'
  | 'disposed';

type WorkerOptions = {
  pool?: WorkerPool;
  mode?: WasmMode;
  onMode?: (mode: WasmMode) => void;
  onPhase?: (phase: Phase) => void;
  onClocks?: (count: number) => void;
  onTrace?: (trace: AtomTrace) => void;
  onMemory?: (bytes: number) => void;
  onInputRejected?: (reason: InputRejection) => void;
};

/** One serialized request per answer, at most one live worker lease. */
export function connect(
  create: () => Worker,
  changed: (frame: Frame) => void,
  failed: (error: AnswerError) => void,
  {
    onPhase,
    onClocks,
    onTrace,
    mode = 'inline',
    onMode,
    onMemory,
    pool,
    onInputRejected,
  }: WorkerOptions = {}
) {
  let worker: AnswerPort | undefined;
  let frame: Frame | undefined;
  let saved: Checkpoint | undefined;
  let committed: Checkpoint | undefined;
  let dispatched: [number, number] | undefined;
  let retried = false;
  let waiting:
    | 'input'
    | 'tick'
    | 'install'
    | 'restore'
    | 'checkpoint'
    | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let acquiring = false,
    hidden = false,
    closed = false,
    programSize = 0;
  // frame.revision divides the replay prefix from buffered streaming revisions.
  const programs: Program[] = [];
  const delivery = createFrameDelivery(changed, onInputRejected);
  // A timer is a lease on a callback in this guest, never executable code.
  // Coalesce missed ticks during backpressure and discard them on release.
  const scheduled = new Map<
    number,
    { ms: number; handle: ReturnType<typeof setInterval> }
  >();
  const due = new Set<number>();
  function schedule(next: Clocks) {
    const before = scheduled.size;
    for (const [id, t] of scheduled) {
      if (next.some((c) => c.id === id && c.ms === t.ms)) continue;
      clearInterval(t.handle);
      scheduled.delete(id);
      due.delete(id);
    }
    for (const { id, ms } of next) {
      if (scheduled.has(id)) continue;
      const handle = setInterval(() => {
        if (!closed && !hidden && scheduled.get(id)?.handle === handle) {
          due.add(id);
          send();
        }
      }, ms);
      scheduled.set(id, { ms, handle });
    }
    if (before !== scheduled.size) onClocks?.(scheduled.size);
  }
  function release() {
    schedule([]);
    clearTimeout(timer);
    if (!worker) return;
    worker.terminate();
    worker = undefined;
  }
  function dispose() {
    if (closed) return;
    closed = true;
    release();
    programs.length = 0;
    delivery.dispose();
    saved = committed = frame = dispatched = undefined;
    onPhase?.('disposed');
  }
  function fail(code: AnswerError['code'] = 'invalid-reply') {
    if (!closed) {
      const revision = frame?.revision ?? 0;
      dispose();
      failed({ code, revision });
    }
  }
  // Only a neighbor of a failed request may retry. The pool has discarded the
  // old lease, so queued work must be reconstructed from the committed prefix.
  function recover() {
    if (closed) return;
    if (retried || (frame && !committed)) return fail('worker-failed');
    retried = true;
    release();
    saved = committed;
    if (dispatched) delivery.retry(dispatched);
    dispatched = undefined;
    waiting = undefined;
    if (hidden) onPhase?.(frame ? 'suspended' : 'idle');
    else send();
  }
  function start(owner: AnswerPort, request: object) {
    if (onTrace) request = { ...request, trace: true };
    if (onMemory) request = { ...request, measure: true };
    if (pool) {
      owner.postMessage(request);
      return;
    }
    if (mode === 'shared' || mode === 'compact') {
      void postStartup(owner, request, () => owner === worker, mode)
        .then((actual) => {
          if (owner === worker && actual) onMode?.(actual);
        })
        .catch(() => {
          if (owner === worker) fail('worker-failed');
        });
    } else {
      owner.postMessage(
        mode === 'local' ? { ...request, wasm: 'local' } : request
      );
      onMode?.(mode);
    }
  }
  function send() {
    if (closed || acquiring || waiting || !programs.length) return;
    try {
      if (!worker) {
        if (hidden) return;
        // A host callback can synchronously remove the answer or install a
        // newer revision. Do not create two leases or strand one on teardown.
        acquiring = true;
        onPhase?.(saved ? 'restoring' : 'starting');
        if (closed) return;
        const error = (code: AnswerError['code']) => {
          if (owner === worker) fail(code);
        };
        const reply = (data: unknown) => {
          if (owner === worker) receive(data);
        };
        let owner: AnswerPort;
        if (pool)
          owner = pool.acquire({
            fail: error,
            reply,
            onMode,
            recover: () => {
              if (owner === worker) recover();
            },
          });
        else {
          const dedicated = create();
          dedicated.onerror = dedicated.onmessageerror = () =>
            error('worker-failed');
          dedicated.onmessage = (event) => reply(event.data);
          owner = {
            postMessage: (request) => dedicated.postMessage(request),
            terminate() {
              dedicated.onmessage =
                dedicated.onerror =
                dedicated.onmessageerror =
                  null;
              dedicated.terminate();
            },
          };
        }
        acquiring = false;
        if (closed) return owner.terminate();
        worker = owner;
      }
      const entry = frame && !saved ? delivery.take() : undefined;
      if (saved) {
        waiting = 'restore';
        start(worker, {
          type: 'restore',
          checkpoint: saved,
          programs: programs.slice(0, saved.revision),
        });
      } else if (frame && entry) {
        const [index, value] = entry;
        dispatched = entry;
        waiting = 'input';
        worker.postMessage({
          type: 'input',
          revision: frame.revision,
          index,
          value,
        });
      } else if (hidden && frame) {
        if (pool && committed) {
          saved = committed;
          release();
          onPhase?.('suspended');
          return;
        }
        waiting = 'checkpoint';
        worker.postMessage({ type: 'checkpoint' });
        onPhase?.('suspending');
      } else if (frame && due.size && frame.revision === programs.length) {
        const [id] = due;
        due.delete(id);
        waiting = 'tick';
        worker.postMessage({ type: 'tick', id, revision: frame.revision });
      } else {
        const next = programs[frame?.revision ?? 0];
        if (!next) return;
        waiting = 'install';
        const request = { type: 'install', program: next };
        if (frame) worker.postMessage(request);
        else start(worker, request);
      }
      if (!pool)
        timer = setTimeout(
          () => fail('timeout'),
          !frame || saved ? 10000 : 1500
        );
    } catch {
      fail('worker-failed');
    }
  }
  function receive(data: unknown) {
    clearTimeout(timer);
    const request = waiting;
    waiting = undefined;
    let failure: AnswerError['code'] =
      request === 'restore' ? 'restore-failed' : 'invalid-reply';
    try {
      if (!request) return fail();
      if (data === null)
        return fail(request === 'restore' ? 'restore-failed' : 'guest-failed');
      let mark: Checkpoint | undefined;
      if (pool) {
        if (
          !data ||
          typeof data !== 'object' ||
          !('ack' in data) ||
          !('checkpoint' in data)
        )
          return fail();
        mark = checkpoint.parse(data.checkpoint);
        data = data.ack;
      }
      if (onMemory) {
        if (
          !data ||
          typeof data !== 'object' ||
          !('bytes' in data) ||
          !('reply' in data) ||
          typeof data.bytes !== 'number' ||
          !Number.isSafeInteger(data.bytes) ||
          data.bytes <= 0 ||
          data.bytes % 65536 !== 0
        )
          return fail();
        onMemory(data.bytes);
        data = data.reply;
      }
      let trace: AtomTrace | undefined;
      let timers: Clocks | undefined;
      if (programs[0]?.hooks && request !== 'checkpoint') {
        if (
          !data ||
          typeof data !== 'object' ||
          !('clocks' in data) ||
          !('reply' in data)
        )
          return fail();
        timers = clocks.parse(data.clocks);
        if (onTrace && programs[0].atoms && 'trace' in data)
          trace = atomTrace.parse(data.trace);
        data = data.reply;
      }
      // Reconcile external timers only once the candidate reply and its
      // checkpoint have passed all validation, including on replay.
      function commitEffects() {
        if (timers) schedule(timers);
        if (trace) onTrace?.(trace);
      }
      if (request === 'checkpoint') {
        const mark = checkpoint.parse(data);
        if (mark.revision !== frame?.revision) return fail();
        if (hidden) {
          saved = mark;
          release();
          onPhase?.('suspended');
        } else onPhase?.('active');
      } else if (request === 'restore') {
        if (pool && JSON.stringify(mark) !== JSON.stringify(saved))
          return fail(failure);
        // Keep the original host nodes and focus. Reject any replay drift.
        if (JSON.stringify(validateFrame(data)) !== JSON.stringify(frame))
          return fail(failure);
        saved = undefined;
        commitEffects();
        onPhase?.('active');
      } else {
        const expected = (frame?.revision ?? 0) + Number(request === 'install');
        let next: Frame;
        if (request === 'install' && programs[expected - 1].kind === 'append') {
          if (!frame) return fail();
          const patch = appended.parse(data);
          next = {
            revision: patch.revision,
            nodes: [...frame.nodes, patch.node],
          };
        } else if (
          (request === 'input' || request === 'tick') &&
          programs[0].selective
        ) {
          if (!frame) return fail();
          if (data && typeof data === 'object' && 'type' in data) {
            const reason = rejection.parse(data);
            const { index, conflictIndex, revision } = reason;
            const conflict = frame.nodes[conflictIndex];
            if (
              revision !== frame.revision ||
              index !== dispatched?.[0] ||
              index === conflictIndex ||
              (conflict?.type !== 'slider' && conflict?.type !== 'select') ||
              (mark && JSON.stringify(mark) !== JSON.stringify(committed))
            )
              return fail();
            delivery.reject(reason);
            next = frame;
          } else next = mergeUpdate(frame, update.parse(data));
        } else next = validateFrame(data);
        if (next.revision !== expected || next.nodes.length !== expected)
          return fail();
        if (mark && mark.revision !== next.revision) return fail();
        next = delivery.reconcile(next, !!programs[0].selective);
        committed = mark;
        dispatched = undefined;
        retried = false;
        const first = !frame;
        frame = next;
        commitEffects();
        failure = 'host-failed';
        if (first) onPhase?.('active');
        delivery.publish(next);
      }
      send();
    } catch {
      fail(failure);
    }
  }
  return {
    whenFrame: (revision: number) =>
      delivery.whenFrame(revision, programs.length),
    /** Every installed revision has its frame and no request is in flight. */
    drawn: () =>
      !waiting && !acquiring && (frame?.revision ?? 0) === programs.length,
    install(data: unknown) {
      if (closed) return;
      const checked = program.safeParse(data);
      if (!checked.success || checked.data.revision !== programs.length + 1)
        return fail('invalid-program');
      const p = checked.data;
      if (
        programs.length &&
        (programs[0].kind === 'full') !== (p.kind === 'full')
      )
        return fail('invalid-program');
      if (p.kind !== 'full') {
        if (!validTransition(programs.at(-1), p))
          return fail('invalid-program');
        programSize += programLength(p);
        if (programSize > maxProgramSize) return fail('invalid-program');
      }
      programs.push(p);
      send();
    },
    input(index: number, value: number) {
      if (!delivery.enqueue(index, value)) return;
      hidden = false;
      send();
    },
    suspend() {
      hidden = true;
      due.clear();
      send();
    },
    resume() {
      hidden = false;
      send();
    },
    dispose,
  };
}

export function startAnswer(
  changed: (frame: Frame) => void,
  failed: (error: AnswerError) => void,
  options: WorkerOptions & {
    target?: Element;
    keepAlive?: boolean;
    /**
     * Draw what the answer was given wherever it is, then follow the
     * target. Without it an answer that was never on screen does not start.
     */
    draw?: boolean;
  } = {}
) {
  let observer: IntersectionObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let visible = false,
    paused = false,
    visited = false,
    disposed = false;
  const session = connect(
    spawnWorker,
    (frame) => {
      changed(frame);
      // It may have just drawn the last revision it was given off screen.
      if (options.draw && !visible) sync();
    },
    (error) => {
      dispose();
      failed(error);
    },
    { ...options, mode: options.mode ?? 'shared' }
  );
  function sync() {
    if (disposed) return;
    clearTimeout(timer);
    if (paused) {
      session.suspend();
    } else if (
      (visible || (options.draw && !session.drawn())) &&
      !document.hidden
    ) {
      visited = true;
      session.resume();
    } else if (visited && !options.keepAlive) {
      timer = setTimeout(session.suspend, 400);
    }
  }
  function dispose() {
    disposed = true;
    clearTimeout(timer);
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
    session.dispose();
  }
  session.suspend();
  document.addEventListener('visibilitychange', sync);
  if (options.target && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      sync();
    });
    observer.observe(options.target);
  } else {
    visible = true;
    sync();
  }
  return {
    install(data: unknown) {
      session.install(data);
      // A revision that arrives off screen is drawn there.
      if (options.draw && !visible) sync();
    },
    whenFrame: session.whenFrame,
    // The playground can retain an undo checkpoint while its replacement
    // shares the same visible host. Visibility alone must not wake it.
    setPaused(value: boolean) {
      paused = value;
      sync();
    },
    input(index: number, value: number) {
      if (paused) return;
      session.input(index, value);
      if (!visible || document.hidden) sync();
    },
    dispose,
  };
}
