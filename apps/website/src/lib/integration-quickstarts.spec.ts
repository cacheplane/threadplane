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
    const messages = doc.match(/^const surfaceId = [\s\S]*?^\];$/m)?.[0];
    expect(messages).toContain('const messages: A2uiMessage[]');
    return messages;
  });
  expect(examples[0]).toEqual(examples[1]);
});

it('pins the Strands setup command to the packages used in runtime tests', () => {
  const requirements = readFileSync(
    resolve(
      import.meta.dirname,
      '../../../../cockpit/runtimes/aws-strands/python/requirements.txt'
    ),
    'utf8'
  ).split(/\r?\n/);
  const doc = quickstart('angular', 'runtimes/aws-strands');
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
