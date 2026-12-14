import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  NO_COCKPIT_DOCS_LINK,
  cockpitManifest,
} from '@threadplane/cockpit-registry';
import {
  getAllDocSlugs,
  getDocBySlug,
  getDocByPath,
  getDocMetadata,
  readFrontmatterDescription,
  resolveDocDescription,
  stripFrontmatter,
} from './docs';
import {
  docsConfig,
  libraryIntroPath,
  specialDocsPages,
} from './docs-config';
import { readApiIndex, readApiSymbol } from './api-reference';
import { apiSymbolHref } from './api-reference-model';
import { getCanonicalUrl, getSitemapRoutes } from './site-metadata';
import { getNarrativeDocuments } from './docs-catalog';

const internalDocsLinkPattern =
  /(?:href=["']|\]\()(?<href>\/docs\/[^"')#\s]+)/g;

describe('framework narrative loader', () => {
  it('loads the exact selected body and exposes its catalog source', () => {
    const angular = getDocByPath('/docs/angular/langgraph/guides/streaming');
    const react = getDocByPath('/docs/react/langgraph/guides/streaming');
    expect(angular?.document.scope).toBe('angular');
    expect(react?.document.scope).toBe('react');
    expect(react?.title).toBe('React streaming preview');
    expect(react?.body).toContain('experimental, private source-build packages');
    expect(react?.body).not.toBe(angular?.body);
    expect(react?.body).toContain('`useAgent`');
    expect(react?.body).not.toContain('\\`useAgent\\`');
  });

  it('does not load retired paths, traversal, or missing framework variants', () => {
    expect(getDocByPath('/docs/langgraph/guides/streaming')).toBeNull();
    expect(getDocByPath('/docs/react/langgraph/concepts/angular-signals')).toBeNull();
    expect(getDocByPath('/docs/angular/../../package')).toBeNull();
  });

  it('loads shared sources independently from framework query preferences', () => {
    const href = '/docs/shared/middleware/getting-started/introduction';
    expect(getDocByPath(href)?.document.scope).toBe('shared');
    expect(getDocByPath(`${href}?frontend=react`)).toEqual(getDocByPath(href));
  });

  it('builds metadata for the same React variant as its article', () => {
    const metadata = getDocMetadata('langgraph', 'guides', 'streaming', 'react');
    expect(metadata?.title).toContain('React streaming preview');
    expect(metadata?.alternates?.canonical).toBe('/docs/react/langgraph/guides/streaming');
    expect(metadata?.description).toContain('traveler');
  });

  it('loads React onboarding and its conversation walkthrough as canonical framework content', () => {
    for (const id of [
      'langgraph/getting-started/installation',
      'langgraph/getting-started/quickstart',
      'chat/getting-started/quickstart',
      'ag-ui/getting-started/quickstart',
      'render/getting-started/quickstart',
      'langgraph/concepts/conversation-turns',
    ]) {
      const doc = getDocByPath(`/docs/react/${id}`)!;
      expect(doc.document.scope, id).toBe('react');
      expect(doc.body, id).toMatch(/private.*source.build/);
      expect(doc.body, id).not.toMatch(/provideAgent|injectAgent|npm (?:install|i) @threadplane\/react/);
    }
    const quickstart = getDocByPath('/docs/react/getting-started/quickstart')!.body;
    expect(quickstart).toContain('createFakeAgent');
    expect(quickstart).toContain('<Chat session={agent}');
    expect(quickstart).toContain('/docs/react/getting-started/workbench');
    expect(quickstart).toContain('/docs/react/langgraph/guides/streaming');
    expect(quickstart).toContain('/docs/react/ag-ui/reference/event-mapping');
    const workbench = getDocByPath('/docs/react/getting-started/workbench')!.body;
    expect(workbench).toContain('/docs/react/langgraph/getting-started/installation');
    expect(workbench).toContain('/docs/react/langgraph/getting-started/quickstart');
    expect(workbench).toContain('/docs/react/chat/getting-started/quickstart');
  });

  it('keeps React conversation links in React and teaches prepared message rows', () => {
    for (const doc of getAllDocSlugs('react')) {
      expect(getDocByPath(doc.href)!.body, doc.href)
        .not.toContain('/docs/angular/langgraph/concepts/conversation-turns');
    }
    const messages = getDocByPath('/docs/react/chat/concepts/message-model')!.body;
    expect(messages).toContain('<MessageList rows={rows}');
    expect(messages).not.toContain('rows={content.project(');
    const angular = getDocByPath('/docs/angular/langgraph/concepts/conversation-turns')!.body;
    expect(angular).toContain('/docs/react/langgraph/guides/streaming');
    expect(angular).not.toContain('?frontend=react');
  });
});
const mdxLinkPattern =
  /(?:href=["']|\]\()(?<href>[^"')\s]+\.mdx(?:#[^"')\s]+)?)/g;

