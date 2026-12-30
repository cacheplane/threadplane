import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  bundleGallery,
  copyCatalogStyles,
  copyReactStyles,
} from '../galleries/build.mjs';
const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
for (const name of ['area', 'pancakes', 'growth']) {
  const file = 'answer-' + name + '.txt';
  copyFileSync(
    resolve(root, 'libs/answer-ui/demo', file),
    resolve(root, 'tmp/website-chat-gallery/chat-gallery', file)
  );
}
const outdir = resolve(dir, '../public/chat-gallery');
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/layouts.js'),
  outdir,
});
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/quickstart.js'),
  outdir,
});
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/quickstart-answer.js'),
  outdir,
});
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/workbench-views.js'),
  outdir,
});
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/home.js'),
  outdir,
});
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/gallery.js'),
  outdir,
});

copyCatalogStyles(outdir);
writeFileSync(
  resolve(outdir, 'guide.css'),
  readdirSync(dir)
    .filter((name) => /^guide-.*\.css$/.test(name))
    .sort()
    .map((name) => readFileSync(resolve(dir, name), 'utf8'))
    .join('\n')
);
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
for (const file of [
  'index.html',
  'layouts.html',
  'layouts.css',
  'examples.css',
  'preview-state.css',
  'quickstart.css',
  'quickstart-answer.css',
  'workbench-views.css',
])
  copyFileSync(dir + '/' + file, outdir + '/' + file);

await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-chat-gallery/chat-gallery/chat-product.js'
  ),
  outdir,
});
await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-chat-gallery/chat-gallery/answer-ui-product.js'
  ),
  outdir,
});
