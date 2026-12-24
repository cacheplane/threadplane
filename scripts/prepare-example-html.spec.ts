import { describe, expect, it } from 'vitest';
import { assertOwnScripts, prepareExampleHtml } from './prepare-example-html';

describe('assembled example HTML under script-src self', () => {
  it('activates Angular deferred CSS without executing an inline handler', () => {
    const html = `<base href="/"><link rel="stylesheet" href="styles.css" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="styles.css"></noscript>`;
    const prepared = prepareExampleHtml(html, 'ag-ui', 'interrupts');
    expect(prepared).toContain('<base href="/ag-ui/interrupts/">');
    expect(prepared).toContain(
      '<link rel="stylesheet" href="styles.css" media="all">'
    );
    expect(prepared).not.toContain('onload=');
    expect(prepared).toContain(
      '<noscript><link rel="stylesheet" href="styles.css"></noscript>'
    );
    expect(prepareExampleHtml(prepared, 'ag-ui', 'interrupts')).toBe(prepared);
  });

  it('preserves genuine print styles and script assets', () => {
    const html =
      '<link rel="stylesheet" href="print.css" media="print"><script src="main.js" type="module"></script>';
    expect(prepareExampleHtml(html, 'chat', 'threads')).toBe(html);
  });

  it.each([
    ['a missing file', 'render/demo', '<base href="./"><script src="main.js"></script>', '/render/main.js'],
    ['the Angular build', 'render/demo/react', '<script src="./main.js"></script>', '/render/demo/main.js'],
  ])('rejects a page that would load %s from the parent folder', (_, path, html, loaded) => {
    expect(() => assertOwnScripts(html, path)).toThrow(`${path} would load ${loaded}`);
  });

  it('accepts based, absolute and external scripts', () => {
    for (const html of [
      '<base href="/render/demo/"><script src="main.js" type="module"></script>',
      '<script type="module" crossorigin src="/render/demo/assets/index.js"></script>',
      '<script src="https://cdn.test/a.js"></script><script>inline()</script>',
    ])
      expect(() => assertOwnScripts(html, 'render/demo')).not.toThrow();
  });
});
