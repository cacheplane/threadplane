// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { compileAnswerUi } from '../compiler-api';
import { createFlashGuard } from '../flash';
import { acceptsViewInput } from '../primitives';
import { validateFrame, type Frame } from '../protocol';
import { createRuntime } from '../runtime';
import { viewChart, viewHandle, viewMark } from './codes';
import { createAnswerUiView } from './dom';
import { matchItems } from './match';
import { describePart, isPart, partSettings, tagParts } from './parts';
import { newResults } from './results';
import { describeFrame } from './settings-report';

// The nine tags that each draw one thing, in the page: the real compiler and
// guest give the frames, the view draws them, and what a person does there
// goes back to the guest as the page encodes it. What each draws in detail
// is in the spec beside its own file.
const engine = await createRuntime();
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })));
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
const itemsOf = (frame: Frame) => (frame.nodes as unknown as { items: ViewItem[] }[])[0].items;
function desk(body: string, state = 'const [n,setN]=useState(0)') {
  const guest = engine.open();
  // One stack inside the outer one, so that all of it is one view and each item has its place in it.
  const source = ':::jsx\nfunction Answer(){\n' + state + '\nreturn (<stack><stack>\n' + body + '\n</stack></stack>)\n}\n:::';
  let frame = compileAnswerUi(source).map((p) => guest.install(p)).at(-1) as Frame;
  validateFrame(frame);
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const sent: number[] = [];
  /** What the page sent and the host would not take. There should be none. */
  const refused: unknown[] = [];
  const frames = [frame];
  let off = false;
  const draw = () =>
    view.render(
      frame,
      (node, code) => {
        // As the bindings: what the host would not take never reaches the answer.
        if (typeof code !== 'number' || !acceptsViewInput(itemsOf(frame), code)) {
          refused.push(code);
          return;
        }
        sent.push(code);
        frame = guest.input(frame.revision, node, code);
        validateFrame(frame);
        frames.push(frame);
        draw();
      },
      { disabled: off }
    );
  draw();
  const all = <T extends Element = HTMLElement>(selector: string) => Array.from(host.querySelectorAll<T>(selector));
  return {
    host,
    sent,
    refused,
    frames,
    all,
    one: <T extends Element = HTMLElement>(selector: string) => {
      const el = host.querySelector<T>(selector);
      if (!el) throw Error('Missing ' + selector);
      return el;
    },
    /** The place of the nth item of a tag, which is where its input is sent from. */
    at: (tag: string, nth = 0) => itemsOf(frame).flatMap((p, i) => (p.tag === tag ? [i] : []))[nth],
    item: (which: string | number, nth = 0) =>
      typeof which === 'number' ? itemsOf(frame)[which] : itemsOf(frame).filter((p) => p.tag === which)[nth],
    frame: () => frame,
    disable(to: boolean) {
      off = to;
      draw();
    },
    /** What the page says aloud after the last thing a person did. */
    said: () => newResults(frames.at(-2) as Frame, frames.at(-1) as Frame),
    report: () => describeFrame(frame),
  };
}
function key(el: Element, name: string) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event;
}
function slide(input: HTMLInputElement, value: number) {
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const el = (d: ReturnType<typeof desk>, tag: string) => d.one(`[data-primitive="${tag}"]`);

describe('code', () => {
  test('is a listing with its lines, and nothing a person does to it reaches the answer', () => {
    const d = desk('<code label="src/pages.ts" language="ts" remove={[2]} add={[3]}>{`export function pages(total: number) {\n  return Math.floor(total / 10);\n  return Math.ceil(total / 10);\n}`}</code><button onPress={() => setN(n + 1)}>Again {n}</button>');
    const part = el(d, 'code');
    expect(part.tagName).toBe('DIV');
    expect(d.all('.listing-line')).toHaveLength(4);
    expect(d.all('.listing-text').map((line) => line.textContent?.replace(/\n$/, ''))).toEqual(d.item('code').lines);
    expect(d.one('.listing-name').textContent).toBe('src/pages.ts');
    // Another frame keeps the element and its lines.
    const lines = d.all('.listing-line');
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    expect(d.sent).toEqual([d.at('button') + 1]);
    expect(el(d, 'code')).toBe(part);
    expect(d.all('.listing-line')).toEqual(lines);
    // A reader hears where it is, what language, and what changed.
    expect(d.report().shows.join(' | ')).toContain('src/pages.ts');
    expect(describePart(d.item('code'))).toMatch(/src\/pages\.ts/);
    expect(partSettings(d.item('code'))).toEqual([]);
  });
});

describe('tokens', () => {
  const body = '<tokens label="METAR" parts={[["KBFI", "Station: Boeing Field"], [" ", ""], ["18012G22KT", "Wind from 180 at 12 kt, gusting 22", "warn"], [" ", ""], ["10SM", "Visibility 10 statute miles"]]} mark={n} onMark={setN} />';
  test('each part that means something is a button, and a press sends its place', () => {
    const d = desk(body);
    const part = el(d, 'tokens');
    const chips = d.all<HTMLButtonElement>('.tokens-row > button.token');
    expect(chips.map((chip) => chip.textContent)).toEqual(['KBFI', '18012G22KT', '10SM']);
    expect(d.one('.tokens-now').textContent).toContain('Station: Boeing Field');
    chips[1].focus();
    chips[1].click();
    expect(d.sent).toEqual([viewMark(d.at('tokens'), 2)]);
    expect(d.item('tokens').mark).toBe(2);
    expect(d.one('.tokens-now').textContent).toContain('Wind from 180 at 12 kt, gusting 22');
    // The same elements, and the one in use keeps the keyboard.
    expect(el(d, 'tokens')).toBe(part);
    expect(d.all('.tokens-row > button.token')).toEqual(chips);
    expect(document.activeElement).toBe(chips[1]);
    expect(chips.map((chip) => chip.getAttribute('aria-pressed') ?? chip.getAttribute('aria-current'))).toContain('true');
    // The arrows move along the parts that can be picked.
    key(chips[1], 'ArrowRight');
    expect(document.activeElement).toBe(chips[2]);
    chips[2].click();
    expect(d.sent).toEqual([viewMark(d.at('tokens'), 2), viewMark(d.at('tokens'), 4)]);
    // It says what the part means itself, in its own live region, so the page does not say it again.
    expect(d.one('.tokens-now').getAttribute('aria-live')).toBe('polite');
    expect(d.one('.tokens-now').textContent).toContain('Visibility 10 statute miles');
    expect(d.said()).toBe('');
    // A reader of the settings gets the part that is picked, and what each part means as lines.
    expect(d.report().controls).toEqual([{ label: 'METAR', value: '10SM' }]);
    expect(d.report().shows).toContain('10SM: Visibility 10 statute miles');
  });
  test('held still while the answer is not taking input', () => {
    const d = desk(body);
    d.disable(true);
    const chips = d.all<HTMLButtonElement>('.tokens-row > button.token');
    chips[2].click();
    expect(d.sent).toEqual([]);
    expect(d.item('tokens').mark).toBe(0);
    d.disable(false);
    d.all<HTMLButtonElement>('.tokens-row > button.token')[2].click();
    expect(d.sent).toEqual([viewMark(d.at('tokens'), 4)]);
  });
});

describe('plot', () => {
  test('the mark is a slider that sends the number of its step', () => {
    const d = desk(
      '<plot label="Stall speed in a turn" x="Bank (°)" y="Stall speed (kt)" lines={[["Stall speed", Array.from({length: 16}, (_, i) => [i * 5, Number((48 * Math.sqrt(1 / Math.cos(i * 5 * Math.PI / 180))).toFixed(1))])]]} mark={bank} step={5} onMark={setBank} /><text>Bank {bank}</text>',
      'const [bank,setBank]=useState(45)'
    );
    const part = el(d, 'plot');
    const input = d.one<HTMLInputElement>('input.xy-slide');
    const svg = d.one<SVGSVGElement>('svg');
    expect([input.type, input.min, input.max, input.step, input.value]).toEqual(['range', '0', '15', '1', '9']);
    input.focus();
    slide(input, 12);
    expect(d.sent).toEqual([viewMark(d.at('plot'), 12)]);
    expect(d.item('plot').mark).toBe(60);
    expect(d.item('text').text).toBe('Bank 60');
    expect([el(d, 'plot'), d.one('input.xy-slide'), d.one('svg')]).toEqual([part, input, svg]);
    expect(input.value).toBe('12');
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-valuetext')).toMatch(/60/);
    slide(input, 0);
    expect(d.item('plot').mark).toBe(0);
    const { controls, shows } = d.report();
    expect(controls[0].label).toBe('Stall speed in a turn');
    expect(controls[0].value).toBe('Bank 0°: Stall speed 48 kt');
    expect(shows).toContain('Bank 0');
    d.disable(true);
    expect(d.one<HTMLInputElement>('input.xy-slide').disabled).toBe(true);
    slide(input, 3);
    expect(d.sent).toHaveLength(2);
  });
  test('the handle moves with the arrow keys, a step at a time, and sends both steps as one value', () => {
    const d = desk(
      '<plot label="CG envelope" x="CG (in)" y="Weight (lb)" areas={[["Normal", [[35,1500],[35,1950],[41,2550],[47.3,2550],[47.3,1500]], "good"]]} xMin={33} xMax={49} yMin={1400} yMax={2700} handle={cg} stepX={0.1} stepY={10} onDrag={(x, y) => setCg([x, y])} />',
      'const [cg,setCg]=useState([41.5, 2350])'
    );
    const handle = d.one<SVGGElement>('.xy-handle');
    expect(handle.getAttribute('tabindex')).toBe('0');
    handle.focus();
    expect(key(handle, 'ArrowRight').defaultPrevented).toBe(true);
    expect(d.sent).toEqual([viewHandle(d.at('plot'), 86, 95)]);
    expect(d.item('plot').handle).toEqual([41.6, 2350]);
    key(handle, 'ArrowUp');
    expect(d.sent[1]).toBe(viewHandle(d.at('plot'), 86, 96));
    expect(d.item('plot').handle).toEqual([41.6, 2360]);
    key(handle, 'Home');
    expect(d.item('plot').handle).toEqual([33, 2360]);
    // The handle is the element it was, and still has the keyboard.
    expect(d.one('.xy-handle')).toBe(handle);
    expect(document.activeElement).toBe(handle);
    expect(d.report().controls).toEqual([{ label: 'CG envelope, handle', value: expect.stringMatching(/33.*2,?360/) }]);
    d.disable(true);
    key(handle, 'ArrowRight');
    expect(d.sent).toHaveLength(3);
  });
});

describe('graph', () => {
  test('each node is a button that sends its place', () => {
    const d = desk('<graph label="Calls" layout="tree" nodes={["main", "parse", "emit"]} edges={[[0, 1], [0, 2, "then"]]} mark={n} onPress={setN} />');
    const part = el(d, 'graph');
    const nodes = d.all<SVGGElement>('g.node');
    expect(nodes.map((g) => g.querySelector('text')?.textContent)).toEqual(['main', 'parse', 'emit']);
    expect(nodes.map((g) => g.getAttribute('tabindex'))).toEqual(['0', '0', '0']);
    nodes[2].focus();
    nodes[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(d.sent).toEqual([viewMark(d.at('graph'), 2)]);
    expect(d.item('graph').marked).toEqual([2]);
    expect(el(d, 'graph')).toBe(part);
    expect(d.all('g.node')).toEqual(nodes);
    expect(document.activeElement).toBe(nodes[2]);
    // Enter presses the node that has the keyboard.
    nodes[1].focus();
    key(nodes[1], 'Enter');
    expect(d.sent).toEqual([viewMark(d.at('graph'), 2), viewMark(d.at('graph'), 1)]);
    expect(d.report().controls).toEqual([{ label: 'Calls', value: 'parse' }]);
    d.disable(true);
    d.all<SVGGElement>('g.node')[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(d.sent).toHaveLength(2);
  });
  test('without onPress it is a picture with its words', () => {
    const d = desk('<graph label="Calls" nodes={["main", "parse"]} edges={[[0, 1, "calls"]]} mark={[0, 1]} />');
    expect(d.all('g.node').map((g) => g.getAttribute('tabindex'))).toEqual([null, null]);
    d.all<SVGGElement>('g.node')[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(d.sent).toEqual([]);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows.join(' ')).toMatch(/main.*parse/);
  });
});

describe('sequence', () => {
  test('Next and Previous step through the messages, and a message can be picked', () => {
    const d = desk('<sequence label="A page load" actors={["Browser", "Server"]} messages={[["Browser", "Server", "GET /"], ["Server", "Server", "render", "note"], ["Server", "Browser", "200 OK", "reply"]]} mark={n} onMark={setN} />');
    const part = el(d, 'sequence');
    const [back, next] = d.all<HTMLButtonElement>('.sequence-steps button');
    expect([back.textContent, next.textContent]).toEqual(['Previous', 'Next']);
    expect([back.disabled || back.getAttribute('aria-disabled') === 'true', next.disabled || next.getAttribute('aria-disabled') === 'true']).toEqual([true, false]);
    expect(d.one('[role=status]').textContent).toContain('Step 1 of 3');
    next.focus();
    next.click();
    expect(d.sent).toEqual([viewMark(d.at('sequence'), 1)]);
    expect(d.item('sequence').mark).toBe(1);
    expect(d.one('[role=status]').textContent).toContain('Step 2 of 3');
    expect([el(d, 'sequence'), ...d.all('.sequence-steps button')]).toEqual([part, back, next]);
    expect(document.activeElement).toBe(next);
    d.all('.sequence-rows > li')[2].click();
    expect(d.sent).toEqual([viewMark(d.at('sequence'), 1), viewMark(d.at('sequence'), 2)]);
    back.click();
    expect(d.item('sequence').mark).toBe(1);
    expect(d.report().controls).toEqual([{ label: 'A page load', value: 'Step 2 of 3' }]);
    d.disable(true);
    d.all<HTMLButtonElement>('.sequence-steps button')[1].click();
    d.all('.sequence-rows > li')[0].click();
    expect(d.sent).toHaveLength(3);
  });
});

describe('meter', () => {
  test('says its value as text, and follows the answer without being made again', () => {
    const d = desk(
      '<meter label="Crosswind" value={n * 4 + 8} max={25} unit="kt" zones={[[12, "good"], [15, "warn"], [25, "bad"]]} marks={[[15, "Demonstrated"]]} /><button onPress={() => setN(n + 1)}>More</button>'
    );
    const part = el(d, 'meter');
    expect(part.textContent).toContain('Crosswind');
    expect(part.textContent).toContain('8 kt');
    expect(part.querySelector('button, input, [tabindex]')).toBeNull();
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    expect(el(d, 'meter')).toBe(part);
    expect(part.textContent).toContain('16 kt');
    // What changed is said, as a result.
    expect(d.said()).toMatch(/Crosswind.*16 kt/);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows.join(' ')).toMatch(/Crosswind.*16 kt/);
  });
});

describe('timeline', () => {
  test('the mark is a slider over the axis, and sends the number of its step', () => {
    const d = desk(
      '<timeline label="Forecast" spans={[["VFR", "12:00", "18:00", "good"], ["IFR", "18:00", "23:00", "bad", "BKN008"]]} mark={at} onMark={setAt} /><text>At {at}</text>',
      'const [at,setAt]=useState(840)'
    );
    const part = el(d, 'timeline');
    const input = d.one<HTMLInputElement>('input.timeline-input');
    expect([input.type, input.min, input.max, input.step, input.value]).toEqual(['range', '720', '1380', '5', '840']);
    input.focus();
    slide(input, 1085);
    // 73 steps of five minutes after noon.
    expect(d.sent).toEqual([viewMark(d.at('timeline'), 73)]);
    expect(d.item('timeline').mark).toBe(1085);
    expect(d.item('text').text).toBe('At 1085');
    expect([el(d, 'timeline'), d.one('input.timeline-input')]).toEqual([part, input]);
    expect(input.value).toBe('1085');
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-valuetext')).toMatch(/18:05.*IFR/);
    expect(d.report().controls).toEqual([{ label: 'Forecast', value: expect.stringMatching(/18:05/) }]);
    expect(d.said()).toMatch(/18:05|1085/);
    d.disable(true);
    expect(d.one<HTMLInputElement>('input.timeline-input').disabled).toBe(true);
  });
  test('a small axis sends whole steps, where its amounts could not be told apart', () => {
    const d = desk('<timeline label="Pulse" unit="s" spans={[["Rise", 0, 0.0004], ["Hold", 0.0004, 0.002]]} mark={at} onMark={setAt} />', 'const [at,setAt]=useState(0)');
    const input = d.one<HTMLInputElement>('input.timeline-input');
    slide(input, 0.00034);
    expect(d.sent).toEqual([viewMark(d.at('timeline'), 17)]);
    expect(d.item('timeline').mark).toBe(0.00034);
    slide(input, 0.002);
    expect(d.sent[1]).toBe(viewMark(d.at('timeline'), 100));
    expect(d.item('timeline').mark).toBe(0.002);
  });
});

describe('formula', () => {
  test('is mathematics a reader hears in words, with the marked line', () => {
    const d = desk('<formula label="Load factor" lines={["n = 1 / cos(phi)", "V_turn = V_s sqrt(n)"]} mark={n} /><button onPress={() => setN(1)}>Next</button>');
    const part = el(d, 'formula');
    expect(part.querySelector('math, .formula-line, [role=math], [role=img]')).not.toBeNull();
    expect(part.querySelector('button, input')).toBeNull();
    const before = describePart(d.item('formula'));
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    expect(el(d, 'formula')).toBe(part);
    expect(d.item('formula').mark).toBe(1);
    expect(describePart(d.item('formula'))).not.toBe(before);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows[0]).toMatch(/Load factor/);
  });
});

describe('steps', () => {
  const items = 'items={["Pitch for best glide", ["Pick a field", "Into the wind"], "Run the checklist"]}';
  test('a checklist: each step is a checkbox that sends its place and whether it is on', () => {
    const d = desk(
      `<steps label="Engine failure" ${items} checked={done} onChange={(i, on, list) => setDone(list)} />`,
      'const [done,setDone]=useState([false, false, false])'
    );
    const part = el(d, 'steps');
    const boxes = d.all<HTMLInputElement>('ol > li input[type=checkbox]');
    expect(boxes.map((box) => box.checked)).toEqual([false, false, false]);
    boxes[1].focus();
    boxes[1].click();
    expect(d.sent).toEqual([viewChart(d.at('steps'), 1, 1)]);
    expect(d.item('steps').done).toEqual([false, true, false]);
    expect([el(d, 'steps'), ...d.all('ol > li input[type=checkbox]')]).toEqual([part, ...boxes]);
    expect(boxes.map((box) => box.checked)).toEqual([false, true, false]);
    expect(document.activeElement).toBe(boxes[1]);
    boxes[1].click();
    expect(d.sent[1]).toBe(viewChart(d.at('steps'), 1, 0));
    boxes[0].click();
    boxes[2].click();
    expect(d.item('steps').done).toEqual([true, false, true]);
    expect(d.report().controls).toEqual([{ label: 'Engine failure', value: 'Pitch for best glide, Run the checklist' }]);
    d.disable(true);
    expect(d.all<HTMLInputElement>('ol > li input[type=checkbox]').every((box) => box.disabled)).toBe(true);
  });
  test('a walk through: each step is a button that sends its place', () => {
    const d = desk(`<steps label="Engine failure" ${items} mark={n} onMark={setN} />`);
    const buttons = d.all<HTMLButtonElement>('ol > li button');
    expect(buttons).toHaveLength(3);
    buttons[2].focus();
    buttons[2].click();
    expect(d.sent).toEqual([viewMark(d.at('steps'), 2)]);
    expect(d.item('steps').mark).toBe(2);
    expect(d.all('ol > li button')).toEqual(buttons);
    expect(document.activeElement).toBe(buttons[2]);
    expect(d.one('[aria-current]').textContent).toContain('Run the checklist');
    expect(d.report().controls).toEqual([{ label: 'Engine failure', value: 'Step 3: Run the checklist' }]);
    d.disable(true);
    buttons[0].click();
    expect(d.sent).toHaveLength(1);
  });
  test('without a handler it is a list to read', () => {
    const d = desk(`<steps ${items} mark={1} />`);
    expect(el(d, 'steps').querySelector('button, input, [tabindex]')).toBeNull();
    expect(d.report().controls).toEqual([]);
  });
});

describe('all nine', () => {
  const everything = `<tokens label="METAR" parts={[["KBFI", "Station"], [" ", ""], ["18012G22KT", "Wind", "warn"]]} mark={part} onMark={setPart} />
<box>
  <meter label="Crosswind" value={11.6} max={25} unit="kt" />
  <meter label="Fuel" unit="gal" max={53} parts={[["Trip", 24], ["Reserve", 6.4, "warn"]]} />
</box>
<row>
  <plot label="Stall speed" x="Bank" y="kt" lines={[["Vs", [[0, 48], [30, 52], [60, 68]]]]} mark={bank} step={5} onMark={setBank} />
  <plot label="Envelope" areas={[["Normal", [[35, 1500], [41, 2550], [47, 2550], [47, 1500]]]]} handle={cg} onDrag={(x, y) => setCg([x, y])} />
</row>
<timeline label="TAF" spans={[["VFR", "12:00", "18:00", "good"], ["IFR", "18:00", "23:00", "bad"]]} mark={at} onMark={setAt} />
<details label="How it is worked out" open>
  <formula label="Load factor" lines={["n = 1 / cos(bank)", "V_turn = V_s * sqrt(n)"]} mark={1} />
  <code language="js" mark={2}>{\`const n = 1 / Math.cos(bank);\nconst v = vs * Math.sqrt(n);\`}</code>
  <sequence label="Radio" actors={["Pilot", "Tower"]} messages={[["Pilot", "Tower", "Request"], ["Tower", "Pilot", "Cleared", "reply"]]} mark={said} onMark={setSaid} />
  <graph label="Flow" nodes={["Plan", "Brief", "Fly"]} edges={[[0, 1], [1, 2]]} mark={node} onPress={setNode} />
</details>
<steps label="Before takeoff" items={["Flaps", "Trim", "Lights"]} checked={done} onChange={(i, on, list) => setDone(list)} />
<facts rows={[["Bank", bank], ["Step", said]]} />
<input type="range" label="Gust" min={0} max={40} value={gust} onChange={setGust} />
<button onPress={() => setBank(0)}>Level</button>`;
  const state = `const [part,setPart]=useState(2); const [bank,setBank]=useState(30); const [cg,setCg]=useState([41, 2000]); const [at,setAt]=useState(900)
const [said,setSaid]=useState(0); const [node,setNode]=useState(0); const [done,setDone]=useState([false, false, false]); const [gust,setGust]=useState(22)`;
  test('stand together in one view, each drawn by its own part and each sending from its own place', () => {
    const d = desk(everything, state);
    const tags = Object.keys(tagParts);
    expect(tags).toHaveLength(9);
    for (const tag of tags) {
      expect(isPart({ tag } as ViewItem)).toBe(true);
      expect(d.all(`[data-primitive="${tag}"]`).length).toBeGreaterThan(0);
    }
    expect(isPart({ tag: 'chart' } as ViewItem)).toBe(false);
    const made = d.all('[data-primitive]');
    const at = d.at;
    // One thing done to each, wherever it stands.
    d.all<HTMLButtonElement>('.tokens-row > button.token')[0].click();
    slide(d.all<HTMLInputElement>('input.xy-slide')[0], 12);
    key(d.one('.xy-handle[tabindex="0"]'), 'ArrowRight');
    slide(d.one<HTMLInputElement>('input.timeline-input'), 750);
    d.all<HTMLButtonElement>('.sequence-steps button')[1].click();
    d.all<SVGGElement>('g.node')[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    d.all<HTMLInputElement>('ol > li input[type=checkbox]')[1].click();
    const grid = d.item(at('plot', 1)).grid as number[];
    expect(d.refused).toEqual([]);
    expect(d.sent).toEqual([
      viewMark(at('tokens'), 0),
      viewMark(at('plot'), 12),
      viewHandle(at('plot', 1), Math.round(((41 - grid[0]) / (grid[1] - grid[0])) * grid[2]) + 1, Math.round(((2000 - grid[3]) / (grid[4] - grid[3])) * grid[5])),
      viewMark(at('timeline'), 6),
      viewMark(at('sequence'), 1),
      viewMark(at('graph'), 2),
      viewChart(at('steps'), 1, 1),
    ]);
    expect(d.item(at('tokens')).mark).toBe(0);
    expect(d.item(at('plot')).mark).toBe(60);
    expect(d.item(at('timeline')).mark).toBe(750);
    expect(d.item(at('sequence')).mark).toBe(1);
    expect(d.item(at('graph')).marked).toEqual([2]);
    expect(d.item(at('steps')).done).toEqual([false, true, false]);
    expect(d.item(at('facts')).rows).toEqual([['Bank', '60'], ['Step', '1']]);
    // Seven frames on, every element is the one first made.
    expect(d.all('[data-primitive]')).toEqual(made);
    // A reader gets each control by its name, and the rest as lines.
    const { controls, shows } = d.report();
    expect(controls.map((control) => control.label)).toEqual(['METAR', 'Stall speed', 'Envelope, handle', 'TAF', 'Radio', 'Flow', 'Before takeoff', 'Gust']);
    expect(controls.map((control) => control.value)).toEqual(['KBFI', 'Bank 60: Vs 68', '41.1, 2,000, inside Normal', '12:30: VFR', 'Step 2 of 2', 'Fly', 'Trim', 22]);
    expect(shows).toContain('Crosswind: 11.6 kt. Scale 0 to 25 kt.');
    expect(shows).toContain('Fuel: 30.4 of 53 gal. Trip 24, Reserve 6.4.');
    expect(shows).toContain('V sub turn equals V sub s times the square root of n (marked)');
    expect(shows).toContain('2. Tower replies to Pilot: Cleared');
    // And the older parts beside them are as they were.
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    expect(d.item(at('plot')).mark).toBe(0);
  });
  test('one that a person uses keeps its element and the keyboard when something arrives before it', () => {
    const d = desk(
      `{n > 0 && <note tone="info">Picked {n}</note>}
<tokens label="METAR" parts={[["KBFI", "Station"], ["18012KT", "Wind"], ["10SM", "Visibility"]]} mark={n} onMark={setN} />
<steps label="Flow" items={["Flaps", "Trim"]} checked={[n > 0, false]} onChange={(i, on) => setN(on ? 1 : 0)} />
<graph label="Calls" nodes={["main", "parse"]} edges={[[0, 1]]} mark={n > 1 ? 1 : 0} onPress={(i) => setN(i + 1)} />
<timeline label="Day" spans={[["a", 0, 10]]} mark={n} onMark={setN} />`
    );
    const before = itemsOf(d.frame());
    const kept = ['tokens', 'steps', 'graph', 'timeline'].map((tag) => el(d, tag));
    const chip = d.all<HTMLButtonElement>('.tokens-row > button.token')[1];
    chip.focus();
    chip.click();
    const after = itemsOf(d.frame());
    expect(after.map((p) => p.tag)).toEqual(['stack', 'note', 'tokens', 'steps', 'graph', 'timeline']);
    // Each is matched to the one it was, a place further on.
    expect(matchItems(before, after)).toEqual([0, -1, 1, 2, 3, 4]);
    expect(['tokens', 'steps', 'graph', 'timeline'].map((tag) => el(d, tag))).toEqual(kept);
    expect(document.activeElement).toBe(chip);
    // And what it sends next is from its new place.
    d.all<HTMLButtonElement>('.tokens-row > button.token')[2].click();
    expect(d.sent).toEqual([viewMark(1, 1), viewMark(2, 2)]);
    expect(d.item('tokens').mark).toBe(2);
    expect(d.refused).toEqual([]);
  });
  test('what moves in them is known to the guard against flashing, which lets a person through', () => {
    const d = desk(everything, state);
    const guard = createFlashGuard();
    expect(guard.show(d.frame(), false)).toBe(0);
    for (let i = 0; i < 12; i++) {
      slide(d.all<HTMLInputElement>('input.xy-slide')[0], i % 2 ? 12 : 0);
      d.all<HTMLButtonElement>('.sequence-steps button')[i % 2 ? 0 : 1].click();
      d.all<HTMLInputElement>('ol > li input[type=checkbox]')[i % 3].click();
      expect(guard.wait(d.frame())).toBe(0);
      expect(guard.show(d.frame(), false)).toBe(0);
    }
    expect(d.refused).toEqual([]);
    expect(d.sent).toHaveLength(36);
  });
});
