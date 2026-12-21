/**
 * Reads author photos off disk for the share-card routes.
 *
 * Colocated with the JPEGs for the same reason as `../fonts/index.ts`: Next's
 * file tracer bundles a sibling file only when the read names it with a
 * literal, so each photo has its own reader. The bytes match
 * `public/authors/` (see `src/lib/author-photos.spec.ts`).
 */
async function readSiblingDataUri(name: string): Promise<string | null> {
  try {
    const { fileURLToPath } = await import('node:url');
    const { readFile } = await import('node:fs/promises');
    const { dirname, join } = await import('node:path');
    const buf = await readFile(join(dirname(fileURLToPath(import.meta.url)), name));
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch (err) {
    console.warn(`card/authors: failed to load ${name}`, err);
    return null;
  }
}

const PHOTOS: Record<string, () => Promise<string | null>> = {
  '/authors/brian-love.jpg': () => readSiblingDataUri('brian-love.jpg'),
};

/**
 * The photo for an author record's `avatar`, as a data URI Satori can embed,
 * or null when the author has none or the card does not bundle it. A missing
 * file never fails the card: it renders without the photo.
 */
export async function authorPhotoDataUri(avatar: string | undefined): Promise<string | null> {
  const read = avatar ? PHOTOS[avatar] : undefined;
  return read ? read() : null;
}
