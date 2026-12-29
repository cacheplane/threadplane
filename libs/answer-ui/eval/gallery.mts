/**
 * Draw saved answers with the default renderer, to look at them.
 *
 *   npx tsx eval/gallery.mts <answers.json> <out-dir> [part,part…]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { compileMessage } from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import type { Answer } from './generate.mts';

const [, , file, out, only] = process.argv;
const engine = await createRuntime();
const wanted = only?.split(',');
const frames: { id: string; frame: { nodes: unknown[] } }[] = [];
for (const a of JSON.parse(readFileSync(file, 'utf8')) as Answer[])
  a.replies.forEach((r, t) => {
    let regions: ReturnType<typeof compileMessage>;
    try {
      regions = compileMessage(r.text);
    } catch {
      // The score reports malformed messages.
      return;
    }
    for (const region of regions) {
      const guest = engine.open();
      try {
        const frame = region.map((p) => guest.install(p)).at(-1);
        const text = JSON.stringify(frame);
        if (frame && (!wanted || wanted.some((w) => text.includes(`"tag":"${w}"`) || text.includes(`"type":"${w}"`))))
          frames.push({ id: `${a.id}/${t + 1}`, frame });
      } catch {
        // The score reports these.
      } finally {
        guest.dispose();
      }
    }
  });
const { outputFiles } = await build({
  stdin: {
    contents: `import { createAnswerUiView } from './src/view/dom'; import { installAnswerUiStyles } from './src/view/styles';
      installAnswerUiStyles();
      window.draw = (list) => { for (const { id, frame } of list) { const card = document.createElement('section');
        const title = document.createElement('h2'); title.textContent = id; const host = document.createElement('div');
        card.append(title, host); document.body.append(card); createAnswerUiView(host).render(frame, () => undefined); } };`,
    resolveDir: resolve(import.meta.dirname, '..'),
  },
  bundle: true,
  write: false,
  format: 'iife',
});
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, width, columns] of [['desktop', 1500, 3], ['phone', 1170, 3]] as const) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.setContent(`<style>body{margin:16px;font:15px/1.45 system-ui;columns:${columns};column-gap:20px}section{break-inside:avoid;margin:0 0 24px;border:1px solid #ddd;border-radius:12px;padding:14px}h2{font-size:12px;color:#888;margin:0 0 10px}</style><body></body>`);
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate((list) => (window as unknown as { draw(l: unknown): void }).draw(list), frames);
  const wide = await page.evaluate(() => [...document.querySelectorAll('section')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.querySelector('h2')?.textContent));
  await page.screenshot({ path: resolve(out, name + '.png'), fullPage: true });
  console.log(name, frames.length, 'blocks; wider than their card:', wide.join(', ') || 'none');
}
await browser.close();
