// The default renderer in a real browser: `nx run answer-ui:e2e-view`.
// jsdom has no layout, no pointer capture and no cascade, so the unit tests
// stub all three. This drives the package's own React and Angular renderer,
// style sheet and chat registrations in Chromium with a real mouse.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium, type Page } from 'playwright';
import { viewPointer } from '../src/view/codes';
import { leaveEvidence } from './evidence';

const bundle = await build({
  entryPoints: ['e2e/view-page.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  write: false,
  logLevel: 'error',
  // Every case supplies its own guest. The engine stays out of the page.
  external: ['./index.js'],
  plugins: [
    {
      // The page has no address of its own to find the engine by.
      name: 'no-engine',
      setup(ctx) {
        ctx.onLoad({ filter: /src\/assets\.ts$/ }, () => ({
          contents: "export const engineBytes = () => Promise.reject(Error('No engine'));",
        }));
      },
    },
  ],
  define: { 'process.env.NODE_ENV': '"development"' },
});
const script = bundle.outputFiles[0].text;

// A shape moves to its new place. What it says is new at once.
async function scene(
  page: Page,
  framework: 'react' | 'angular',
  to: number,
  moves: boolean
) {
  const go = (to: number) =>
    page.evaluate(
      async ([key, to]) => {
        const root = document.querySelector('[data-case="' + key + '-scene"]');
        const circle = root?.querySelector('circle');
        const path = root?.querySelector('path');
        const first = path?.getAttribute('d');
        const places: number[] = [];
        (
          window as unknown as { show: Record<string, (n: number) => void> }
        ).show[key](to);
        for (const end = performance.now() + 600; performance.now() < end; ) {
          await new Promise(requestAnimationFrame);
          places.push(Number(circle?.getAttribute('cx')));
        }
        return { places, turned: path?.getAttribute('d') !== first };
      },
      [framework, to] as const
    );
  let seen = await go(to);
  const way = () => seen.places.filter((x) => x > 20 && x < 180);
  // A busy computer can miss the whole way. Look again, from where it began.
  for (let tries = 0; moves && way().length <= 2 && tries < 5; tries++) {
    await go(200 - to);
    seen = await go(to);
  }
  const between = way();
  if (moves) assert.ok(between.length > 2, framework + ' moves');
  else assert.deepEqual(between, [], framework + ' stands still');
  assert.equal(seen.places.at(-1), to, framework);
  assert.ok(seen.turned, framework + ' sector');
  const work = page
    .locator('[data-case="' + framework + '-scene"]')
    .getByRole('slider', { name: 'Work, Day' });
  assert.equal(await work.getAttribute('aria-valuetext'), to / 10 + ' h');
  assert.equal(await work.getAttribute('aria-description'), 'Total 24 h');
}

// A clock turns something large from dark to light 20 times a second. The page
// shows at most three flashes in any second, and a press at once. In a row the
// size depends on where it breaks: the client has to expect the largest.
async function blinks(
  page: Page,
  framework: 'react' | 'angular',
  names = ['card', 'drawing', 'last']
) {
  for (const name of names)
    await blink(page, framework + '-blink-' + name);
}
async function blink(page: Page, framework: string) {
  const root = page.locator('[data-case="' + framework + '"]');
  await root.scrollIntoViewIfNeeded();
  const seen = await root.evaluate(async (node) => {
    const button = node.querySelector('button');
    const box =
      node.querySelector('circle') ??
      [...node.querySelectorAll<HTMLElement>('[data-card="own"]')].at(-1);
    if (!button || !box) throw Error('Nothing blinks');
    const { width, height } = box.getBoundingClientRect();
    // A shape fades to its next color, so ask what that is.
    const style = getComputedStyle(box);
    let told = node.textContent?.match(/Pressed \d+/)?.[0];
    const turns: number[] = [];
    const waits: number[] = [];
    let last = box.getAttribute('fill') ?? style.backgroundColor;
    let asked = 0;
    const begun = performance.now();
    for (let now = begun; now < begun + 3000; now = performance.now()) {
      if (now > begun + waits.length * 300 && !asked) {
        asked = now;
        button.click();
      }
      await new Promise(requestAnimationFrame);
      const color = box.getAttribute('fill') ?? style.backgroundColor;
      if (color !== last) turns.push(performance.now());
      last = color;
      const says = node.textContent?.match(/Pressed \d+/)?.[0];
      if (says !== told) {
        waits.push(performance.now() - asked);
        asked = 0;
      }
      told = says;
    }
    const most = Math.max(
      ...turns.map((end) => turns.filter((t) => t > end - 1000 && t <= end).length)
    );
    return { area: width * height, turns: turns.length, most, waits };
  });
  assert.ok(seen.area > 21824, framework + ' is large ' + seen.area);
  assert.ok(seen.turns >= 8, framework + ' still blinks ' + seen.turns);
  // Seven turns are three flashes and a half.
  assert.ok(seen.most <= 7, framework + ' flashes ' + seen.most / 2);
  assert.ok(seen.waits.length >= 8, framework + ' presses ' + seen.waits);
  const middle = seen.waits.sort((a, b) => a - b)[seen.waits.length >> 1];
  assert.ok(middle < 100, framework + ' answers a press in ' + middle);
}

// A ball on its way to its place stops in the hand and follows it from there.
// Its name stays on it, and what a clock moves beside it goes on evenly.
async function pickUp(page: Page, framework: 'react' | 'angular') {
  const root = page.locator('[data-case="' + framework + '-track"]');
  await root.scrollIntoViewIfNeeded();
  const box = await root.locator('svg').boundingBox();
  assert.ok(box && Math.round(box.width) === 400);
  const seen = () =>
    root.evaluate((node, key) => {
      const [clock, ball] = [...node.querySelectorAll('circle')].map((el) =>
        Number(el.getAttribute('cx'))
      );
      const own = window as unknown as {
        tracks: Record<string, { now: { x: number } }>;
      };
      return {
        clock,
        ball,
        name: Number(node.querySelector('text')?.getAttribute('x')),
        told: own.tracks[key].now.x,
      };
    }, framework);
  const tell = (change: { x: number } | { clock: boolean }) =>
    page.evaluate(
      ([key, change]) => {
        const { tracks } = window as unknown as {
          tracks: Record<
            string,
            { go(x: number): void; clock(on: boolean): void }
          >;
        };
        if ('x' in change) tracks[key].go(change.x);
        else tracks[key].clock(change.clock);
      },
      [framework, change] as const
    );
  const y = box.y + 50;
  for (const end of ['still', 'cancel', 'let go', 'move'] as const) {
    let start = await seen();
    let from = 0;
    // The computer may be busy and miss the movement, which takes 180 ms, or
    // press where the ball, 45 in radius, no longer is.
    let onBall = false;
    for (let tries = 0; tries < 20; tries++) {
      await tell({ x: 50 });
      await page.waitForTimeout(300);
      await tell({ x: 350 });
      await page.waitForTimeout(30);
      from = (await seen()).ball;
      await page.mouse.move(box.x + from + 20, y);
      await page.mouse.down();
      start = await seen();
      onBall = Math.abs(start.ball - from - 20) < 45;
      if (onBall && start.ball < 340 && start.told === 350) break;
      await page.mouse.up();
    }
    assert.ok(onBall && start.ball > 50 && start.ball < 340, framework + ' on its way');
    assert.equal(start.name, start.ball);
    await page.waitForTimeout(250);
    const held = await seen();
    assert.equal(held.ball, start.ball, framework + ' stays in the hand');
    assert.equal(held.name, start.ball);
    if (end === 'move') {
      await tell({ clock: true });
      await page.waitForTimeout(200);
      const most = root.evaluate(async (node) => {
        const own = window as unknown as { places?: number[][] };
        const places: number[][] = (own.places = []);
        while (own.places) {
          await new Promise(requestAnimationFrame);
          places.push([
            ...[...node.querySelectorAll('circle, text')].map((el) =>
              Number(el.getAttribute('cx') ?? el.getAttribute('x'))
            ),
            performance.now(),
          ]);
        }
        return places;
      });
      // On a busy computer it takes long until the clock moves alone. Drag on,
      // back and forth, until enough of that has been seen.
      const enough = () =>
        page.evaluate((key) => {
          const { tracks, places } = window as unknown as {
            tracks: Record<string, { alone: number }>;
            places: number[][];
          };
          const known = places.filter((at) => at[3] > tracks[key].alone);
          return known.filter(([n], i) => i && n > known[i - 1][0]).length > 25;
        }, framework);
      for (let i = 1; i <= 60 || (i <= 600 && !(await enough())); ) {
        for (const last = i + 59; i <= last; i++) {
          const back = i > 60 ? 30 - Math.abs(30 - (i % 60)) : 0;
          const far = Math.min(i, 60) - back;
          await page.mouse.move(box.x + from + 20 - far / 2, y);
          await page.waitForTimeout(10);
        }
      }
      // It goes on in a hand that rests, too.
      await page.waitForTimeout(300);
      await page.evaluate(() => {
        delete (window as unknown as { places?: number[][] }).places;
      });
      const places = await most;
      await tell({ clock: false });
      const apart = places.filter(([, ball, name]) => ball !== name);
      // What moved only together with the ball may belong to it, and must not
      // come after it. Once the clock has moved alone, it goes on evenly.
      const alone = await page.evaluate(
        (key) =>
          (window as unknown as { tracks: Record<string, { alone: number }> })
            .tracks[key].alone,
        framework
      );
      const known = places.filter(([, , , time]) => time > alone);
      const steps = known.slice(1).map(([n], i) => n - known[i][0]);
      assert.deepEqual(apart, [], framework + ' name');
      // Ten units ten times a second, drawn in many small steps. The tick
      // from before may still be on its way.
      const whole = steps.filter((n) => n > 4.5).length;
      assert.ok(whole <= 1, framework + ' clock ' + steps);
      const moved = steps.filter((n) => n > 0).length;
      assert.ok(moved > 25, framework + ' clock moved ' + moved);
      const { ball, told } = await seen();
      assert.equal(ball, told);
      assert.ok(
        Math.abs(ball - (start.ball - 30)) <= 1,
        framework + ' follows'
      );
    } else if (end === 'cancel') {
      // The browser takes the pointer away. Nothing was moved.
      await root.locator('.primitive-view').evaluate((node) => {
        node.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
      });
      await page.waitForTimeout(400);
      const { ball, told } = await seen();
      assert.deepEqual([ball, told], [350, 350], framework + ' goes on');
    }
    await page.mouse.up();
    await page.waitForTimeout(300);
    if (end === 'let go' || end === 'still') {
      const { ball, told } = await seen();
      assert.equal(ball, told);
      assert.ok(Math.abs(ball - start.ball) <= 0.5, framework + ' is put down');
    }
  }
}

/** Colors as numbers, whatever they are written as. */
const rgb = (page: Page, colors: string[]) =>
  page.evaluate((colors) => {
    const canvas = document.createElement('canvas').getContext('2d');
    if (!canvas) throw Error('No canvas');
    return colors.map((color) => {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    });
  }, colors);
const light = (color: number[]) => {
  const [r, g, b] = color
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// Only the colors the reader picked are left. All that has a meaning shows.
async function forced(
  page: Page,
  framework: 'react' | 'angular',
  colorScheme: 'light' | 'dark'
) {
  await page.emulateMedia({ forcedColors: 'active', colorScheme });
  // The new colors arrive in transitions, which start with the next frame.
  await page.evaluate(async () => {
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done))
    );
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((one) => one instanceof CSSTransition)
        .map((one) => one.finished)
    );
  });
  const scope = (name: string) =>
    page.locator('[data-case="' + framework + '-' + name + '"]');
  const color = (where: string, selector: string, key: string) =>
    scope(where)
      .locator(selector)
      .first()
      .evaluate(
        (node, key) => getComputedStyle(node).getPropertyValue(key),
        key
      );
  const [page0, track, bar, grip, edge, line, dot, ring, handle, rail] =
    await rgb(page, [
      colorScheme === 'dark' ? '#000' : '#fff',
      await color('scene', '.track', 'outline-color'),
      await color('scene', '.track span', 'background-color'),
      await color('scene', '.grip', 'background-color'),
      await color('scene', '.grip', 'border-top-color'),
      await color('lines', 'polyline', 'stroke'),
      await color('lines', '.handle .dot', 'background-color'),
      await color('lines', '.handle .dot', 'border-top-color'),
      await color('track', '[data-drag]', 'fill'),
      await color('track', '[data-drag]', 'stroke'),
    ]);
  const apart = (a: number[], b: number[]) =>
    Math.max(...a.map((n, i) => Math.abs(n - b[i])));
  const where = framework + ' ' + colorScheme + ' ';
  assert.equal(await color('scene', '.track', 'outline-style'), 'solid');
  for (const [name, a, b] of [
    ['track', track, page0],
    ['bar', bar, page0],
    ['grip', grip, page0],
    ['edge of the grip', edge, grip],
    ['line', line, page0],
    ['point', ring, page0],
    ['point on the line', ring, dot],
    ['handle', handle, page0],
    ['ring', rail, handle],
  ] as const)
    assert.ok(apart(a, b) > 40, where + name + ' ' + a + ' on ' + b);
  const sectors = await rgb(
    page,
    await scope('lines')
      .locator('path')
      .evaluateAll((all) =>
        all.flatMap((el) => {
          const { fill, stroke } = getComputedStyle(el);
          return [fill, stroke];
        })
      )
  );
  // Each one stands out by its color or by a line around it.
  for (let i = 0; i < sectors.length; i += 2)
    assert.ok(
      Math.max(apart(sectors[i], page0), apart(sectors[i + 1], page0)) > 40 &&
        apart(sectors[i], sectors[i + 1]) > 40,
      where + 'sector ' + i / 2
    );
  await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
}

