/**
 * `nx run answer-ui:e2e-browsers`.
 * Use real answers in each browser while content appears above the control in
 * use, and type words with real keys. Fingers are Chromium's own: only it can be sent real touches. Set VIEW to a folder holding another src/view to compare it.
 */
import '../vitest.setup';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium, firefox, webkit, type Browser, type Page } from 'playwright';
import { checkAccent } from '../e2e/accent';
import { leaveEvidence } from '../e2e/evidence';
import { checkFailures } from '../e2e/failures';
import type { InputValue } from '../src/api';
import { compileAnswerUi } from '../src/compiler-api';
import { createFrameDelivery } from '../src/delivery';
import { mergeUpdate, type Frame, type Rejection, type Update } from '../src/protocol';
import { createRuntime } from '../src/runtime';

const answer = (state: string, body: string) =>
  `:::jsx\nfunction Answer() {\n${state}\nreturn <stack>\n${body}\n</stack>\n}\n:::`;
const x = 'const [x, setX] = useState(0)';
const slider = '<input type="range" label="X" min={0} max={100} value={x} onChange={setX} />';

interface Use {
  page: Page;
  settle(): Promise<void>;
  type(name: string, text: string): Promise<void>;
  drag(name: string): Promise<void>;
  /** Press beside the middle of a control and pull it, with a mouse or a finger. */
  pull(name: string, by: [x: number, y: number], beside?: [x: number, y: number]): Promise<void>;
}
interface Case {
  name: string;
  source: string;
  custom?: boolean;
  /** A phone: a narrow screen and a finger. */
  touch?: boolean;
  /** A page that reads from right to left. */
  rtl?: boolean;
  /** Of the window. */
  height?: number;
  /** How long the worker takes over one edit, in milliseconds. */
  slow?: number;
  /** Only this browser can be made to compose text. */
  only?: 'chromium';
  use(u: Use): Promise<unknown>;
  expected: unknown;
}
const value = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).inputValue();
const shown = async (page: Page) =>
  // Not the copy that is only spoken.
  (await page.locator('.primitive-view').getByText(/^at /).textContent())?.slice(3);
/** How often the text over the drawing came or went. */
const flips = (page: Page) =>
  page.evaluate(() => (window as never as { flips: number }).flips);
const upright = answer(
  'const [y, setY] = useState(90)',
  `<stack>{y < 60 && <text>Past</text>}{y < 60 && <text>Past it</text>}<svg width={300} height={100} label="Board">
  {y < 60 && <line x1={0} y1={5} x2={9} y2={5} stroke="ink" />}
  <circle cx={150} cy={y} r={8} label="Moon" fill="signal" dragY={[10, 90]} onDrag={(a, b) => setY(b)} /></svg><text>{"at " + y}</text></stack>`
);
const board = answer(
  'const [x, setX] = useState(30); const [y, setY] = useState(30)',
  '<stack><svg width={300} height={100} label="Board"><rect x={x} y={y} width={30} height={20} label="Card" fill="ink" onDrag={(a, b) => { setX(a); setY(b) }} /></svg><text>{"at " + x + "," + y}</text></stack>'
);
// A lamp to press within a finger's reach of a ball to drag.
const lamp = answer(
  'const [x, setX] = useState(50); const [n, setN] = useState(0)',
  '<stack><svg width={300} height={100} label="Board"><circle cx={x} cy={50} r={10} label="Ball" fill="ink" dragX={[10, 290]} onDrag={(a) => setX(a)} /><circle cx={76} cy={50} r={10} label="Lamp" fill="signal" onPress={() => setN(n + 1)} /></svg><text>{"at " + x + "," + n}</text></stack>'
);
const chart = (kind: string, limits = 'min={0} max={10}') =>
  answer(
    'const [list, setList] = useState([2, 5, 8])',
    `<stack>{list[1] > 6 && <text>Past</text>}{list[1] > 6 && <text>Past it</text>}
    <chart kind="${kind}" label="Hours" labels={["A", "B", "C"]} values={list} ${limits} onChange={(i, v) => setList(list.map((n, k) => k === i ? v : n))} /><text>{"at " + list.join()}</text></stack>`
  );
// A circle too far away cannot be drawn, so the change is undone.
const never = (when: string) =>
  `<svg width={90} height={9} label="S"><circle cx={${when} ? 99999 : 9} cy={4} r={3} fill="ink" /></svg>`;
/** Whether the note is in sight, and clear of all that these match. */
const beside = (page: Page, ...held: string[]) =>
  page.evaluate((held) => {
    const note = document.querySelector('.tp-answer-ui__notice[data-shown]')?.getBoundingClientRect();
    if (!note) return 'no note';
    if (note.top < 0 || note.bottom > innerHeight) return 'out of sight';
    for (const el of held.flatMap((s) => [...document.querySelectorAll(s)])) {
      const { top, bottom } = el.getBoundingClientRect();
      if (top < note.bottom && bottom > note.top) return 'over it';
    }
    return 'beside it';
  }, held);
// A line of its own words, and a list Enter or a button adds it to.
const pantry = (change = 'setWord', more = '') =>
  answer(
    'const [word, setWord] = useState(""); const [list, setList] = useState([])\nfunction add() { setList(list.concat([word])); setWord("") }',
    `<stack><row><input type="text" label="Herb" value={word} onChange={${change}} onEnter={add} ${more} /><button onPress={add}>Add</button><button onPress={() => { setWord(""); setList([]) }}>Clear</button></row><text>{"at " + word + "/" + list.join()}</text></stack>`
  );
const caret = (page: Page, name = 'Herb') =>
  page
    .getByLabel(name, { exact: true })
    .evaluate((el) => (el as HTMLInputElement).selectionStart);
