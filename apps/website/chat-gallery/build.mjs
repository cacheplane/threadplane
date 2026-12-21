import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery } from '../galleries/build.mjs';
const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
const outdir = resolve(dir, '../public/chat-gallery');
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/gallery.js'),
  outdir,
});
copyFileSync(
  root + '/dist/libs/react/src/chat/styles.css',
  outdir + '/chat.css'
);
for (const file of ['index.html', 'examples.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
