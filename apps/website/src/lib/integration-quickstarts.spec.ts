import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

function quickstart(framework: 'angular' | 'react', topic: string) {
  return readFileSync(
    resolve(
      import.meta.dirname,
      '../../content/docs',
      framework,
      topic,
      'quickstart.mdx'
    ),
    'utf8'
  );
}

it('keeps the guest form portable between the Angular and React quickstarts', () => {
  const examples = (['angular', 'react'] as const).map((framework) => {
    const doc = quickstart(framework, 'a2ui/getting-started');
    const form = doc.match(/^( +)const guest = [\s\S]*?^\1\}\);$/m);
    expect(form?.[0]).toContain('runtime.apply({');
    expect(form?.[0]).toContain("version: '1.0'");
    return form?.[0].split('\n').map((line) => line.slice(form[1].length));
  });
  expect(examples[0]).toEqual(examples[1]);
});

it('pins the Strands setup command to the standalone starter it links to', () => {
  const path = 'examples/strands/requirements.txt';
  const requirements = readFileSync(
    resolve(import.meta.dirname, '../../../..', path),
    'utf8'
  ).split(/\r?\n/);
  const doc = quickstart('angular', 'runtimes/aws-strands');
  expect(doc).toContain(
    'https://github.com/cacheplane/threadplane/blob/main/' + path
  );
  const install = doc.match(/^uv pip install (.+)$/m)?.[1].split(' ');
  for (const name of [
    'strands-agents',
    'ag-ui-strands',
    'ag-ui-protocol',
    'fastapi',
    'uvicorn',
  ]) {
    const pinned = requirements.find((line) => line.startsWith(name + '=='));
    expect(pinned).toBeDefined();
    expect(install).toContain(pinned);
  }
});
