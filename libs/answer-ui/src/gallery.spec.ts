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
  '$title produces a complete frame in the shared engine',
  ({ source }) => {
    const guest = runtime.open();
    try {
      const frames = galleryPrograms(source).map((program) =>
        guest.install(program)
      );
      const frame = validateFrame(frames.at(-1));
      expect(frame.nodes.length).toBeGreaterThan(0);
    } finally {
      guest.dispose();
    }
  }
);
