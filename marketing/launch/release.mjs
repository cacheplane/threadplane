import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const root = import.meta.dirname;
export const version = process.env.LAUNCH_RELEASE || '0.4.0';
if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(version))
  throw Error('Invalid LAUNCH_RELEASE');
export const project = resolve(root, 'film/releases', version);
export const out = resolve(root, 'out', version);
mkdirSync(out, { recursive: true });
export const release = JSON.parse(
  readFileSync(resolve(project, 'release.json'), 'utf8')
);
const { published, frames, fps, poster } = release;
export const source = published
  ? resolve(root, '../../apps/website/public/blog', published)
  : null;
export const picture = resolve(out, 'picture.mp4');
export const duration = frames.end / fps;
if (
  !(fps > 0 && Number.isInteger(poster) && poster >= 0 && poster < frames.end)
)
  throw Error('Invalid poster or duration');
for (const [name, frame] of Object.entries(frames)) {
  if (
    !Number.isInteger(frame) ||
    frame < 0 ||
    (name !== 'end' && frame >= frames.end)
  )
    throw Error('Invalid frame: ' + name);
}
for (const name of release.impacts ?? []) {
  if (!Object.hasOwn(frames, name)) throw Error('Unknown impact: ' + name);
}
export const shots = Object.entries(release.shots).map(([key, label]) => ({
  label,
  time: frames[key] / fps,
}));
if (
  shots[0]?.time !== 0 ||
  shots.some(
    ({ time }, i) => !(time < duration && time > (shots[i - 1]?.time ?? -1))
  )
)
  throw Error('Check shot order and frame names');
const vtt = readFileSync(
  source ? source + '.en.vtt' : resolve(project, 'narration.vtt'),
  'utf8'
)
  .trim()
  .replaceAll('\r', '');
const [header, ...blocks] = vtt.split(/\n\n+/);
if (header !== 'WEBVTT' || !blocks.length)
  throw Error('Expected WebVTT narration');
function seconds(time) {
  if (!/^\d{2}:\d{2}:\d{2}\.\d{3}$/.test(time))
    throw Error('Expected HH:MM:SS.mmm');
  const [h, m, s] = time.split(':').map(Number);
  if (m >= 60 || s >= 60) throw Error('Invalid timestamp: ' + time);
  return h * 3600 + m * 60 + s;
}
let previous = 0;
export const cues = blocks.map((block) => {
  const [times, ...lines] = block.split('\n');
  const [start, end] = times.split(' --> ').map(seconds);
  if (!(start >= previous && end > start && end <= duration && lines.length))
    throw Error('Invalid cue: ' + block);
  previous = end;
  return { start, end, text: lines.join(' ') };
});
export const captions = {
  vtt: vtt + '\n',
  srt:
    blocks
      .map(
        (block, i) =>
          i +
          1 +
          '\n' +
          block.replace(/^.*$/m, (line) => line.replaceAll('.', ','))
      )
      .join('\n\n') + '\n',
};
