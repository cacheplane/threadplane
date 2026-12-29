import type { Message } from './message.js';

// Equal keys certify that every entry before the last is the same immutable
// message. Do not retain earlier arrays: a long stream publishes many of them.
const history = new WeakMap<ɵMessageReader, { readonly base?: readonly Message[] }>();

/** @internal A dense, read-only transcript. Native arrays also satisfy it. */
export type ɵMessageReader = Pick<readonly Message[], 'length' | 'at'>;

const readers = new WeakMap<object, ɵMessageReader>();
const renderSnapshots = new WeakMap<object, () => object>();

/** @internal Keep lazy fields private. Public consumers may require frozen
 * data descriptors, including when validating a saved turn. */
export function ɵsnapshotGetter<T extends object>(read: () => T): () => T {
  const copies = new WeakMap<T, T>();
  const getSnapshot = () => {
    const snapshot = read();
    if (!readers.has(snapshot)) return snapshot;
    let copy = copies.get(snapshot);
    if (!copy) {
      copy = Object.freeze({ ...snapshot });
      copies.set(snapshot, copy);
    }
    return copy;
  };
  renderSnapshots.set(getSnapshot, read);
  return getSnapshot;
}

/** @internal Only sessions with a registered getter have a lazy view. */
export function ɵrenderSnapshot<T extends object>(session: { getSnapshot(): T }): T {
  const read = renderSnapshots.get(session.getSnapshot);
  return read ? read() as T : session.getSnapshot();
}

/** @internal Only reuse a key for immutable versions of the same assistant
 * with identical history. Only the internal snapshot is lazy. */
export function ɵregisterMessageReader(
  snapshot: object,
  reader: ɵMessageReader,
  key: { readonly base: readonly Message[] }
): void {
  readers.set(snapshot, reader);
  history.set(reader, key);
}

/** @internal Snapshots without a registered reader use their native array. */
export function ɵmessageReader(snapshot: object): ɵMessageReader | undefined {
  return readers.get(snapshot);
}

/** Internal to snapshot producers. Call only after verifying an identical
 * prefix on two owned arrays. The key survives skipped publications. */
export function ɵrecordMessageHistory(
  next: readonly Message[],
  previous: readonly Message[]
): void {
  if (!next.length || next.length !== previous.length) return;
  const tail = next[next.length - 1];
  const prior = previous[previous.length - 1];
  if (tail.role !== 'assistant' || prior.role !== 'assistant' || tail.id !== prior.id) return;
  const key = history.get(previous) ?? {};
  history.set(previous, key);
  history.set(next, key);
}

/** Internal to renderers. True when a message that so far only reasoned goes
 * on as `next`, which can have another ID: an AG-UI answer is its own record.
 * Ask only for two messages at the same place, the first of them now gone. */
export function ɵcontinuesReasoning(
  previous: Message | undefined,
  next: Message | undefined
): boolean {
  return (
    !!previous?.reasoning &&
    !previous.content &&
    previous.delivery.generation === next?.delivery.generation
  );
}

/** Internal to renderers. Unmarked snapshots (including mutable adapters)
 * always need full reconciliation, even if the array reference is stable. */
export function ɵsameMessageHistory(
  previous: ɵMessageReader | undefined,
  next: ɵMessageReader
): boolean {
  const key = previous && history.get(previous);
  return key !== undefined && key === history.get(next);
}

/** @internal The old history is intact across a tail update or a single
 * assistant append. A skipped first publication still shares the same base. */
export function ɵonlyTailChanged(
  previous: ɵMessageReader | undefined,
  next: ɵMessageReader
): boolean {
  if (!previous) return false;
  if (previous.length === next.length) return ɵsameMessageHistory(previous, next);
  return next.length === previous.length + 1 && history.get(next)?.base === previous;
}
