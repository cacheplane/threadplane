import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { DELAY_MS, QUESTION, REPLY, tokensForReply } from './quickstart-example';
import { COFFEE_REPLY } from './quickstart-answer';
import { INSTALL_COMMANDS, REACT_INSTALL_COMMANDS } from './installation';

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

it.each(['angular', 'react'] as const)(
  'keeps the copyable %s starter in sync with the conversation and replay',
  (framework) => {
    const doc = quickstart(framework, 'getting-started');
    const angular = framework === 'angular';
    const install = angular ? INSTALL_COMMANDS : REACT_INSTALL_COMMANDS;
    const starter = doc.split('## What happens')[0];
    expect(starter).toContain(install.fake);
    expect(starter).toContain(`role: 'user', content: '${QUESTION}'`);
    expect(starter).toContain(`role: 'assistant', content: '${REPLY}'`);
    expect(starter).toContain(tokensForReply(REPLY).map(word => `'${word}'`).join(', '));
    expect(starter).toContain(
      angular ? `delayMs: ${DELAY_MS}` : `setTimeout(resolve, ${DELAY_MS})`
    );
  }
);

it.each(['angular', 'react'] as const)(
  'shows the actual assistant Markdown and Python handler in the %s quickstart',
  (framework) => {
    const doc = quickstart(framework, 'getting-started');
    expect(doc).toContain(`~~~md title="Assistant reply"\n${COFFEE_REPLY}\n~~~`);
    const agent = readFileSync(
      resolve(import.meta.dirname, '../../public/quickstart/agent.py'),
      'utf8'
    );
    const handler = doc.match(/^```python[^\n]*\n([\s\S]*?)\n```/m);
    expect(handler?.[1]).toContain('bind_client_tools');
    expect(agent).toContain(handler?.[1]);
  }
);

it.each(['angular', 'react'] as const)(
  'shows the shared guest form and the native %s preview source verbatim',
  (framework) => {
    const doc = quickstart(framework, 'a2ui/getting-started');
    const view = framework === 'angular' ? 'booking.component.ts' : 'GuestForm.tsx';
    for (const file of ['booking.ts', view]) {
      const code = readFileSync(
        resolve(import.meta.dirname, '../../public/quickstart/a2ui', file),
        'utf8'
      ).trimEnd();
      expect(doc).toContain('title="' + file + '"\n' + code + '\n```');
      expect(doc).toContain('/quickstart/a2ui/' + file);
    }
  }
);

it.each(['angular', 'react'] as const)(
  'shows the downloadable %s Answer UI starter files verbatim',
  (framework) => {
    const doc = quickstart(framework, 'answer-ui/getting-started');
    const app = framework === 'angular' ? 'app.ts' : 'App.tsx';
    for (const file of ['scripted-reply.ts', app]) {
      const code = readFileSync(
        resolve(import.meta.dirname, '../../public/quickstart/answer-ui', file),
        'utf8'
      ).trimEnd();
      expect(doc).toContain('title="' + file + '"\n' + code + '\n```');
      expect(doc).toContain('/quickstart/answer-ui/' + file);
    }
  }
);

it.each(['angular', 'react'] as const)(
  'shows the actual %s stepper registered by the custom renderer preview',
  (framework) => {
    const file = framework === 'angular' ? 'stepper.component.ts' : 'Stepper.tsx';
    const source = readFileSync(
      resolve(import.meta.dirname, '../../public/quickstart/answer-ui', file),
      'utf8'
    ).trimEnd();
    const guide = readFileSync(
      resolve(import.meta.dirname, '../../content/docs', framework, 'answer-ui/guides/custom-renderers.mdx'),
      'utf8'
    );
    expect(guide).toContain('title="' + file + '"\n' + source + '\n```');
  }
);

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
