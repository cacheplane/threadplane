// Run from marketing/launch/film. Pass --proof for a quick storyboard or
// select individual compositions, e.g. node homepage/render.mjs visible-light
import { bundle } from '@remotion/bundler';
import { getCompositions, renderFrames } from '@remotion/renderer';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const proof = args.includes('--proof');
const ids = args.filter((arg) => arg !== '--proof');
const target = resolve(
  proof
    ? '../../../tmp/homepage'
    : '../../../apps/website/public/media/capabilities'
);
mkdirSync(target, { recursive: true });
const serveUrl = await bundle({
  entryPoint: resolve('homepage/index.tsx'),
  publicDir: resolve('releases/0.4.0/assets'),
});
const compositions = await getCompositions(serveUrl);
for (const id of ids) {
  if (!compositions.some((c) => c.id === id))
    throw new Error('Unknown scene ' + id);
}
const encode = (...args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
for (const composition of compositions) {
  const { id, fps, durationInFrames } = composition;
  if (ids.length && !ids.includes(id)) continue;
  const outputDir = mkdtempSync(join(tmpdir(), 'threadplane-home-'));
  const output = join(target, id);
  console.time(id);
  try {
    await renderFrames({
      serveUrl,
      composition,
      outputDir,
      inputProps: {},
      imageFormat: 'png',
      concurrency: 4,
      timeoutInMilliseconds: 60000,
      ...(proof
        ? {
            frames: Array.from({ length: 16 }, (_, i) =>
              Math.floor((i * durationInFrames) / 16)
            ),
            scale: 0.5,
          }
        : {}),
      onStart() {},
      onFrameUpdate() {},
    });
    const input = [
      '-framerate',
      String(fps),
      '-pattern_type',
      'glob',
      '-i',
      join(outputDir, '*.png'),
    ];
    if (proof) {
      encode(
        ...input,
        '-vf',
        'scale=420:280,tile=4x4:padding=3:color=0xbbc3cc',
        '-frames:v',
        '1',
        output + '.png'
      );
    } else {
      // Oversample the SVG first. Convert only once to the distribution format.
      const scale = 'scale=1080:720:flags=lanczos:out_color_matrix=bt709';
      encode(
        ...input,
        '-vf',
        scale,
        '-an',
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        '-movflags',
        '+faststart',
        output + '.mp4'
      );
      const poster = {
        persistent: 3.9,
        durable: 4.8,
        visible: 4.1,
        reviewable: 0,
        resumable: 0,
      }[id.split('-')[0]];
      encode(
        ...input,
        '-ss',
        String(poster),
        '-vf',
        scale,
        '-frames:v',
        '1',
        '-compression_level',
        '9',
        output + '.png'
      );
    }
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
  console.timeEnd(id);
}
