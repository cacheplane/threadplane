import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/** Author photos the cards can show. Each is a square JPEG in `authors/`. */
export type AuthorPhoto = 'brian-love';

const cached = new Map<AuthorPhoto, string>();

/**
 * An author photo as a data URI satori can embed. Same bytes as
 * `apps/website/public/authors/` (render.spec.ts checks it); the build copies
 * `authors/` next to `fonts/`.
 */
export async function loadAuthorPhoto(name: AuthorPhoto): Promise<string> {
  const hit = cached.get(name);
  if (hit) return hit;
  const here = dirname(fileURLToPath(import.meta.url));
  const bytes = await readFile(join(here, '..', 'authors', `${name}.jpg`));
  const uri = `data:image/jpeg;base64,${bytes.toString('base64')}`;
  cached.set(name, uri);
  return uri;
}
