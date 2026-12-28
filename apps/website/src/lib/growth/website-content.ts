import { getNarrativeDocuments } from '../docs-catalog';
import 'server-only';
import { createHash } from 'node:crypto';
import { apiPagePaths, readApiIndex } from '../api-reference';
import { getAllSlugs } from '../blog';
import { specialDocsPages } from '../docs-config';
import type { WebsiteCatalog, WebsiteTopic } from './website-metadata';

let cached: { all: WebsiteCatalog; shell: WebsiteCatalog } | undefined;
function catalogs(): { all: WebsiteCatalog; shell: WebsiteCatalog } {
  if (cached) return cached;
  const catalog: Record<string, { contentId: string; topic: WebsiteTopic }> =
    {};
  // Routes whose own page renders their entry (see `websitePageCatalog`).
  const paged = new Set<string>();
  const add = (
    path: string,
    topic: WebsiteTopic,
    contentId = path === '/' ? 'home' : path.slice(1).toLowerCase()
  ) => {
    if (/^[a-z0-9][a-z0-9_/-]{0,119}$/u.test(contentId))
      catalog[path] = { contentId, topic };
  };
  for (const path of [
    '/',
    '/docs',
    '/docs/api',
    '/contact',
    '/blog',
    '/langgraph',
    '/chat',
    '/render',
    '/a2ui',
    '/answer-ui',
    '/ag-ui',
    '/angular',
    '/react',
    '/human-in-the-loop',
    '/durable-threads',
  ])
    add(path, 'getting_started');
  add('/pricing', 'pricing');
  add('/privacy', 'security');
  for (const page of getNarrativeDocuments()) {
    paged.add(page.href);
    add(page.href, page.section === 'getting-started' ? 'getting_started' : page.slug.includes('deploy') ? 'deployment' : 'architecture');
  }
  for (const path of apiPagePaths(readApiIndex())) {
    if (path === '/docs/api') continue;
    paged.add(path);
    // Export identities are case-sensitive; collection IDs must be lowercase.
    const prefix = path
      .slice(1)
      .toLowerCase()
      .replace(/[^a-z0-9_/-]/gu, '-')
      .slice(0, 106);
    const identity = createHash('sha256')
      .update(path)
      .digest('hex')
      .slice(0, 12);
    add(path, 'architecture', `${prefix}-${identity}`);
  }
  for (const page of specialDocsPages) add(page.path, 'comparison');
  for (const slug of getAllSlugs()) {
    paged.add(`/blog/${slug}`);
    add(`/blog/${slug}`, 'architecture');
  }
  cached = {
    all: Object.freeze(catalog),
    shell: Object.freeze(
      Object.fromEntries(
        Object.entries(catalog).filter(([path]) => !paged.has(path))
      )
    ),
  };
  return cached;
}
/** Every known route. The collection endpoint validates against this. */
export function websiteContentCatalog(): WebsiteCatalog {
  return catalogs().all;
}
/**
 * The fixed routes, which the root layout sends to every page. Docs articles,
 * API reference pages and blog posts are left out: there are over a thousand
 * of them, so each of those pages sends its own entry instead.
 */
export function websiteShellCatalog(): WebsiteCatalog {
  return catalogs().shell;
}
/** The one entry a docs, API reference or blog page sends for itself. */
export function websitePageCatalog(path: string): WebsiteCatalog {
  const content = catalogs().all;
  return Object.hasOwn(content, path) ? { [path]: content[path] } : {};
}
export function isKnownWebsiteContent(
  contentId: string,
  topic: string
): boolean {
  return Object.values(websiteContentCatalog()).some(
    (content) => content.contentId === contentId && content.topic === topic
  );
}
