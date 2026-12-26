// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { drawMap } from './map';
import { mapStyles } from './map-styles';

/** Every rule of the sheet: its selectors, its declarations and its `@media`. */
function rules() {
  const out: { selectors: string[]; body: string; media: string }[] = [];
  const plain = mapStyles.replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (text: string, media: string) => {
    for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      out.push({ selectors: selector.split(/,(?![^()]*\))/).map((part) => part.trim()), body, media });
  };
  const blocks = /@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
  for (const [, media, inner] of plain.matchAll(blocks)) read(inner, media.trim());
  read(plain.replace(blocks, ''), '');
  return out;
}

test('every rule is for a map inside the view, and for nothing else there', () => {
  const all = rules();
  expect(all.length).toBeGreaterThan(50);
  for (const { selectors } of all)
    for (const selector of selectors) {
      expect(selector).toMatch(/^\.tp-answer-ui-view \.map\b/);
      // The names of the other parts of the view are not used.
      for (const [, name] of selector.matchAll(/\.([\w-]+)/g))
        expect(name === 'tp-answer-ui-view' || name === 'map' || name.startsWith('map-'), selector).toBe(true);
    }
  expect(mapStyles.split('{').length).toBe(mapStyles.split('}').length);
  expect(mapStyles).not.toMatch(/!important|url\(|@import|expression\(/);
});

test('the colors are those of the theme, and the four that carry a meaning fall back to a color', () => {
  for (const [name, color] of [
    ['good', '#2a9d5c'],
    ['warn', '#c77700'],
    ['bad', '#e5484d'],
    ['info', '#3b82f6'],
  ])
    expect(mapStyles).toContain(
      `.tp-answer-ui-view .map [data-paint='${name}'] { --paint: var(--tp-answer-ui-${name}-used, ${color}); }`
    );
  for (const name of ['ink', 'muted', 'signal', 'tint', 'paper'])
    expect(mapStyles).toContain(`.tp-answer-ui-view .map [data-paint='${name}'] { --paint: var(--tp-answer-ui-`);
  // No other color is written out, but one shadow.
  const literal = mapStyles.match(/#[0-9a-f]{3,8}\b|rgb\([^)]*\)/g) ?? [];
  expect([...new Set(literal)].sort()).toEqual(['#2a9d5c', '#3b82f6', '#c77700', '#e5484d', 'rgb(0 0 0 / 0.4)']);
});

test('a page of forced colors gets its own, and nothing moves for a reader who asked for that', () => {
  const all = rules();
  const forced = all.filter(({ media }) => media === '(forced-colors: active)');
  expect(forced.map(({ body }) => body).join(' ')).toMatch(/Canvas[\s\S]*CanvasText[\s\S]*GrayText[\s\S]*Highlight/);
  for (const { body } of forced) expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|--tp-answer-ui/);
  const moving = all.filter(({ body }) => /transition|animation/.test(body));
  expect(moving.length).toBeGreaterThan(0);
  for (const { media } of moving) expect(media).toBe('(prefers-reduced-motion: no-preference)');
});

test('words in the picture are 11 px or more, lines are 2 px, and each style of line is told apart without its color', () => {
  const sizes = [...mapStyles.matchAll(/\.map-svg text[^{]*\{([^}]*)\}/g)].flatMap(([, body]) =>
    [...body.matchAll(/(?:font-size: |font: \d+ )(\d+)px/g)].map(([, size]) => Number(size))
  );
  expect(sizes).toEqual([11, 12]);
  expect(mapStyles).toMatch(/\.map-track \{[^}]*stroke-width: 2;/);
  expect(mapStyles).toMatch(/\[data-style='dash'\] \.map-track \{ stroke-dasharray: 7 4; \}/);
  expect(mapStyles).toMatch(/\[data-style='ghost'\] \.map-track \{ stroke-dasharray: 2 3; \}/);
  expect(mapStyles).toMatch(/\.map-rings circle \{[^}]*stroke-dasharray: 5 4;/);
  // What a reader moves is found by more than its color: it has a ring when the keys are on it.
  expect(mapStyles).toMatch(/\.map-mover:focus-visible \.map-ring \{ opacity: 1; \}/);
  expect(mapStyles).toMatch(/\.map-mover\[data-move\] \{[^}]*touch-action: none;/);
  // The picture never makes its column scroll sideways.
  expect(mapStyles).toMatch(/\.map-svg \{[^}]*width: 100%;[^}]*height: auto;/);
  expect(mapStyles).toMatch(/\.map \{[^}]*min-width: 0;/);
});

test('every class the sheet names is one that a map has', () => {
  const el = document.body.appendChild(document.createElement('figure'));
  drawMap(el, {
    label: 'All of it',
    unit: 'NM',
    places: [['ABC', 0, 0, 'vor'], ['You', -7.5, -2.7, 'aircraft', 70], ['KXYZ', 5, 5, 'airport']],
    tracks: [['Inbound', [[-4, 0], [0, 0]], 'solid']],
    rings: [[0, 0, 5, '5 NM']],
    arcs: [[0, 0, 12, 180, 270, 'Arc']],
    rays: [[0, 0, 183, 14, 'Lead']],
    sectors: [[0, 0, 4, 200, 270, 'Teardrop', 'info']],
    runways: [[5, 5, 270, 0.9, '27']],
    wind: [310, 15, 'kt'],
    move: 1,
    step: 0.2,
  });
  const named = new Set([...mapStyles.matchAll(/\.(map[\w-]*)/g)].map(([, name]) => name));
  expect(named.size).toBeGreaterThan(25);
  const missing = [...named].filter((name) => !el.matches('.' + name) && !el.querySelector('.' + name));
  expect(missing).toEqual([]);
  el.remove();
});
