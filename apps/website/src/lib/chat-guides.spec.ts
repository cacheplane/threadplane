import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { inspectA2uiMessage } from '@threadplane/a2ui';
import { compileMessage } from '@threadplane/answer-ui/compiler';
import { examples } from '../../chat-gallery/guide-a2ui-data';
import { incident, review } from '../../public/quickstart/render/cards';
import { quieter, spec, surface } from '../../public/quickstart/render/volume';
import { answerFile } from './answer-examples';
import { DocsExamples } from '../components/workspace/DocsExamples';
import { getChatGuide } from './chat-guides';
import { getNarrativeDocuments } from './docs-catalog';
import { getWebsiteWorkspacePage } from './workspace-page';

const guides = getNarrativeDocuments().filter(
  ({ id }) =>
    (/^chat\/(guides|concepts|components|a2ui|migrations)\//.test(id) &&
      id !== 'chat/guides/layout-modes') ||
    (id.startsWith('render/') && id !== 'render/guides/answer-ui') ||
    id.startsWith('answer-ui/') ||
    (id.startsWith('a2ui/') && id !== 'a2ui/reference/sdk-0-4-0')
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

it.each(Object.entries(examples))(
  'renders each step of the A2UI %s example with the expected diagnostics',
  (slug, { steps }) => {
    const frames = Object.values(steps);
    for (let i = 0; i < frames.length; i++) {
      const findings = inspectA2uiMessage(frames.slice(0, i + 1));
      expect(findings.map(({ code }) => code)).toEqual(
        slug === 'parser-resolver-guards' && i === 0 ? ['UNDEFINED_CHILD'] : []
      );
    }
  }
);

it.each(guides)(
  'keeps the preview in $href and reserves Run for cockpit or its index',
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
    for (const [, id, body] of views) {
      if (guide?.group === 'answer-ui') {
        const reply = readFileSync(
          resolve(
            import.meta.dirname,
            '../../public/quickstart/answer-ui',
            answerFile(id)
          ),
          'utf8'
        ).trimEnd();
        expect(body).toContain('title="' + answerFile(id) + '"\n' + reply + '\n~~~');
        if (id === 'truncated') {
          expect(() => compileMessage(reply)).toThrow(/unclosed/i);
        } else {
          expect(compileMessage(reply)).toHaveLength(id === 'split' ? 2 : 1);
        }
      }
      expect(body).toMatch(/^(?:`{3}|~{3})\w+.*title="/m);
    }
    if (
      guide?.group === 'a2ui' &&
      guide.section &&
      guide.slug !== 'quickstart'
    ) {
      const { steps } = examples[guide.slug];
      expect(views.map(([, id]) => id)).toEqual(Object.keys(steps));
      for (const [, id, body] of views) {
        const json = body.match(/```json .*\n([\s\S]*?)\n```/)?.[1];
        expect(JSON.parse(json ?? 'null')).toEqual(steps[id]);
      }
    }
    const page = await getWebsiteWorkspacePage({
      docsPath: doc.href,
      title: doc.title,
    });
    if (doc.lessonId) {
      expect(page.resolution.kind).toBe('mapped');
      expect(page.presentation.runnable).toBe(true);
      expect(
        Object.keys(page.contentBundle.codeSources ?? {}).length
      ).toBeGreaterThan(0);
    } else {
      expect(page.runFallbackSlot).toMatchObject({
        type: DocsExamples,
        props: { framework: doc.scope, examples: expect.anything() },
      });
    }
  }
);
