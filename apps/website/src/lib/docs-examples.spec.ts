import { describe, expect, it } from 'vitest';
import { getDocsExamples } from './docs-examples';
import {
  packDocsExamples,
  unpackDocsExamples,
  type DocsExample,
} from './docs-examples-wire';
import { getWebsiteDocumentResolution } from './workspace-page';
import { getWorkspacePresentation } from '@threadplane/cockpit-shell';

describe('docs example directory', () => {
  it.each(['angular', 'react'])(
    'finds the %s Answer UI recording under its own library',
    (framework) => {
      const href = `/docs/${framework}/render/guides/answer-ui?mode=run`;
      expect(getDocsExamples().find((row) => row.href === href)).toMatchObject({
        framework,
        library: 'answer-ui',
        libraryLabel: 'Intelligent Answer UI',
      });
    }
  );

  it('lists unique runnable destinations in both frameworks, never docs-only pages', () => {
    const examples = getDocsExamples();
    expect(examples.some((item) => item.framework === 'angular')).toBe(true);
    expect(examples.some((item) => item.framework === 'react')).toBe(true);
    expect(new Set(examples.map((item) => item.href)).size).toBe(
      examples.length
    );
    for (const example of examples) {
      const url = new URL(example.href, 'https://threadplane.ai');
      expect(url.searchParams.get('mode')).toBe('run');
      const resolution = getWebsiteDocumentResolution({
        docsPath: url.pathname,
        title: example.title,
      });
      const presentation = getWorkspacePresentation(
        resolution,
        example.framework
      );
      expect(presentation.kind).toBe('capability');
      expect(presentation.runnable).toBe(true);
    }
  });

  it('packs to catalog positions and rebuilds the same list', () => {
    const examples = getDocsExamples();
    const packed = packDocsExamples(examples);
    expect(unpackDocsExamples(packed)).toEqual(examples);
    expect(JSON.stringify(packed).length).toBeLessThan(
      JSON.stringify(examples).length / 5
    );
  });

  it('sends an example whole when the catalog cannot rebuild it', () => {
    const [first] = getDocsExamples();
    const odd: DocsExample[] = [
      { ...first, description: 'Not the catalog description.' },
      { ...first, href: '/docs/nowhere?mode=run' },
      { ...first, libraryLabel: 'Another label' },
    ];
    const packed = packDocsExamples([first, ...odd]);
    expect(Array.isArray(packed[0])).toBe(true);
    expect(packed.slice(1)).toEqual(odd);
    expect(unpackDocsExamples(packed)).toEqual([first, ...odd]);
  });
});
