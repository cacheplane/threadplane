// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET as summary } from '../app/llms.txt/route';
import { GET as reference } from '../app/llms-full.txt/route';
import { getSitemapRoutes } from './site-metadata';
import { resolveWebsiteDir } from './website-dir';
import { getWebsiteDocumentResolution } from './workspace-page';
import { getAllPosts } from './blog';
import { REACT_INSTALL_GUIDE } from './installation';

describe('Cross-framework discovery', () => {
  it('pairs the Answer UI compiler with both middleware previews in the text guides', async () => {
    for (const get of [summary, reference]) {
      const text = await (await get()).text();
      expect(text).toContain('@threadplane/answer-ui@0.5.0-rc.11');
      expect(text).toContain('@threadplane/middleware@0.2.0-rc.2');
      expect(text).toContain('threadplane-middleware==0.4.0rc3');
      expect(text).toContain('/docs/shared/middleware/guides/answer-ui');
    }
  });

  it('identifies the product and both setup paths before framework-specific instructions', async () => {
    const guides = ['AGENTS.md', 'CLAUDE.md'].map((name) =>
      readFileSync(join(resolveWebsiteDir(), 'public', name), 'utf8')
    );
    for (const content of [
      await (await summary()).text(),
      ...guides,
      await (await reference()).text(),
    ]) {
      const intro = content.slice(0, 1000);
      expect(intro).toContain('Threadplane is an open-source UI');
      expect(intro).toContain('/docs/angular/getting-started/quickstart');
      expect(intro).toContain('/docs/react/getting-started/quickstart');
      expect(intro).toContain('@threadplane/react');
      expect(intro).not.toContain('source build');
      expect(intro).toContain('AgentProvider');
      expect(intro).not.toMatch(/experimental|React preview/i);
      expect(content).toContain(REACT_INSTALL_GUIDE);
    }
  });

  it('includes the framework and capability pages and resolves new editorial links', () => {
    const routes = new Set(getSitemapRoutes());
    for (const path of [
      '/angular',
      '/react',
      '/durable-threads',
      '/human-in-the-loop',
    ]) {
      expect(routes.has(path), path).toBe(true);
    }
    const posts = getAllPosts().filter(
      (p) => p.frontmatter.author === 'threadplane'
    );
    expect(posts.length).toBeGreaterThanOrEqual(6);
    for (const post of posts) {
      for (const [, link] of post.content.matchAll(/\]\((\/[^)]+)\)/g)) {
        const url = new URL(link, 'https://threadplane.ai');
        expect(routes.has(url.pathname), post.slug + ' → ' + link).toBe(true);
        const mode = url.searchParams.get('mode');
        if (mode) {
          const result = getWebsiteDocumentResolution({
            docsPath: url.pathname,
            title: post.frontmatter.title,
          });
          expect(
            result.kind === 'mapped' &&
              result.identity.availableModes.map((m) => m.toLowerCase()),
            link
          ).toContain(mode);
        }
      }
    }
  });
});
