// The accent of a block, in real computed colors. Run by `eval/browsers.mts` in
// each browser, or alone: `tsx e2e/accent.ts [folder for pictures]`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium, firefox, webkit, type Browser, type Page } from 'playwright';
import type { Dress } from './accent-page';

const root = resolve(import.meta.dirname, '..');
const bundled = async (file: string, format: 'iife' | 'cjs') =>
  (
    await build({
      absWorkingDir: root,
      entryPoints: [file],
      bundle: true,
      format,
      write: false,
      logLevel: 'error',
    })
  ).outputFiles[0].text;
const script = await bundled('e2e/accent-page.ts', 'iife');
// What the two chats really set.
const react = await readFile(resolve(root, '../react/src/chat/styles.css'), 'utf8');
const tokens = { exports: {} as { ROOT_TOKEN_STYLES: string } };
new Function('module', 'exports', await bundled('../angular/chat/shared/src/chat-tokens.ts', 'cjs'))(
  tokens,
  tokens.exports
);
const angular = tokens.exports.ROOT_TOKEN_STYLES;
const brand = await readFile(resolve(root, '../angular/chat/src/themes/threadplane.css'), 'utf8');

type Color = readonly number[];
const linear = (color: Color) =>
  color.slice(0, 3).map((part) => {
    const c = part / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
const contrast = (a: Color, b: Color) => {
  const [low, high] = [a, b]
    .map((color) => linear(color))
    .map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b)
    .sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
// How people who do not see red, or green, see a color in linear light:
// Machado, Oliveira and Fernandes, 2009.
const sights = {
  all: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  'no red': [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  'no green': [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};
/** Lightness, and how green to red and blue to yellow a color looks, in OKLab. */
const lab = (color: Color, sight: keyof typeof sights = 'all') => {
  const from = linear(color);
  const [r, g, b] = sights[sight].map((row) =>
    Math.min(1, Math.max(0, row.reduce((sum, part, i) => sum + part * from[i], 0)))
  );
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const distance = (a: Color, b: Color, sight: keyof typeof sights) =>
  100 * Math.hypot(...lab(a, sight).map((part, i) => part - lab(b, sight)[i]));
const hex = (text: string) => [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16));
/** What a color that lets the page through looks like on it. */
const laidOn = (page: Color, color: Color) =>
  page.map((part, i) => part + ((color[i] - part) * color[3]) / 255);
/** The same but for rounding. */
const same = (a: Color, b: Color) => a.slice(0, 3).every((part, i) => Math.abs(part - b[i]) <= 1);

const amber = '#cb7800';
const markTarget = contrast(hex(amber), hex('#ffffff'));
// Those that count as no color: a drawing takes the amber.
const plain = ['#000000', '#ffffff', '#15253e', '#1c1c1c', 'CanvasText'];
const colored = [
  ...['#1d4ed8', '#ffaf00', '#dc2626', '#16a34a', '#7c3aed', '#fde047', '#0abde3', '#0000ff', '#1e3a8a'],
  ...['#db2777', '#e11d48', '#65a30d', '#84cc16'],
];

async function check(page: Page, engine: string) {
  type Look = Awaited<ReturnType<Dress>>;
  const dress = (theme: string, attributes: Record<string, string> = {}): Promise<Look> =>
    page.evaluate(
      ([theme, attributes]) =>
        (window as unknown as { dress: Dress }).dress(theme, attributes),
      [theme, attributes] as const
    );
  /** What is true with every theme that leaves the accent to the block. */
  const holds = (seen: Look, where: string) => {
    for (const other of [seen.bar, seen.shape, seen.card, seen.series[0]])
      assert.deepEqual(other, seen.slider, where + ' has one color for drawings');
    const least = (a: Color, b: Color, floor: number, what: string) => {
      const found = contrast(a, b);
      assert.ok(found >= floor, `${where}: ${what} ${found.toFixed(2)}, ${a} on ${b}`);
    };
    for (const [i, line] of seen.series.entries()) least(line, seen.paper, 3, 'line ' + i);
    least(seen.buttonWords, seen.button, 4.5, 'button');
    least(seen.cardWords, seen.card, 4.5, 'card');
    least(seen.words, seen.paper, 4.5, 'words');
    assert.ok(distance(seen.bar, seen.negative, 'all') > 12, where + ' negative bars');
    // The other lines differ from the accent as much as from each other. For
    // some readers colors this close in light cannot do more: lines have dashes.
    for (const line of seen.series.slice(1)) {
      assert.ok(distance(seen.series[0], line, 'all') >= 12, `${where} ${seen.series[0]} beside ${line}`);
      for (const sight of ['no red', 'no green'] as const) {
        const found = distance(seen.series[0], line, sight);
        assert.ok(found >= 4.5, `${where}, ${sight}: ${seen.series[0]} beside ${line} ${found.toFixed(1)}`);
      }
    }
  };
  /** The accent, as it is or moved only as far as a drawing needs. */
  const follows = (seen: Look, accent: Color, where: string) => {
    if (contrast(accent, seen.paper) >= markTarget + 0.01)
      return assert.ok(same(seen.bar, accent), `${where}: ${seen.bar} is not ${accent}`);
    const found = contrast(seen.bar, seen.paper);
    assert.ok(found < markTarget + 0.08, `${where}: ${found} is further than needed`);
    // Once a channel reaches full brightness, the renderer adds white. This
    // shifts the OKLab hue of saturated blues. Check the linear RGB ratios
    // after subtracting the white shared by all three channels.
    if (Math.max(...seen.bar.slice(0, 3)) === 255) {
      const hue = (color: Color) => {
        const rgb = linear(color);
        const low = Math.min(...rgb);
        return rgb.map((part) => (part - low) / (Math.max(...rgb) - low));
      };
      const expected = hue(accent);
      return assert.ok(hue(seen.bar).every((value, i) => Math.abs(value - expected[i]) < 0.03), where + ' hue');
    }
    const [a, b] = [seen.bar, accent].map((color) => lab(color));
    const turn = Math.abs(Math.atan2(a[2], a[1]) - Math.atan2(b[2], b[1]));
    assert.ok(Math.min(turn, 2 * Math.PI - turn) < 0.2, `${where}: ${seen.bar} is another hue`);
  };

  for (const scheme of ['light', 'dark']) {
    const page0 = `:root { color-scheme: ${scheme} }`;
    const bare = await dress(page0);
    holds(bare, 'no theme ' + scheme);
    assert.ok(same(bare.button, hex(scheme === 'light' ? '#15253e' : '#ffaf00')), 'Threadplane primary: ' + bare.button);
    for (const [i, color] of [scheme === 'light' ? amber : '#ffaf00', '#2f6fdb', '#1a9a86', '#9457cf'].entries())
      assert.ok(same(bare.series[i], hex(color)), 'line ' + i + ': ' + bare.series[i]);
    for (const accent of [...plain, ...colored]) {
      const where = `${engine} ${accent} ${scheme}`;
      const seen = await dress(`${page0} main { --tp-chat-accent: ${accent} }`);
      holds(seen, where);
      if (accent !== 'CanvasText') assert.ok(same(seen.button, hex(accent)), where + ' button');
      if (plain.includes(accent)) assert.ok(same(seen.bar, hex(amber)), where + ' ' + seen.bar);
      else follows(seen, hex(accent), where);
    }

    // Both chat adapters should give the same colors with and without a custom accent.
    const chat = { class: 'tp-chat', 'data-theme': scheme };
    const pageOf = { react: react + page0, angular };
    const own = scheme === 'light' ? hex(amber) : hex('#ffaf00');
    for (const [name, theme] of Object.entries(pageOf)) {
      const where = `${engine} ${name} ${scheme}`;
      const seen = await dress(theme, chat);
      holds(seen, where);
      assert.ok(same(seen.bar, own), where + ' ' + seen.bar);
      const blue = await dress(theme + 'main.tp-chat { --tplane-chat-primary: #1d4ed8 }', chat);
      holds(blue, where + ' blue');
      assert.ok(same(blue.button, hex('#1d4ed8')), where + ' button ' + blue.button);
      follows(blue, hex('#1d4ed8'), where + ' blue');

      const preset = await dress(theme + brand, chat);
      holds(preset, where + ' Threadplane');
      assert.ok(same(preset.button, bare.button), where + ' primary ' + preset.button);
      assert.ok(same(preset.bar, bare.bar), where + ' mark ' + preset.bar);
      const metrics = await page.evaluate(() => {
        const root = document.querySelector('.tp-answer-ui-view');
        const action = root?.querySelector('button');
        if (!root || !action) throw Error('Expected a rendered action');
        const view = getComputedStyle(root);
        const button = getComputedStyle(action);
        return [view.fontFamily, view.fontSize, button.fontFamily, view.getPropertyValue('--tp-answer-ui-line-used').trim()];
      });
      assert.match(metrics[0], /Hanken Grotesk/, where);
      assert.equal(metrics[1], '15px', where);
      assert.equal(metrics[2], metrics[0], where);
      assert.equal(metrics[3], scheme === 'light' ? '#e7e9ed' : '#ffffff1f', where);
    }

    // The words of an Angular chat belong to its accent, under either name.
    for (const name of ['--tplane-chat', '--a2ui'])
      for (const [accent, words] of [
        ['#1e3a8a', '#fde047'],
        ['#fde047', '#1e3a8a'],
      ]) {
        const where = `${engine} angular ${scheme} ${name} ${accent}`;
        const seen = await dress(
          `${angular} main.tp-chat { ${name}-primary: ${accent}; ${name}-on-primary: ${words} }`,
          chat
        );
        assert.ok(same(seen.button, hex(accent)), `${where} button ${seen.button}`);
        assert.ok(same(seen.buttonWords, hex(words)), `${where} words ${seen.buttonWords}`);
      }

    // A chat may let the page show through. The other lines have fixed colors,
    // made for white and for a dark page.
    const [behind, nearly] = scheme === 'light' ? ['#ffffff', '#f5f5f5'] : ['#111111', '#1c1c1c'];
    for (const [name, theme] of Object.entries(pageOf))
      for (const surface of ['transparent', 'rgb(255 255 255 / .06)'])
        for (const accent of ['#fde047', '#1e40af', '#7c3aed', '#111111']) {
          const seen = await dress(
            `${theme} main.tp-chat { --tplane-chat-surface: ${surface}; --tplane-chat-primary: ${accent} }`,
            chat
          );
          const where = `${engine} ${name} ${scheme} ${accent} ${surface}`;
          holds({ ...seen, paper: laidOn(hex(behind), seen.paper) }, where);
          const found = contrast(seen.bar, laidOn(hex(nearly), seen.paper));
          assert.ok(found >= 3, `${where}: ${found.toFixed(2)} on ${nearly}`);
        }

    // A color of the host is used as it is, also one that is hard to see.
    for (const signal of ['#777777', '#fff4cc', '#000000']) {
      const seen = await dress(
        `${page0} main { --tp-chat-accent: #1d4ed8; --tp-answer-ui-signal: ${signal}; --tp-answer-ui-on-signal: #0a141e }`
      );
      for (const part of [seen.button, seen.bar, seen.shape, seen.card])
        assert.deepEqual(part.slice(0, 3), hex(signal), where(signal));
      for (const part of [seen.buttonWords, seen.cardWords])
        assert.deepEqual(part.slice(0, 3), hex('#0a141e'), where(signal));
    }
  }
  function where(signal: string) {
    return `${engine} --tp-answer-ui-signal ${signal}`;
  }
  if (engine !== 'chromium') return;
  // Colors a reader picked for all pages win over the theme.
  await page.emulateMedia({ forcedColors: 'active' });
  const seen = await dress('main { --tp-chat-accent: #1d4ed8 }');
  const picked = await page.evaluate(() => {
    const { shown } = window as unknown as { shown: (value: string) => Color };
    return ['Highlight', 'HighlightText'].map(shown);
  });
  assert.deepEqual([seen.bar, seen.button, seen.buttonWords], [picked[0], ...picked]);
  await page.emulateMedia({ forcedColors: 'none' });
}

/** Whether buttons and drawings share the accent of the chat, readably, in this browser. */
export async function checkAccent(browser: Browser, pictures?: string) {
  const engine = browser.browserType().name();
  const page = await browser.newPage({ viewport: { width: 460, height: 900 } });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setContent('<!doctype html><html><head></head><body></body></html>');
    await page.addScriptTag({ content: script });
    await check(page, engine);
    if (pictures) await draw(page, resolve(pictures, engine));
    console.log('ok  ', engine, 'one accent for a block');
    return true;
  } catch (error) {
    console.log('FAIL', engine, 'one accent for a block', String(error).split('\n')[0]);
    return false;
  } finally {
    await page.close();
  }
}

async function draw(page: Page, folder: string) {
  for (const scheme of ['light', 'dark']) {
    const page0 = `:root { color-scheme: ${scheme}; font-family: system-ui } main { padding: 16px }`;
    const blue = '--tplane-chat-primary: #1d4ed8; --tplane-chat-on-primary: #fff';
    for (const [name, theme] of Object.entries({
      unthemed: page0,
      react: react + page0,
      'react-blue': react + page0 + `main { ${blue} }`,
      angular: angular + page0,
      'angular-blue': angular + page0 + `main { ${blue} }`,
    })) {
      await page.evaluate(
        async ([theme, attributes]) => {
          await (window as unknown as { dress: Dress }).dress(theme, attributes);
        },
        [
          theme + 'html, body { margin: 0; background: Canvas }',
          { 'data-theme': scheme, ...(name !== 'unthemed' && { class: 'tp-chat' }) },
        ] as const
      );
      await page.screenshot({ path: resolve(folder, `${name}-${scheme}.png`), fullPage: true });
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let ok = true;
  for (const type of [chromium, firefox, webkit]) {
    const browser = await type.launch();
    ok = (await checkAccent(browser, process.argv[2])) && ok;
    await browser.close();
  }
  process.exit(ok ? 0 : 1);
}
