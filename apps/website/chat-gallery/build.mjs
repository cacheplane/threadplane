import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  bundleGallery,
  copyCatalogStyles,
  copyReactStyles,
} from '../galleries/build.mjs';
const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
const outdir = resolve(dir, '../public/chat-gallery');
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/gallery.js'),
  outdir,
});
copyCatalogStyles(outdir);
// Chat and debug also style React portals attached to the document.
for (const library of ['chat', 'debug']) {
  copyReactStyles(
    root + '/dist/libs/react/src/' + library + '/styles.css',
    outdir + '/' + library + '.css',
    ':not(.native.angular *)'
  );
}
copyFileSync(
  root + '/dist/libs/react/src/chat/themes/threadplane.css',
  outdir + '/threadplane.css'
);
for (const file of ['index.html', 'examples.css', 'preview-state.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
