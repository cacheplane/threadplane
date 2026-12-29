import { build, transform } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { localStyles } from './tag-styles';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { smallStyles, styleText } from '../../package/minify-text.mjs';
import { answerUiStyles } from './styles';

/** What a style sheet says, however it is spaced and quoted. */
const said = (css: string) =>
  css
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/\\([\da-f]{1,6})\s?/gi, (_, code) => `<${parseInt(code, 16)}>`)
    .replace(/\P{ASCII}/gu, (sign) => `<${sign.codePointAt(0)}>`)
    // Quotes around one word in a selector are not needed.
    .replace(/=(['"])([\w-]+)\1(?=])/g, '=$2')
    .replaceAll("'", '"')
    .replace(/\s+/g, '')
    .replace(/(?<![\d.])0+(?=\.\d)/g, '')
    .replace(/;(?=})/g, '');

test('the package has the same rules in the same order, without comments and spare space', async () => {
  const small = await styleText();
  expect(said(small)).toBe(said(answerUiStyles));
  expect(small).not.toMatch(/\/\*|\n\s*\n|\P{ASCII}/u);
  // Measure the shipped ASCII sheet independently of comments in the source.
  const local = (await transform(localStyles, {
    loader: 'css', minifyWhitespace: true, target: 'esnext', charset: 'ascii',
  })).code.trim();
  expect(small).toContain(local);
  expect(small.length - local.length).toBeLessThanOrEqual(199_113);
  // Keep the same average allowance of 1.5 KiB per renderer-owned interaction.
  expect(local.length).toBeLessThanOrEqual(10 * 1536);
  expect(gzipSync(small).length).toBeLessThanOrEqual(29_500);
  // A space between two selectors, and around a sign in a sum, means something.
  expect(small).toContain('.tp-answer-ui-view label');
  expect(small).toMatch(/calc\([^;}]+ [+-] /);
});

test('its module is that one text and the function that adds it', async () => {
  const path = resolve(import.meta.dirname, 'styles.ts');
  const { outputFiles } = await build({
    entryPoints: [path],
    format: 'cjs',
    plugins: [smallStyles],
    write: false,
  });
  const module = { exports: {} as typeof import('./styles') };
  // It asks for no other module.
  new Function('module', outputFiles[0].text)(module);
  const { installAnswerUiStyles } = module.exports;
  expect(Object.keys(module.exports).sort()).toEqual(
    Object.keys(await import('./styles')).sort()
  );
  // esbuild does not run where jsdom is the whole environment.
  const added: { nonce?: string; textContent?: string }[] = [];
  const page = {
    createElement: () => ({ setAttribute: () => undefined }),
    head: {
      querySelector: () => added[0] ?? null,
      append: (style: object) => added.push(style),
    },
  } as unknown as Document;
  installAnswerUiStyles(page, { nonce: 'r4nd0m' });
  installAnswerUiStyles(page);
  expect(added).toEqual([
    expect.objectContaining({
      nonce: 'r4nd0m',
      textContent: await styleText(),
    }),
  ]);
});
