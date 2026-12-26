import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import { bundleGallery, copyCatalogStyles } from '../galleries/build.mjs';
const dir = import.meta.dirname;
const root = resolve(dir, '../../..');
const outdir = resolve(dir, '../public/chat-gallery');
await bundleGallery({
  entry: resolve(root, 'tmp/website-chat-gallery/chat-gallery/gallery.js'),
  outdir,
});
copyCatalogStyles(outdir);
// WebKit drops @scope rules inside native details. Guard the first compound
// of each top-level selector instead, preserving specificity, nested rules
// and React portals attached to the document.
for (const library of ['chat', 'debug']) {
  const from = root + '/dist/libs/react/src/' + library + '/styles.css';
  const css = postcss.parse(readFileSync(from, 'utf8'), { from });
  css.walkRules((rule) => {
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type === 'rule' || parent.name === 'keyframes') return;
    }
    rule.selectors = rule.selectors.map(
      (selector) => ':where(:not(.native.angular *))' + selector
    );
  });
  writeFileSync(outdir + '/' + library + '.css', css.toString());
}
copyFileSync(
  root + '/dist/libs/react/src/chat/themes/threadplane.css',
  outdir + '/threadplane.css'
);
for (const file of ['index.html', 'examples.css'])
  copyFileSync(dir + '/' + file, outdir + '/' + file);
