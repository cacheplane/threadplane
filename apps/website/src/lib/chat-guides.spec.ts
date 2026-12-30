import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { getChatGuide } from './chat-guides';
import { getNarrativeDocuments } from './docs-catalog';
import { getWebsiteWorkspacePage } from './workspace-page';

const guides = getNarrativeDocuments().filter(
  ({ id }) =>
    (/^chat\/(guides|concepts|components|a2ui|migrations)\//.test(id) &&
      id !== 'chat/guides/layout-modes') ||
    (id.startsWith('render/') && id !== 'render/guides/answer-ui')
);

it.each(guides)(
  'pairs each $href example with its source and Run mode',
  async (doc) => {
    const guide = getChatGuide(doc.href);
    expect(guide).toBeDefined();
    const source = readFileSync(
      resolve(import.meta.dirname, '../../content/docs', doc.source),
      'utf8'
    );
    const views = [
      ...source.matchAll(/<div data-view="([^"]+)">([\s\S]*?)<\/div>/g),
    ];
    expect(views.map((view) => view[1])).toEqual(
      guide?.options.map(([id]) => id)
    );
    for (const [, , body] of views) {
      expect(body).toMatch(/^(?:`{3}|~{3})\w+.*title="/m);
    }
    const page = await getWebsiteWorkspacePage({
      docsPath: doc.href,
      title: doc.title,
    });
    if (doc.lessonId) {
      expect(page.resolution.kind).toBe('mapped');
      expect(
        Object.keys(page.contentBundle.codeSources ?? {}).length
      ).toBeGreaterThan(0);
    } else {
      expect(page.runFallbackSlot).toMatchObject({
        props: { framework: doc.scope, guide },
      });
    }
  }
);
