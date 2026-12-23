import {
  acceptsInput,
  sameControl,
  type Frame,
  type Rejection,
} from './protocol';
import type { InputRejection } from './api';
import { viewPosition, isPointerMove } from './primitives';

/** Host events target the last published frame, even if the worker is ahead. */
export function createFrameDelivery(
  changed: (frame: Frame) => void,
  onInputRejected?: (reason: InputRejection) => void
) {
  let closed = false;
  let published: Frame | undefined;
  const inputs: [number, number][] = [];
  const rejected = new Map<number, InputRejection>();
  const drafts = new Set<number>();
  // At most one shared promise per installed revision, allocated on demand.
  const deliveries = new Map<
    number,
    {
      promise: Promise<void>;
      resolve: () => void;
      reject: (reason: Error) => void;
    }
  >();
  let delivered = 0;
  const isPress = (i: number) =>
    ['button', 'view'].includes(published?.nodes[i]?.type ?? '');
  function coalescible(
    a: [number, number] | undefined,
    b: [number, number] | undefined
  ) {
    if (!a || !b || a[0] !== b[0] || viewPosition(a[1]) !== viewPosition(b[1]))
      return false;
    const node = published?.nodes[a[0]];
    if (node?.type !== 'view') return false;
    if (isPointerMove(a[1]) && isPointerMove(b[1])) return true;
    return (
      a[1] < 0 && b[1] < 0 && node.items[viewPosition(a[1])]?.type === 'range'
    );
  }
  function whenFrame(revision: number, installed: number): Promise<void> {
    if (closed) return Promise.reject(Error('Answer closed'));
    if (!Number.isInteger(revision) || revision < 1 || revision > installed)
      return Promise.reject(Error('Unknown revision'));
    if (delivered >= revision) return Promise.resolve();
    const pending = deliveries.get(revision);
    if (pending) return pending.promise;
    let resolve!: () => void, reject!: (reason: Error) => void;
    const promise = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    deliveries.set(revision, { promise, resolve, reject });
    return promise;
  }

  // The compiler fixes each setter by position, but the same numeric choice
  // can acquire a different meaning. Only forward edits that still apply.
  function reconcile(next: Frame, selective: boolean) {
    for (let pos = inputs.length - 1; pos >= 0; pos--) {
      const [index, value] = inputs[pos];
      const before = published?.nodes[index],
        after = next.nodes[index];
      if (!selective) {
        if (!sameControl(before, after) || !acceptsInput(after, value))
          throw Error('Control changed');
        continue;
      }
      if (!before || before.type !== after?.type)
        throw Error('Control replaced');
      const position = viewPosition(value);
      const oldItem =
        before.type === 'view' ? before.items[position] : undefined;
      const newItem = after.type === 'view' ? after.items[position] : undefined;
      if (
        !acceptsInput(after, value) ||
        (oldItem &&
          newItem &&
          (oldItem.tag !== newItem.tag ||
            oldItem.type !== newItem.type ||
            (oldItem.label ?? oldItem.text) !==
              (newItem.label ?? newItem.text))) ||
        (before.type === 'select' &&
          after.type === 'select' &&
          before.options[value] !== after.options[value])
      ) {
        inputs.splice(pos, 1);
        rejected.set(index, {
          code: 'stale-input',
          index,
          revision: next.revision,
        });
      }
    }
    if (inputs.length) return next;
    // Controlled inputs may have a native draft even if the user handler
    // ignored the change. Reapply the accepted value on the next publication.
    for (const index of drafts) {
      if (next.nodes[index] !== published?.nodes[index]) drafts.delete(index);
    }
    if (!drafts.size && !rejected.size) return next;
    const nodes = next.nodes.slice();
    for (const index of rejected.keys()) drafts.add(index);
    for (const index of drafts) nodes[index] = { ...nodes[index] };
    drafts.clear();
    return { ...next, nodes };
  }

  return {
    whenFrame,
    reconcile,
    enqueue(index: number, value: number) {
      if (closed || !acceptsInput(published?.nodes[index], value)) return false;
      rejected.delete(index);
      // A single view can contain many handlers. Never move a range
      // change past another item whose handler may observe that value.
      if (coalescible(inputs.at(-1), [index, value])) inputs.pop();
      // A press observes all preceding changes. Only coalesce drags within
      // the current run of continuous inputs, never across a button press.
      if (!isPress(index)) {
        for (let pos = inputs.length - 1; pos >= 0; pos--) {
          const i = inputs[pos][0];
          if (isPress(i)) break;
          if (i === index) {
            inputs.splice(pos, 1);
            break;
          }
        }
      }
      if (inputs.length >= 256) return false;
      inputs.push([index, value]);
      return true;
    },
    take() {
      const entry = inputs.shift();
      if (entry && entry[1] < 0 && published?.nodes[entry[0]]?.type === 'view')
        drafts.add(entry[0]);
      return entry;
    },
    retry(entry: [number, number]) {
      if (coalescible(entry, inputs[0])) return;
      // Mirror enqueue in reverse. A newer drag supersedes an interrupted
      // edit only if no intervening press needs to observe that edit.
      for (const [i] of inputs) {
        if (isPress(i)) break;
        if (i === entry[0]) return;
      }
      inputs.unshift(entry);
    },
    reject({ index, conflictIndex, revision }: Rejection) {
      if (!inputs.some(([i]) => i === index))
        rejected.set(index, {
          code: 'constraint',
          index,
          conflictIndex,
          revision,
        });
    },
    publish(next: Frame) {
      if (closed || inputs.length) return;
      published = next;
      changed(next);
      while (delivered < next.revision) {
        deliveries.get(++delivered)?.resolve();
        deliveries.delete(delivered);
      }
      for (const reason of rejected.values()) onInputRejected?.(reason);
      rejected.clear();
    },
    dispose() {
      closed = true;
      published = undefined;
      inputs.length = 0;
      drafts.clear();
      rejected.clear();
      for (const pending of deliveries.values())
        pending.reject(Error('Answer closed'));
      deliveries.clear();
    },
  };
}
