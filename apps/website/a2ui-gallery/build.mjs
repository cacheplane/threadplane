import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery } from '../galleries/build.mjs';

const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
const outdir = resolve(dir, '../public/a2ui-gallery');
const metafile = await bundleGallery({ entry: dir + '/gallery.tsx', outdir });
copyFileSync(dir + '/index.html', outdir + '/index.html');

// Check the complete static import graph, including any shared chunks.
const checked = new Set();
function verifyBasic(file) {
  if (checked.has(file)) return;
  checked.add(file);
  const output = metafile.outputs[file];
  for (const input of Object.keys(output.inputs)) {
    if (/[/-]foundation[/.-]/i.test(input))
      throw new Error(
        'Basic includes experimental Foundation code from ' + input
      );
  }
  for (const dependency of output.imports) {
    if (dependency.kind !== 'dynamic-import') verifyBasic(dependency.path);
  }
}
verifyBasic(
  Object.keys(metafile.outputs).find((file) => file.endsWith('/gallery.js'))
);

for (const [asset, source] of Object.entries({
  'catalog.css': 'styles.css',
  'foundation.css': 'foundation/styles.css',
})) {
  const css = readFileSync(
    root + '/dist/libs/react/src/a2ui/' + source,
    'utf8'
  );
  writeFileSync(
    outdir + '/' + asset,
    '@scope (.cell:has(> .react)) {\n' + css + '\n}'
  );
}