/** The style Angular chat gives the Markdown around a block. */
const markdown = readFileSync(
  '../angular/chat/src/lib/styles/chat-markdown.styles.ts',
  'utf8'
).split('`').at(-2);

/** On a phone, switched off, and in the text of a chat with a style of its own. */
async function looks(page: Page, framework: 'react' | 'angular') {
  const root = page.locator('[data-case="' + framework + '-look"]');
  await root.scrollIntoViewIfNeeded();
  const button = (name: string) => root.getByRole('button', { name, exact: true });
  const css = (name: string, key: string) =>
    button(name).evaluate((node, key) => getComputedStyle(node).getPropertyValue(key), key);

  // An empty conditional leaves no grid track between the visible nodes.
  const empty = root.locator('[data-primitive="stack"]:empty');
  assert.equal(
    await empty.evaluate((node) => node.parentElement?.getClientRects().length),
    0,
    framework + ' empty stack'
  );
  const metricRows = root.locator('[data-primitive="grid"] [data-primitive="row"]');
  assert.deepEqual(
    await metricRows.evaluateAll((items) => items.map((item) => item.scrollWidth - item.clientWidth)),
    [0, 0, 0],
    framework + ' metric rows fit their cards'
  );
  const size = await root.getByRole('spinbutton', { name: 'Persons' }).evaluate((input) => ({
    font: parseFloat(getComputedStyle(input).fontSize),
    height: input.getBoundingClientRect().height,
  }));
  assert.ok(size.font >= 16 && size.height >= 44, framework + ' number field on touch screens');
  assert.equal(
    await root.locator('.tokens').evaluate((node) => node.scrollWidth - node.clientWidth),
    0,
    framework + ' long token fits'
  );

  // Words, times, names and amounts are whole.
  const broken = await root.evaluate((node) =>
    [...node.querySelectorAll('th, td, button span, .metric b')].flatMap((el) => {
      const text = el.firstChild;
      return [...(text?.textContent ?? '').matchAll(/\S+/g)]
        .filter(({ 0: word, index }) => {
          const range = document.createRange();
          range.setStart(text as Node, index);
          range.setEnd(text as Node, index + word.length);
          return word.length < 30 && range.getClientRects().length > 1;
        })
        .map(([word]) => word);
    })
  );
  assert.deepEqual(broken, [], framework + ' whole words');
  // A wider font can push a city name past the width of an equal share.
  const cityLines = await button('Amsterdam').evaluate((tile) => {
    const label = tile.querySelector('span')!;
    const before = label.style.letterSpacing;
    label.style.letterSpacing = '0.25em';
    const range = document.createRange();
    range.selectNodeContents(label);
    const count = range.getClientRects().length;
    label.style.letterSpacing = before;
    return count;
  });
  assert.equal(cityLines, 1, framework + ' wide label stays on one line');
  // The page does not get wider, not even for two hundred letters.
  const wide = await root.evaluate((node) => node.scrollWidth - node.clientWidth);
  assert.equal(wide, 0, framework + ' width');
  // Nor does it when the block is an item of the host's own layout, where it
  // still takes the room there is.
  for (const display of ['flex', 'grid']) {
    const [over, width] = await root.evaluate((node, display) => {
      node.style.display = display;
      const { scrollWidth, clientWidth } = node;
      const view = node.querySelector('.tp-answer-ui-view')?.clientWidth;
      node.style.display = '';
      return [scrollWidth - clientWidth, view];
    }, display);
    assert.deepEqual([over, width], [0, 343], framework + ' in ' + display);
  }
  // Controls in a row fill it, on a phone as on a wide page, and leave the
  // others in it their size.
  for (const width of [310, 760]) {
    const rows = await root.evaluate((node, width) => {
      node.style.width = width + 'px';
      const measured = [...node.querySelectorAll('[data-primitive="row"]')]
        .filter((row) => row.querySelector('input'))
        .map((row) =>
          [...row.children].map((el) => {
            const { left, right, top } = el.getBoundingClientRect();
            const edge = row.getBoundingClientRect();
            return { left: left - edge.left, right: edge.right - right, top, width: right - left };
          })
        );
      node.style.width = '343px';
      return measured;
    }, width);
    const [[one, two], [persons, add], days] = rows;
    const at = framework + ' row of ' + width;
    assert.equal(one.top, two.top, at);
    assert.ok(Math.abs(one.width - (width - 12) / 2) < 1, at);
    assert.ok(Math.abs(one.width - two.width) < 1 && two.right < 1, at);
    assert.ok(persons.width > 110 && add.width < 90, at);
    assert.ok(rows[1].every(({ left, right }) => left > -1 && right > -1), at);
    // The days of a week are on one line where they fit.
    const lines = new Set(days.map(({ top }) => top)).size;
    assert.equal(lines > 1, width < 500, at + ' days');
  }
  // A fourth peer action should never be stranded on its own line.
  for (const [width, columns] of [[180, 1], [343, 2], [640, 4]]) {
    await root.evaluate((node, width) => (node.style.width = width + 'px'), width);
    const cells = await button('Move up').locator('..').evaluate((row) =>
      [...row.children].map((child) => {
        const { left, top, width } = child.getBoundingClientRect();
        return { left, top, width };
      })
    );
    const at = framework + ' actions at ' + width;
    assert.equal(new Set(cells.map(({ left }) => left)).size, columns, at);
    assert.equal(new Set(cells.map(({ top }) => top)).size, 4 / columns, at);
    assert.equal(new Set(cells.map(({ width }) => width)).size, 1, at);
  }
  // With room for it a sentence is on one line, also beside short columns.
  const lines = await root.evaluate((node) => {
    node.style.width = '728px';
    const cells = [...node.querySelectorAll('table[aria-label="Plan"] tbody td:nth-child(2)')];
    const heights = cells.map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length;
    });
    node.style.width = '343px';
    return heights;
  });
  assert.deepEqual(lines, [1, 1], framework + ' sentences');
  // Keys reach and scroll a table that is too wide, and stop at no other.
  const stops = root.locator('.sheet[tabindex]');
  // The sheet's ResizeObserver updates keyboard access after the width changes.
  await root.locator('.sheet[aria-label="Everywhere"][tabindex]').waitFor({ state: 'attached' });
  assert.deepEqual(
    await stops.evaluateAll((sheets) => sheets.map((sheet) => sheet.getAttribute('aria-label'))),
    ['Everywhere'],
    framework + ' scrollable tables'
  );
  await stops.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => (document.activeElement?.scrollLeft ?? 0) > 0);
  assert.equal(await stops.getAttribute('aria-label'), 'Everywhere');

  // Buttons with no row around them keep their own width, and a table its box.
  const loose = page.locator('[data-case="' + framework + '-loose"]');
  const places = await loose.evaluate((node) => {
    const [one, two] = [...node.querySelectorAll('button')].map((el) => el.getBoundingClientRect());
    return [node.scrollWidth - node.clientWidth, one.top - two.top, one.width < 100];
  });
  assert.deepEqual(places, [0, 0, true], framework + ' loose');

  // Of three equal buttons none looks chosen. Of two the first one leads,
  // and none does beside a chosen one.
  const back = (name: string) => css(name, 'background-color');
  const quiet = await back('Reset');
  for (const name of ['0', '90', '180', 'Other', 'Tue', 'Clear'])
    assert.equal(await back(name), quiet, framework + ' ' + name);
  for (const name of ['Start', 'Chosen', 'Mon'])
    assert.notEqual(await back(name), quiet, framework + ' ' + name);
  // The color a card was given, also when it is not the first.
  assert.equal(
    await back('Ink'),
    await root.evaluate((node) => getComputedStyle(node.children[0]).color),
    framework + ' card'
  );

  // The name of the marked place is above the drawing and not on a line.
  const above = await root.locator('.handles').evaluate((node) => {
    const { content, bottom } = getComputedStyle(node, '::after');
    return [content, parseFloat(bottom) - node.clientHeight > 0];
  });
  assert.deepEqual(above, ['"two"', true], framework + ' label');

  // Switched off: no fill, no accent, and still easy to read.
  for (const scheme of ['light', 'dark']) {
    await root.evaluate((node, scheme) => (node.style.colorScheme = scheme), scheme);
    const pairs = await root.evaluate((node) => {
      const all = [...node.querySelectorAll('button, label')] as HTMLElement[];
      return all
        .filter((el) => /^(Off|Chosen before|Stands|Moves)/.test(el.innerText))
        .map((el) => {
          const { color, backgroundColor, opacity } = getComputedStyle(el);
          return { color, backgroundColor, opacity };
        });
    });
    assert.equal(pairs.length, 4);
    for (const { color, backgroundColor, opacity } of pairs) {
      const [words, behind] = (await rgb(page, [color, backgroundColor])).map(light);
      const [low, high] = [words, behind].sort((a, b) => a - b);
      const contrast = (high + 0.05) / (low + 0.05);
      assert.ok(contrast >= 4.5 && opacity === '1', framework + ' ' + scheme + ' ' + contrast);
    }
    const [, , moves, stands] = pairs;
    assert.notEqual(stands.backgroundColor, moves.backgroundColor);
    assert.notEqual(stands.color, moves.color);
    const track = (name: string) =>
      root.getByRole('slider', { name, exact: true }).evaluate((node) => getComputedStyle(node).getPropertyValue('--bar'));
    assert.notEqual(await track('Stands'), await track('Moves'), framework + ' track');
  }
  await root.evaluate((node) => (node.style.colorScheme = ''));

  // The style of the chat around it changes nothing in it.
  await root.locator('summary').click();
  // The block takes its colors from the chat. That is no leak.
  await root.evaluate((node) => {
    const wrap = document.createElement('div');
    node.before(wrap);
    wrap.append(node);
    wrap.style.cssText =
      '--tplane-chat-text: #102030; --tplane-chat-line-height: normal; --tplane-chat-separator: red; --tplane-chat-surface-alt: pink; --tplane-chat-font-size-sm: 31px;';
    wrap.style.color = '#102030';
  });
  const styles = () =>
    root.evaluate((node) =>
      [...node.querySelectorAll('.tp-answer-ui-view *')].flatMap((el) => {
        const style = getComputedStyle(el);
        return [...style]
          .filter((key) => !key.startsWith('--'))
          .map((key) => el.tagName + ' ' + key + ': ' + style.getPropertyValue(key));
      })
    );
  const own = await styles();
  await root.evaluate((node, css) => {
    const chat = document.createElement('chat-streaming-md');
    const style = document.createElement('style');
    style.textContent = css;
    node.before(chat);
    chat.append(style, node);
  }, markdown ?? '');
  assert.equal(
    await root.evaluate((node) => {
      const table = document.createElement('table');
      node.after(table);
      const size = getComputedStyle(table).fontSize;
      table.remove();
      return size;
    }),
    '31px',
    'the style of the chat is in use'
  );
  const inChat = await styles();
  assert.deepEqual(
    inChat.filter((line, i) => line !== own[i]),
    [],
    framework + ' in chat'
  );
}