function findInternalDocsLinks(content: string): string[] {
  return Array.from(
    content.matchAll(internalDocsLinkPattern),
    (match) => match.groups?.href
  )
    .filter((href): href is string => Boolean(href))
    .map((href) => href.split('?')[0]);
}

// Resolved relative to this spec file so the path stays correct regardless of
// the runner's cwd (apps/website/ vs workspace root).
const contentRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'content',
  'docs'
);

function walkMdxFiles(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((entry) => {
    const fullPath = path.join(dir, entry);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) return walkMdxFiles(fullPath);
    return entry.endsWith('.mdx') ? [fullPath] : [];
  });
}

function getConfiguredDocPath({ source }: { source: string }): string {
  return path.join(contentRoot, source);
}

function getAllConfiguredDocFiles(): Array<{
  id: string;
  filePath: string;
  content: string;
}> {
  const configured = getAllDocSlugs().map((document) => {
    const filePath = getConfiguredDocPath(document);
    return {
      id: document.id,
      filePath,
      content: fs.readFileSync(filePath, 'utf8'),
    };
  });
  const special = specialDocsPages.map((page) => {
    const filePath = path.join(contentRoot, page.contentPath);
    return {
      id: page.path,
      filePath,
      content: fs.readFileSync(filePath, 'utf8'),
    };
  });
  return [...configured, ...special];
}

// The shared concept guide contrasts both real APIs. This is not permission
// to use unpublished packages in the published Angular installation recipes.
function isLabeledSourceBuildImport(id: string, pkg: string, content: string): boolean {
  return id === 'langgraph/concepts/conversation-turns'
    && ['@threadplane/core', '@threadplane/react'].includes(pkg)
    && content.includes('These native React packages are private repository builds;');
}

function findPackageImports(content: string): string[] {
  // Removed lines in migration diffs describe the pre-upgrade application.
  content = content.replace(/```diff\n[\s\S]*?\n```/g, (diff) =>
    diff.replace(/^- .*$/gm, '')
  );
  const imports = Array.from(
    content.matchAll(/from\s+['"](?<pkg>@threadplane\/[^'"]+)['"]/g),
    (match) => match.groups?.pkg
  );
  const dynamicImports = Array.from(
    content.matchAll(/import\(\s*['"](?<pkg>@threadplane\/[^'"]+)['"]\s*\)/g),
    (match) => match.groups?.pkg
  );
  return [...imports, ...dynamicImports].filter((pkg): pkg is string =>
    Boolean(pkg)
  );
}

