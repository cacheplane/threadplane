/**
 * Draw each saved reply as a reader sees it, words and blocks in their
 * places, and save one picture per reply at the width of a chat column.
 *
 *   npx tsx eval/shots.mts <answers.json> <out-dir> [--only id,id…] [--width 440] [--dark] [--eval <script>]
 *
 * --eval runs a script in each drawn page and prints what it returns, to measure a layout.
 *
 * A reply's picture is <id>.<turn>.png. Blocks that fail show their reason.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { marked } from 'marked';
import { chromium } from 'playwright';
import { compileAnswerUi } from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import type { Answer } from './generate.mts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, width: { type: 'string' }, dark: { type: 'boolean' }, eval: { type: 'string' } },
});
const [file, out] = positionals;
const only = values.only?.split(',');
const width = Number(values.width ?? 440);
const engine = await createRuntime();
const fence = /^```(?:answer|threadplane)-ui-v1\n([\s\S]*?)\n```$/gm;

interface Page {
  name: string;
  question: string;
  /** HTML of the prose, with an empty element where each block goes. */
  html: string;
  frames: (object | string)[];
}
const pages: Page[] = [];
for (const a of JSON.parse(readFileSync(file, 'utf8')) as Answer[]) {
  if (only && !only.some((id) => a.id === id || a.id.startsWith(id))) continue;
  a.replies.forEach((r, t) => {
    const frames: (object | string)[] = [];
    const text = r.text.replace(fence, (_, code: string) => {
      const guest = engine.open();
      try {
        const frame = compileAnswerUi(':::jsx\n' + code + '\n:::').map((p) => guest.install(p)).at(-1);
        frames.push(frame ?? 'empty');
      } catch (error) {
        frames.push('This block fails: ' + (error as Error).message.slice(0, 160));
      } finally {
        guest.dispose();
      }
      return `\n\n<div data-block="${frames.length - 1}"></div>\n\n`;
    });
    pages.push({ name: `${a.id}.${t + 1}`, question: r.question, html: marked.parse(text, { async: false }), frames });
  });
}

const { outputFiles } = await build({
  stdin: {
    contents: `import { createAnswerUiView } from './src/view/dom'; import { installAnswerUiStyles } from './src/view/styles';
      installAnswerUiStyles();
      window.draw = ({ question, html, frames }) => {
        document.body.replaceChildren();
        const asked = document.createElement('p'); asked.className = 'asked'; asked.textContent = question;
        const reply = document.createElement('article'); reply.innerHTML = html;
        document.body.append(asked, reply);
        for (const host of reply.querySelectorAll('[data-block]')) {
          const frame = frames[Number(host.getAttribute('data-block'))];
          if (typeof frame === 'string') { host.className = 'failed'; host.textContent = frame; }
          else createAnswerUiView(host).render(frame, () => undefined);
        }
      };`,
    resolveDir: resolve(import.meta.dirname, '..'),
  },
  bundle: true,
  write: false,
  format: 'iife',
});
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width, height: 800 },
  deviceScaleFactor: 2,
  colorScheme: values.dark ? 'dark' : 'light',
});
await page.setContent(`<style>
  :root{color-scheme:light dark}
  body{margin:0;padding:14px 16px 20px;font:15px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}
  .asked{margin:0 0 14px auto;padding:8px 12px;border-radius:14px;background:color-mix(in srgb,CanvasText 8%,Canvas);width:fit-content;max-width:85%;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
  article>*{margin:0 0 12px} article pre{padding:10px 12px;border-radius:8px;background:color-mix(in srgb,CanvasText 6%,Canvas);font:12.5px/1.45 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
  article code{font:0.9em ui-monospace,Menlo,monospace} article table{border-collapse:collapse;font-size:14px} article :is(th,td){border-bottom:1px solid color-mix(in srgb,CanvasText 14%,Canvas);padding:4px 10px 4px 0;text-align:left}
  .failed{padding:10px 12px;border:1px dashed #c33;border-radius:8px;color:#c33;font-size:13px}
</style><body></body>`);
await page.addScriptTag({ content: outputFiles[0].text });
let wide = 0;
for (const p of pages) {
  await page.evaluate((one) => (window as unknown as { draw(p: unknown): void }).draw(one), p);
  // Glides and charts settle within a frame or two.
  await page.waitForTimeout(260);
  if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
    wide++;
    console.log('wider than the column:', p.name);
  }
  if (values.eval) console.log(p.name, JSON.stringify(await page.evaluate(values.eval)));
  await page.screenshot({ path: resolve(out, p.name + '.png'), fullPage: true });
}
await browser.close();
console.log(`${pages.length} pictures in ${out}, ${wide} wider than the column`);
process.exit(0);
