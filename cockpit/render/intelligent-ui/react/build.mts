import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const dir = 'cockpit/render/intelligent-ui';
const out = resolve('dist', dir, 'react');
const { metafile } = await build({
  entryPoints: {
    main: dir + '/react/src/main.tsx',
    styles: dir + '/styles.css',
  },
  outdir: out,
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  tsconfig: dir + '/react/tsconfig.json',
  metafile: true,
});
// Every module that contributes code to an emitted file.
const modules = [
  ...new Set(
    Object.values(metafile.outputs).flatMap(({ inputs }) =>
      Object.entries(inputs)
        .filter(([, input]) => input.bytesInOutput > 0)
        .map(([path]) => path)
    )
  ),
].sort();
assert.ok(
  !modules.some((path) =>
    /(?:^|\/)node_modules\/(?:@angular|@ag-ui|@langchain|@mastra|@anthropic-ai|openai)\/|^libs\/(?:angular|ag-ui|langgraph)\//.test(
      path
    )
  ),
  'The React example must not bundle Angular, a runtime adapter or a provider'
);
const html = await readFile(dir + '/index.html', 'utf8');
await writeFile(
  resolve(out, 'index.html'),
  // The deployed page opens without a trailing slash, so name its folder.
  html
    .replace('<head>', '<head><base href="/render/intelligent-ui/react/">')
    .replace(
      '</head>',
      '<link rel="stylesheet" href="./styles.css"><script type="module" src="./main.js"></script></head>'
    )
);
await cp('dist/cockpit-assets/intelligent-ui', resolve(out, 'runtime'), {
  recursive: true,
});
// The preview build records what each React example is made of. This one uses
// workspace sources, not installed packages: the engine is not published.
await writeFile(
  resolve(out, 'build-proof.json'),
  JSON.stringify(
    { frontend: 'react', app: dir + '/react', source: 'workspace', modules },
    null,
    2
  ) + '\n'
);
