import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery } from '../galleries/build.mjs';

const dir = import.meta.dirname;
const outdir = resolve(dir, '../public/render-gallery');
await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-render-gallery/render-gallery/gallery.js'
  ),
  outdir,
});
for (const file of ['index.html', 'examples.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
