// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const article = readFileSync(resolve(__dirname, '../../content/blog/2026-11-05-debugging-angular-agent-ui-ag-ui-devtools.mdx'), 'utf8');

const listeners: [string, EventListener][] = [];

afterEach(() => {
  for (const [type, listener] of listeners.splice(0)) window.removeEventListener(type, listener);
  vi.restoreAllMocks();
});

describe('DevTools article executable examples', () => {
  it('logs only the render report elements that did not mount', () => {
    const samples = [...article.matchAll(/```js\n([\s\S]+?)\n```/g)].map((match) => match[1]);
    expect(samples).toHaveLength(1);
    const add = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
      listeners.push([type, listener as EventListener]);
      add(type, listener);
    });
    const table = vi.spyOn(console, 'table').mockImplementation(() => undefined);
    // Execute the exact authored example, not a second implementation of it.
    new Function(samples[0])();

    window.dispatchEvent(new CustomEvent('threadplane:devtools', { detail: { v: 1, kind: 'signals', wrote: ['status'] } }));
    expect(table).not.toHaveBeenCalled();

    const elements = [
      { key: 'root', type: 'dashboard_grid', state: 'mounted' },
      { key: 'trend_chart', type: 'line_chart', state: 'unresolved' },
      { key: 'delay_card', type: 'stat_card', state: 'fallback' },
    ];
    window.dispatchEvent(
      new CustomEvent('threadplane:devtools', {
        detail: { v: 1, kind: 'render', surface: 'spec:root', seq: 3, registry: [], elements },
      }),
    );
    expect(table).toHaveBeenCalledWith(elements.slice(1));
  });

  it('matches the render report the Angular package sends', () => {
    const report = readFileSync(resolve(__dirname, '../../../../libs/angular/chat/src/lib/devtools/devtools-render-report.ts'), 'utf8');
    expect(report).toContain("kind: 'render'");
    const states = readFileSync(resolve(__dirname, '../../../../libs/angular/render/registry/src/devtools/render-devtools.ts'), 'utf8');
    expect(states).toContain("export type RenderElementState = 'mounted' | 'fallback' | 'unresolved' | 'hidden';");
  });
});
