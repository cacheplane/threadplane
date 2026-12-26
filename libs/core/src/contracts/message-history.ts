import type { Message } from './message.js';

// Equal keys certify that every entry before the last is the same immutable
// message. Do not retain earlier arrays: a long stream publishes many of them.
const history = new WeakMap<readonly Message[], object>();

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
  previous: readonly Message[] | undefined,
  next: readonly Message[]
): boolean {
  const key = previous && history.get(previous);
  return key !== undefined && key === history.get(next);
}
