// Build only the A2UI v1 runtime used by Threadplane. No changes to node_modules.
// The pinned SDK uses ZodEffects, a v3-only contract. Both the SDK and schema
// converter must resolve to the same compatibility API, never the SDK's Zod 3.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, realpathSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../../..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const output = resolve(root, 'libs/a2ui/src/v1/engine.generated.js');
const input = output.replace(/\.js$/, '.d.ts');
const zod = fileURLToPath(import.meta.resolve('a2ui-zod/v3'));
function pinned(path, digest) {
  const source = read(path);
  assert.equal(
    createHash('sha256').update(source).digest('hex'),
    digest,
    'Review the v1 compatibility patch before upgrading ' + path
  );
  return source;
}

const patches = new Set();
const result = await build({
  absWorkingDir: root,
  stdin: { contents: read(input), loader: 'ts', resolveDir: root },
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  minify: true,
  metafile: true,
  legalComments: 'none',
  plugins: [
    {
      name: 'threadplane-v1',
      setup(builder) {
        builder.onLoad(
          { filter: /[\\/]state[\\/]surface-components-model\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              '46034e7e1be63dd063e2bd29eb4b6cb8e3cc5851254186c4b3ddd2987f6fd53a'
            );
            // Let NodeResolver render its cyclic placeholder only for same-scope
            // graphs in fallback mode. Keep depth, composition and template checks.
            patches.add('fallback');
            return {
              contents: source
                .replace(
                  'this.detectCycles({ rootId,',
                  'this.detectCycles({ placeholders: options.allowUnknownElements && !Array.from(this.components.values()).some(c => c.properties?.children?.componentId), rootId,'
                )
                .replace(
                  'if (childId === comp.id) {',
                  'if (childId === comp.id && !options.placeholders) {'
                )
                .replace(
                  'else if (recursionStack.has(childId)) {',
                  'else if (recursionStack.has(childId) && !options.placeholders) {'
                ),
            };
          }
        );
        builder.onLoad(
          { filter: /[\\/]state[\\/]data-model\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              'e6073a475e67c124260e0b1ef5a3db4e89dacd13425f33be12643d37bb15f1f9'
            );
            // Keep the SDK's pointer validation, missing-index no-op and
            // notifications. A deleted v1 array slot must resolve to literal
            // null, including when an event references the slot directly.
            patches.add('array-null');
            return {
              contents: source.replace(
                'current[lastIndex] = undefined;',
                'current[lastIndex] = value === null ? null : undefined;'
              ),
            };
          }
        );
        builder.onResolve({ filter: /^zod(\/v3)?$/ }, () => ({ path: zod }));
        builder.onLoad(
          { filter: /[\\/]expressions[\\/]expression_parser\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              '7f6a312110f9a38566f4ae140ebdfe28956022f7ef478db19305be7f4ed5587a'
            );
            // parse() already omits null parts. Arguments must keep the literal.
            patches.add('parser');
            return {
              contents: source.replace(
                "if (scanner.matchesKeyword('null'))\n            return '';",
                "if (scanner.matchesKeyword('null')) return null;"
              ),
            };
          }
        );
        builder.onLoad(
          { filter: /[\\/]a2ui-zod[\\/]v3[\\/]types\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              'd7214e1dacf9e6e70c9ca80247717b4be13b240510428fef132b7da3260d1a32'
            );
            const start = source.indexOf(
              'if (ctx.common.async)',
              source.indexOf('export class ZodArray ')
            );
            const end = source.indexOf('    get element()', start);
            assert(start > 0 && end > start);
            // GHSA-mrhx-c7xc-m3w5. The compatibility API still maps every
            // element after failure. Stop at the first invalid element, including
            // nested arrays, without spreading untrusted data or scheduling a fanout.
            patches.add('array');
            return {
              contents:
                source.slice(0, start) +
                `
        if (status.value !== 'valid') return INVALID;
        const items = [];
        if (ctx.common.async) return (async () => {
          for (let i = 0; i < ctx.data.length; i++) {
            const item = await def.type._parseAsync(new ParseInputLazyPath(ctx,ctx.data[i],ctx.path,i));
            if (item.status !== 'valid') return INVALID;
            items.push(item);
          }
          return ParseStatus.mergeArray(status,items);
        })();
        for (let i = 0; i < ctx.data.length; i++) {
          const item = def.type._parseSync(new ParseInputLazyPath(ctx,ctx.data[i],ctx.path,i));
          if (item.status !== 'valid') return INVALID;
          items.push(item);
        }
        return ParseStatus.mergeArray(status,items);
      }
      ` +
                source.slice(end),
            };
          }
        );
      },
    },
  ],
});
assert.equal(patches.size, 4);
const packages = [
  '@a2ui/web_core',
  'a2ui-zod',
  '@preact/signals-core',
  'zod-to-json-schema',
];
// Isolated example builds link node_modules to the installed workspace.
// esbuild reports the physical paths of those inputs in its metafile.
const modules = realpathSync(resolve(root, 'node_modules'));
for (const [path, entry] of Object.entries(
  Object.values(result.metafile.outputs)[0].inputs
)) {
  if (!entry.bytesInOutput || path === '<stdin>') continue;
  const local = relative(modules, resolve(root, path)).split(sep).join('/');
  assert(
    packages.some((name) => local.startsWith(name + '/')) &&
      !local.includes('/node_modules/'),
    'Unexpected v1 runtime dependency: ' + path
  );
}
const licenses = packages
  .map((name) => {
    const dir = 'node_modules/' + name;
    const pkg = JSON.parse(read(dir + '/package.json'));
    return pkg.name + ' ' + pkg.version + '\n' + read(dir + '/LICENSE');
  })
  .join('\n');
const banner =
  '/*! Threadplane v1. Modified A2UI null parsing, array deletion, cycle handling and Zod array validation.\n' +
  licenses +
  '\n*/\n';
const temp = output + '.' + process.pid;
writeFileSync(temp, banner + result.outputFiles[0].text);
renameSync(temp, output);