const words: Case[] = [
  {
    name: 'fast typing while the worker is slow loses nothing',
    source: pantry(),
    slow: 250,
    async use({ page, settle }) {
      await page.getByLabel('Herb', { exact: true }).click();
      await page.keyboard.type('sweet marjoram', { delay: 12 });
      const during = await value(page, 'Herb');
      // To the start, on every system.
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type('dry ', { delay: 30 });
      const at = await caret(page);
      await settle();
      return [during, at, await caret(page), await value(page, 'Herb'), await shown(page)];
    },
    expected: ['sweet marjoram', 4, 4, 'dry sweet marjoram', 'dry sweet marjoram/'],
  },
  {
    name: 'an answer that rewrites the text leaves the caret where it was',
    source: pantry('(t) => setWord(t.toUpperCase())'),
    slow: 120,
    async use({ page, settle }) {
      await page.getByLabel('Herb', { exact: true }).click();
      await page.keyboard.type('mint', { delay: 50 });
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type('ab', { delay: 50 });
      await settle();
      return [await value(page, 'Herb'), await caret(page), await shown(page)];
    },
    expected: ['MIABNT', 4, 'MIABNT/'],
  },
  {
    name: 'typing on right after Enter goes into the emptied field',
    source: pantry('setWord', 'maxLength={6}'),
    slow: 200,
    async use({ page, settle }) {
      await page.getByLabel('Herb', { exact: true }).click();
      for (const word of ['basil', 'chives', 'dill']) {
        await page.keyboard.type(word, { delay: 15 });
        await page.keyboard.press('Enter');
      }
      await page.keyboard.type('sag', { delay: 15 });
      await settle();
      return [await value(page, 'Herb'), await caret(page), await shown(page)];
    },
    expected: ['sag', 3, 'sag/basil,chives,dill'],
  },
  ...['{"Herb " + word}', '{word === "" ? "Type a herb" : "Your herb"}', '{word.length < 5 ? "Too short" : "Fine"}'].map(
    (label): Case => ({
      name: `a label that changes with the words costs no letters: ${label}`,
      source: pantry().replace('label="Herb"', `label=${label}`),
      slow: 100,
      async use({ page, settle }) {
        const field = page.getByRole('textbox');
        await field.click();
        await page.keyboard.type('sweet marjoram', { delay: 60 });
        const during = await field.inputValue();
        await page.keyboard.press('Enter');
        await settle();
        return [during, await field.inputValue(), await shown(page)];
      },
      expected: ['sweet marjoram', '', '/sweet marjoram'],
    })
  ),
  ...[
    // What Enter makes of the number: nothing left of it, the same, another.
    '0',
    'n',
    '5',
  ].flatMap((then) =>
    [10, 200].map(
      (slow): Case => ({
        name: `a number typed right after Enter is a new one, when Enter leaves ${then} within ${slow} ms`,
        source: answer(
          'const [n, setN] = useState(0); const [list, setList] = useState([])',
          `<stack><input type="number" label="Amount" min={0} max={999} value={n} onChange={setN} onEnter={(v) => { setList(list.concat([v])); setN(${then}) }} /><text>{"at " + n + "/" + list.join()}</text></stack>`
        ),
        slow,
        async use({ page, settle }) {
          const seen: unknown[] = [];
          await page.getByLabel('Amount', { exact: true }).click();
          await page.keyboard.press('ControlOrMeta+a');
          for (const [text, wait] of [['8', false], ['12', true]] as const) {
            await page.keyboard.type(text, { delay: 60 });
            if (wait) {
              await settle();
              seen.push(await value(page, 'Amount'), await shown(page));
            }
            await page.keyboard.press('Enter');
          }
          await settle();
          // Also once the answer is there.
          await page.keyboard.type('7');
          await settle();
          return [...seen, await value(page, 'Amount'), (await shown(page))?.split('/')[1]];
        },
        expected: ['12', '12/8', '7', '8,12'],
      })
    )
  ),
  {
    name: 'keys do what they do in any field, also in a form of the page',
    source: pantry(),
    async use({ page, settle }) {
      await page.evaluate(() => {
        const form = document.createElement('form');
        form.onsubmit = (e) => { e.preventDefault(); document.title = 'sent'; };
        const host = document.body.firstElementChild;
        host?.replaceWith(form);
        if (host) form.append(host);
      });
      await page.getByLabel('Herb', { exact: true }).click();
      await page.keyboard.type('thyme', { delay: 20 });
      await page.keyboard.press('Enter');
      await settle();
      const kept = await page.evaluate(() => (document.activeElement as HTMLInputElement).ariaLabel);
      await page.keyboard.type('sorrel', { delay: 20 });
      await settle();
      await page.keyboard.press('ControlOrMeta+z');
      await settle();
      const undone = (await shown(page))?.split('/')[0] === (await value(page, 'Herb'));
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      await settle();
      const seen = [kept, undone, await shown(page), await page.title()];
      await page.getByText('Clear', { exact: true }).click();
      await settle();
      return [...seen, await shown(page), await value(page, 'Herb')];
    },
    expected: ['Herb', true, '/thyme', '', '/', ''],
  },
  {
    name: 'a press right after typing acts on all of it',
    source: pantry(),
    slow: 150,
    async use({ page, settle }) {
      await page.getByLabel('Herb', { exact: true }).click();
      await page.keyboard.type('fennel', { delay: 10 });
      await page.getByText('Add', { exact: true }).click();
      await settle();
      return [await value(page, 'Herb'), await shown(page)];
    },
    expected: ['', '/fennel'],
  },
  {
    name: 'a text that cannot be drawn stays while it is typed and is undone once it is left',
    source: answer(
      'const [w, setW] = useState("5")',
      `<stack><input type="text" label="Place" value={w} onChange={setW} /><svg width={90} height={9} label="S"><circle cx={Number(w)} cy={4} r={3} fill="ink" /></svg><text>{"at " + w}</text></stack>`
    ),
    async use({ page, settle }) {
      const field = page.getByLabel('Place', { exact: true });
      const note = () => page.locator('.tp-answer-ui__notice[data-shown]').count();
      await field.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('x', { delay: 20 });
      await settle();
      const seen = [await field.inputValue(), await shown(page), await note()];
      await field.blur();
      await settle();
      return [...seen, await field.inputValue(), await note()];
    },
    expected: ['x', '5', 0, '5', 1],
  },
  {
    name: 'a limit keeps whole characters and the words around them',
    source: pantry('setWord', 'maxLength={7}'),
    async use({ page, settle }) {
      const field = page.getByLabel('Herb', { exact: true });
      await field.click();
      await page.keyboard.type('mint', { delay: 20 });
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.insertText('👩‍👩‍👧');
      await settle();
      const whole = await field.inputValue();
      await page.keyboard.insertText('😀éé');
      await settle();
      return [whole, await field.inputValue(), await caret(page), await shown(page)];
    },
    expected: ['mint', 'min😀ét', 6, 'min😀ét/'],
  },
  {
    name: 'composing is not disturbed by frames, a limit or its own Enter',
    source: pantry('(t) => setWord(t.toUpperCase())', 'maxLength={4}'),
    only: 'chromium',
    slow: 60,
    async use({ page, settle }) {
      await page.getByLabel('Herb', { exact: true }).click();
      const ime = await page.context().newCDPSession(page);
      const seen: unknown[] = [];
      for (const text of ['b', 'bo', 'boh', 'bohe', 'bohec']) {
        await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
        await page.waitForTimeout(150);
        seen.push(await value(page, 'Herb'));
      }
      await ime.send('Input.insertText', { text: '薄荷' });
      await settle();
      seen.push(await value(page, 'Herb'), await shown(page));
      await page.keyboard.press('Enter');
      await settle();
      return [...seen, await shown(page)];
    },
    expected: ['b', 'bo', 'boh', 'bohe', 'bohec', '薄荷', '薄荷/', '/薄荷'],
  },
  {
    name: 'a field on a phone is big enough to touch and does not zoom',
    source: pantry(),
    touch: true,
    async use({ page }) {
      const field = page.getByLabel('Herb', { exact: true });
      const { width = 0, height = 0 } = (await field.boundingBox()) ?? {};
      return [
        await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 16),
        // Beside its button, and most of the line.
        width >= 180,
        height >= 44,
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      ];
    },
    expected: [true, true, true, false],
  },
  {
    name: 'a key for every letter wraps on a phone and stays big enough to touch',
    source: answer(
      'const [w, setW] = useState("")',
      `<stack><row>{"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((c) => <button onPress={() => setW(w + c)}>{c}</button>)}</row><text>{"at " + w}</text></stack>`
    ),
    touch: true,
    async use({ page, settle }) {
      const least = await page.locator('button').evaluateAll((all) =>
        Math.min(...all.flatMap((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]))
      );
      for (const c of ['O', 'A', 'K']) await page.getByText(c, { exact: true }).tap();
      await settle();
      // None of so many leads: they are all alike.
      const looks = await page.locator('button').evaluateAll((all) =>
        new Set(all.map((el) => getComputedStyle(el).backgroundColor)).size
      );
      return [least >= 44, looks, await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), await shown(page)];
    },
    expected: [true, 1, false, 'OAK'],
  },
];
/** Collect where the first circle is drawn until `watched` is called. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const own = window as never as { seen: Set<string>; timer: number };
    own.seen = new Set([document.querySelector('circle')?.getAttribute('cx') ?? 'none']);
    own.timer = window.setInterval(
      () => own.seen.add(document.querySelector('circle')?.getAttribute('cx') ?? 'none'),
      5
    );
  });
const watched = (page: Page) =>
  page.evaluate(() => {
    const own = window as never as { seen: Set<string>; timer: number };
    clearInterval(own.timer);
    return [...own.seen].map(Number);
  });
const split = (kind: string) =>
  answer(
    'const [list, setList] = useState([12, 8, 4])',
    `<stack><chart kind="${kind}" label="Day" unit="h" labels={["A", "B", "C"]} values={list} total={24} step={1} onChange={(i, v, all) => setList(all)} /><text>{"at " + list.join()}</text></stack>`
  );
const mover = answer(
  'const [x, setX] = useState(20); const [y, setY] = useState(20)',
  `<stack><button onPress={() => setX(x + 240)}>Go</button><svg width={300} height={100} label="Board"><line x1={0} y1={y} x2={300} y2={y} stroke="ink" /><circle cx={x} cy={y} r={14} label="Ball" fill="signal" dragX={[20, 280]} onDrag={a => setX(Math.round(a))} /></svg><text>{"at " + x}</text></stack>`
);
// Wide enough to be under the pointer wherever it is between its two places.
const glider = answer(
  'const [x, setX] = useState(60)',
  `<stack><row><button onPress={() => setX(60)}>Back</button><button onPress={() => setX(240)}>Go</button></row><svg width={300} height={120} label="Board"><circle cx={x} cy={60} r={50} label="Ball" fill="signal" dragX={[50, 250]} onDrag={a => setX(a)} /><text x={x} y={110} fill="ink">Name</text></svg><text>{"at " + x}</text></stack>`
);
/** Middles, in pixels from the left: the points, and the names below them. */
const below = (page: Page) =>
  page.locator('.plot').evaluate((plot) => {
    const points = [...plot.querySelectorAll('.handle')].map((el) => el.getBoundingClientRect());
    return [...plot.querySelectorAll('.axis span')].map((el) => {
      const { left, right } = el.getBoundingClientRect();
      const near = points.map((p) => Math.min(...[left, right, (left + right) / 2].map((x) => Math.abs(x - (p.left + p.right) / 2))));
      return el.textContent + ' ' + 'ABC'[near.indexOf(Math.min(...near))] + (Math.min(...near) < 2 ? '' : ' far');
    });
  });
