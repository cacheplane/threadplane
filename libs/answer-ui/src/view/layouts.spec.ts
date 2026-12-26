// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api.js';
import { createAnswerUiView } from './dom.js';

// A page works out its layout when it is read after a write. An answer may hold
// hundreds of things that are measured, so they are measured together: many of
// them cost no more layouts than a few.
let layouts = 0;
let room = 300;
let resized: (() => void)[] = [];
beforeEach(() => {
  document.body.replaceChildren();
  resized = [];
  room = 300;
  const writes = new MutationObserver(() => undefined);
  writes.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const read = () => {
    if (writes.takeRecords().length) layouts++;
  };
  const words = (el: HTMLElement) => (el.textContent ?? '').length * 0.6 * (16 * (parseFloat(el.style.fontSize) || 2));
  const measured = (name: 'offsetWidth' | 'clientWidth' | 'scrollWidth' | 'offsetHeight', value: (el: HTMLElement) => number) =>
    vi.spyOn(name.startsWith('offset') ? HTMLElement.prototype : Element.prototype, name as 'clientWidth', 'get').mockImplementation(function (this: Element) {
      read();
      return value(this as HTMLElement);
    });
  measured('offsetWidth', words);
  measured('scrollWidth', words);
  measured('clientWidth', () => room);
  measured('offsetHeight', () => 20);
  const boxOf = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    read();
    return boxOf.call(this);
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    read();
    return { display: 'flex', columnGap: '12px', fontSize: words(el as HTMLElement) + 'px' } as CSSStyleDeclaration;
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(told: () => void) {
        resized.push(told);
      }
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const things: Record<string, (i: number) => Partial<ViewItem>> = {
  // Short, too long for its room, and long enough to be set smaller.
  metric: (i) => ({ tag: 'metric', label: 'Tank ' + i, text: ['40 l', '1,250,000 l', '$1,234,567,890 a year'][i % 3] }),
  bar: (i) => ({ tag: 'meter', kind: 'bar', label: 'Tank ' + i, min: 0, max: 100, value: i, marks: [[10, 'low'], [20, 'enough for a day']] }) as Partial<ViewItem>,
  dial: (i) => ({ tag: 'meter', kind: 'dial', label: 'Tank ' + i, min: 0, max: 100, value: i, marks: [[10, 'low'], [50, 'half'], [90, 'full']] }) as Partial<ViewItem>,
  parts: (i) => ({ tag: 'meter', kind: 'stack', label: 'Tank ' + i, min: 0, max: 100, parts: [['oil', 20], ['a longer name', 5]] }) as Partial<ViewItem>,
  timeline: (i) => ({ tag: 'timeline', label: 'Day ' + i, min: 0, max: 20, mark: 4, spans: [['sleep', 0, 8, 'info'], ['work', 9, 17, 'good', 'at a desk'], ['work', 18, 19, 'good']] }) as Partial<ViewItem>,
  formula: (i) => ({ tag: 'formula', label: 'Step ' + i, lines: ['a (b + c) = 12 + d', '= 14'] }) as Partial<ViewItem>,
  graph: (i) => ({ tag: 'graph', label: 'Plan ' + i, layout: 'flow', nodes: [['a', ''], ['a longer name', ''], ['c', '']], edges: [[0, 1, 'go'], [1, 2, '']] }) as Partial<ViewItem>,
  sequence: (i) => ({ tag: 'sequence', label: 'Call ' + i, actors: ['a', 'b'], messages: [[0, 1, 'go', ''], [1, 0, 'done', 'reply']], mark: 1 }) as Partial<ViewItem>,
  compass: (i) => ({ tag: 'compass', label: 'Wind ' + i, up: 0, needles: [[80, 'Course 080', 'signal', 'solid'], [120, 'Heading 120', 'info', 'solid']], gap: true, sectors: [[200, 290, 'Out of the wind', 'good']], winds: [[300, 'From 300']] }) as Partial<ViewItem>,
  vectors: (i) => ({ tag: 'vectors', label: 'Wind ' + i, arrows: [['Heading', 80, 90, 'signal', 'to'], ['Wind that is strong', 300, 20, 'info', 'from']], sum: 'Track' }) as Partial<ViewItem>,
  cells: (i) => ({ tag: 'cells', label: 'Row ' + i, rows: [['', [['1'], ['2'], ['3']]]], index: 0, pointers: [[0, 1, 'here']] }) as Partial<ViewItem>,
};
/** The layouts it takes to draw this many of a thing, and to lay them out again for a narrower page. */
function costs(thing: (i: number) => Partial<ViewItem>, count: number) {
  const host = document.body.appendChild(document.createElement('div'));
  const items = Array.from({ length: count }, (_, i) => ({ depth: 0, ...thing(i) }) as ViewItem);
  resized = [];
  room = 300;
  layouts = 0;
  createAnswerUiView(host).render({ revision: 1, nodes: [{ type: 'view', items }] } as unknown as Frame, () => undefined);
  const drawn = layouts;
  room = 260;
  layouts = 0;
  for (const told of resized) told();
  const narrowed = layouts;
  host.remove();
  return [drawn, narrowed];
}

test.each(Object.entries(things))('sixty of a kind take no more layouts than six: %s', (_, thing) => {
  const few = costs(thing, 6);
  expect(few[0]).toBeGreaterThan(0);
  expect(costs(thing, 60)).toEqual(few);
});
