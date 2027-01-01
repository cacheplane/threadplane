import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getExampleCodeContext, getWebsiteWorkspacePage } from './workspace-page';
import { resolveExampleFile, sliceRegion } from './example-code';

it.each(['angular', 'react'])('loads %s Docs, Code and Run with the same scheduler recipes', async (framework) => {
  const docsPath = '/docs/' + framework + '/runtimes/aws-strands/overview';
  const page = await getWebsiteWorkspacePage({ docsPath, title: 'AWS Strands' });
  expect(page.resolution).toMatchObject({ kind: 'mapped', identity: { availableModes: expect.arrayContaining(['Docs', 'Code', 'Run']) } });
  const sources = page.contentBundle.codeSources ?? {};
  const context = getExampleCodeContext(page);
  if (!context) throw Error('Missing Strands code sources');
  const article = readFileSync(resolve(import.meta.dirname, '../../content' + docsPath + '.mdx'), 'utf8');
  for (const [region, file, marker] of [
    ['prepare-decision', 'shared/approval-policy.ts', 'sameApproval'],
    ['booking-receipt', 'shared/receipt.ts', 'decisionId'],
    ['settle', 'shared/recovery.ts', 'confirmResume'],
    ['answer', framework === 'react' ? 'react/src/application.ts' : 'angular/src/app/aws-strands.component.ts', '.resume'],
    ...(framework === 'angular' ? [['approval-card', 'angular/src/app/aws-strands.component.ts', '<chat-approval-card']] : []),
  ]) {
    const asset = 'cockpit/runtimes/aws-strands/' + file;
    expect(article).toContain('<ExampleCode file="' + asset + '" region="' + region + '"');
    const path = resolveExampleFile(asset, context);
    expect(sliceRegion(sources[path], region, path)).toContain(marker);
  }
  expect(article).toContain('Booking receipt');
  expect(article).toContain('/integrations/strands-agents#local');
  expect(sources['cockpit/runtimes/aws-strands/react/src/approval-policy.ts']).toBeUndefined();
  for (const file of ['agent.py', 'server.py', 'subagent_emitter.py']) expect(sources[`cockpit/runtimes/aws-strands/python/src/${file}`]).toBeTruthy();
  expect(Object.keys(sources).join(' ')).not.toMatch(/fixture|\.spec\.|type-test|model|probe|helper/);
});

it('connects the two framework walkthroughs and the protocol guide', () => {
  const overview = readFileSync(resolve(import.meta.dirname, '../../content/docs/angular/runtimes/aws-strands/overview.mdx'), 'utf8');
  expect(overview).toContain('/docs/react/runtimes/aws-strands/overview');
  const guide = readFileSync(resolve(import.meta.dirname, '../../content/docs/react/runtimes/aws-strands/overview.mdx'), 'utf8');
  expect(guide).toContain('local to this thread');
  const continuation = readFileSync(resolve(import.meta.dirname, '../../content/docs/react/runtimes/aws-strands/how-it-connects.mdx'), 'utf8');
  for (const claim of ['book_meeting', 'pause ID opaque', 'decisionId', 'RUN_FINISHED', 'session.resume(']) {
    expect(continuation).toContain(claim);
  }
});