const dial = answer(
  'const [n, setN] = useState(0)',
  `<stack><svg width={320} height={200} label="Dial">
  <sector cx={160} cy={100} r={90} from={0} to={90} fill="tint" label="First" onPress={() => setN(1)} />
  <sector cx={160} cy={100} r={90} from={90} to={360} fill="muted" label="Second" onPress={() => setN(2)} /></svg><text>{"at " + n}</text></stack>`
);
const cases: Case[] = [
  ...words,
  {
    name: 'a choice fits during resize and keeps focus when it becomes a list',
    source: answer('const [mode, setMode] = useState("Name and date")',
      `<choice label="Sort" options={["Recently changed", "Name and date", "Most popular"]} value={mode} onChange={setMode} />`),
    async use({ page, settle }) {
      const radio = page.getByRole('radio', { name: 'Name and date' });
      await radio.focus();
      // Check the same frame as the resize, before the observer swaps the controls.
      const fits = await page.locator('.tp-answer-ui-view').evaluate((host) => {
        (host as HTMLElement).style.width = '288px';
        return host.scrollWidth <= host.clientWidth;
      });
      await settle();
      const list = page.getByRole('combobox', { name: 'Sort' });
      const selected = await list.evaluate((el) =>
        el === document.activeElement && (el as HTMLSelectElement).selectedOptions[0].text === 'Name and date');
      await page.locator('.tp-answer-ui-view').evaluate((host) => (host as HTMLElement).style.removeProperty('width'));
      await settle();
      return [fits, selected, await radio.evaluate((el) => el === document.activeElement)];
    },
    expected: [true, true, true],
  },
  {
    name: 'the timeline handle and focus ring fit at both endpoints',
    source: answer('const [at, setAt] = useState(150)', `<timeline label="Delay" unit="ms"
      mark={at} step={1} onMark={setAt} spans={[["Request",0,300]]} />`),
    async use({ page, settle }) {
      const slider = page.getByRole('slider', { name: 'Delay' });
      const results = [];
      for (const width of [320, 700]) {
        await page.setViewportSize({ width, height: 640 });
        for (const key of ['Home', 'End']) {
          await slider.press(key);
          await settle();
          results.push(await slider.inputValue(), await page.locator('.timeline-knob').evaluate((knob) => {
            const plot = knob.closest('.timeline-plot');
            if (!plot) throw Error('Missing timeline plot');
            const room = plot.getBoundingClientRect();
            const box = knob.getBoundingClientRect();
            const style = getComputedStyle(knob);
            const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
            return box.width > 0 && box.left - ring >= room.left && box.right + ring <= room.right &&
              box.top - ring >= room.top && plot.scrollWidth <= plot.clientWidth;
          }));
        }
      }
      return results;
    },
    expected: ['0', true, '300', true, '0', true, '300', true],
  },
  {
    name: 'the last timeline readout fits even while the card changes width',
    source: answer('', `<timeline label="Requests" unit="ms" mark={300}
      spans={[["Request",0,300],["Results written",300,300]]} />`),
    async use({ page }) {
      await page.setViewportSize({ width: 320, height: 640 });
      return page.locator('.timeline-here').evaluate(async (el) => {
        const plot = el.closest('.timeline-plot');
        if (!plot) throw Error('Missing timeline plot');
        await new Promise((resolve) => requestAnimationFrame(resolve));
        // Resizing remeasures the readout. Even the first frame must fit.
        for (const animation of el.getAnimations()) animation.currentTime = 0;
        const box = el.getBoundingClientRect();
        const room = plot.getBoundingClientRect();
        return [el.textContent?.includes('Results written'), box.left >= room.left && box.right <= room.right + 1];
      });
    },
    expected: [true, true],
  },
  {
    name: 'both distribution views use the raw observations on a small screen',
    source: answer(
      'const [width, setWidth] = useState(5)',
      `<input type="range" label="Bin width" min={1} max={5} step={1} value={width} onChange={setWidth} />
      <distribution label="Books" kind="histogram" values={[0,3,4,5,5,6,9,10,12,14]} width={width} start={0} />
      <distribution label="Scores" kind="box" values={[1,2,3,4,5,6,7,20]} />`
    ),
    async use({ page, settle }) {
      await page.setViewportSize({ width: 320, height: 640 });
      const control = page.getByRole('slider', { name: 'Bin width' });
      const counts = () => page.locator('.dist-count').allTextContents();
      const initial = await counts();
      await control.press('ArrowLeft');
      await control.press('ArrowLeft');
      await settle();
      return [initial, await counts(), await page.locator('.dist-stat').allTextContents(),
        await page.locator('.dist-outlier').count(), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)];
    },
    expected: [['3', '4', '3'], ['1', '4', '1', '2', '2'], ['Q1 2.5', 'Median 4.5', 'Q3 6.5'], 1, true],
  },
  {
    name: 'a signed scale keeps keyboard focus and updates equal wholes and line notes on a narrow RTL page',
    rtl: true,
    source: answer(
      x,
      `<numberline label="Offset" min={-3} max={2} step={1} ticks={[[0,"Zero"]]}
        interval={[-2,1,x > 0 ? "(]" : "[)"]} mark={x} onMark={setX} />
      <strip fractions={[["Thirds",x + 3,3],["Half",1,2]]} />
      <code start={40} lines={["n = x + 3","print(n)"]} notes={[[41,"Prints " + (x + 3)]]} />`
    ),
    async use({ page, settle }) {
      await page.setViewportSize({ width: 320, height: 640 });
      const slider = page.getByRole('slider', { name: 'Offset' });
      await slider.focus();
      const inspect = () => slider.evaluate((input) => {
        const axis = document.querySelector('.nl-track')?.getBoundingClientRect();
        if (!axis) throw Error('The number line was not drawn');
        const x = Number(input.getAttribute('aria-valuetext'));
        const wholes = [...document.querySelectorAll('.strip-whole')];
        const width = wholes[0].getBoundingClientRect().width;
        const positions = [x, 0, x > 0 ? -2 : 1, x > 0 ? 1 : -2];
        if (axis.width < 100 || ['.nl-cursor', '.nl-point', '.nl-open', '.nl-closed'].some((name, i) => {
          const mark = document.querySelector(name)?.getBoundingClientRect();
          if (!mark) throw Error('Missing ' + name);
          return Math.abs(mark.left + mark.width / 2 - axis.left - (positions[i] + 3) * axis.width / 5) >= 2;
        }))
          throw Error('The cursor, tick or interval end is off its position');
        if (width < 40 || wholes.some((el) => Math.abs(el.getBoundingClientRect().width - width) > 1))
          throw Error('The two fractions use different scales');
        if (document.activeElement !== input || document.documentElement.scrollWidth > innerWidth)
          throw Error('Lost focus or overflowed the viewport');
        return [
          input.getAttribute('aria-valuetext'), document.querySelector('.nl-bounds')?.textContent,
          wholes.map((el) => el.querySelectorAll('.strip-filled').length),
          document.querySelector('.listing-note')?.textContent,
        ];
      });
      const snapshots = [await inspect()];
      for (const key of ['ArrowRight', 'End', 'Home']) {
        await page.keyboard.press(key);
        await settle();
        snapshots.push(await inspect());
      }
      return snapshots;
    },
    expected: [
      ['0', '[-2, 1)', [3, 1], 'Prints 3'],
      ['1', '(-2, 1]', [3, 1, 1, 0], 'Prints 4'],
      ['2', '(-2, 1]', [3, 2, 1, 0], 'Prints 5'],
      ['-3', '[-2, 1)', [0, 1], 'Prints 0'],
    ],
  },
  {
    name: 'one arrow reaches the upper bound from an off-grid point',
    source: answer(
      'const [x, setX] = useState(0.98)',
      '<numberline label="Point" min={0} max={1} step={0.1} mark={x} onMark={setX} />'
    ),
    async use({ page, settle }) {
      const slider = page.getByRole('slider', { name: 'Point' });
      const values = [await slider.getAttribute('aria-valuetext')];
      for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
        await slider.press(key);
        await settle();
        values.push(await slider.getAttribute('aria-valuetext'));
      }
      return values;
    },
    expected: ['0.98', '1', '0.9', '0', '1'],
  },
  ...(['bar', 'line'] as const).flatMap((kind) =>
    ([[], ['touch'], ['touch', 'rtl']] as string[][]).map(
      (on): Case => ({
        name: `parts of a total on a ${kind} chart ${on.join(' ')}`,
        source: split(kind),
        touch: on.includes('touch'),
        rtl: on.includes('rtl'),
        async use({ page, pull, settle }) {
          const plot = await page.locator(kind === 'bar' ? '.track' : '.field').first().boundingBox();
          if (!plot) throw Error('Not drawn');
          const by = (share: number): [number, number] =>
            kind === 'bar' ? [plot.width * share, 0] : [0, -plot.height * share];
          // As far as the pointer went: 6 of 24, or of 30 on the axis. The others keep their shares.
          await pull('A, Day', by(kind === 'bar' ? 0.25 : 0.2));
          const first = await shown(page);
          // The part set before stays, as long as the last one has enough.
          await page.getByLabel('B, Day', { exact: true }).focus();
          for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp');
          await settle();
          const second = await shown(page);
          await page.keyboard.press('End');
          await settle();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
          return [first, second, await shown(page), await page.locator('figcaption span').innerText(), wide];
        },
        expected: ['18,4,2', '18,6,0', '0,24,0', 'Total 24 h', false],
      })
    )
  ),
  {
    name: 'a press moves a shape to its new place, and a drag does not wait',
    source: mover,
    async use({ page, settle, pull }) {
      await watch(page);
      await page.getByRole('button', { name: 'Go' }).click();
      await settle();
      // A settled worker can still have animation frames pending in Firefox.
      // Finish measuring the press before sampling the drag's integer positions.
      await page.waitForFunction(() => document.querySelector('circle')?.getAttribute('cx') === '260', undefined, { timeout: 3000 });
      const way = (await watched(page)).filter((x) => x > 20 && x < 260);
      const { height } = (await page.getByLabel('Board').boundingBox()) ?? { height: 0 };
      await watch(page);
      await pull('Ball', [-2 * height, 0]);
      const held = await watched(page);
      return [way.length > 2, held.every(Number.isInteger), await shown(page)];
    },
    expected: [true, true, '60'],
  },
  ...[false, true].map(
    (touch): Case => ({
      name: `a shape on its way stops under the ${touch ? 'finger' : 'mouse'} and follows it from there`,
      source: glider,
      touch,
      async use({ page, settle }) {
        const board = await page.getByLabel('Board').boundingBox();
        if (!board) throw Error('Not drawn');
        const unit = Math.min(board.width / 300, board.height / 120);
        const place = async () => {
          const [ball, name] = await page.evaluate(() => [document.querySelector('circle')?.getAttribute('cx'), document.querySelector('svg text')?.getAttribute('x')].map(Number));
          return { ball, name };
        };
        // Where the ball was when the press landed on it, or 0 when it landed on the board.
        await page.evaluate(() => addEventListener('pointerdown', (e) => {
          const ball = (e.target as Element).closest('circle');
          (window as never as { caught: number }).caught = Number(ball?.getAttribute('cx'));
        }, true));
        const finger = touch ? await page.context().newCDPSession(page) : undefined;
        const at = [0, board.y + board.height / 2];
        const point = async (type: 'touchStart' | 'touchMove' | 'touchEnd') => {
          if (finger) await finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at[0], y: at[1] }] });
          else if (type === 'touchEnd') await page.mouse.up();
          else {
            await page.mouse.move(at[0], at[1]);
            if (type === 'touchStart') await page.mouse.down();
          }
        };
        const seen: unknown[] = [];
        for (const by of [0, -40]) {
          let caught = 0;
          // A busy computer can miss the whole way, or press where the ball no longer is.
          for (let tries = 0; tries < 12 && !(caught > 62 && caught < 238); tries++) {
            if (tries) await point('touchEnd');
            await settle();
            await page.getByText('Back', { exact: true }).click();
            await settle();
            await page.getByText('Go', { exact: true }).click();
            await page.waitForFunction(() => Number(document.querySelector('circle')?.getAttribute('cx')) > 65);
            const { ball } = await place();
            at[0] = board.x + (board.width - 300 * unit) / 2 + Math.min(240, ball + 30) * unit;
            await point('touchStart');
            caught = await page.evaluate(() => (window as never as { caught: number }).caught);
          }
          await page.waitForTimeout(300);
          const held = await place();
          for (let i = 0; i < 8 && by; i++) {
            at[0] += (by * unit) / 8;
            await point('touchMove');
            await page.waitForTimeout(30);
          }
          await settle();
          if (by) seen.push(Math.abs((await place()).ball - caught - by) <= 1);
          await point('touchEnd');
          await settle();
          const { ball, name } = await place();
          seen.push([held.ball === caught, held.name === caught, Math.abs(ball - caught - by) <= 1, name === ball, String(ball) === (await shown(page))]);
        }
        return seen;
      },
      expected: [Array(5).fill(true), true, Array(5).fill(true)],
    })
  ),
  ...[false, true].map(
    (rtl): Case => ({
      name: `the names, points and keys of a chart agree${rtl ? ', right to left' : ''}`,
      source: chart('line'),
      rtl,
      async use({ page, settle }) {
        const point = page.locator('.handle').nth(1);
        const names = await below(page);
        const before = (await point.boundingBox())?.y ?? 0;
        const seen: unknown[] = [];
        for (const key of ['ArrowRight', 'ArrowUp', 'ArrowLeft']) {
          await page.getByLabel('B, Hours', { exact: true }).press(key);
          await settle();
          seen.push(await shown(page));
        }
        return [names, ...seen, ((await point.boundingBox())?.y ?? 0) < before];
      },
      // The ends come first. The names between them follow, where they have room.
      expected: [['A A', 'C C', 'B B'], '2,6,8', '2,7,8', '2,6,8', true],
    })
  ),
  ...[false, true].map(
    (rtl): Case => ({
      name: `an arrow key moves the grip of a bar the way it points${rtl ? ', right to left' : ''}`,
      source: chart('bar'),
      rtl,
      async use({ page, settle }) {
        const place = async () => {
          const [grip, bar, track] = await Promise.all(['.grip', '.track span', '.track'].map((s) => page.locator(s).first().boundingBox()));
          if (!grip || !bar || !track) throw Error('Not drawn');
          return { grip: grip.x + grip.width / 2, end: bar.x + bar.width, start: Math.abs(bar.x - track.x) < 2 };
        };
        const from = await place();
        await page.getByLabel('A, Hours', { exact: true }).press('ArrowRight');
        await settle();
        const right = await place();
        const value = await shown(page);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        await settle();
        const left = await place();
        return [value, await shown(page), right.grip > from.grip, left.grip < from.grip, from.start, Math.abs(right.grip - right.end) < 2];
      },
      expected: ['3,5,8', '1,5,8', true, true, true, true],
    })
  ),
  {
    name: 'a shape stands still for a reader who prefers less motion',
    source: mover,
    async use({ page, settle }) {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await watch(page);
      await page.getByRole('button', { name: 'Go' }).click();
      await settle();
      return watched(page);
    },
    expected: [20, 260],
  },
  ...[false, true].map(
    (rtl): Case => ({
      name: `the parts of a dial are where they look${rtl ? ', right to left' : ''}`,
      source: dial,
      rtl,
      touch: rtl,
      async use({ page, settle }) {
        const box = await page.getByLabel('Dial').boundingBox();
        if (!box) throw Error('Not drawn');
        const unit = Math.min(box.width / 320, box.height / 200);
        const seen: unknown[] = [];
        for (const [x, y] of [[40, -40], [-40, -40], [40, 40]]) {
          await page.mouse.click(box.x + box.width / 2 + x * unit, box.y + box.height / 2 + y * unit);
          await settle();
          seen.push(await shown(page));
        }
        await page.getByRole('button', { name: 'First' }).press('Enter');
        await settle();
        return [...seen, await shown(page)];
      },
      expected: ['1', '2', '2', '1'],
    })
  ),
  ...(['bar', 'line'] as const).flatMap((kind) =>
    [false, true].map(
      (clamped): Case => ({
        name: `keys on a ${kind} chart after a value it ${clamped ? 'limits' : 'cannot draw'}`,
        source: answer(
          'const [list, setList] = useState([2, 5, 8])',
          `<stack><chart kind="${kind}" label="Hours" labels={["A", "B", "C"]} values={list} min={0} max={10} onChange={(i, v) => setList(list.map((n, k) => k === i ? ${clamped ? 'Math.min(v, 6)' : 'v'} : n))} />
          ${never('list[1] > 6')}<text>{"at " + list.join()}</text></stack>`
        ),
        async use({ page, settle }) {
          const slider = page.getByLabel('B, Hours', { exact: true });
          await slider.focus();
          const seen: unknown[] = [];
          for (const key of ['ArrowUp', 'End', 'ArrowDown']) {
            await page.keyboard.press(key);
            await settle();
            seen.push(await shown(page), await slider.inputValue());
          }
          return seen;
        },
        expected: ['2,6,8', '6', '2,6,8', '6', '2,5,8', '5'],
      })
    )
  ),
  ...(['bar', 'line'] as const).flatMap((kind) =>
    [false, true].map(
      (touch): Case => ({
        name: `the note leaves a held value of a ${kind} chart in sight, by ${touch ? 'finger' : 'mouse'}`,
        source: answer(
          'const [list, setList] = useState(Array.from({ length: 16 }, () => 5))',
          `<stack><chart kind="${kind}" label="Hours" labels={list.map((n, i) => "D" + (i + 1))} values={list} min={0} max={10} onChange={(i, v) => setList(list.map((n, k) => k === i ? v : n))} />${never('Math.max(...list) > 5')}</stack>`
        ),
        touch,
        height: 420,
        async use({ page, pull }) {
          await page.addStyleTag({ content: 'body{padding-top:500px}' });
          const seen: unknown[] = [];
          for (const n of [1, 9, 16]) {
            const input = page.getByLabel(`D${n}, Hours`, { exact: true });
            // As low in the window as it goes.
            await input.evaluate((el) =>
              scrollBy(0, (el.parentElement?.getBoundingClientRect().bottom ?? 0) + 8 - innerHeight)
            );
            await pull(`D${n}, Hours`, kind === 'bar' ? [60, 0] : [0, -50]);
            const row = kind === 'bar' ? '.bar-row' : '.handle';
            seen.push(await beside(page, `${row}:focus-within`, `${row}:focus-within :is(.grip, .dot)`));
          }
          return seen;
        },
        expected: ['beside it', 'beside it', 'beside it'],
      })
    )
  ),
  ...[false, true].map(
    (touch): Case => ({
      name: `the note leaves a held shape in sight, by ${touch ? 'finger' : 'mouse'}`,
      source: answer(
        'const [y, setY] = useState(30)',
        `<stack><svg width={300} height={300} label="Board"><circle cx={150} cy={y > 120 ? 99999 : y} r={15} label="Ball" fill="ink" dragY={[15, 285]} onDrag={(a, b) => setY(b)} /></svg></stack>`
      ),
      touch,
      height: 260,
      async use({ page, pull }) {
        // A wide column shows the board larger. The refusal comes before the mouse leaves the window.
        await pull('Ball', [0, 225]);
        return beside(page, 'circle');
      },
      expected: 'beside it',
    })
  ),
  {
    name: 'typing',
    source: answer(
      'const [loan, setLoan] = useState(0); const [extra, setExtra] = useState(0); const [cap, setCap] = useState(0)',
      `<stack>
      {loan > 0 && <input type="number" label="Extra" value={extra} onChange={setExtra} />}
      <input type="number" label="Loan" value={loan} onChange={setLoan} />
      {loan > 20 && <text>Thanks</text>}
      <input type="number" label="Cap" value={cap} onChange={v => setCap(Math.min(v, 10))} />
      <input type="number" label="Minutes" step={15} value={extra} onChange={setExtra} />
    </stack>`
    ),
    async use({ page, settle, type }) {
      await type('Loan', '250');
      const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      await type('Cap', '45');
      await page.keyboard.press('Enter');
      await page.getByLabel('Minutes', { exact: true }).click();
      await settle();
      await page.keyboard.press('ArrowUp');
      await settle();
      return [focused, await value(page, 'Loan'), await value(page, 'Cap'), await value(page, 'Minutes')];
    },
    expected: ['Loan', '250', '10', '15'],
  },
  {
    name: 'decimal and caret in a moved grid',
    source: answer(
      x,
      `<stack>{x > 0 && <text>Thanks</text>}<grid columns={2}><input type="number" label="X" step={0.1} value={x} onChange={setX} /><text>x</text></grid></stack>`
    ),
    async use({ page, settle, type }) {
      await type('X', '1.');
      await page.keyboard.type('5');
      await settle();
      const decimal = await value(page, 'X');
      await type('X', '0');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('25');
      await page.keyboard.press('ArrowLeft');
      await settle();
      await page.keyboard.type('7');
      await settle();
      return [decimal, await value(page, 'X')];
    },
    expected: ['1.5', '275'],
  },
  ...[false, true].map((custom) => ({
    name: custom ? 'dragging a custom range' : 'dragging a range',
    source: answer(x, `<stack>{x > 30 && <text>Past</text>}${custom ? slider : `<row>${slider}</row>`}<text>{"at " + x}</text></stack>`),
    custom,
    use: async ({ page, drag }: Use) => {
      await drag('X');
      return [await value(page, 'X'), await page.locator('.primitive-view').getByText(/^at \d/).textContent()];
    },
    expected: ['100', 'at 100'],
  })),
  ...[false, true].map((custom) => ({
    name: `dragging a ${custom ? 'custom ' : ''}range past what the answer draws`,
    source: answer(x, `<stack>${slider}<metric label="Half" value={x / 2} /><svg width={90} height={9} label="S"><circle cx={x > 40 ? 99999 : x} cy={4} r={3} fill="ink" /></svg></stack>`),
    custom,
    async use({ page, drag, settle }: Use) {
      const box = () => page.evaluate(() => document.body.scrollHeight);
      const before = await box();
      await drag('X');
      await page.waitForTimeout(1000);
      const at = await value(page, 'X');
      const notice = page.locator('.tp-answer-ui__notice[data-shown]');
      const text = await notice.innerText();
      const said = await page.evaluate(() => (window as never as Host).said);
      // A key is another change, even while the text of the drag is there.
      await page.getByRole('slider', { name: 'X' }).press('End');
      // As with drag(), wait for the worker reply before timing the live region.
      await settle();
      await page.waitForTimeout(1000);
      const again = await page.evaluate(() => (window as never as Host).said);
      return [
        Number(at) <= 40,
        text === `That doesn't work here, so it went back to ${at}.`,
        // With the result, which has changed as well. The second time it has not.
        said.length === 1 && said[0] === `${text} Half: ${Number(at) / 2}`,
        again.length === 2 && again[1].trim() === text,
        (await box()) === before,
      ];
    },
    expected: [true, true, true, true, true],
  })),
  {
    name: 'dragging a drawn handle',
    source: answer(
      x,
      `<stack>{x > 100 && <text>Past</text>}<svg width={300} height={60} label="Board">{x > 60 && <line x1={0} y1={5} x2={9} y2={5} stroke="ink" />}<circle label="Handle" cx={x} cy={30} r={12} fill="signal" onPointer={(px, py, phase) => setX(px)} /></svg><text>{"at " + x}</text></stack>`
    ),
    async use({ page, drag }) {
      await drag('Handle');
      const at = Number((await page.locator('.primitive-view').getByText(/^at \d/).textContent())?.slice(3));
      return at > 270 || at;
    },
    expected: true,
  },
  {
    // The text pushes the drawing down, which must not pull the shape back up.
    name: 'a shape past a line that appears above it',
    source: upright,
    async use({ page, pull }) {
      const { height } = (await page.getByLabel('Board').boundingBox()) ?? { height: 0 };
      await pull('Moon', [40, (-50 * height) / 100], [3, 4]);
      return [await shown(page), await flips(page)];
    },
    expected: ['40', 1],
  },
  {
    name: 'every press of a key on a shape counts',
    source: upright,
    async use({ page, settle }) {
      await page.getByLabel('Moon').focus();
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
      await settle();
      const steps = await shown(page);
      await page.keyboard.press('End');
      await settle();
      return [steps, await shown(page), await page.getByRole('slider', { name: 'Moon' }).getAttribute('aria-valuetext')];
    },
    expected: ['85', '10', '100%'],
  },
  {
    name: 'a card anywhere, and never off the board',
    source: board,
    async use({ page, pull }) {
      // As high as a drawing gets, with room at its sides.
      const { height } = (await page.getByLabel('Board').boundingBox()) ?? { height: 0 };
      await pull('Card', [height, height / 5]);
      const there = await shown(page);
      await pull('Card', [height * 1.6, height]);
      return [there, await shown(page)];
    },
    expected: ['130,50', '270,80'],
  },
  ...(['bar', 'line'] as const).map(
    (kind): Case => ({
      name: `a value of a ${kind} chart`,
      source: chart(kind),
      async use({ page, pull, settle }) {
        const plot = await page.locator(kind === 'bar' ? '.track' : '.field').first().boundingBox();
        if (!plot) throw Error('Not drawn');
        await pull('B, Hours', kind === 'bar' ? [plot.width * 0.4, 9] : [30, -plot.height * 0.4], kind === 'bar' ? [4, 2] : [2, 3]);
        const pulled = [await shown(page), await flips(page)];
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await settle();
        await page.getByLabel('C, Hours', { exact: true }).focus();
        await page.keyboard.press('Home');
        await settle();
        return [...pulled, await shown(page)];
      },
      expected: ['2,9,8', 1, '2,7,0'],
    })
  ),
  ...[false, true].map(
    (touch): Case => ({
      name: `a shape to press beside one to drag, by ${touch ? 'finger' : 'mouse'} and key`,
      source: lamp,
      touch,
      async use({ page, pull, settle }) {
        const button = page.getByRole('button', { name: 'Lamp' });
        await (touch ? button.tap() : button.click());
        await button.press('Enter');
        await settle();
        const pressed = await shown(page);
        const { width } = (await page.getByLabel('Board').boundingBox()) ?? { width: 0 };
        // Drawn as wide as the page allows, up to a height.
        const unit = Math.min(width / 300, 3.3);
        await pull('Ball', [100 * unit, 0]);
        await page.keyboard.press('ArrowRight');
        await settle();
        return [pressed, await shown(page)];
      },
      expected: ['50,2', '151,2'],
    })
  ),
  ...(['bar', 'line'] as const).map(
    (kind): Case => ({
      name: `the scale of a ${kind} chart stands still at its top`,
      source: chart(kind, ''),
      async use({ page, pull }) {
        const plot = await page.locator(kind === 'bar' ? '.track' : '.field').first().boundingBox();
        if (!plot) throw Error('Not drawn');
        const by: [number, number] = kind === 'bar' ? [plot.width * 0.5, 0] : [0, -plot.height * 0.5];
        await pull('C, Hours', by);
        const top = await shown(page);
        await pull('C, Hours', [-by[0] * 0.8, -by[1] * 0.8]);
        return [top, await shown(page), await page.getByLabel('C, Hours', { exact: true }).getAttribute('max')];
      },
      expected: ['2,5,10', '2,5,6', '10'],
    })
  ),
  {
    name: 'a finger beside a small shape',
    source: upright,
    touch: true,
    async use({ page, pull }) {
      const { height } = (await page.getByLabel('Board').boundingBox()) ?? { height: 0 };
      await pull('Moon', [0, (-50 * height) / 100], [20, 0]);
      return [await shown(page), await page.evaluate(() => scrollY)];
    },
    expected: ['40', 0],
  },
  ...(['bar', 'line'] as const).map(
    (kind): Case => ({
      name: `a finger on a ${kind} chart moves a value or the page`,
      source: chart(kind),
      touch: true,
      async use({ page, pull }) {
        const plot = await page.locator(kind === 'bar' ? '.track' : '.field').first().boundingBox();
        if (!plot) throw Error('Not drawn');
        await pull('A, Hours', kind === 'bar' ? [plot.width * 0.3, 0] : [0, -plot.height * 0.3], kind === 'bar' ? [0, 0] : [0, 12]);
        const moved = [await shown(page), await page.evaluate(() => scrollY)];
        // A swipe over a bar, or beside a point, reads on down the page.
        const swipes: [number, number][] =
          kind === 'bar' ? [0, -0.3, -0.7].map((x) => [plot.width * x, 0]) : [[-60, 0]];
        let least = Infinity;
        for (const from of swipes)
          for (const aside of [0, 2, 30]) {
            await page.evaluate(() => scrollTo(0, 0));
            await pull('C, Hours', [aside, -90], from);
            least = Math.min(least, await page.evaluate(() => scrollY));
          }
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        return [...moved, await shown(page), least > 20, wide];
      },
      expected: ['5,5,8', 0, '5,5,8', true, false],
    })
  ),
  ...(['bar', 'line'] as const).flatMap((kind) =>
    [false, true].map(
      (touch): Case => ({
        name: `sliding along a ${kind} chart, by ${touch ? 'finger' : 'mouse'} and key`,
        source: answer(
          'const [at, setAt] = useState(0)',
          `<chart kind="${kind}" label="Left" unit="h" labels={["A","B","C","D","E"]} values={[9,7,5,3,1]} mark={at} onMark={setAt} /><text>{"at " + at}</text>`
        ),
        touch,
        async use({ page, pull, settle }) {
          const plot = await page.locator(kind === 'bar' ? '.bars' : '.field').boundingBox();
          if (!plot) throw Error('Not drawn');
          // From the middle to three quarters of the way along.
          await pull('Left', kind === 'bar' ? [0, plot.height * 0.2] : [plot.width * 0.25, 4]);
          const slid = await shown(page);
          await page.keyboard.press('ArrowLeft');
          await settle();
          const back = await shown(page);
          await page.keyboard.press('End');
          await settle();
          const wide = await page.evaluate(() => {
            // A row can hang outside the answer without reaching the page edge.
            const bars = document.querySelector('.bars');
            return document.documentElement.scrollWidth > innerWidth ||
              (bars !== null && bars.scrollWidth > bars.clientWidth);
          });
          return [slid, back, await shown(page), wide, await page.evaluate(() => scrollY)];
        },
        expected: ['3', '2', '4', false, 0],
      })
    )
  ),
  ...(['bar', 'line'] as const).map(
    (kind): Case => ({
      name: `the slider of a ${kind} chart whose mark never moves`,
      source: answer(
        'const [at, setAt] = useState(0)',
        `<chart kind="${kind}" label="Left" unit="h" labels={["A","B","C","D","E"]} values={[9,7,5,3,1]} mark={1} onMark={setAt} /><text>{"at " + at}</text>`
      ),
      async use({ page, settle }) {
        const slider = page.getByRole('slider', { name: 'Left' });
        const seen = [];
        for (let i = 0; i < 2; i++) {
          await slider.press('ArrowRight');
          await settle();
          seen.push(await slider.inputValue());
        }
        return seen;
      },
      expected: ['1', '1'],
    })
  ),
  ...[false, true].map(
    (touch): Case => ({
      name: `cards on a board, by ${touch ? 'finger' : 'mouse'} and key`,
      source: answer(
        'const [on, setOn] = useState([0,0,0,0,0,0,0,0])',
        '<grid columns={8}>{on.map((v, i) => <box label={"Seat " + (i + 1)} fill={v ? "#2f4b9b" : "tint"} onPress={() => setOn(on.map((o, j) => j === i ? 1 - o : o))}><text>{v ? "Taken" : "Free"}</text></box>)}</grid><text>{"at " + on.join("")}</text>'
      ),
      touch,
      async use({ page, settle }) {
        const seat = (n: number) => page.getByRole('button', { name: 'Seat ' + n });
        await (touch ? seat(2).tap() : seat(2).click());
        await settle();
        await seat(3).focus();
        await page.keyboard.press('Space');
        await settle();
        await page.keyboard.press('Enter');
        await settle();
        // Safari leaves buttons out of the Tab order unless asked.
        await seat(4).press('Enter');
        await settle();
        const { width = 0, height = 0 } = (await seat(1).boundingBox()) ?? {};
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        const named = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        return [await shown(page), named, width >= 24 && height >= 44, wide];
      },
      expected: ['01010000', 'Seat 4, Taken', true, false],
    })
  ),
];

