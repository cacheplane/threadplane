import { readFileSync } from 'node:fs';
import { getCockpitFrontends } from '@threadplane/cockpit-registry';
import { describe, expect, it } from 'vitest';
import { prepareExampleHtml } from './prepare-example-html';

describe('assembled example HTML under script-src self', () => {
  it('activates Angular deferred CSS without executing an inline handler', () => {
    const html = `<base href="/"><link rel="stylesheet" href="styles.css" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="styles.css"></noscript>`;
    const prepared = prepareExampleHtml(html, 'ag-ui/interrupts');
    expect(prepared).toContain('<base href="/ag-ui/interrupts/">');
    expect(prepared).toContain(
      '<link rel="stylesheet" href="styles.css" media="all">'
    );
    expect(prepared).not.toContain('onload=');
    expect(prepared).toContain(
      '<noscript><link rel="stylesheet" href="styles.css"></noscript>'
    );
    expect(prepareExampleHtml(prepared, 'ag-ui/interrupts')).toBe(prepared);
  });

  it('preserves genuine print styles and script assets', () => {
    const html =
      '<link rel="stylesheet" href="print.css" media="print"><script src="main.js" type="module"></script>';
    expect(prepareExampleHtml(html, 'chat/threads')).toBe(html);
  });

  // Workspace iframes open a runtime path without a trailing slash, so a
  // relative base points at the parent folder: Angular found no main.js, and
  // React silently started the Angular build next to it.
  it.each(getCockpitFrontends().filter(({ topic }) => topic === 'intelligent-ui'))(
    'keeps the $frontend Intelligent UI assets in their own folder',
    ({ runtimePath }) => {
      const page = readFileSync('cockpit/render/intelligent-ui/index.html', 'utf8');
      const base = prepareExampleHtml(page, runtimePath).match(/<base href="([^"]*)"/)?.[1];
      const url = new URL(base ?? '', `https://examples.test/${runtimePath}`);
      expect(new URL('./main.js', url).pathname).toBe(`/${runtimePath}/main.js`);
      expect(new URL('./runtime/worker.js', url).pathname).toBe(`/${runtimePath}/runtime/worker.js`);
    }
  );

  it('leaves the base of every Angular example to the assembler', () => {
    const angular = getCockpitFrontends().filter(({ frontend }) => frontend === 'angular');
    const overrides = angular.filter(({ buildOutput }) => {
      const project = JSON.parse(
        readFileSync(`${buildOutput.replace(/^dist\//, '')}/project.json`, 'utf8')
      );
      return project.targets.build.options.baseHref !== undefined;
    });
    expect(angular.length).toBeGreaterThan(0);
    expect(overrides.map(({ project }) => project)).toEqual([]);
  });
});
