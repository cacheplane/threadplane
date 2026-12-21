import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { valid } from 'semver';

const version = process.env.LAUNCH_RELEASE;
if (!version || valid(version) !== version) {
  throw Error('Set LAUNCH_RELEASE to the bare release version, without v');
}

const releases = resolve(import.meta.dirname, 'film/releases');
const reference = resolve(releases, '0.4.0');
const project = resolve(releases, version);
const { published, ...manifest } = JSON.parse(
  readFileSync(resolve(reference, 'release.json'), 'utf8')
);
const narration = readFileSync(
  resolve(
    import.meta.dirname,
    '../../apps/website/public/blog',
    published + '.en.vtt'
  )
);

// Reserve the directory exclusively. A second invocation must never replace edits.
mkdirSync(project);
for (const name of ['Film.tsx', 'index.tsx', 'CREDITS.md', 'assets']) {
  cpSync(resolve(reference, name), resolve(project, name), { recursive: true });
}
manifest.title = 'Threadplane ' + version;
writeFileSync(
  resolve(project, 'release.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
writeFileSync(resolve(project, 'narration.vtt'), narration);
console.log('Created', project);
console.log(
  'Replace the 0.4.0 scenes, narration, timing and credits before recording.'
);
