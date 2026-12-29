import { crc32, deflateSync } from 'node:zlib';
import type { AnswerUiSources } from '../src/api';

/** Synthetic grayscale PNGs for the newsletter exercise. A headline,
 * three lines of copy and the link are blocks, never a user's capture. */
function newsletter(width: number, headline: string) {
  const height = 500;
  const pixels = Buffer.alloc(height * (width + 1), 255);
  for (let y = 0; y < height; y++) pixels[y * (width + 1)] = 0; // PNG filter
  function rect(x: number, y: number, w: number, h: number, shade: number) {
    for (let row = 0; row < h; row++) {
      const offset = (y + row) * (width + 1) + x + 1;
      pixels.fill(shade, offset, offset + w);
    }
  }
  rect(32, 54, Math.min(width - 64, headline.length * 17), 42, 48);
  for (const y of [190, 225, 260]) rect(32, y, width - 64, 14, 180);
  rect(width / 2, 360, width * 0.4, 60, 96);
  function word(n: number) {
    const data = Buffer.alloc(4);
    data.writeUInt32BE(n);
    return data;
  }
  function chunk(type: string, data = Buffer.alloc(0)) {
    const body = Buffer.concat([Buffer.from(type), data]);
    return Buffer.concat([word(data.length), body, word(crc32(body))]);
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk(
      'IHDR',
      Buffer.concat([word(width), word(height), Buffer.from([8, 0, 0, 0, 0])])
    ),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND'),
  ]);
  return {
    kind: 'image' as const,
    alt: 'Synthetic newsletter layout · ' + headline + ' · Read more',
    blob: new Blob([png], { type: 'image/png' }),
    width,
    height,
    viewport: [width, height] as const,
    crop: [0, 0] as const,
    scale: 1,
    scrollX: 0,
    scrollY: 0,
  };
}

export const localSources: AnswerUiSources = new Map([
  ['newsletter@1', newsletter(400, 'Studio hours')],
  ['newsletter@2', newsletter(400, 'Open studio hours')],
  ['newsletter@3', newsletter(320, 'Open studio hours')],
]);
