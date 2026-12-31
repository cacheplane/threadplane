import { expect, test } from 'vitest';
import { entries, galleryPrograms } from '../demo/gallery-data';
import { signatures } from '../server/contract';
import { createRuntime } from './runtime';
import { validateFrame } from './protocol';

test('every public element has an example in the visual gallery', () => {
  const covered = new Set(entries.flatMap((e) => e.tags));
  expect(
    [...Object.keys(signatures), 'grid', 'stack'].filter(
      (tag) => !covered.has(tag)
    )
  ).toEqual([]);
});

const runtime = await createRuntime();
test.each(entries)(
  '$title produces its advertised elements in the shared engine',
  ({ source, tags }) => {
    const guest = runtime.open();
    try {
      const frames = galleryPrograms(source).map((program) =>
        guest.install(program)
      );
      const frame = validateFrame(frames.at(-1));
      expect(frame.nodes.length).toBeGreaterThan(0);
      const rendered = new Set<string>(
        frame.nodes.flatMap((node) =>
          node.type === 'view' ? node.items.map((item) => item.tag) : []
        )
      );
      // The outer stack becomes frame nodes. Nested stacks are checked in
      // the browser along with the visibility of every other primitive.
      expect(
        tags.filter((tag) => tag !== 'stack' && !rendered.has(tag))
      ).toEqual([]);
    } finally {
      guest.dispose();
    }
  }
);
