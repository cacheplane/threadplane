import { expect, test } from 'vitest';
import { getWebsiteWorkspacePage } from './workspace-page';

test('resolves a React document to its native runtime and source assets', async () => {
  const page = await getWebsiteWorkspacePage({
    docsPath: '/docs/react/langgraph/guides/streaming',
    title: 'Streaming',
  });

  expect(page.presentation.kind).toBe('capability');
  if (page.presentation.kind !== 'capability') return;
  expect(page.presentation.docsPath).toBe('/docs/react/langgraph/guides/streaming');
  expect(page.presentation.codeAssetPaths).toContain('cockpit/langgraph/streaming/react/src/app.tsx');
  expect(page.presentation.runtimeUrl).toContain('langgraph/streaming/react');
  expect(page).not.toHaveProperty('frontendVariants');
});

for (const framework of ['angular', 'react'] as const) {
  test.each([
    {
      article: 'getting-started/quickstart',
      source: 'ag-ui/reference/event-mapping',
      topic: 'streaming',
      runtimeAdapter: 'ag-ui',
      runtime: 'ag-ui/streaming',
    },
    {
      article: 'chat/getting-started/introduction',
      source: 'chat/concepts/message-model',
      topic: 'messages',
      runtimeAdapter: 'langgraph',
      runtime: 'chat/messages',
    },
    {
      article: 'chat/getting-started/quickstart',
      source: 'langgraph/guides/streaming',
      topic: 'streaming',
      runtimeAdapter: 'langgraph',
      runtime: 'langgraph/streaming',
    },
  ])(`borrows only the native ${framework} runtime for $article`, async ({
    article, source, topic, runtimeAdapter, runtime,
  }) => {
    const docsPath = `/docs/${framework}/${article}`;
    const title = 'Article title';
    const page = await getWebsiteWorkspacePage({ docsPath, title });
    const guide = await getWebsiteWorkspacePage({
      docsPath: `/docs/${framework}/${source}`,
      title: 'Example guide',
    });

    expect(page.resolution).toMatchObject({
      kind: 'mapped',
      identity: { docsPath, title, topic, runtimeAdapter },
    });
    if (page.resolution.kind !== 'mapped') return;
    expect(page.resolution.identity.availableModes).toContain('Run');
    expect(page.resolution.identity.availableModes).not.toContain('Code');
    expect(page.presentation).toMatchObject({
      docsPath,
      runnable: true,
      runtimeUrl: framework === 'react' ? `${runtime}/react` : runtime,
    });
    expect(page.contentBundle.runtimeUrl).toBe(guide.contentBundle.runtimeUrl);
    expect(page.contentBundle.codeFiles).toEqual({});
    expect(page.contentBundle.promptFiles).toEqual({});
    expect(Object.keys(guide.contentBundle.codeFiles).length).toBeGreaterThan(0);
  });
}

test('keeps a React document readable without attaching an unrelated example', async () => {
  const page = await getWebsiteWorkspacePage({
    docsPath: '/docs/react/getting-started/workbench',
    title: 'Workbench',
  });

  expect(page.presentation).toMatchObject({ kind: 'docs-only', runnable: false });
  expect(page.contentBundle.runtimeUrl).toBeNull();
  expect(page).not.toHaveProperty('frontendVariants');
});

test('does not recognize retired narrative URLs as runnable documents', async () => {
  const page = await getWebsiteWorkspacePage({
    docsPath: '/docs/langgraph/guides/streaming',
    title: 'Retired',
  });

  expect(page.presentation.kind).toBe('docs-only');
});


test.each([
  ['/docs/angular/langgraph/guides/streaming', 'LangGraph Streaming'],
  ['/docs/angular/ag-ui/reference/event-mapping', 'AG-UI Streaming'],
])('preserves the established Angular runtime accessible title for %s', async (docsPath, title) => {
  const page = await getWebsiteWorkspacePage({ docsPath, title: 'Article title' });
  expect(page.resolution.kind).toBe('mapped');
  if (page.resolution.kind !== 'mapped') return;
  expect(page.resolution.identity.title).toBe(title);
});
