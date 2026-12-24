// Build only the A2UI v1 runtime used by Threadplane. No changes to node_modules.
// The pinned SDK uses ZodEffects, a v3-only contract. Both the SDK and schema
// converter must resolve to the same compatibility API, including with Zod 4.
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
              'b428a694fa4de6ec530e0a118262b4b5731fb0aee6d65fe0f2cc959c10899462'
            );
            // Let NodeResolver render its cyclic placeholder only for same-scope
            // graphs in fallback mode. Keep depth, composition and template checks.
            patches.add('fallback');
            const contents = source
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
              )
              // The SDK assumes a DAG. Count a back edge as one placeholder.
              // Its ancestors have path-dependent sizes, so never reuse those
              // counts when a second branch reaches the same cycle.
              .replace(
                'const stack = [\n                { id: startId,',
                'const active = new Set([startId]); const stack = [\n                { id: startId,'
              )
              .replace(
                'if (!this.components.has(childId)) {\n                        frame.total += 1;',
                'if (active.has(childId)) frame.cyclic = true; if (!this.components.has(childId) || active.has(childId)) { frame.total += 1;'
              )
              .replace(
                'stack.push({ id: childId,',
                'active.add(childId); stack.push({ id: childId,'
              )
              .replace(
                'memo.set(frame.id, frame.total);',
                'active.delete(frame.id); if (!frame.cyclic) memo.set(frame.id, frame.total); else if (stack.length > 1) stack[stack.length - 2].cyclic = true;'
              );
            assert(
              contents.includes('const active = new Set([startId])') &&
                contents.includes('frame.cyclic = true') &&
                contents.includes('active.add(childId)') &&
                contents.includes('active.delete(frame.id)')
            );
            return { contents };
          }
        );
        builder.onLoad(
          { filter: /[\\/]state[\\/]data-model\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              '48d34b32aca8a3f602983717a44b5444836417fe39a1e748b028465f599f4a3c'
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
        builder.onLoad(
          { filter: /[\\/]resolution[\\/]generic-binder\.js$/ },
          ({ path }) => {
            const source = pinned(
              path,
              'fc9a7b4c991cf91a94370c4d7b36c237621ceadee4cba211d1d1eb2b28179eed'
            );
            // The SDK stringifies objects and numbers for DynamicString.
            // Preserve the Icon union and let safeMediaUrl reject non-strings
            // before they become relative URLs, including on reactive updates.
            const signature =
              'bindDynamicValue(value, path, isSync, isBoolean, isString) {';
            assert(source.includes(signature));
            patches.add('typed-fields');
            return {
              contents: source.replace(
                signature,
                signature +
                  `
                if (isString && path.length === 1) {
                  const { catalog, type } = this.context.componentModel;
                  const [key] = path;
                  if (catalog?.id === 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json' &&
                      ((type === 'Icon' && key === 'name') ||
                       (type === 'Video' && key === 'posterUrl') ||
                       (key === 'url' && ['Image', 'AudioPlayer', 'Video'].includes(type)))) {
                    isString = false;
                  }
                }
              `
              ),
            };
          }
        );
        builder.onResolve({ filter: /^zod(\/v3)?$/ }, () => ({ path: zod }));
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
  '/*! Threadplane v1. Modified A2UI array deletion, media and icon binding, cycle handling and Zod array validation.\n' +
  licenses +
  '\n*/\n';
const temp = output + '.' + process.pid;
writeFileSync(temp, banner + result.outputFiles[0].text);
renameSync(temp, output);