const { outputFiles } = await build({
  stdin: {
    contents: `import { createAnswerUiView } from './src/view/dom';
      import { installAnswerUiStyles } from './src/view/styles';
      const mount = (slot, props) => {
        const input = document.createElement('input');
        const draw = (p) => { input.type = 'range'; input.min = p.min; input.max = p.max; input.setAttribute('aria-label', p.label); input.value = p.value; };
        draw(props); input.oninput = () => props.change(Number(input.value)); slot.append(input);
        return { update: draw, destroy: () => input.remove() };
      };
      installAnswerUiStyles();
      window.said = [];
      new MutationObserver((list) => { for (const { target } of list) if (target.className === 'tp-answer-ui__said') window.said.push(target.textContent); }).observe(document.body, { childList: true, subtree: true });
      window.start = (custom) => {
        installAnswerUiStyles();
        window.flips = 0;
        let past = false;
        new MutationObserver(() => {
          const now = document.body.textContent.includes('Past');
          if (now !== past) window.flips++;
          past = now;
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
        const host = document.body.appendChild(document.createElement('div'));
        const view = createAnswerUiView(host, custom ? { mountRange: mount } : undefined);
        window.draw = (frame, rejection) => view.render(frame, (n, code) => window.send(n, code), { rejection });
      };`,
    resolveDir: process.env['VIEW'] ?? resolve(import.meta.dirname, '..'),
  },
  bundle: true,
  write: false,
  format: 'iife',
});
type Host = {
  said: string[];
  start(custom: boolean): void;
  draw(frame: unknown, rejection?: unknown): void;
};
const engine = await createRuntime();

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function run(browser: Browser, { name, source, custom, touch, rtl, height = touch ? 600 : 720, slow = 40, use, expected }: Case) {
  const page = await browser.newPage(
    touch
      ? { viewport: { width: 320, height }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1280, height } }
  );
  const guest = engine.open();
  try {
    const programs = compileAnswerUi(source);
    const frame = programs.map((p) => guest.install(p)).at(-1);
    if (!frame) throw Error('No frame');
    let accepted: Frame = frame;
    let work = Promise.resolve();
    let busy = false;
    // The client's own queue: one edit at a time.
    const delivery = createFrameDelivery((f) => {
      work = work.then(() => page.evaluate((f) => (window as never as Host).draw(f), f));
    }, (reason) => {
      const f = accepted;
      work = work.then(() => page.evaluate(([f, r]) => (window as never as Host).draw(f, r), [f, reason] as const));
    });
    const pump = async () => {
      if (busy) return;
      busy = true;
      for (let edit = delivery.take(); edit; edit = delivery.take()) {
        await new Promise((r) => setTimeout(r, slow));
        const reply = guest.inputMessage(programs.length, ...edit) as Update | Rejection;
        if ('type' in reply) delivery.reject(reply);
        else accepted = mergeUpdate(accepted, reply);
        accepted = delivery.reconcile(accepted, true);
        delivery.publish(accepted);
      }
      busy = false;
    };
    await page.exposeFunction('send', (n: number, code: InputValue) => {
      delivery.enqueue(n, code);
      void pump();
    });
    await page.setContent('<!doctype html><meta name="viewport" content="width=device-width"><body' + (rtl ? ' dir="rtl"' : '') + ' style="margin:8px;font:15px system-ui"></body>');
    if (touch || height < 600) await page.addStyleTag({ content: 'body{padding-bottom:2000px}' });
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.evaluate((c) => (window as never as Host).start(c), !!custom);
    delivery.publish(frame);
    await work;
    const settle = async () => {
      await page.waitForTimeout(300);
      while (busy) await page.waitForTimeout(20);
      await work;
    };
    const result = await use({
      page,
      settle,
      async type(name, text) {
        await page.getByLabel(name, { exact: true }).click();
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.type(text, { delay: 90 });
        await settle();
      },
      async drag(name) {
        const box = await page.getByLabel(name, { exact: true }).boundingBox();
        if (!box) throw Error('Not drawn');
        const drawn = name === 'Handle';
        const board = (drawn && (await page.getByLabel('Board').boundingBox())) || box;
        const from = drawn ? box.x + box.width / 2 : box.x + 4;
        const to = drawn ? board.x + board.width - 1 : box.x + box.width + 20;
        // The control may move down while it is held, as it would for a person.
        const y = box.y + box.height / 2;
        await page.mouse.move(from + 2, y);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) {
          await page.mouse.move(from + ((to - from) * i) / 12, y);
          await page.waitForTimeout(60);
        }
        await page.mouse.up();
        await settle();
      },
      async pull(name, [dx, dy], [x, y] = [0, 0]) {
        // By its handle, where it has one: a bar ends somewhere in its track.
        const named = page.getByLabel(name, { exact: true });
        const grip = page.locator('.grip', { has: page.locator('xpath=following-sibling::input[@aria-label="' + name + '"]') });
        const box = await ((await grip.count()) ? grip : named).boundingBox();
        if (!box) throw Error('Not drawn');
        const from = [box.x + box.width / 2 + x, box.y + box.height / 2 + y];
        const finger = touch ? await page.context().newCDPSession(page) : undefined;
        const send = (type: string, to?: number[]) =>
          finger?.send('Input.dispatchTouchEvent', {
            type: type as 'touchMove',
            touchPoints: to ? [{ x: to[0], y: to[1] }] : [],
          });
        if (!finger) await page.mouse.move(from[0], from[1]);
        await (finger ? send('touchStart', from) : page.mouse.down());
        for (let i = 1; i <= 12; i++) {
          const to = [from[0] + (dx * i) / 12, from[1] + (dy * i) / 12];
          await (finger ? send('touchMove', to) : page.mouse.move(to[0], to[1]));
          await page.waitForTimeout(60);
        }
        await (finger ? send('touchEnd') : page.mouse.up());
        await settle();
      },
    }).catch((e: Error) => e.message.split('\n')[0]);
    if (!same(result, expected)) await leaveEvidence(page, name);
    return result;
  } finally {
    guest.dispose();
    await page.close();
  }
}
let bad = false;
await Promise.all(
  [chromium, webkit, firefox].map(async (type) => {
    let browser: Browser;
    try {
      browser = await type.launch();
    } catch (error) {
      // CI installs all three, so there a missing one is a failure.
      bad ||= !!process.env['CI'];
      console.log(process.env['CI'] ? 'FAIL' : 'skip', type.name(), 'did not start', String(error).split('\n')[0]);
      return;
    }
    for (const c of cases) {
      if ((c.touch || c.only) && type !== chromium) continue;
      const result = await run(browser, c).catch((e: Error) => e.message.split('\n')[0]);
      const ok = same(result, c.expected);
      bad ||= !ok;
      console.log(ok ? 'ok  ' : 'FAIL', type.name(), c.name, ok ? '' : JSON.stringify(result));
    }
    if (!(await checkFailures(browser))) bad = true;
    if (!(await checkAccent(browser))) bad = true;
    await browser.close();
  })
);
process.exit(bad ? 1 : 0);
