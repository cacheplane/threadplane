import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getWebsiteWorkspacePage } from './workspace-page';

it('resolves bounded MAF React Docs Code and Run with the unchanged canonical backend', async () => {
  const page = await getWebsiteWorkspacePage({ docsPath: '/docs/react/runtimes/microsoft-agent-framework/overview', title: 'Microsoft Agent Framework' });
  expect(page.resolution).toMatchObject({ kind: 'mapped' });
  const sources = page.contentBundle.codeSources ?? {};
  expect(sources['cockpit/runtimes/microsoft-agent-framework/react/src/approval-policy.ts']).toContain('submit_expense');
  for (const file of ['agent.py', 'server.py', 'snapshot_compat.py']) expect(sources[`cockpit/runtimes/microsoft-agent-framework/python/src/${file}`]).toBeTruthy();
  expect(Object.keys(sources).join(' ')).not.toMatch(/fixture|\.spec\.|type-test|model|probe|helper/);
  const guide = readFileSync(resolve(import.meta.dirname, '../../content/docs/react/runtimes/microsoft-agent-framework/overview.mdx'), 'utf8');
  const continuation = readFileSync(resolve(import.meta.dirname, '../../content/docs/react/runtimes/microsoft-agent-framework/how-it-connects.mdx'), 'utf8');
  expect(continuation).toContain('A normal terminal may omit its outcome field.');
  expect(continuation).toContain('without a **TOOL_CALL_RESULT** event');
  expect(guide).toContain('Docs, Code, and Run retain the same iframe and unsent draft');
  expect(guide).toContain('Leaving the page or switching frontend disposes the session');
  expect(guide).toContain('If cleanup fails, reload the page');
  expect(guide).not.toContain('Leaving Run or switching frontend');
});
