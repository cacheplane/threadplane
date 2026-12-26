import { afterEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { createFrameDelivery } from '../delivery';
import type { Frame } from '../protocol';
import { matchItems } from './match';

afterEach(() => vi.restoreAllMocks());

/** A view of text fields with new labels in every frame, as a clock draws it. */
function fields(revision: number, count: number, read: () => void): Frame {
  const items = Array.from({ length: count }, (_, i) => ({
    tag: 'input',
    type: 'text',
    depth: 0,
    label: 'qwertyu'[revision % 7] + i + 'z',
    text: '',
    change: true,
  }));
  return {
    revision: 1,
    nodes: [
      {
        type: 'view',
        items: items.map(
          (item) =>
            new Proxy(item, {
              get(target, key) {
                read();
                return Reflect.get(target, key);
              },
            }) as ViewItem
        ),
      },
    ],
  };
}
const itemsOf = ({ nodes: [node] }: Frame) =>
  node.type === 'view' ? node.items : [];

// Counted, not timed: the work must not depend on the computer.
test('knowing the fields of a view again takes work in proportion to them', () => {
  const count = 120;
  let reads = 0;
  const frames = [0, 1, 2, 3].map((n) => fields(n, count, () => reads++));
  const delivery = createFrameDelivery(() => undefined);
  delivery.publish(delivery.reconcile(frames[0], true));
  const names = vi.spyOn(JSON, 'stringify');
  reads = 0;
  for (const next of frames.slice(1)) {
    delivery.publish(delivery.reconcile(next, true));
  }
  const all = reads;
  // Every field of one list may be compared with every one of the other, once.
  reads = 0;
  for (const n of [1, 2, 3])
    matchItems([...itemsOf(frames[n - 1])], [...itemsOf(frames[n])]);
  expect(names.mock.calls.length).toBeLessThan(3 * count * 4);
  expect(all - reads).toBeLessThan(3 * count * 60);
});
