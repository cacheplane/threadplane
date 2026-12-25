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
copyFileSync(
  resolve(dir, '../../../dist/libs/react/src/render/render.css'),
  outdir + '/render.css'
);
for (const file of ['index.html', 'examples.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
