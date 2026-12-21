import { execFileSync } from 'node:child_process';
import { cpSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  root,
  version,
  project,
  release,
  out,
  picture,
  source,
  duration,
  captions,
} from './release.mjs';

const run = (cmd, args, cwd = root) =>
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const ffmpeg = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args]);
const film = resolve(root, 'film');
if (process.argv[2] === 'render') {
  const assets = resolve(out, 'public');
  cpSync(resolve(project, 'assets'), assets, { recursive: true });
  for (const logo of ['ag-ui', 'langchain', 'langgraph', 'b4-wordmark']) {
    cpSync(
      resolve(root, '../../apps/website/public/logos', logo + '.svg'),
      resolve(assets, logo + '.svg')
    );
  }
  run('npm', ['run', 'check'], film);
  run(
    'node_modules/.bin/remotion',
    [
      'render',
      'releases/' + version + '/index.tsx',
      'Launch',
      picture,
      '--concurrency=2',
      '--muted',
      '--public-dir=' + assets,
      '--log=warn',
    ],
    film
  );
} else if (process.argv[2] === 'mix') {
  const voice = process.env.LAUNCH_VOICE;
  const lead = Number(process.env.LAUNCH_LEAD);
  if (!voice || !(lead >= 0 && Number.isFinite(lead)))
    throw Error('Set LAUNCH_VOICE and LAUNCH_LEAD in seconds');
  const bed = resolve(out, 'bed.f32');
  const fd = openSync(bed, 'w');
  try {
    const impacts = (release.impacts ?? []).map((key) =>
      String(release.frames[key] / release.fps)
    );
    execFileSync('python3', ['audio/score.py', String(duration), ...impacts], {
      cwd: root,
      stdio: ['ignore', fd, 'inherit'],
    });
  } finally {
    closeSync(fd);
  }
  ffmpeg(
    '-i',
    resolve(voice),
    '-f',
    'f32le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    bed,
    '-filter_complex',
    `[0:a]atrim=start=${lead},asetpts=PTS-STARTPTS,apad[voice];[1:a]afade=t=out:st=${Math.max(
      0,
      duration - 1
    )}:d=1[bed];[bed][voice]amix=inputs=2:duration=first:weights='0.22 1':normalize=0,alimiter=limit=0.95:latency=1`,
    '-c:a',
    'aac',
    '-b:a',
    '224k',
    resolve(out, 'mix.m4a')
  );
} else if (process.argv[2] === 'export') {
  const base = resolve(out, 'threadplane-' + version);
  const mix = process.env.LAUNCH_MIX || (source && source + '.mp4');
  if (!mix) throw Error('Set LAUNCH_MIX to an aligned AAC mix');
  const probe = (path) =>
    JSON.parse(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_streams',
        '-of',
        'json',
        path,
      ])
    ).streams;
  const video = probe(picture).find((s) => s.codec_type === 'video');
  const audio = probe(mix).find((s) => s.codec_type === 'audio');
  if (
    Number(video?.nb_frames) !== release.frames.end ||
    Math.abs(video.duration - duration) > 0.05
  )
    throw Error('Render the current picture first');
  if (
    audio?.codec_name !== 'aac' ||
    !(Math.abs(audio.duration - duration) < 0.1)
  )
    throw Error('Supply an aligned AAC mix matching the picture duration');
  ffmpeg(
    '-i',
    picture,
    '-i',
    mix,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    base + '.mp4'
  );
  ffmpeg(
    '-i',
    picture,
    '-vf',
    'select=eq(n\\,' + release.poster + ')',
    '-frames:v',
    '1',
    base + '-poster.png'
  );
  writeFileSync(base + '.en.vtt', captions.vtt);
  writeFileSync(base + '.en.srt', captions.srt);
  console.log('Exported', base);
} else throw Error('Expected render or export');