describe('website docs bindings', () => {
  it('lists all authored variants from the catalog', () => {
    const slugs = getAllDocSlugs();
    expect(slugs).toEqual(getNarrativeDocuments());
    expect(slugs).toHaveLength(195);
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'langgraph',
      section: 'getting-started',
      slug: 'introduction',
    }));
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'langgraph',
      section: 'guides',
      slug: 'streaming',
    }));
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'render',
      section: 'getting-started',
      slug: 'introduction',
    }));
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'chat',
      section: 'getting-started',
      slug: 'introduction',
    }));
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'ag-ui',
      section: 'concepts',
      slug: 'architecture',
    }));
    expect(slugs).toContainEqual(expect.objectContaining({
      library: 'a2ui',
      section: 'getting-started',
      slug: 'introduction',
    }));
  });

  it('uses generated import paths for API navigation without authored API pages', () => {
    const index = readApiIndex();
    for (const library of docsConfig) {
      const expected = index.entrypoints.filter(entry => entry.docLibrary === library.id);
      const links = library.sections.find(section => section.id === 'api')?.pages ?? [];
      expect(links.map(page => page.href)).toEqual(expected.map(entry => apiSymbolHref(entry.id)));
      for (const link of links) expect(getDocBySlug(library.id, link.section, link.slug)).toBeNull();
    }
    expect(getAllDocSlugs().some(page => page.section === 'api')).toBe(false);
  });

  it('loads every configured doc page', () => {
    for (const { library, section, slug, scope } of getAllDocSlugs()) {
      expect(getDocBySlug(library, section, slug, scope)).not.toBeNull();
    }
  });

  it('does not leave tracked MDX docs outside the configured docs inventory', () => {
    const configuredPaths = new Set(
      getAllDocSlugs().map((slug) => getConfiguredDocPath(slug))
    );
    for (const page of specialDocsPages) {
      configuredPaths.add(path.join(contentRoot, page.contentPath));
    }
    const unconfigured = walkMdxFiles(contentRoot)
      .filter((filePath) => !configuredPaths.has(filePath))
      .map((filePath) => path.relative(contentRoot, filePath));

    expect(unconfigured).toEqual([]);
  });

  it('loads a doc by library, section and slug', () => {
    const doc = getDocBySlug('langgraph', 'getting-started', 'introduction');
    expect(doc).not.toBeNull();
    expect(doc?.title).toBe('LangGraph for Angular');
  });

  it('gives each framework guide a distinct title and avoids repeated docs labels', () => {
    const titles = new Set<string>();
    for (const page of getAllDocSlugs()) {
      const title = String(getDocMetadata(page.library, page.section, page.slug, page.scope)?.title);
      expect(title, page.href).not.toContain('Docs Docs');
      expect(titles.has(title), title).toBe(false);
      titles.add(title);
    }
  });

  it('resolves page metadata for configured docs', () => {
    const metadata = getDocMetadata('ag-ui', 'reference', 'event-mapping');

    expect(metadata).toMatchObject({
      title: 'Event Mapping — AG-UI for Angular — Threadplane',
      alternates: {
        canonical: '/docs/angular/ag-ui/reference/event-mapping',
      },
      openGraph: {
        title: 'Event Mapping — AG-UI for Angular — Threadplane',
        url: '/docs/angular/ag-ui/reference/event-mapping',
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Event Mapping — AG-UI for Angular — Threadplane',
      },
    });
    expect(metadata?.description).toContain('AG-UI protocol events');
    expect(metadata?.description).not.toBe(
      'Adapter for AG-UI-compatible backends including CrewAI, Mastra, Microsoft AF, AG2, Pydantic AI, and AWS Strands'
    );
  });

  it('keeps every description within the search-snippet budget', () => {
    // GSC follow-up to #826: 160+ char descriptions get re-truncated by
    // Google mid-sentence. The clamp must also never leave the legacy
    // mid-word '...' cut.
    const slugs = getAllDocSlugs();
    expect(slugs.length).toBeGreaterThan(100); // sweep must not pass on an empty list
    for (const { library, section, slug, scope } of slugs) {
      const description = getDocMetadata(library, section, slug, scope)?.description;
      expect(description, `${library}/${section}/${slug}`).toBeTruthy();
      expect(
        description!.length,
        `${library}/${section}/${slug}`
      ).toBeLessThanOrEqual(160);
      expect(
        description!.endsWith('...'),
        `${library}/${section}/${slug}`
      ).toBe(false);
    }
  });

  it('derives mostly unique descriptions from page content', () => {
    const descriptions = getAllDocSlugs()
      .map(
        ({ library, section, slug, scope }) =>
          getDocMetadata(library, section, slug, scope)?.description
      )
      .filter((description): description is string => Boolean(description));

    const duplicateDescriptions = descriptions.filter(
      (description, index) => descriptions.indexOf(description) !== index
    );
    expect(duplicateDescriptions).toHaveLength(0);
  });

  // Both regressions below shipped together and hid each other: the description
  // regex silently ignored the frontmatter, so the only visible symptom was the
  // block rendering as Markdown — an <hr> plus a setext <h2> above the real <h1>.
  it('prefers a frontmatter description when `description` is the last key', () => {
    // Every real frontmatter block in content/docs/ ends on `description:`.
    const metadata = getDocMetadata('chat', 'guides', 'custom-catalogs');

    expect(metadata?.description).toBe(
      'Compose custom component catalogs for generative UI using ViewRegistry composition.'
    );
  });

  it('reads a frontmatter description that contains an apostrophe', () => {
    // The value pattern excluded every quote character, so a description with
    // a possessive never matched and the page silently fell back to its first
    // paragraph while declaring a description of its own.
    const metadata = getDocMetadata('chat', 'components', 'chat-reasoning');

    expect(metadata?.description).toBe(
      "The ChatReasoningComponent pill that expands to reveal an assistant's reasoning text, its five inputs, and the auto-collapse behavior."
    );
  });

  it.each([
    ['Metadata with a dangling <script', 'Metadata with a dangling script'],
    ['Metadata with a stray > bracket', 'Metadata with a stray bracket'],
    ['Metadata <<script>script>', 'Metadata script'],
    ['Metadata <img src=x onerror=alert(1)> label', 'Metadata label'],
    [
      'Read `API` and [the guide](/docs), with <strong>safe text</strong>.',
      'Read API and the guide, with safe text.',
    ],
  ])('normalizes description markup completely: %s', (description, expected) => {
    const doc = getDocBySlug('langgraph', 'getting-started', 'introduction');
    if (!doc) throw new Error('Missing description fixture');
    const resolved = resolveDocDescription(
      { ...doc, content: `---\ndescription: ${description}\n---\n` },
      'langgraph'
    );
    expect(resolved).toBe(expected);
    expect(resolved).not.toMatch(/[<>]/u);
  });

  it('strips only a matched pair of surrounding quotes', () => {
    expect(readFrontmatterDescription("---\ndescription: 'Quoted.'\n---\n")).toBe(
      'Quoted.'
    );
    expect(readFrontmatterDescription('---\ndescription: "Quoted."\n---\n')).toBe(
      'Quoted.'
    );
    expect(
      readFrontmatterDescription("---\ndescription: The child's state.\n---\n")
    ).toBe("The child's state.");
    expect(readFrontmatterDescription('---\ntitle: T\n---\n')).toBeNull();
    expect(readFrontmatterDescription('---\ndescription:   \n---\n')).toBeNull();
    expect(readFrontmatterDescription('# No frontmatter\n')).toBeNull();
  });

  it('never leaks frontmatter keys into a derived description', () => {
    for (const { library, section, slug, scope } of getAllDocSlugs()) {
      const description =
        getDocMetadata(library, section, slug, scope)?.description ?? '';
      expect(description, `/docs/${library}/${section}/${slug}`).not.toMatch(
        /^title:/
      );
    }
  });

  it('exposes a render body with no frontmatter for every doc page', () => {
    for (const { library, section, slug, scope } of getAllDocSlugs()) {
      const doc = getDocBySlug(library, section, slug, scope);

      expect(
        doc?.body.startsWith('---'),
        `/docs/${library}/${section}/${slug}`
      ).toBe(false);
    }
  });

  it('strips a frontmatter block before the body is handed to MDX', () => {
    const source =
      '---\ntitle: X\ndescription: D.\n---\n\n# Heading\n\nBody.\n';

    expect(stripFrontmatter(source)).toBe('# Heading\n\nBody.\n');
  });

  it('leaves a body that merely starts with a thematic break alone', () => {
    // A leading `---` is only frontmatter when a closing fence follows it.
    const source = '---\n\n# Heading\n';

    expect(stripFrontmatter(source)).toBe(source);
  });

  it('includes every configured doc page in the sitemap routes', () => {
    const sitemapRoutes = getSitemapRoutes();

    for (const { href } of getAllDocSlugs()) {
      expect(sitemapRoutes).toContain(href);
    }
  });

  it('resolves canonical URLs against the production origin', () => {
    expect(getCanonicalUrl('/docs/langgraph/guides/streaming')).toBe(
      'https://threadplane.ai/docs/langgraph/guides/streaming'
    );
  });

  it('does not contain stale or broken internal docs links', () => {
    const validDocsRoutes = new Set([
      '/docs',
      ...getNarrativeDocuments().map(document => document.href),
      ...specialDocsPages.map(page => page.path),
      ...getSitemapRoutes().filter((route) => route.startsWith('/docs/api/')),
    ]);
    const brokenLinks: string[] = [];

    for (const { library, section, slug, scope } of getAllDocSlugs()) {
      const doc = getDocBySlug(library, section, slug, scope);
      if (!doc) continue;

      for (const href of findInternalDocsLinks(doc.content)) {
        if (!validDocsRoutes.has(href)) {
          brokenLinks.push(`${library}/${section}/${slug} -> ${href}`);
        }
      }
    }

    expect(brokenLinks).toEqual([]);
  });

  it('does not link directly to source MDX files', () => {
    const mdxLinks: string[] = [];

    for (const doc of getAllConfiguredDocFiles()) {
      for (const match of doc.content.matchAll(mdxLinkPattern)) {
        const href = match.groups?.href;
        if (href) mdxLinks.push(`${doc.id} -> ${href}`);
      }
    }

    expect(mdxLinks).toEqual([]);
  });

  it('uses package imports that match published package entry points', () => {
    const validPackages = new Set([
      '@threadplane/a2ui',
      '@threadplane/ag-ui',
      '@threadplane/angular',
      '@threadplane/angular/testing',
      '@threadplane/angular/a2ui',
      '@threadplane/angular/chat',
      '@threadplane/angular/chat/debug',
      '@threadplane/angular/chat/math',
      '@threadplane/angular/chat/threads',
      '@threadplane/angular/chat/citations',
      '@threadplane/angular/chat/select',
      '@threadplane/angular/chat/overlay',
      '@threadplane/angular/chat/testing',
      '@threadplane/core',
      '@threadplane/core/testing',
      '@threadplane/langgraph',
      '@threadplane/middleware/langgraph',
      '@threadplane/angular/render',
      '@threadplane/telemetry',
      '@threadplane/telemetry/browser',
      '@threadplane/telemetry/node',
      '@threadplane/telemetry/shared',
    ]);

    const invalidImports: string[] = [];

    for (const { library, section, slug, scope } of getAllDocSlugs('angular')) {
      const doc = getDocBySlug(library, section, slug, scope);
      if (!doc) continue;

      const id = `${library}/${section}/${slug}`;
      let current = doc.content;
      if (id === 'chat/getting-started/installation') {
        const stable = current.match(/^## Stable 0\.3\.7\n[\s\S]*?(?=^## )/m)?.[0];
        if (!stable) throw new Error('Missing stable chat installation example');
        expect(stable).toContain('@threadplane/chat@0.3.7 @threadplane/langgraph@0.3.7');
        expect(findPackageImports(stable)).toEqual(['@threadplane/chat', '@threadplane/langgraph']);
        current = current.replace(stable, '');
      }
      for (const pkg of findPackageImports(current)) {
        if (!validPackages.has(pkg) && !isLabeledSourceBuildImport(id, pkg, doc.content)) {
          invalidImports.push(`${id} -> ${pkg}`);
        }
      }
    }

    expect(invalidImports).toEqual([]);
  });

  it('checks added imports and ignores only the removed side of a migration diff', () => {
    expect(findPackageImports([
      '```diff',
      "- import { ChatComponent } from '@threadplane/chat';",
      "+ import { ChatComponent } from '@threadplane/angular/chat';",
      '```',
      "import { ChatComponent } from '@threadplane/chat';",
    ].join('\n'))).toEqual(['@threadplane/angular/chat', '@threadplane/chat']);
  });

  it('limits private imports to the explicitly labeled comparison guide', () => {
    const label = 'These native React packages are private repository builds;';
    expect(isLabeledSourceBuildImport('langgraph/concepts/conversation-turns', '@threadplane/react', label)).toBe(true);
    expect(isLabeledSourceBuildImport('langgraph/concepts/conversation-turns', '@threadplane/core', label)).toBe(true);
    expect(isLabeledSourceBuildImport('langgraph/getting-started/quickstart', '@threadplane/react', label)).toBe(false);
    expect(isLabeledSourceBuildImport('langgraph/concepts/conversation-turns', '@threadplane/react', '')).toBe(false);
    expect(isLabeledSourceBuildImport('langgraph/concepts/conversation-turns', '@threadplane/content', label)).toBe(false);
  });

  it('keeps experimental source-build disclosures on every extracted React guide', () => {
    const react = getAllDocSlugs('react');
    expect(react).toHaveLength(76);
    for (const document of react) {
      const doc = getDocByPath(document.href)!;
      expect(readFrontmatterDescription(doc.content), document.id).toBe(document.description);
      expect(doc.body, document.id).toMatch(/experimental/i);
      expect(doc.body, document.id).toMatch(/private/i);
      expect(doc.body, document.id).toMatch(/source.build/i);
      expect(doc.body, document.id).not.toMatch(/npm (?:install|i) @threadplane\/react/);
    }
  });

  it('has generated reference for every documented package surface', () => {
    const index = readApiIndex();
    for (const library of ['langgraph', 'chat', 'render', 'ag-ui', 'a2ui', 'middleware']) {
      expect(index.entrypoints.some(entry => entry.docLibrary === library), library).toBe(true);
      expect(index.symbols.some(symbol => index.entrypoints.some(entry => entry.docLibrary === library && entry.id === symbol.entrypointId)), library).toBe(true);
    }
    for (const summary of index.symbols) {
      expect(readApiSymbol(summary.entrypointId, summary.name)?.href).toBe(summary.href);
    }
  });

  it('keeps internal and ɵ adapter plumbing out of consumer API docs', () => {
    for (const library of ['langgraph', 'ag-ui']) {
      const symbols = readApiIndex().symbols.filter(symbol => symbol.entrypointId === library);
      expect(symbols.length).toBeGreaterThan(0);
      for (const summary of symbols) {
        const symbol = readApiSymbol(library, summary.name)!;
        const walk = (member: typeof symbol.declarations[number]): void => {
          expect(member.name).not.toMatch(/^ɵ|^(reportOperationFailure|protectsOperationErrors)$/u);
          for (const parameter of member.parameters ?? []) expect(parameter.parameterName).not.toMatch(/^ɵ/u);
          member.members.forEach(walk);
        };
        symbol.declarations.forEach(walk);
      }
    }
    const options = readApiSymbol('langgraph', 'LangGraphClientOptions')!;
    const names = options.declarations.flatMap(declaration => declaration.members.map(member => member.name));
    expect(names).toContain('defaultHeaders');
    expect(names).not.toContain('apiKey');
  });

  it('keeps both moved walkthroughs and their source examples in the guide inventory', () => {
    const elements = getDocBySlug('render', 'guides', 'element-rendering')!;
    const computed = getDocBySlug('render', 'guides', 'computed-functions')!;
    expect(elements.title).toBe('Element Rendering');
    expect(computed.title).toBe('Computed Functions');
    expect(elements.body.match(/<ExampleCode/g)).toHaveLength(5);
    expect(computed.body.match(/<ExampleCode/g)).toHaveLength(5);
    expect(elements.body).toContain('/docs/api/angular/render/RenderSpecComponent');
    expect(computed.body).toContain('/docs/api/angular/render/RenderConfig');
    expect(elements.body).not.toMatch(/## (Inputs|Outputs)/u);
    expect(computed.body).not.toMatch(/## (Signature|RenderConfig)/u);
  });

  it('returns null for non-existent doc', () => {
    expect(getDocBySlug('langgraph', 'guides', 'nonexistent')).toBeNull();
  });

  it('returns null for non-existent library', () => {
    expect(
      getDocBySlug('nonexistent', 'getting-started', 'introduction')
    ).toBeNull();
  });

  it('returns null metadata for non-existent docs', () => {
    expect(getDocMetadata('langgraph', 'guides', 'nonexistent')).toBeNull();
  });

  it('publishes a docs page for every capability the registry maps', () => {
    for (const entry of cockpitManifest) {
      if (entry.docsPath === NO_COCKPIT_DOCS_LINK) continue;
      expect(getDocByPath(entry.docsPath), entry.docsPath).not.toBeNull();
    }
  });
});

describe('docs breadcrumb routes', () => {
  // The docs BreadcrumbList and the shell header's visible `contextTrail` both
  // link the library rung through `libraryIntroPath()`. This pins the property that path
  // has to satisfy: it must be a real route, and the bare `/docs/<library>` it
  // stands in for must remain absent (there is no index route for it, so a crumb
  // pointing there would 404).
  it('resolves the library intro path to a real route for every library', () => {
    const routes = new Set(getSitemapRoutes());

    for (const library of docsConfig) {
      expect([library.id, routes.has(libraryIntroPath(library.id))]).toEqual([
        library.id,
        true,
      ]);
      expect([library.id, routes.has(`/docs/${library.id}`)]).toEqual([
        library.id,
        false,
      ]);
    }
  });
});

describe('retired telemetry docs library', () => {
  it('is absent from the docs configuration', () => {
    expect(docsConfig.map((library) => library.id)).not.toContain('telemetry');
  });

  it('contributes no route to the sitemap inventory', () => {
    expect(
      getSitemapRoutes().filter((route) => route.startsWith('/docs/telemetry'))
    ).toEqual([]);
  });

  it('contributes no searchable page', () => {
    const pages = docsConfig.flatMap((library) =>
      library.sections.flatMap((section) =>
        section.pages.map(
          (page) => `${library.id}/${page.section}/${page.slug}`
        )
      )
    );
    expect(pages.filter((page) => page.startsWith('telemetry/'))).toEqual([]);
  });
});