/** A shape is pressed by its name too, and other words can still be selected. */
async function names(page: Page, framework: 'react' | 'angular') {
  const root = page.locator('[data-case="' + framework + '-press"]');
  await root.scrollIntoViewIfNeeded();
  const codes = () =>
    page.evaluate(
      (key) => (window as unknown as { pressed: Record<string, number[]> }).pressed[key].splice(0),
      framework
    );
  const center = async (selector: string) => {
    const box = await root.locator(selector).boundingBox();
    assert.ok(box);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const circle = await center('circle');
  await page.mouse.click(circle.x, circle.y);
  assert.deepEqual(await codes(), [2], framework + ' click on a name');
  await page.touchscreen.tap(circle.x, circle.y);
  await page.waitForFunction(
    (key) => (window as unknown as { pressed: Record<string, number[]> }).pressed[key].length,
    framework,
    { timeout: 5000 }
  );
  assert.deepEqual(await codes(), [2], framework + ' touch on a name');
  const pad = await center('rect');
  await page.mouse.click(pad.x, pad.y);
  assert.deepEqual(
    await codes(),
    (['down', 'up'] as const).map((phase) => viewPointer(3, phase, 160, 50)),
    framework + ' pointer on a name'
  );
  const other = await center('text:last-of-type');
  await page.mouse.dblclick(other.x, other.y);
  assert.equal(
    await page.evaluate(() => getSelection()?.toString().trim()),
    'Elsewhere',
    framework + ' other words'
  );
  assert.deepEqual(await codes(), []);
}

/** A range stays where it is and as high as it is, whatever its value is and the words beside it are. */
async function values(page: Page, framework: 'react' | 'angular') {
  const root = page.locator('[data-case="' + framework + '-ranges"]');
  // The wide letters are about those of a default Linux desktop, on any computer.
  for (const [width, font] of [310, 760].flatMap((width) =>
    ['system-ui, sans-serif', 'Verdana, "DejaVu Sans", sans-serif'].map((font) => [width, font] as const)
  )) {
    const at = framework + ' ranges of ' + width + ' in ' + font.split(',')[0];
    await root.evaluate(
      (node, [width, font]) => {
        node.style.width = width + 'px';
        node.style.setProperty('--tp-answer-ui-font-family', font);
      },
      [width, font] as const
    );
    let first: number[][] | undefined;
    for (const value of ['0', '9 h/week', '10 h/week', '123456789 USD', '1,250 kcal a day', '12 weeks of 40 euros', '一百二十公里']) {
      await page.evaluate(
        ([key, value]) =>
          (window as unknown as { say: Record<string, (value: string) => void> }).say[key](value),
        [framework, value] as const
      );
      await root.locator('[data-primitive="input"] output').first().getByText(value, { exact: true }).waitFor();
      const seen = await root.evaluate((node) => {
        const all = [...node.querySelectorAll('label')].map((el) => ({
          // Words beside a range may grow and push down what comes after their row.
          edge: (el.closest('[data-primitive="row"], [data-primitive="grid"]') ?? node).getBoundingClientRect().top,
          row: el.closest('[data-primitive="row"]'),
          card: el.getBoundingClientRect(),
          track: (el.querySelector('input') as Element).getBoundingClientRect(),
          value: (el.querySelector('output span') as Element).getBoundingClientRect(),
        }));
        return {
          places: all.flatMap(({ edge, card, track }) =>
            [card, track].map(({ left, top, width, height }) => [left, top - edge, width, height].map(Math.round))
          ),
          // The whole value is in its card and above the track.
          out: all.filter(
            ({ card, track, value }) =>
              value.left < card.left || value.right > card.right || value.top < card.top || value.bottom > track.top + 6
          ).length,
          // Cards side by side have their tracks on one line.
          uneven: all.filter(({ row, card, track }) =>
            all.some(
              (other) => row && other.row === row && other.card.top === card.top && other.track.top !== track.top
            )
          ).length,
          wide: node.scrollWidth - node.clientWidth,
        };
      });
      first ??= seen.places;
      assert.deepEqual(seen.places, first, at + ' with ' + value);
      assert.equal(seen.out, 0, at + ' hold ' + value);
      assert.equal(seen.uneven, 0, at + ' line up');
      assert.equal(seen.wide, 0, at + ' width');
    }
    const tracks = await root.locator('.track').evaluateAll((all) =>
      all.map((el) => {
        const { left, width } = el.getBoundingClientRect();
        return [left, width].map(Math.round).join();
      })
    );
    assert.equal(tracks.length, 6);
    assert.equal(new Set(tracks).size, 1, at + ' one scale for all bars ' + tracks);
  }
}

async function check(page: Page, framework: 'react' | 'angular') {
  const scope = (name: string) =>
    page.locator('[data-case="' + framework + '-' + name + '"]');
  const style = (name: string, selector: string, property: string) =>
    scope(name)
      .locator(selector)
      .first()
      .evaluate(
        (node, key) => getComputedStyle(node).getPropertyValue(key),
        property
      );

  // Drag, in the coordinates of the SVG as the browser laid it out.
  const svg = scope('drag').locator('svg');
  await svg.waitFor();
  await svg.scrollIntoViewIfNeeded();
  const box = await svg.boundingBox();
  assert.ok(box);
  // 200 by 100 units drawn 400 pixels wide: the style sheet scales it by two.
  assert.equal(Math.round(box.width), 400);
  assert.equal(Math.round(box.height), 200);
  const at = (x: number, y: number) =>
    [box.x + 2 * x + 0.5, box.y + 2 * y + 0.5] as const;
  await page.mouse.move(...at(20, 30));
  await page.mouse.down();
  await page.mouse.move(...at(100, 50), { steps: 4 });
  const moved: [number, number][] = await page.evaluate(
    (key) =>
      (window as unknown as { sent: Record<string, [number, number][]> }).sent[
        key
      ].slice(),
    framework
  );
  // Outside the drawing. The captured pointer still reports, clamped.
  await page.mouse.move(box.x + box.width + 150, box.y - 40, { steps: 2 });
  await page.mouse.up();
  const sent: [number, number][] = await page.evaluate(
    (key) =>
      (window as unknown as { sent: Record<string, [number, number][]> }).sent[
        key
      ],
    framework
  );
  assert.deepEqual(
    sent[0],
    [0, viewPointer(2, 'down', 20, 30)],
    framework + ' down'
  );
  assert.deepEqual(
    moved.at(-1),
    [0, viewPointer(2, 'move', 100, 50)],
    framework + ' move'
  );
  assert.ok(moved.length >= 3, framework + ' intermediate samples');
  assert.deepEqual(
    sent.at(-1),
    [0, viewPointer(2, 'up', 200, 0)],
    framework + ' up'
  );
  // Released: more movement sends nothing.
  await page.mouse.move(...at(50, 50));
  assert.equal(
    await page.evaluate(
      (key) =>
        (window as unknown as { sent: Record<string, unknown[]> }).sent[key]
          .length,
      framework
    ),
    sent.length
  );
  // Standalone drawings use amber and primary actions use navy on light pages.
  const mark = [[203, 120, 0]];
  assert.deepEqual(await rgb(page, [await style('drag', 'circle', 'fill')]), mark);
  assert.equal(await style('drag', 'svg', 'touch-action'), 'none');

  // The ready-made block and the packaged style sheet.
  await scope('ready').getByRole('slider', { name: 'Copies' }).waitFor();
  assert.equal(
    await style('ready', '.tp-answer-ui-view label', 'background-color'),
    'rgb(246, 247, 249)'
  );
  assert.equal(await style('ready', '.tp-answer-ui', 'margin-top'), '12px');
  const skeleton = scope('pending').locator('.tp-answer-ui__skeleton');
  await skeleton.waitFor();
  assert.equal(
    await style('pending', '.tp-answer-ui__skeleton', 'height'),
    '96px'
  );
  assert.equal(await skeleton.innerText(), 'Loading interactive block');
  assert.equal(
    await scope('pending').locator('.tp-answer-ui').getAttribute('aria-busy'),
    'true'
  );
  await scope('failed').getByRole('button', { name: 'Again' }).waitFor();
  assert.equal(await scope('failed').getByRole('status').innerText(), 'Broken');
  assert.equal(await scope('failed').getByRole('slider').count(), 0);
  assert.equal(
    await style('failed', '.tp-answer-ui__retry', 'min-height'),
    '44px'
  );
  assert.deepEqual(
    await rgb(page, [await style('failed', '.tp-answer-ui__retry', 'background-color')]),
    [[21, 37, 62]]
  );

  // The chat registration: lazy renderer, feed and compiler, themed by a token.
  await scope('chat').getByRole('slider', { name: 'Count' }).waitFor();
  assert.equal(
    await style('chat', '.tp-answer-ui-view label', 'background-color'),
    'rgb(1, 2, 3)'
  );
  assert.equal(
    await scope('chat').locator('.tp-answer-ui').getAttribute('aria-busy'),
    'false'
  );

  // While a block arrives: words first, then controls with a sign that more
  // is coming, in a space that never gets shorter and that the sign leaves
  // as it is.
  const arriving = scope('arriving').locator('.tp-answer-ui');
  const go = (step: number) =>
    page.evaluate(
      ([key, step]) =>
        (
          window as unknown as {
            arrive: Record<string, (step: number) => void>;
          }
        ).arrive[key](step),
      [framework, step] as const
    );
  const height = async () => (await arriving.boundingBox())?.height;
  const more = () =>
    arriving.evaluate((node) => {
      const style = getComputedStyle(node, '::after');
      return style.content === 'none'
        ? undefined
        : [style.color, style.animationName, style.forcedColorAdjust];
    });
  await arriving.getByText('Loading interactive block').waitFor();
  assert.equal(await height(), 96);
  assert.equal(await more(), undefined);
  await go(1);
  await arriving.getByRole('checkbox', { name: 'Copies' }).waitFor();
  assert.equal(await arriving.getByRole('status').count(), 0);
  assert.equal(await height(), 96, framework + ' does not jump back');
  // Still, for a person who asked for less motion, and there.
  assert.deepEqual(await more(), ['rgb(91, 98, 109)', 'none', 'auto']);
  await page.emulateMedia({ forcedColors: 'active' });
  // A drawn background vanishes there unless it keeps its own color.
  assert.deepEqual(await more(), ['rgb(0, 0, 0)', 'none', 'none']);
  await page.emulateMedia({ forcedColors: 'none' });
  // Angular chat has a caret below the block. One sign is enough.
  await scope('arriving').evaluate((node) => {
    const message = document.createElement('chat-message');
    message.setAttribute('data-streaming', 'true');
    node.before(message);
    message.append(node);
  });
  assert.equal(await more(), undefined);
  await scope('arriving').evaluate((node) =>
    node.parentElement?.replaceWith(node)
  );
  // A small block gives the room back when its fence closes, before anybody
  // reads text below it, and not when the whole message ends.
  await go(2);
  await arriving.getByText('Six pieces').waitFor();
  assert.equal(await more(), undefined);
  const closed = await height();
  assert.ok(closed && closed < 96, framework + ' closes at its own height');
  await go(3);
  await scope('arriving').locator('.tp-answer-ui[aria-busy="false"]').waitFor();
  assert.equal(await height(), closed);
  assert.equal(await more(), undefined);

  // The keyboard focus stays in a block that is corrected under it. Browsers
  // differ in what they send when the element with the focus is removed.
  const block = scope('corrected').locator('.tp-answer-ui');
  await block.getByRole('button', { name: 'Again' }).focus();
  await page.evaluate(
    (key) =>
      (window as unknown as { correct: Record<string, () => void> }).correct[
        key
      ](),
    framework
  );
  await block.getByRole('slider', { name: 'Copies' }).waitFor();
  assert.ok(
    await block.evaluate((node) => node === document.activeElement),
    framework + ' focus'
  );
  await page.keyboard.press('Tab');
  assert.ok(
    await block
      .getByRole('slider')
      .evaluate((node) => node === document.activeElement),
    framework + ' next stop'
  );

  // Words, in a dark and narrow column, with real keys.
  const herb = scope('words').getByRole('textbox', { name: 'Herb' });
  await herb.click();
  await page.keyboard.type('Dill', { delay: 15 });
  await page.waitForTimeout(50);
  assert.equal(await herb.inputValue(), 'dill', framework + ' words');
  const line = await herb.boundingBox();
  assert.ok(line && line.height >= 44 && line.width >= 280, 'field size');
  const look = (key: string) => style('words', 'input', key);
  assert.equal(await look('text-align'), 'start');
  assert.equal(await look('outline-style'), 'solid');
  const lights = await herb.evaluate((el) => {
    const { color, backgroundColor, borderTopColor } = getComputedStyle(el);
    const canvas = document.createElement('canvas').getContext('2d');
    if (!canvas) throw Error('No canvas');
    return [color, borderTopColor, backgroundColor].map((value) => {
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
  });
  const contrast = [0, 1].map((i) => {
    const [low, high] = [lights[i], lights[2]].sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
  });
  assert.ok(contrast[0] >= 4.5 && contrast[1] >= 3, 'contrast ' + contrast);
  await page.emulateMedia({ forcedColors: 'active' });
  assert.equal(await look('border-top-style'), 'solid');
  assert.equal(await look('outline-style'), 'solid');
  await page.emulateMedia({ forcedColors: 'none' });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  assert.equal(await herb.inputValue(), '', framework + ' Enter');
  assert.ok(await herb.evaluate((node) => node === document.activeElement));

  // A change the answer undid, in chat, on a dark page and a narrow column.
  const undo = scope('undo');
  const copies = undo.getByRole('slider', { name: 'Copies' });
  await copies.waitFor();
  const size = await undo.boundingBox();
  await copies.press('ArrowRight');
  const notice = undo.locator('.tp-answer-ui__notice[data-shown]');
  await notice.waitFor();
  const told = "That doesn't work here, so it went back to 30.";
  assert.equal(await notice.innerText(), told);
  assert.equal(await copies.inputValue(), '30');
  await undo.getByRole('status').filter({ hasText: told }).waitFor();
  assert.deepEqual(await undo.boundingBox(), size, framework + ' layout');
  const [inner, over] = [await undo.boundingBox(), await notice.boundingBox()];
  assert.ok(inner && over);
  assert.ok(over.x >= inner.x && over.x + over.width <= inner.x + inner.width);
  assert.equal(
    await style('undo', '.tp-answer-ui__notice', 'background-color'),
    'rgb(28, 29, 34)'
  );
  // With reduced motion there is nothing to wait for.
  assert.equal(
    await style('undo', '.tp-answer-ui__notice', 'transition-duration'),
    '0s'
  );
  await notice.waitFor({ state: 'detached', timeout: 10000 });
}

async function localAnswers(page: Page, framework: string) {
  const appearances = [];
  const root = page.locator('[data-case="' + framework + '-local"]');
  const part = (tag: string) => root.locator('[data-primitive="' + tag + '"]');
  const status = (tag: string) =>
    part(tag).locator('[role=status]').first().innerText();
  assert.match(await status('lineage'), /32/);
  await part('lineage')
    .getByRole('button', { name: 'Edit or paste tables' })
    .click();
  const inputs = part('lineage').locator('textarea');
  await inputs.first().fill('Key\tUnits\nA\t12\nB\t12');
  await inputs.last().fill('Key\tTag\nA\tRed\nA\tBlue');
  await part('lineage').getByRole('button', { name: 'Apply tables' }).click();
  assert.match(await status('lineage'), /24/);
  assert.match(await part('lineage').innerText(), /B/);
  await part('traces').locator('tbody button').last().click();
  assert.match(await status('traces'), /run #2/);
  await part('edits').locator('input').uncheck();
  assert.equal(await part('edits').locator('pre').textContent(), 'Ship Fri.');
  assert.match(await status('regions'), /unavailable/);
  await part('equation').locator('input').fill('x+3=5');
  assert.match(await status('equation'), /Equivalent/);
  await part('slice').locator('input').press('End');
  assert.match(await status('slice'), /point/i);
  assert.match(await status('counterexample'), /3 of 15/);
  await part('counterexample')
    .locator('select')
    .last()
    .selectOption({ index: 4 });
  assert.match(await status('counterexample'), /31/);
  await part('balance').locator('input').last().fill('15');
  assert.match(await status('balance'), /10 min each/);
  assert.ok(await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));

  const unicode = part('unicode').first();
  const motion = part('motion').first();
  const text = unicode.getByRole('textbox', { name: 'Text' });
  const time = motion.getByRole('slider', { name: 'Time' });
  for (const tag of ['unicode', 'motion']) {
    const controls = part(tag).last().locator(':is(button,input,textarea):visible');
    assert.ok(await controls.evaluateAll(
      (nodes) => nodes.length && nodes.every((node) => node.matches(':disabled'))
    ), framework + ' disabled ' + tag);
  }
  for (const scheme of ['light', 'dark']) {
    for (const width of [320, 720]) {
      const at = [framework, scheme, width].join(' ');
      // Clear the host overrides so both adapters exercise the default palette.
      await root.evaluate((el, { width, scheme }) => {
        el.style.cssText = 'background:light-dark(#fff,#0b1622)';
        el.style.colorScheme = scheme;
        el.style.width = width + 'px';
      }, { width, scheme });
      await text.fill('Café');
      await unicode.getByRole('button', { name: /^NFC/ }).press('Enter');
      assert.match(await status('unicode'), /At the 5-byte limit/, at);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      assert.match(await status('unicode'), /1 byte over/, at);
      assert.match(await unicode.locator('.tokens-now').innerText(), /U\+0065 U\+0301/, at);
      assert.equal(await text.inputValue(), 'Café', at);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Home');
      assert.match(await unicode.locator('.tokens-now').innerText(), /U\+0043/, at);
      await page.keyboard.press('End');
      assert.match(await unicode.locator('.tokens-now').innerText(), /U\+0065 U\+0301/, at);
      await page.keyboard.press('Tab');
      assert.ok(await time.evaluate((el) => el.matches(':focus-visible') &&
        getComputedStyle(el).outlineStyle === 'solid'), at + ' time focus');
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowRight');
      assert.equal(await time.getAttribute('aria-valuetext'), '1 s', at);
      assert.match(await status('motion'), /Displacement\s+1\.8 m/, at);
      await page.keyboard.press('End');
      assert.match(await status('motion'), /Displacement\s+0 m\s+Distance\s+10 m/, at);

      const layout = await root.evaluate((el) => {
        const [plots, readings] = ['.motion-plots', '[data-primitive="motion"] [role=status]'].map((selector) => {
          const cells = el.querySelector(selector)?.children ?? [];
          return new Set(Array.from(cells, (cell) => cell.getBoundingClientRect().top)).size;
        });
        const wide = [...el.querySelectorAll(
          '[data-primitive="unicode"],[data-primitive="motion"],.motion-plots,.unicode-forms'
        )].filter((node) => node.scrollWidth > node.clientWidth + 1);
        return {
          overflow: wide.map((node) => node.className),
          plots,
          readings,
        };
      });
      assert.deepEqual(layout, {
        overflow: [], plots: width === 320 ? 2 : 1, readings: width === 320 ? 3 : 2,
      }, at);
      const colors = await root.evaluate((el) => {
        const [field, ...labels] = [
          '.unicode textarea', '.unicode [role=status]', '.unicode [data-over]',
          '[data-primitive="motion"] [role=status]',
        ].map((selector) => {
          const node = el.querySelector(selector);
          if (!node) throw Error('Missing ' + selector);
          return getComputedStyle(node);
        });
        return [
          field.backgroundColor, field.color, field.borderTopColor,
          getComputedStyle(el).backgroundColor,
          ...labels.map((style) => style.color),
        ];
      });
      const [paper, ink, edge, canvas, ...labels] = (await rgb(page, colors)).map(light);
      const contrast = (a: number, b: number) =>
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.equal(paper > ink, scheme === 'light', at + ' theme');
      assert.ok(contrast(ink, paper) >= 4.5 && contrast(edge, paper) >= 3, at + ' field contrast');
      assert.ok(labels.every((value) => contrast(value, canvas) >= 4.5), at + ' readout contrast');
      // Compare layout boxes instead of screenshot pixels. A fractional page
      // offset can change the crop by a pixel without changing the component.
      appearances.push(await root.evaluate((el) => [
        '.unicode', '.unicode textarea', '.unicode-forms', '.unicode [aria-pressed=true]',
        '[data-primitive="motion"]', '.motion-plots', '.motion-plots svg',
      ].map((selector) => {
        const node = el.querySelector(selector);
        if (!node) throw Error('Missing ' + selector);
        const css = getComputedStyle(node);
        const { width, height, gap, padding, borderRadius, color, backgroundColor } = css;
        const { fontFamily, fontSize, fontWeight, lineHeight } = css;
        return { selector, width, height, gap, padding, borderRadius, color, backgroundColor,
          fontFamily, fontSize, fontWeight, lineHeight };
      })));
      const folder = process.env.ANSWER_UI_SCREENSHOTS;
      if (folder) {
        for (const [tag, element] of [['unicode', unicode], ['motion', motion]] as const) {
          await element.screenshot({
            animations: 'disabled',
            path: join(folder, `${framework}-${tag}-${scheme}-${width}.png`),
          });
        }
      }
    }
  }
  return appearances;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 900, height: 1400 },
    hasTouch: true,
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.setContent(
    '<!doctype html><html><head></head><body></body></html>'
  );
  await page.addScriptTag({ content: script, type: 'module' });
  await page.waitForFunction(() => 'mounted' in window, undefined, {
    timeout: 30000,
  });
  for (const framework of ['react', 'angular'] as const)
    await check(page, framework);
  for (const framework of ['react', 'angular'] as const)
    await scene(page, framework, 180, false);
  for (const framework of ['react', 'angular'] as const)
    await looks(page, framework);
  for (const framework of ['react', 'angular'] as const) {
    await names(page, framework);
    await values(page, framework);
  }
  for (const framework of ['react', 'angular'] as const)
    await blinks(page, framework);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const framework of ['react', 'angular'] as const)
    await blinks(page, framework, ['drawing']);
  for (const framework of ['react', 'angular'] as const)
    await scene(page, framework, 20, true);
  for (const framework of ['react', 'angular'] as const) {
    await pickUp(page, framework);
    for (const scheme of ['light', 'dark'] as const)
      await forced(page, framework, scheme);
  }
  // Compare the selected states after switching themes, outside the color transition.
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
  const react = await localAnswers(page, 'react');
  const angular = await localAnswers(page, 'angular');
  assert.deepEqual(angular, react, 'Inspector layout, typography and colors agree across adapters');
  // One style element for every block of both frameworks.
  assert.equal(await page.locator('head style[data-tp-answer-ui]').count(), 1);
  assert.deepEqual(errors, []);
  // Nothing on the page asked the network for anything.
  assert.deepEqual(requests, []);
  console.log(
    'Default renderer passed in Chromium: drag, picking up, movement, flashing, forced colors, style sheet, ready-made block, chat registration, arrival, undo notice, whole words, buttons, names on shapes, ranges that stay, switched off, in chat, focus and typing, React and Angular'
  );
} catch (error) {
  for (const page of browser.contexts().flatMap((context) => context.pages()))
    await leaveEvidence(page, 'view');
  throw error;
} finally {
  await browser.close();
}
