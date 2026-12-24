import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Program } from '@threadplane/intelligent-ui';

const pkg = resolve('dist/packages/intelligent-ui');
const output = resolve('dist/cockpit-assets/intelligent-ui');
execFileSync(process.execPath, [resolve(pkg, 'cli.js'), 'assets', output]);
const {
  createCompiler,
}: typeof import('@threadplane/intelligent-ui/compiler') = await import(
  pathToFileURL(resolve(pkg, 'compiler.js')).href
);
const samples = [];
for (const id of ['studio', 'retreat', 'rooms']) {
  const source = await readFile(`libs/intelligent-ui/demo/${id}.txt`, 'utf8');
  const steps: { program: Program; end: number }[] = [];
  const compiler = createCompiler((program, end) =>
    steps.push({ program, end })
  );
  compiler.push(source);
  compiler.finish();
  samples.push({ source, steps });
}
await writeFile(resolve(output, 'samples.json'), JSON.stringify(samples));
