import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getAuthor } from './blog-authors';

const repo = join(__dirname, '../../../..');

/**
 * Brian's photo is read from three places: pages serve it from `public/`, the
 * share-card route reads its colocated copy off disk, and the marketing card
 * renderer bundles its own. They must stay one photo.
 */
const COPIES = [
  'apps/website/public/authors/brian-love.jpg',
  'apps/website/src/app/card/authors/brian-love.jpg',
  'marketing/assets/authors/brian-love.jpg',
];

/** Width and height from a JPEG's first start-of-frame marker. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  let offset = 2;
  while (offset < bytes.length) {
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  throw new Error('No start-of-frame marker');
}

describe("Brian's photo", () => {
  it('is one 512px square JPEG under 60 KB in all three places', () => {
    const files = COPIES.map((path) => readFileSync(join(repo, path)));
    for (const file of files.slice(1)) expect(file.equals(files[0])).toBe(true);
    expect(files[0].subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(jpegSize(files[0])).toEqual({ width: 512, height: 512 });
    expect(statSync(join(repo, COPIES[0])).size).toBeLessThan(60 * 1024);
  });

  it('is on the author record that pages and share cards read', () => {
    expect(getAuthor('brian').avatar).toBe('/authors/brian-love.jpg');
    expect(getAuthor('threadplane').avatar).toBeUndefined();
  });
});
