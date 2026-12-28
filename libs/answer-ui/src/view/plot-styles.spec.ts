// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { drawPlot } from './plot';
import { plotStyles } from './plot-styles';

/** Every rule of the sheet: its selectors, its declarations and its `@media`. */
function rules() {
  const out: { selectors: string[]; body: string; media: string }[] = [];
  const plain = plotStyles.replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (text: string, media: string) => {
    for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      out.push({ selectors: selector.split(/,(?![^()]*\))/).map((part) => part.trim()), body, media });
  };
  const blocks = /@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
  for (const [, media, inner] of plain.matchAll(blocks)) read(inner, media.trim());
  read(plain.replace(blocks, ''), '');
  return out;
}

test('every rule is for a plot inside the view, and for nothing else there', () => {
  const all = rules();
  expect(all.length).toBeGreaterThan(50);
  for (const { selectors } of all)
    for (const selector of selectors) {
      expect(selector).toMatch(/^\.tp-answer-ui-view /);
      // The names of the other parts of the view, such as .plot and .handle, are not used.
      for (const [, name] of selector.matchAll(/\.([\w-]+)/g))
        expect(name === 'tp-answer-ui-view' || name === 'xy' || name.startsWith('xy-'), selector).toBe(true);
      expect(selector, selector).toMatch(/\.xy\b/);
    }
  expect(plotStyles.split('{').length).toBe(plotStyles.split('}').length);
  expect(plotStyles).not.toMatch(/!important|url\(|@import|expression\(/);
});

test('the colors are those of the theme, and the four that carry a meaning fall back to a color', () => {
  for (const [name, color] of [
    ['good', '#15803d'],
    ['warn', '#b45309'],
    ['bad', '#b42318'],
    ['info', '#1d4ed8'],
  ])
    expect(plotStyles).toContain(
      `.tp-answer-ui-view .xy [data-paint='${name}'] { --paint: var(--tp-answer-ui-${name}-used, ${color}); }`
    );
  for (const name of ['ink', 'muted', 'signal', 'tint', 'paper', 'own'])
    expect(plotStyles).toContain(`.tp-answer-ui-view .xy [data-paint='${name}'] { --paint: `);
  // No other color is written out, but the fifth and sixth line and a shadow.
  const literal = plotStyles.match(/#[0-9a-f]{3,8}\b|rgb\([^)]*\)/g) ?? [];
  expect([...new Set(literal)].sort()).toEqual([
    '#15803d', '#1d4ed8', '#6f7f1f', '#b42318', '#b45309', '#d1477a', 'rgb(0 0 0 / 0.35)', 'rgb(0 0 0 / 0.45)',
  ]);
});

test('a page of forced colors gets its own, and nothing moves for a reader who asked for that', () => {
  const all = rules();
  const forced = all.filter(({ media }) => media === '(forced-colors: active)');
  expect(forced.map(({ body }) => body).join(' ')).toMatch(/CanvasText[\s\S]*GrayText[\s\S]*Highlight/);
  for (const { body } of forced) expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/);
  const moving = all.filter(({ body }) => /transition|animation/.test(body));
  expect(moving.length).toBeGreaterThan(0);
  for (const { media } of moving) expect(media).toBe('(prefers-reduced-motion: no-preference)');
});

test('words in the picture are 11 px or more, and lines are 2 px', () => {
  const sizes = [...plotStyles.matchAll(/\.xy-svg text[^{]*\{([^}]*)\}/g)].flatMap(([, body]) =>
    [...body.matchAll(/(?:font-size: |font: \d+ )(\d+)px/g)].map(([, size]) => Number(size))
  );
  expect(sizes).toEqual([12, 11]);
  expect(plotStyles).toMatch(/\.xy-lines polyline \{[^}]*stroke-width: 2;/);
  expect(plotStyles).toMatch(/\.xy-rules line \{[^}]*stroke-dasharray: 5 4;/);
  expect(plotStyles).toMatch(/\.xy-areas polygon\[data-paint\] \{[^}]*fill-opacity: 0\.16;[^}]*stroke: var\(--paint\)/);
});

test('in the row of values a long amount goes below its name, and never presses it into one letter a line', () => {
  const body = (selector: string) => rules().filter(({ selectors, media }) => !media && selectors.includes('.tp-answer-ui-view ' + selector)).map(({ body }) => body).join(' ');
  // Words on a line, and not two boxes side by side of which one may not wrap.
  expect(body('.xy-read > span')).not.toMatch(/flex/);
  expect(body('.xy-read b')).toMatch(/display: inline-block; max-width: 100%/);
  expect(body('.xy-read b')).not.toMatch(/nowrap/);
});

test('every class the sheet names is one that a plot has', () => {
  const el = document.body.appendChild(document.createElement('figure'));
  drawPlot(el, {
    label: 'All of it',
    xTitle: 'x',
    yTitle: 'y',
    lines: [['a', [[-5, 1], [5, 9]]], ['b', [[-5, 2], [5, -3]]]],
    areas: [['c', [[-4, -4], [4, -4], [4, 4], [-4, 4]]]],
    dots: [['d', 1, 1]],
    rules: [['e', 'y', 5]],
    handle: [2, 2],
    drag: true,
    grid: [-5, 5, 10, -5, 10, 15],
    mark: 0,
    scrub: true,
    slide: [-5, 5, 10],
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 10,
  });
  const named = new Set([...plotStyles.matchAll(/\.(xy[\w-]*)/g)].map(([, name]) => name));
  const missing = [...named].filter((name) => !el.matches('.' + name) && !el.querySelector('.' + name));
  expect(missing).toEqual([]);
  el.remove();
});

test('the name of a point has an edge in the color of the paper, wide enough to read over a line', () => {
  const all = rules();
  const name = all.find(({ selectors, media }) => !media && selectors.includes('.tp-answer-ui-view .xy-svg text.xy-name'));
  expect(name?.body).toContain('stroke: var(--tp-answer-ui-paper-used)');
  expect(name?.body).toContain('paint-order: stroke');
  const dot = all.find(({ selectors }) => selectors.includes(".tp-answer-ui-view .xy-svg text.xy-name[data-kind='dot']"));
  expect(dot?.body).toContain('stroke-width: 5px');
});
