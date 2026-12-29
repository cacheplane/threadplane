import postcss from 'postcss';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bundleGallery, copyReactStyles } from '../galleries/build.mjs';

const dir = import.meta.dirname;
const outdir = resolve(dir, '../public/render-gallery');
const staging = resolve(
  dir,
  '../../../tmp/website-render-gallery/render-gallery'
);
await bundleGallery({ entry: resolve(staging, 'home.js'), outdir });
// Keep gallery example classes such as .bars out of the Answer UI demo.
copyReactStyles(
  resolve(dir, 'examples.css'),
  resolve(outdir, 'home-examples.css'),
  '.home-generative #render *'
);
copyFileSync(
  resolve(dir, '../src/app/api/team-hours/route.ts'),
  resolve(staging, 'team-hours.ts.txt')
);

// Export only the example rules, scoped to the copied app. Resolve private
// design tokens so the public example has no dependency on the monorepo.
const css = postcss.parse(readFileSync(resolve(dir, 'examples.css'), 'utf8'));
const tokens = new Map();
postcss
  .parse(
    readFileSync(
      resolve(dir, '../../../libs/design-tokens/src/lib/tokens.css'),
      'utf8'
    )
  )
  .walkDecls((decl) => {
    tokens.set(decl.prop, decl.value);
  });
css.walkAtRules('media', (at) => {
  if (at.params === '(max-width: 370px)') at.remove();
});
css.walkRules((rule) => {
  rule.selectors = rule.selectors.map((selector) =>
    selector.startsWith('.native ')
      ? selector.replace('.native ', '.trip-demo ')
      : '.trip-demo ' + selector
  );
});
css.walkDecls((decl) => {
  decl.value = decl.value.replace(/var\((--ds-[\w-]+)\)/g, (_, key) => {
    if (!tokens.has(key)) throw new Error('Unknown token ' + key);
    return tokens.get(key);
  });
});
writeFileSync(resolve(staging, 'views.css.txt'), css.toString());
// The landing page exposes the registry used to draw each spec.
for (const file of ['angular.ts', 'react.tsx', 'examples.ts']) {
  copyFileSync(
    resolve(dir, file),
    resolve(
      dir,
      '../../../tmp/website-render-gallery/render-gallery',
      file + '.txt'
    )
  );
}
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

await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-render-gallery/render-gallery/render-product.js'
  ),
  outdir,
});
await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-render-gallery/render-gallery/ag-ui-product.js'
  ),
  outdir,
});
await bundleGallery({
  entry: resolve(
    dir,
    '../../../tmp/website-render-gallery/render-gallery/langgraph-product.js'
  ),
  outdir,
});
