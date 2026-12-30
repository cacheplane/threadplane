import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { incident, review } from '../../public/quickstart/render/cards';
import { quieter, spec, surface } from '../../public/quickstart/render/volume';
import { getChatGuide } from './chat-guides';
import { getNarrativeDocuments } from './docs-catalog';
import { getWebsiteWorkspacePage } from './workspace-page';

const guides = getNarrativeDocuments().filter(
  ({ id }) =>
    (/^chat\/(guides|concepts|components|a2ui|migrations)\//.test(id) &&
      id !== 'chat/guides/layout-modes') ||
    (id.startsWith('render/') && id !== 'render/guides/answer-ui')
);

it.each(['angular', 'react'] as const)(
  'shows the exact %s starter files that the json-render previews run',
  (framework) => {
    const angular = framework === 'angular';
    const ext = angular ? 'ts' : 'tsx';
    const app = angular ? 'src/app/app.ts' : 'src/App.tsx';
    for (const page of ['quickstart', 'installation']) {
      const body = readFileSync(
        resolve(
          import.meta.dirname,
          `../../content/docs/${framework}/render/getting-started/${page}.mdx`
        ),
        'utf8'
      );
      const source = (name: string) =>
        readFileSync(
          resolve(import.meta.dirname, '../../public/quickstart/render', name),
          'utf8'
        ).trimEnd();
      const check = (title: string, name: string) => {
        expect(body).toContain(
          'title="' + title + '"\n' + source(name) + '\n```'
        );
        expect(body).toContain('/quickstart/render/' + name);
      };
      if (page === 'quickstart') {
        check('plan.ts', 'plan.ts');
        if (angular) check('src/app/views.ts', 'views.ts');
      }
      check(
        app,
        framework + (page === 'quickstart' ? '-plan.' : '-stock.') + ext
      );
    }
  }
);

it.each(['angular', 'react'])(
  'keeps %s card snapshots in sync with the live examples',
  (framework) => {
    const snapshots = (slug: string, filename: string) => {
      const body = readFileSync(
        resolve(
          import.meta.dirname,
          `../../content/docs/${framework}/render/guides/${slug}.mdx`
        ),
        'utf8'
      );
      return [...body.matchAll(/```json .*title="([^"]+)"\n([\s\S]*?)\n```/g)]
        .filter(([, title]) => title === filename)
        .map(([, , json]) => JSON.parse(json));
    };
    const { incident: card, status } = incident.elements;
    expect(snapshots('specs', 'incident.json')).toEqual([
      { root: 'incident', elements: { incident: card } },
      { root: 'incident', elements: { incident: card, status } },
      incident,
    ]);
    expect(snapshots('registry', 'review.json')).toEqual([review]);
  }
);

it.each(['angular', 'react'])(
  'shows the exact spec and A2UI messages behind the %s volume controls',
  (framework) => {
    const source = readFileSync(
      resolve(
        import.meta.dirname,
        `../../content/docs/${framework}/render/concepts/json-render-vs-a2ui.mdx`
      ),
      'utf8'
    );
    const messages = [...source.matchAll(/```json .*\n([\s\S]*?)\n```/g)];
    expect(messages.map(([, json]) => JSON.parse(json))).toEqual([
      spec,
      surface,
      quieter,
    ]);
  }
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
