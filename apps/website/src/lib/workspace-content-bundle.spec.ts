// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  browserContentBundle,
  expandContentBundle,
} from './workspace-content-bundle';
import { getWebsiteWorkspacePage } from './workspace-page';

describe('the content bundle a docs page sends', () => {
  it('rebuilds every code file exactly and leaves server-only content behind', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/react/chat/a2ui/overview',
      title: 'Overview',
    });
    const full = page.contentBundle;
    const paths = Object.keys(full.codeFiles);
    expect(paths.length).toBeGreaterThan(3);
    expect(Object.keys(full.codeSources)).toEqual(paths);

    const sent = browserContentBundle(full);
    // Every highlighted file of this example is packed, none passed through.
    for (const path of paths)
      expect(typeof sent.codeFiles[path]).toBe('object');
    expect(sent.codeSources).toEqual({});
    expect(sent.docSections).toEqual([]);
    expect(sent.promptFiles).toBe(full.promptFiles);
    expect(sent.runtimeUrl).toBe(full.runtimeUrl);
    // What crosses to the browser is a small fraction of what used to.
    expect(JSON.stringify(sent).length).toBeLessThan(
      JSON.stringify(full).length / 5
    );

    const expanded = expandContentBundle(
      // As the browser receives it.
      JSON.parse(JSON.stringify(sent))
    );
    expect(Object.keys(expanded.codeFiles)).toEqual(paths);
    for (const path of paths)
      expect(expanded.codeFiles[path]).toBe(full.codeFiles[path]);
    expect({ ...expanded.codeFiles }).toEqual(full.codeFiles);
  });

  it('passes through what is not highlighter markup', () => {
    const bundle = {
      codeFiles: { 'a.ts': 'File not found: a.ts' },
      codeSources: {},
      promptFiles: { 'p.md': 'prompt' },
      runtimeUrl: null,
      docSections: [],
    };
    const sent = browserContentBundle(bundle);
    expect(sent.codeFiles).toEqual(bundle.codeFiles);
    // Nothing packed, so the shell gets the very object the page sent.
    expect(expandContentBundle(sent)).toBe(sent);
  });

  it('rebuilds a file only when it is read', async () => {
    const page = await getWebsiteWorkspacePage({
      docsPath: '/docs/angular/langgraph/guides/streaming',
      title: 'Streaming',
    });
    const sent = browserContentBundle(page.contentBundle);
    const [first, second] = Object.keys(sent.codeFiles);
    let reads = 0;
    const counted = {
      ...sent,
      codeFiles: Object.fromEntries(
        Object.entries(sent.codeFiles).map(([path, file]) => [
          path,
          typeof file === 'string'
            ? file
            : new Proxy(file, {
                get(target, key, receiver) {
                  if (key === 'runs') reads += 1;
                  return Reflect.get(target, key, receiver);
                },
              }),
        ])
      ),
    };
    const expanded = expandContentBundle(counted);
    expect(Object.keys(expanded.codeFiles)).toContain(second);
    expect(reads).toBe(0);
    expect(expanded.codeFiles[first]).toBe(page.contentBundle.codeFiles[first]);
    expect(expanded.codeFiles[first]).toBe(page.contentBundle.codeFiles[first]);
    expect(reads).toBe(1);
  });
});
