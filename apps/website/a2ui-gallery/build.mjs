import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery, copyCatalogStyles } from '../galleries/build.mjs';

const dir = import.meta.dirname;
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

copyCatalogStyles(outdir);
copyCatalogStyles(outdir, true);

await bundleGallery({ entry: resolve(dir, 'a2ui-product.tsx'), outdir });
await bundleGallery({ entry: resolve(dir, 'home.tsx'), outdir });
