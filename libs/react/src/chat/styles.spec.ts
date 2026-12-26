/// <reference types="node" />
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transform } from 'lightningcss';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const css = readFileSync(file('./styles.css'), 'utf8');
// jsdom does not apply the rules of a cascade layer, so this has them without it.
const unlayered = css.replace(/^@layer tplane-chat \{/, '').replace(/\}\s*$/, '');

afterEach(() => document.body.replaceChildren());

function show(sheet: string, html: string): HTMLElement {
  const style = document.createElement('style');
  style.textContent = sheet;
  document.body.innerHTML = html;
  document.body.append(style);
  return document.body;
}

describe('Markdown block spacing', () => {
  // jsdom knows margins by side only, so the block margins are named that way.
  const sided = unlayered
    .replace(/margin-block-start:/g, 'margin-top:')
    .replace(/margin-block: (\S+) ([^\s;]+);/g, 'margin-top: $1; margin-bottom: $2;')
    .replace(/margin-block: ([^\s;]+);/g, 'margin-top: $1; margin-bottom: $1;');
  /** The space above and below each paragraph. */
  const gaps = (html: string) =>
    [
      ...show(sided, `<div class="tp-markdown">${html}</div>`).querySelectorAll('p'),
    ].map((p) => {
      const { marginTop, marginBottom } = getComputedStyle(p);
      return [parseFloat(marginTop), parseFloat(marginBottom)];
    });

  it('separates paragraphs and leaves no space after the last one', () => {
    expect(gaps('<p>a</p><p>b</p>')).toEqual([[0, 0], [0.75, 0]]);
    expect(gaps('<blockquote><p>a</p><p>b</p></blockquote>')).toEqual([[0, 0], [0.75, 0]]);
  });

  it('keeps the paragraphs of one list item closer together', () => {
    expect(gaps('<ul><li><p>a</p><p>b</p></li></ul>')).toEqual([[0, 0], [0.25, 0]]);
  });
});

/*
 * Vite 8 lowers light-dark() by default. Lightning CSS then writes each one as
 * two halves and lets a color-scheme it can read pick between them, by making
 * a variable of its own empty. The color-scheme of a chat comes from var(), so
 * it can read none, and the variables belong to the page, whose colors would
 * change with ours. It leaves alone what is inside a test for light-dark().
 * These are Vite's targets: major << 16 | minor << 8.
 */
describe('after a build tool replaced light-dark()', () => {
  const start = '@supports (color: light-dark(#000, #fff)) {';
  const read = (sheet: string) => {
    const at = sheet.indexOf(start);
    const end = sheet.indexOf('\n}\n', at) + 3;
    const names = [
      ...sheet.slice(at, end).matchAll(/(--tp-auto-[\w-]+): light-dark\((#\w+), #\w+\);/g),
    ].map(([, name, light]) => [name, light]);
    return { names: new Map(names as [string, string][]), rest: sheet.slice(0, at) + sheet.slice(end) };
  };
  const chat = read(css);
  const debug = read(readFileSync(file('../debug/styles.css'), 'utf8'));

  it.each([
    ['chat', chat],
    ['debug', debug],
  ])('the %s styles name every color where it is left alone', (_, { names, rest }) => {
    const used = [...rest.matchAll(/var\((--tp-auto-[\w-]+), (#\w+)\)/g)];
    expect(used.length).toBeGreaterThan(0);
    // Older browsers get the light color, so it has to be the same one.
    for (const [, name, light] of used) expect([name, light]).toEqual([name, names.get(name)]);
    expect(new Set(used.map(([, name]) => name))).toEqual(new Set(names.keys()));
    expect(rest).not.toMatch(/light-dark\(#/);
    expect(rest.match(/--tp-auto-/g)).toHaveLength(used.length);
  });

  it('agrees on the colors both styles name', () => {
    for (const [name, light] of debug.names) expect(chat.names.get(name)).toBe(light);
  });

  const lower = (sheet: string) =>
    transform({
      filename: 'styles.css',
      code: Buffer.from(sheet),
      targets: { chrome: 111 << 16, firefox: 114 << 16, safari: (16 << 16) | (4 << 8) },
    }).code.toString();

  it('keeps the named colors, and makes no choice for the page', () => {
    const lowered = lower(css);
    expect(lowered.match(/--tp-auto-[\w-]+: light-dark\(/g)).toHaveLength(chat.names.size);
    expect(lowered).not.toContain('--lightningcss');
  });

  it('keeps the colors of a view that is not ready', () => {
    const render = readFileSync(
      file('../../../design-tokens/src/lib/render.css'),
      'utf8'
    );
    expect(lower(render)).not.toContain('--lightningcss');
  });
});

it('does not choose a scheme for the page it is on', () => {
  // A real color-scheme on the root would change the canvas of the page.
  expect(css).not.toMatch(/:root[^{]*\{[^}]*[^-]color-scheme\s*:/);
});

it('sets the error line of a chat in line with its messages, and leaves others alone', () => {
  const page = show(
    unlayered,
    '<div class="tp-chat"><div class="tp-chat-error tp-chat__error"></div></div>' +
      '<div class="tp-chat-error tp-thread-sidebar__error"></div>',
  );
  const [main, sidebar] = [...page.querySelectorAll('.tp-chat-error')].map((line) =>
    getComputedStyle(line),
  );
  expect(main.getPropertyValue('max-inline-size')).toBe(
    'calc(var(--tp-chat-reading-width) - 3rem)'
  );
  expect(main.getPropertyValue('margin-inline')).toBe('auto');
  expect(sidebar.getPropertyValue('max-inline-size')).toBe('100%');
});
