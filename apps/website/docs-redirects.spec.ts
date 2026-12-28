// @vitest-environment node
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { GET as galleryMarkdown } from './src/app/api/markdown/galleries/[gallery]/route';
import legacyPaths from './docs-legacy-paths.json';
import { nextConfig } from './next.config';
import { GET as getApiMarkdown } from './src/app/api/markdown/api/[...segments]/route';
import { getDocByPath, getDocMetadataByPath } from './src/lib/docs';
import { extractHeadings } from './src/lib/extract-headings';
import { getCanonicalUrl, getSitemapRoutes } from './src/lib/site-metadata';

const mirrors = ['/docs/', '/api/markdown/'];

describe('published documentation links', () => {
  it('preserves the 0.4.0 A2UI references in HTML and Markdown', async () => {
    const archive = 'shared/a2ui/reference/sdk-0-4-0';
    const routes = new Set(getSitemapRoutes());
    expect(routes.has('/docs/' + archive)).toBe(true);
    const body = getDocByPath('/docs/' + archive)?.body ?? '';
    const headings = extractHeadings(body);
    const lines = body.split('\n');
    const sections = new Map(headings.map(({ id, line }, index) => [
      id, lines.slice(line, headings[index + 1]?.line).join('\n'),
    ]));
    const entries = {
      a2ui: [
        'A2uiClientCapabilities', 'A2uiClientDataModel', 'A2uiTheme',
        'A2uiFunctionContext', 'A2uiFunctionImpl', 'A2uiFunctionRegistry',
        'createA2uiFunctionRegistry', 'A2uiScope', 'isFunctionCall',
        'isPathRef', 'resolveDynamic',
      ],
      'content/a2ui': [
        'A2uiCheckFailure', 'A2uiValidationErrorMessage',
        'createA2uiActionMessage', 'evaluateA2uiChecks', 'resolveA2uiValue',
      ],
      langgraph: ['A2uiClientCapabilities'],
      'react/a2ui': ['a2uiClientCapabilities'],
    };
    for (const [entry, names] of Object.entries(entries)) {
      for (const name of names) {
        const source = `api/${entry}/${name}`;
        expect(routes.has('/docs/' + source), source).toBe(false);
        for (const prefix of mirrors) {
          const response = await unstable_getResponseFromNextConfig({
            url: getCanonicalUrl(prefix + source),
            nextConfig,
          });
          expect(response.status, source).toBe(308);
          const target = new URL(response.headers.get('location') ?? '');
          expect(target.pathname).toBe(prefix + archive);
          const section = sections.get(target.hash.slice(1));
          expect(section, source).toContain('@threadplane/' + entry);
          expect(section, source).toContain(name);
        }
      }
    }
  });

  it.each([
    [
      'langgraph/getting-started/quickstart',
      'angular/langgraph/getting-started/quickstart',
    ],
    ['langgraph/guides/interrupts', 'angular/langgraph/guides/interrupts'],
    [
      'chat/getting-started/introduction',
      'angular/chat/getting-started/introduction',
    ],
    [
      'render/concepts/json-render-vs-a2ui',
      'angular/render/concepts/json-render-vs-a2ui',
    ],
    ['render/a2ui/catalog', 'angular/chat/a2ui/catalog'],
    [
      'middleware/guides/python-langgraph',
      'shared/middleware/guides/python-langgraph',
    ],
    [
      'licensing/guides/ci-and-offline',
      'angular/chat/getting-started/installation',
    ],
    ['api/langgraph/injectAgent', 'api/angular/injectAgent'],
    ['api/ag-ui/injectAgent', 'api/angular/injectAgent'],
    ['api/chat/AgentRef', 'api/angular/AgentRef'],
    ['api/chat/A2UI_MIME_TYPE', 'api/angular/a2ui/A2UI_MIME_TYPE'],
    [
      'api/chat/A2uiClientCapabilities',
      'angular/a2ui/guides/message-protocol',
    ],
    [
      'api/chat/a2uiClientCapabilities',
      'angular/a2ui/guides/message-protocol',
    ],
    ['api/chat/Thread', 'api/angular/chat/threads/Thread'],
    ['api/chat/threads/Thread', 'api/angular/chat/threads/Thread'],
    [
      'api/angular/chat/ChatThreadSidebarComponent',
      'api/angular/chat/threads/ChatThreadSidebarComponent',
    ],
    [
      'api/angular/chat/ConnectedPosition',
      'api/angular/chat/overlay/ConnectedPosition',
    ],
    ['api/angular/chat/DynamicString', 'api/angular/a2ui/DynamicString'],
    ['api/chat/ChatComponent', 'api/angular/chat/ChatComponent'],
    ['api/render/RenderConfig', 'api/angular/render/RenderConfig'],
  ])(
    'preserves query parameters for HTML and Markdown at %s',
    async (oldPath, newPath) => {
      for (const prefix of mirrors) {
        const response = await unstable_getResponseFromNextConfig({
          url: getCanonicalUrl(prefix + oldPath) + '?view=run&ref=guide',
          nextConfig,
        });
        expect(response.status).toBe(308);
        expect(response.headers.get('location')).toBe(
          getCanonicalUrl(prefix + newPath) + '?view=run&ref=guide'
        );
      }
    }
  );

  it('keeps the original persistence fragments usable at the canonical article', async () => {
    const response = await unstable_getResponseFromNextConfig({
      url: getCanonicalUrl('/docs/langgraph/guides/persistence'),
      nextConfig,
    });
    // Browsers carry the original fragment forward when Location omits one.
    const target = '/docs/angular/langgraph/guides/persistence';
    expect(response.headers.get('location')).toBe(getCanonicalUrl(target));
    const ids = extractHeadings(getDocByPath(target)!.body).map(({ id }) => id);
    expect(ids).toContain('choosing-a-checkpointer');
    expect(ids).toContain('checkpoint-recovery');
  });

  it('keeps every explicit redirect one hop from a current canonical page and its mirror', async () => {
    const routes = new Set(getSitemapRoutes());
    const rules = await nextConfig.redirects!();
    const bySource = new Map(rules.map((rule) => [rule.source, rule]));
    expect(bySource.size).toBe(rules.length);
    // Next can match paths case-insensitively. A type and a function may
    // differ only by their first letter and must keep the URL's spelling.
    expect(new Set(rules.map((rule) => rule.source.toLowerCase())).size).toBe(
      rules.length
    );
    expect(legacyPaths.narrative).toHaveLength(116);
    for (const path of legacyPaths.narrative) {
      expect(bySource.has('/docs/' + path), path).toBe(true);
    }
    for (const { source, destination, permanent } of rules) {
      if (
        !source.startsWith('/docs/') ||
        source.includes(':') ||
        destination === '/privacy'
      )
        continue;
      expect(routes.has(source), source).toBe(false);
      const [canonical, fragment] = destination.split('#');
      expect(routes.has(canonical), destination).toBe(true);
      expect(permanent, source).toBe(true);
      expect(bySource.has(canonical), destination).toBe(false);
      const mirror = source.replace('/docs/', '/api/markdown/');
      expect(bySource.get(mirror), mirror).toMatchObject({
        permanent: true,
        destination: destination.replace('/docs/', '/api/markdown/'),
      });
      if (destination.startsWith('/docs/galleries/')) {
        const response = await galleryMarkdown(new Request(getCanonicalUrl(mirror)), {
          params: Promise.resolve({ gallery: canonical.split('/').at(-1)! }),
        });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain(getCanonicalUrl(canonical));
      } else if (!destination.startsWith('/docs/api/')) {
        expect(getDocMetadataByPath(canonical)?.alternates?.canonical).toBe(
          canonical
        );
        if (fragment) {
          const headings = extractHeadings(getDocByPath(canonical)?.body ?? '');
          expect(headings.map(({ id }) => id)).toContain(fragment);
        }
      }
    }
  });

  it('keeps every published package and split chat export in the sitemap', () => {
    const routes = new Set(getSitemapRoutes());
    for (const [entry, names] of Object.entries({
      ...legacyPaths.packages,
      ...legacyPaths.chatMoves,
    })) {
      for (const name of names) {
        const target = `/docs/api/angular/${entry}/${name}`;
        expect(routes.has(target), target).toBe(true);
      }
    }
  });

  // The SDK re-exports, internal state and abort helper were removed with
  // the session migration. No current public symbol implements them.
  it.each([
    'api/langgraph/InferBag',
    'api/langgraph/ResourceStatus',
    'api/ag-ui/InterruptSessionPhase',
    'api/ag-ui/ResumeAttempt',
    'api/chat/isAbortError',
    'chat/guides/never-published',
    'api/chat/NeverPublished',
  ])('leaves %s to the normal missing-page handler', async (path) => {
    for (const prefix of mirrors) {
      const response = await unstable_getResponseFromNextConfig({
        url: getCanonicalUrl(prefix + path),
        nextConfig,
      });
      expect(response.headers.get('location')).toBeNull();
    }
    if (path.startsWith('api/')) {
      const response = await getApiMarkdown(
        new Request(getCanonicalUrl('/api/markdown/' + path)),
        { params: Promise.resolve({ segments: path.split('/').slice(1) }) }
      );
      expect(response.status).toBe(404);
    }
  });
});
