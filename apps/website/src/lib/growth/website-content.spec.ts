// @vitest-environment node
import { expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import {
  websiteContentCatalog,
  websitePageCatalog,
  websiteShellCatalog,
} from './website-content';
import { apiPagePaths, readApiIndex } from '../api-reference';
import { getNarrativeDocuments } from '../docs-catalog';
import { getAllSlugs } from '../blog';

it('registers generated API destinations instead of constructing retired MDX paths', () => {
  const catalog = websiteContentCatalog();
  expect(catalog['/docs/api/react/chat']).toBeDefined();
  expect(catalog['/docs/angular/chat/api/react/chat']).toBeUndefined();
  expect(catalog['/docs/api']).toBeDefined();
});

it('catalogs every generated API route with a distinct validated content identity', () => {
  const catalog = websiteContentCatalog();
  const paths = apiPagePaths(readApiIndex());
  for (const path of paths) {
    expect(catalog[path], path).toBeDefined();
    expect(catalog[path].contentId).toMatch(/^[a-z0-9][a-z0-9_/-]{0,119}$/u);
    expect(catalog[path].topic).toBe(
      path === '/docs/api' ? 'getting_started' : 'architecture'
    );
  }
  expect(new Set(paths.map((path) => catalog[path].contentId)).size).toBe(
    paths.length
  );
  expect(catalog['/docs/api/react/NotAnExport']).toBeUndefined();
});

it('sends every page the fixed routes only, not the whole route table', () => {
  const shell = websiteShellCatalog();
  const all = websiteContentCatalog();
  expect(Object.keys(shell).length).toBeLessThan(40);
  expect(JSON.stringify(shell).length).toBeLessThan(4000);
  for (const [path, content] of Object.entries(shell))
    expect(all[path], path).toEqual(content);
  for (const path of ['/', '/docs', '/docs/api', '/pricing', '/blog'])
    expect(shell[path], path).toBeDefined();
});

it('leaves out of the shell only routes whose page sends its own entry', () => {
  const shell = websiteShellCatalog();
  // DocsArticlePage, ApiReferencePage and the blog post page each render
  // `websitePageCatalog` for their own path; their specs assert it.
  const paged = new Set([
    ...getNarrativeDocuments().map((page) => page.href),
    ...apiPagePaths(readApiIndex()),
    ...getAllSlugs().map((slug) => `/blog/${slug}`),
  ]);
  const all = websiteContentCatalog();
  for (const path of Object.keys(all)) {
    if (Object.hasOwn(shell, path)) continue;
    expect(paged.has(path), path).toBe(true);
    expect(websitePageCatalog(path)).toEqual({ [path]: all[path] });
  }
});

it('gives an unknown route no entry', () => {
  expect(websitePageCatalog('/docs/api/react/NotAnExport')).toEqual({});
  expect(websitePageCatalog('/nowhere')).toEqual({});
  expect(websitePageCatalog('constructor')).toEqual({});
});
