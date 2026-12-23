import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { describe, expect, it } from 'vitest';
import { nextConfig } from '../../next.config';
import { resolveExampleFile } from './example-code';
import { getDocsExamples } from './docs-examples';
import { unpackDocsExamples, type PackedDocsExamples } from './docs-examples-wire';
import {
  getExampleCodeContext,
  getWebsiteWorkspacePage,
} from './workspace-page';

const workspaceRoot = process.cwd().endsWith('/apps/website')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

describe('getWebsiteWorkspacePage', () => {
  it('sends the capability tree only to a page that has a capability to find in it', async () => {
    const mapped = await getWebsiteWorkspacePage({ docsPath: '/docs/angular/ag-ui/guides/subagents', title: 'Subagents' });
    expect(mapped.resolution.kind).toBe('mapped');
    // Only that capability's entry, inside its own product and section: the
    // docs shell looks the entry up and never lists its siblings.
    expect(mapped.navigationTree).toHaveLength(1);
    expect(mapped.navigationTree[0].sections).toHaveLength(1);
    expect(
      mapped.navigationTree[0].sections[0].entries.map((entry) => entry.id)
    ).toEqual([mapped.resolution.kind === 'mapped' && mapped.resolution.identity.id]);
    const react = await getWebsiteWorkspacePage({ docsPath: '/docs/react/ag-ui/guides/subagents', title: 'Subagents' });
    expect(
      react.navigationTree.flatMap((product) => product.sections.flatMap((section) => section.entries)).map((entry) => [entry.id, entry.docsPath])
    ).toEqual([[react.resolution.kind === 'mapped' && react.resolution.identity.id, '/docs/react/ag-ui/guides/subagents']]);
    expect(JSON.stringify(mapped.navigationTree).length).toBeLessThan(2000);
    for (const docsPath of ['/docs/api', '/docs/api/angular/chat', '/docs/api/angular/chat/ChatComponent']) {
      const page = await getWebsiteWorkspacePage({ docsPath, title: 'API Reference', framework: 'angular' });
      expect(page.resolution.kind, docsPath).toBe('docs-only');
      expect(page.navigationTree, docsPath).toEqual([]);
    }
  });
  it('sends the example list as catalog positions that rebuild every example', async () => {
    for (const docsPath of ['/docs/angular/ag-ui/guides/subagents', '/docs/api/angular/chat/ChatComponent', '/docs/examples']) {
      const page = await getWebsiteWorkspacePage({ docsPath, title: 'Page' });
      const slot = page.runFallbackSlot as { props: { examples: PackedDocsExamples } };
      expect(unpackDocsExamples(slot.props.examples), docsPath).toEqual(getDocsExamples());
      expect(JSON.stringify(slot.props.examples).length, docsPath).toBeLessThan(JSON.stringify(getDocsExamples()).length / 5);
    }
  });
  it('loads the authored MAF snapshot compatibility helper into actual ExampleCode context', async () => {
    const page = await getWebsiteWorkspacePage({ docsPath: '/docs/angular/runtimes/microsoft-agent-framework/overview', title: 'Overview' });
    const context = getExampleCodeContext(page);
    const helper = 'cockpit/runtimes/microsoft-agent-framework/python/src/snapshot_compat.py';
    if (!context) throw new Error('Missing MAF ExampleCode context');
    expect(resolveExampleFile('snapshot_compat.py', context)).toBe(helper);
    expect(context?.assetPaths).toContain(helper);
    expect(context?.sources[helper]).toBe(readFileSync(resolve(workspaceRoot, helper), 'utf8'));
    const docs = readFileSync(resolve(workspaceRoot, 'apps/website/content/docs/angular/runtimes/microsoft-agent-framework/overview.mdx'), 'utf8');
    expect(docs).toContain('<ExampleCode file="snapshot_compat.py"');
  });
  it('loads the canonical Subagents React code and child bridge with the same native runtime', async () => {
    const page = await getWebsiteWorkspacePage({ docsPath: '/docs/angular/ag-ui/guides/subagents', title: 'Subagents' });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.presentation.runtimeUrl).toBe('ag-ui/subagents/react');
    const files = Object.keys(react?.contentBundle.codeFiles ?? {});
    expect(files).toContain('cockpit/ag-ui/subagents/react/src/children.ts');
    expect(files).toContain('cockpit/ag-ui/subagents/python/src/streaming/subagent_emitting_agent.py');
    expect(files.some(file => file.includes('/langgraph/') || file.includes('/angular/'))).toBe(false);
    expect(page.presentation.runtimeUrl).toBe('ag-ui/subagents');
  });
  it('loads AG-UI Streaming React from Event Mapping with its own native source and backend', async () => {
    const page = await getWebsiteWorkspacePage({ docsPath:'/docs/angular/ag-ui/reference/event-mapping',title:'Event Mapping' });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.presentation.runtimeUrl).toBe('ag-ui/streaming/react');
    const files = Object.keys(react?.contentBundle.codeFiles ?? {});
    expect(files).toContain('cockpit/ag-ui/streaming/react/src/canonical-transcript.ts');
    expect(files).toContain('cockpit/ag-ui/streaming/python/src/server.py');
    expect(files.some(x=>x.includes('/langgraph/')||x.includes('/angular/'))).toBe(false);
    expect(page.presentation.runtimeUrl).toBe('ag-ui/streaming');
  });
  it('loads Deployment Runtime React from the canonical deployment slug without Angular source fallback', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/deployment',
      title: 'Deployment',
    });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.presentation.runtimeUrl).toBe(
      'langgraph/deployment-runtime/react'
    );
    const files = Object.keys(react?.contentBundle.codeFiles ?? {});
    for (const file of [
      'app.tsx',
      'application.ts',
      'canonical-history.ts',
      'connection.ts',
      'main.tsx',
    ])
      expect(files).toContain(
        `cockpit/langgraph/deployment-runtime/react/src/${file}`
      );
    expect(files).toContain(
      'cockpit/langgraph/deployment-runtime/python/src/graph.py'
    );
    expect(files.some((path) => path.includes('/angular/'))).toBe(false);
    expect(page.presentation.runtimeUrl).toBe('langgraph/deployment-runtime');
  });
  it('loads a bounded React variant with matching source and runtime', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/streaming',
      title: 'Streaming',
    });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.resolution).toMatchObject({
      kind: 'mapped',
      identity: { id: expect.stringMatching(/:react$/), language: 'python' },
    });
    expect(react?.presentation).toMatchObject({
      runtimeUrl: 'langgraph/streaming/react',
    });
    expect(Object.keys(react?.contentBundle.codeFiles ?? {})).toContain(
      'cockpit/langgraph/streaming/react/src/app.tsx'
    );
    expect(
      Object.keys(react?.contentBundle.codeFiles ?? {}).some((path) =>
        path.includes('/angular/')
      )
    ).toBe(false);
    const unsupported = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/testing',
      title: 'Testing',
    });
    expect(unsupported.frontendVariants?.react).toBeUndefined();
  });
  it('loads Time Travel canonical history and full checkpoint source helpers with the exact React runtime', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/time-travel',
      title: 'Time Travel',
    });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.presentation.runtimeUrl).toBe('langgraph/time-travel/react');
    const files = Object.keys(react?.contentBundle.codeFiles ?? {});
    for (const file of [
      'application.ts',
      'checkpoint-history.ts',
      'canonical-history.ts',
    ])
      expect(files).toContain(
        `cockpit/langgraph/time-travel/react/src/${file}`
      );
    expect(files).toContain(
      'cockpit/langgraph/time-travel/python/src/graph.py'
    );
    expect(files.some((path) => path.includes('/angular/'))).toBe(false);
    expect(page.presentation.runtimeUrl).toBe('langgraph/time-travel');
  });
  it('loads the Subgraphs parent owner and exact frontend runtime together', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/subgraphs',
      title: 'Subgraphs',
    });
    const react = await getWebsiteWorkspacePage({ docsPath: page.resolution.kind === 'mapped' ? page.resolution.identity.docsPath.replace('/angular/', '/react/') : page.resolution.docsPath.replace('/angular/', '/react/'), title: 'React' });
    expect(react?.presentation.runtimeUrl).toBe('langgraph/subgraphs/react');
    const files = Object.keys(react?.contentBundle.codeFiles ?? {});
    expect(files).toContain(
      'cockpit/langgraph/subgraphs/react/src/application.ts'
    );
    expect(files).toContain('cockpit/langgraph/subgraphs/python/src/graph.py');
    expect(files.some((path) => path.includes('/angular/'))).toBe(false);
    expect(page.presentation.runtimeUrl).toBe('langgraph/subgraphs');
  });
  it('loads descriptor-backed content for a mapped LangGraph docs page', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/streaming',
      title: 'Streaming',
    });

    expect(page.resolution).toMatchObject({
      kind: 'mapped',
      identity: {
        id: 'langgraph:core-capabilities:streaming:overview:python',
        availableModes: ['Docs', 'Run', 'Code', 'API'],
      },
    });
    expect(page.presentation).toMatchObject({
      kind: 'capability',
      runtimeUrl: 'langgraph/streaming',
      codeAssetPaths: expect.arrayContaining([
        'cockpit/langgraph/streaming/angular/src/app/streaming.component.ts',
      ]),
    });
    expect(page.contentBundle.runtimeUrl).toMatch(
      /(?:langgraph\/streaming|localhost:4300)$/
    );
    expect(Object.keys(page.contentBundle.codeFiles)).toEqual(
      expect.arrayContaining([
        'cockpit/langgraph/streaming/angular/src/app/streaming.component.ts',
        'cockpit/langgraph/streaming/python/src/graph.py',
      ])
    );
  });

  it('uses the explicit primary capability for a duplicate docs path', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/persistence',
      title: 'Persistence',
    });

    expect(page.resolution).toMatchObject({
      kind: 'mapped',
      identity: {
        id: 'langgraph:core-capabilities:persistence:overview:python',
        topic: 'persistence',
      },
    });
  });

  it('keeps a mapped limited-mode entry truthful', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/getting-started/introduction',
      title: 'Introduction',
    });

    expect(page.resolution).toMatchObject({
      kind: 'mapped',
      identity: {
        id: 'langgraph:getting-started:overview:overview:python',
        availableModes: ['Docs'],
      },
    });
    expect(page.presentation).toMatchObject({
      kind: 'docs-only',
      runnable: false,
    });
    expect(page.contentBundle).toEqual({
      codeFiles: {},
      codeSources: {},
      promptFiles: {},
      runtimeUrl: null,
      docSections: [],
    });
  });

  it('returns a docs-only model for an unmapped valid docs page', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/testing',
      title: 'Testing',
    });

    expect(page.resolution).toEqual({
      kind: 'docs-only',
      docsPath: '/docs/angular/langgraph/guides/testing',
      title: 'Testing',
      unavailableReason: 'no-workspace-capability',
    });
    expect(page.presentation).toEqual({
      kind: 'docs-only',
      docsPath: '/docs/angular/langgraph/guides/testing',
      title: 'Testing',
      runnable: false,
    });
    expect(page.contentBundle.runtimeUrl).toBeNull();
  });

  it('builds an example-code context for a page with code assets', async () => {
    const model = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/streaming',
      title: 'Streaming',
    });
    const context = getExampleCodeContext(model);

    expect(context?.docsPath).toBe('/docs/angular/langgraph/guides/streaming');
    expect(context?.assetPaths).toEqual([
      'cockpit/langgraph/streaming/angular/src/app/streaming.component.ts',
      'cockpit/langgraph/streaming/angular/src/app/app.config.ts',
      'cockpit/langgraph/streaming/python/src/graph.py',
    ]);
    expect([...Object.keys(context?.sources ?? {})].sort()).toEqual(
      [...(context?.assetPaths ?? [])].sort()
    );
  });

  it.each(['angular', 'react'])(
    'loads the static Intelligent UI example and renderer for %s',
    async (framework) => {
      const page = await getWebsiteWorkspacePage({
        docsPath: `/docs/${framework}/render/guides/intelligent-ui`,
        title: 'Intelligent UI',
      });
      expect(page.resolution.kind).toBe('mapped');
      const sources = getExampleCodeContext(page)?.sources;
      const view = framework === 'angular' ? 'answer-view.ts' : 'react.tsx';
      expect(sources?.[`libs/intelligent-ui/demo/${view}`]).toContain('NodeView');
      const entry = framework === 'angular' ? 'angular/src/app.ts' : 'react/src/main.tsx';
      expect(sources?.[`cockpit/render/intelligent-ui/${entry}`]).toContain(
        framework === 'angular' ? 'injectAnswer' : 'useAnswer'
      );
      expect(sources?.['cockpit/render/intelligent-ui/playback.ts']).toContain('ReadableStream');
      expect(sources?.['libs/intelligent-ui/demo/room-service.ts']).toContain('createWorkflow');
      expect(sources?.['cockpit/render/intelligent-ui/prepare.mts']).toContain('createCompiler');
    }
  );

  it('has no example-code context for a docs-only page', async () => {
    const model = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/testing',
      title: 'Testing',
    });
    expect(getExampleCodeContext(model)).toBeNull();
  });

  it('traces registry-owned workspace assets in production bundles', () => {
    expect(nextConfig.outputFileTracingRoot).toBe(workspaceRoot);
    expect(nextConfig.outputFileTracingIncludes).toEqual({
      '/*': expect.arrayContaining([
        '../../cockpit/**/*.md',
        '../../cockpit/**/*.py',
        '../../cockpit/**/*.ts',
        '../../deployments/ag-ui-mastra/*.mjs',
        '../../nx.json',
      ]),
    });
  });

  it('imports shared workspace CSS once and scopes Docs geometry to the article slot', () => {
    const layoutSource = readFileSync(
      resolve(workspaceRoot, 'apps/website/src/app/layout.tsx'),
      'utf8'
    );
    const workspaceCss = readFileSync(
      resolve(workspaceRoot, 'apps/website/src/styles/docs-workspace.css'),
      'utf8'
    );
    const docsCss = readFileSync(
      resolve(workspaceRoot, 'apps/website/src/styles/docs.css'),
      'utf8'
    );

    expect(
      workspaceCss.match(/workspace-react\/src\/styles\/workspace\.css/g)
    ).toHaveLength(1);
    expect(layoutSource).toMatch(
      /import\s+["']@threadplane\/design-tokens\/tokens\.css["'];[\s\S]*import\s+["']\.\/global\.css["'];/
    );
    expect(docsCss).toMatch(
      /\.docs-workspace-article\s*\{[\s\S]*height:\s*100%[\s\S]*overflow-y:\s*auto/
    );
    expect(docsCss).toMatch(/\.docs-workspace-article\s+\.docs-article-layout/);
  });

  it('scans shared workspace components for Tailwind v4 utilities', async () => {
    const globalCssPath = resolve(
      workspaceRoot,
      'apps/website/src/app/global.css'
    );
    const compiler = await compile(readFileSync(globalCssPath, 'utf8'), {
      base: dirname(globalCssPath),
      from: globalCssPath,
      onDependency() {
        return undefined;
      },
    });
    const candidates = new Scanner({ sources: compiler.sources }).scan();

    expect(candidates).toContain('text-[10px]');
    expect(compiler.build(candidates)).toMatch(/\.text-\\\[10px\\\]/);
  });
});
