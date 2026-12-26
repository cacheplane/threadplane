import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Program } from '@threadplane/answer-ui';

const output = resolve('dist/cockpit-assets/answer-ui');
const {
  createCompiler,
}: typeof import('@threadplane/answer-ui/compiler') = await import(
  pathToFileURL(resolve('dist/libs/answer-ui/compiler.js')).href
);
const samples = [];
for (const id of ['studio', 'retreat', 'rooms']) {
  const source = await readFile(`libs/answer-ui/demo/${id}.txt`, 'utf8');
  const steps: { program: Program; end: number }[] = [];
  const compiler = createCompiler((program, end) =>
    steps.push({ program, end })
  );
  compiler.push(source);
  compiler.finish();
  samples.push({ source, steps });
}
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'samples.json'), JSON.stringify(samples));
