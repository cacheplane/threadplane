import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery, copyCatalogStyles } from '../galleries/build.mjs';
const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
const outdir = resolve(dir, '../public/chat-gallery');
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/gallery.js'),
  outdir,
});
copyCatalogStyles(outdir);
// Exclude Angular previews with shared class names, keeping React portals
// attached to the document in scope.
for (const library of ['chat', 'debug']) {
  const css = readFileSync(
    root + '/dist/libs/react/src/' + library + '/styles.css',
    'utf8'
  );
  writeFileSync(
    outdir + '/' + library + '.css',
    '@scope (:root) to (.native.angular) {\n' + css + '\n}'
  );
}
copyFileSync(
  root + '/dist/libs/react/src/chat/themes/threadplane.css',
  outdir + '/threadplane.css'
);
for (const file of ['index.html', 'examples.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
