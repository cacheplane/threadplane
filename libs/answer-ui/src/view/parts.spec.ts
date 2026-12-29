// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { compileAnswerUi } from '../compiler-api';
import { createFrameDelivery } from '../delivery';
import { createFlashGuard } from '../flash';
import { acceptsViewInput } from '../primitives';
import { validateFrame, type Frame } from '../protocol';
import { createRuntime } from '../runtime';
import { chartValue, viewChart, viewHandle, viewMark } from './codes';
import { createAnswerUiView } from './dom';
import { matchItems } from './match';
import { describePart, isPart, partLines, partResults, partSettings, tagParts } from './parts';
import { playerPlaying } from './player';
import { newResults } from './results';
import { describeFrame } from './settings-report';

// The tags that each draw one thing, in the page: the real compiler and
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
function desk(body: string, state = 'const [n,setN]=useState(0)', off = false) {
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
    /** Take the view out of the page, as when its message goes. */
    destroy: () => view.destroy(),
    /** The clocks the answer itself keeps. */
    clocks: () => guest.clocks(),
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

describe('map', () => {
  const body =
    '<map label="Pattern at KXYZ" unit="NM" places={[["KXYZ",0,0],["ABC",90,10,"vor"],["You",at[0],at[1],"aircraft",45]]} rings={[["KXYZ",5]]} wind={[240,18]} step={0.5} onMove={(b,r)=>setAt([b,r])} /><text>At {at.join(" ")}</text>';
  test('the aircraft moves with the arrow keys, a step at a time, and sends its bearing and its range in steps', () => {
    const d = desk(body, 'const [at,setAt]=useState([90,8])');
    const part = el(d, 'map');
    expect(part.tagName).toBe('DIV');
    expect(part.getAttribute('role')).toBe('group');
    const mover = d.one<SVGGElement>('.map-mover');
    expect([mover.getAttribute('role'), mover.getAttribute('tabindex'), mover.getAttribute('aria-valuetext')]).toEqual(['slider', '0', '090° at 8 NM from KXYZ']);
    mover.focus();
    // Half a mile east: still on the 090 bearing, 17 steps of a half out.
    expect(key(mover, 'ArrowRight').defaultPrevented).toBe(true);
    expect(d.sent).toEqual([viewHandle(d.at('map'), 90, 17)]);
    expect(d.item('map').places?.[2]).toEqual(['You', 8.5, 0, 'aircraft', 45]);
    // Half a mile north of there is the 087 bearing, and as far.
    key(mover, 'ArrowUp');
    expect(d.sent[1]).toBe(viewHandle(d.at('map'), 87, 17));
    expect(mover.getAttribute('aria-valuetext')).toBe('087° at 8.5 NM from KXYZ');
    // The same elements, and the aircraft still has the keyboard.
    expect([el(d, 'map'), d.one('.map-mover')]).toEqual([part, mover]);
    expect(document.activeElement).toBe(mover);
    // A reader gets it by the name of what moves, and the rest as lines.
    const { controls, shows } = d.report();
    expect(controls).toEqual([{ label: 'You', value: '8.5 NM from KXYZ on the 087 bearing, heading 045' }]);
    expect(shows.slice(0, 4)).toEqual([
      'Pattern at KXYZ',
      'A map from above, north up, distances in NM',
      'KXYZ (airport): at the center',
      'ABC (VOR): 10 NM from KXYZ on the 090 bearing',
    ]);
    expect(partSettings(d.item('map'))).toEqual([['You', '8.5 NM from KXYZ on the 087 bearing, heading 045']]);
    expect(describePart(d.item('map'))).toMatch(/Wind from 240° at 18 kt\. You can be moved\.$/);
    // Piece by piece, for a report that takes a line at a time: nothing of it is cut short.
    expect(partLines(d.item('map'))).toEqual([
      'Pattern at KXYZ',
      'A map from above, north up, distances in NM',
      'KXYZ (airport): at the center',
      'ABC (VOR): 10 NM from KXYZ on the 090 bearing',
      'You (aircraft): 8.5 NM from KXYZ on the 087 bearing, heading 045',
      'A ring of 5 NM around KXYZ',
      'Wind from 240° at 18 kt',
      'You can be moved',
    ]);
    expect(d.refused).toEqual([]);
    d.disable(true);
    expect(mover.getAttribute('tabindex')).toBeNull();
    key(mover, 'ArrowRight');
    expect(d.sent).toHaveLength(2);
  });
  test('without onMove it is a picture with its words', () => {
    const d = desk('<map label="Hold at ABC" unit="NM" places={[["ABC",0,0,"vor"]]} tracks={[["Hold",["hold","ABC",90,"right",4]]]} rings={[["ABC",5]]} />');
    expect(d.one('.map-mover').getAttribute('tabindex')).toBeNull();
    expect(el(d, 'map').querySelector('button, input, [tabindex], [role=slider]')).toBeNull();
    key(d.one('.map-mover'), 'ArrowRight');
    expect(d.sent).toEqual([]);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows.join(' | ')).toMatch(/Hold at ABC \| A map from above.*ABC \(VOR\): at the center/);
    expect(partSettings(d.item('map'))).toEqual([]);
  });
});

describe('cells', () => {
  test('each cell is a button that sends its place, and the arrows move along them', () => {
    const d = desk(
      '<cells label="Sorted" items={[2,5,8,12,16,23,38]} index pointers={[[0,"lo"],[6,"hi"],[at,"mid","signal"]]} mark={[at]} dim={[5,6]} onPress={setAt} /><text>At {at}</text>',
      'const [at,setAt]=useState(3)'
    );
    const part = el(d, 'cells');
    const cells = d.all<HTMLButtonElement>('button.cell');
    expect(cells).toHaveLength(7);
    // One of them is in the order of the keyboard: the marked one.
    expect(cells.map((cell) => cell.tabIndex)).toEqual([-1, -1, -1, 0, -1, -1, -1]);
    cells[5].focus();
    cells[5].click();
    expect(d.sent).toEqual([viewMark(d.at('cells'), 5)]);
    expect(d.item('cells').mark).toEqual([5]);
    expect(d.item('cells').pointers?.[2]).toEqual([0, 5, 'mid', 'signal']);
    // The same elements, and the one in use keeps the keyboard.
    expect(el(d, 'cells')).toBe(part);
    expect(d.all('button.cell')).toEqual(cells);
    expect(document.activeElement).toBe(cells[5]);
    key(cells[5], 'ArrowRight');
    expect(document.activeElement).toBe(cells[6]);
    key(cells[6], 'Home');
    expect(document.activeElement).toBe(cells[0]);
    cells[0].click();
    expect(d.sent).toEqual([viewMark(d.at('cells'), 5), viewMark(d.at('cells'), 0)]);
    const { controls, shows } = d.report();
    expect(controls).toEqual([{ label: 'Sorted', value: '2' }]);
    expect(shows.slice(0, 3)).toEqual(['Sorted: 7 cells', 'index 0: 2 (lo, mid, marked)', 'index 1: 5']);
    expect(partSettings(d.item('cells'))).toEqual([['Sorted', '2']]);
    expect(d.refused).toEqual([]);
    d.disable(true);
    cells[3].click();
    expect(d.sent).toHaveLength(2);
  });
  test('cells in rows are counted through, so a press in a later row sends where it is among all', () => {
    const d = desk(
      '<cells label="Buckets" rows={[["0",["ant","bee"]],["1",[]],["2",["cat"]]]} mark={[[at[0],at[0],at[1]]]} onPress={(i,row)=>setAt([i,row])} /><text>At {at.join(" ")}</text>',
      'const [at,setAt]=useState([0,0])'
    );
    const cells = d.all<HTMLButtonElement>('button.cell');
    expect(cells.map((cell) => cell.querySelector('.cell-value')?.textContent)).toEqual(['ant', 'bee', 'cat']);
    cells[2].click();
    expect(d.sent).toEqual([viewMark(d.at('cells'), 2)]);
    // The answer got the place in the row and the row.
    expect(d.one('p[data-primitive="text"], [data-primitive="text"]').textContent).toBe('At 0 2');
    expect(d.item('cells').mark).toEqual([2]);
    expect(d.report().controls).toEqual([{ label: 'Buckets', value: 'cat' }]);
    expect(d.refused).toEqual([]);
  });
  test('without onPress it is a list that is read', () => {
    const d = desk('<cells label="Ring" ring items={["a","b",null,null,"e"]} pointers={[[4,"head"],[2,"tail"]]} index />');
    expect(d.all('button')).toEqual([]);
    expect(d.all('.cell[role=listitem]')).toHaveLength(5);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows[0]).toMatch(/^Ring: /);
    expect(partSettings(d.item('cells'))).toEqual([]);
  });
});

describe('compass', () => {
  const body =
    '<compass label="Course and heading" needles={[[c,"Course"],[176,"Heading","signal","dash"]]} gap sectors={[[0,179,"Odd thousands + 500"],[180,359,"Even thousands + 500","info"]]} step={5} onChange={setC} /><text>Course {c}</text>';
  test('the rose is a slider: keys turn the first needle a step, and send the number of the step', () => {
    const d = desk(body, 'const [c,setC]=useState(185)');
    const part = el(d, 'compass');
    const face = d.one<SVGSVGElement>('.compass-face');
    expect([face.getAttribute('role'), face.getAttribute('tabindex'), face.getAttribute('aria-valuetext')]).toEqual(['slider', '0', 'Course 185°']);
    face.focus();
    expect(key(face, 'ArrowRight').defaultPrevented).toBe(true);
    // 190 degrees is step 38 of 5 degrees.
    expect(d.sent).toEqual([viewMark(d.at('compass'), 38)]);
    expect(d.item('compass').needles?.[0]).toEqual([190, 'Course 190°', 'ink', 'solid']);
    expect(face.getAttribute('aria-valuetext')).toBe('Course 190°');
    // What the page worked out is said as a result.
    expect(d.said()).toContain('14° between Course and Heading');
    key(face, 'Home');
    expect(d.sent[1]).toBe(viewMark(d.at('compass'), 0));
    expect(d.item('compass').needles?.[0]).toEqual([0, 'Course 360°', 'ink', 'solid']);
    // Back a step from north is the last step of the turn.
    key(face, 'ArrowLeft');
    expect(d.sent[2]).toBe(viewMark(d.at('compass'), 71));
    expect(d.one('[data-primitive="text"]').textContent).toBe('Course 355');
    expect([el(d, 'compass'), d.one('.compass-face')]).toEqual([part, face]);
    expect(document.activeElement).toBe(face);
    const { controls, shows } = d.report();
    expect(controls).toEqual([{ label: 'Course and heading', value: 'Course 355°' }]);
    expect(shows).toEqual(expect.arrayContaining(['Heading 176°', '179° between Course and Heading', '000° to 179°: Odd thousands + 500']));
    expect(partSettings(d.item('compass'))).toEqual([['Course and heading', 'Course 355°']]);
    expect(d.refused).toEqual([]);
    d.disable(true);
    key(face, 'ArrowRight');
    expect(d.sent).toHaveLength(3);
  });
  test('the wind at each end of the runways is a result, and the best end follows the wind', () => {
    const d = desk('<compass label="Runways" strips={["33", "24"]} winds={[[w, 15]]} limit={12} mark /><button onPress={() => setW(200)}>Later</button>', 'const [w,setW]=useState(300)');
    expect(d.refused).toEqual([]);
    expect(d.item('compass')).toMatchObject({ mark: 0, limit: 12, unit: 'kt' });
    expect(partResults(d.item('compass'))).toEqual([
      'Runway 33: headwind 13 kt, crosswind 7.5 kt from the left, within the limit of 12 kt',
      'Runway 15: tailwind 13 kt, crosswind 7.5 kt from the right',
      'Runway 24: headwind 7.5 kt, crosswind 13 kt from the right, over the limit of 12 kt',
      'Runway 06: tailwind 7.5 kt, crosswind 13 kt from the left, over the limit of 12 kt',
    ]);
    expect(d.report().shows).toContain('Runway 33 is marked');
    d.one('button').click();
    expect(d.item('compass').mark).toBe(2);
    expect(partResults(d.item('compass'))[2]).toBe('Runway 24: headwind 11.5 kt, crosswind 9.6 kt from the left, within the limit of 12 kt');
  });
  test('a press anywhere on the rose puts the needle there', () => {
    const d = desk(body, 'const [c,setC]=useState(185)');
    const face = d.one<SVGSVGElement>('.compass-face');
    face.getBoundingClientRect = () => ({ left: 50, top: 10, width: 220 }) as DOMRect;
    // East of the middle of the rose, a little below its top.
    const down = Object.assign(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 160 + 60, clientY: 60 }), { pointerId: 1, isPrimary: true });
    d.one('.compass-reach').dispatchEvent(down);
    // One step of 5 degrees on the east side, which the host took, and the needle is on it.
    expect(d.sent).toHaveLength(1);
    const [at, step] = chartValue(d.sent[0]);
    expect(at).toBe(0);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(36);
    expect(d.sent[0]).toBe(viewMark(d.at('compass'), step));
    expect(d.item('compass').needles?.[0][0]).toBe(step * 5);
    expect(d.one('.compass-face')).toBe(face);
    expect(document.activeElement).toBe(face);
    expect(d.refused).toEqual([]);
  });
  test('without onChange it is a picture with its words', () => {
    const d = desk('<compass label="Winds" needles={[[90,"Course"]]} winds={[[240,18]]} />');
    expect(el(d, 'compass').querySelector('button, input, [tabindex], [role=slider]')).toBeNull();
    key(d.one('.compass-face'), 'ArrowRight');
    expect(d.sent).toEqual([]);
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows).toEqual(expect.arrayContaining(['Winds', 'Course 090°']));
  });
});

describe('vectors', () => {
  test('the head of the first arrow moves with the keys: round by a step, and out by a step of its length', () => {
    const d = desk(
      '<vectors label="Wind on runway 27" unit="kt" arrows={[["Wind",w[0],w[1],"signal","from"]]} resolve={270} names={["Headwind","Crosswind"]} step={10} lengthStep={1} onChange={(b,l)=>setW([b,l])} /><text>Wind {w.join(" ")}</text>',
      'const [w,setW]=useState([240,18])'
    );
    const part = el(d, 'vectors');
    const handle = d.one<SVGGElement>('.vectors-handle');
    expect([handle.getAttribute('role'), handle.getAttribute('tabindex'), handle.getAttribute('aria-valuetext')]).toEqual(['slider', '0', 'Wind from 240°, 18 kt']);
    handle.focus();
    expect(key(handle, 'ArrowRight').defaultPrevented).toBe(true);
    // 250 degrees is step 25 of 10, and 18 kt are 18 steps of 1.
    expect(d.sent).toEqual([viewHandle(d.at('vectors'), 25, 18)]);
    expect(d.item('vectors').arrows?.[0]).toEqual(['Wind from 250°, 18 kt', 250, 18, 'signal', 'from']);
    // The host works the parts out again, and they are said as a result.
    expect(d.item('vectors').parts).toEqual(['Headwind 16.9 kt', 'Crosswind 6.2 kt from the left']);
    expect(d.said()).toContain('Along 270° and across it: Headwind 16.9 kt, Crosswind 6.2 kt from the left');
    key(handle, 'ArrowUp');
    expect(d.sent[1]).toBe(viewHandle(d.at('vectors'), 25, 19));
    key(handle, 'PageDown');
    expect(d.sent[2]).toBe(viewHandle(d.at('vectors'), 25, 9));
    expect(d.one('[data-primitive="text"]').textContent).toBe('Wind 250 9');
    expect([el(d, 'vectors'), d.one('.vectors-handle')]).toEqual([part, handle]);
    expect(document.activeElement).toBe(handle);
    const { controls, shows } = d.report();
    expect(controls).toEqual([{ label: 'Wind on runway 27', value: 'Wind from 250°, 9 kt' }]);
    expect(shows).toEqual(expect.arrayContaining(['Along 270° and across it: Headwind 8.5 kt, Crosswind 3.1 kt from the left']));
    expect(partSettings(d.item('vectors'))).toEqual([['Wind on runway 27', 'Wind from 250°, 9 kt']]);
    expect(d.refused).toEqual([]);
    d.disable(true);
    key(handle, 'ArrowRight');
    expect(d.sent).toHaveLength(3);
  });
  test('without onChange it is a picture, and the sum the host worked out is a line of it', () => {
    const d = desk('<vectors label="Wind triangle" unit="kt" arrows={[["Heading and airspeed",75,120],["Wind",330,30,"signal","from"]]} sum="Track and groundspeed" angle />');
    expect(el(d, 'vectors').querySelector('button, input, [tabindex], [role=slider]')).toBeNull();
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows).toEqual([
      'Wind triangle',
      'Heading and airspeed 075°, 120 kt',
      'Wind from 330°, 30 kt',
      'Sum: Track and groundspeed 088°, 131 kt',
      '13° between Heading and airspeed and Track and groundspeed',
    ]);
    expect(partResults(d.item('vectors'))).toEqual(['Track and groundspeed 088°, 131 kt', '13° between Heading and airspeed and Track and groundspeed']);
  });
});

describe('runway', () => {
  const body =
    '<runway label="Takeoff on 08" name="08/26" length={5850} spans={[[0,roll,"Ground roll"],[0,2950,"Over 50 ft","info"]]} marks={[[2925,"Abort point"]]} remaining margin={0.15} mark={at} onMark={setAt} /><button onPress={() => setRoll(roll + 2500)}>Heavier</button><text>At {at}</text>';
  const state = 'const [at,setAt]=useState(900); const [roll,setRoll]=useState(1815)';
  test('the aircraft is a slider along the runway, and sends the number of its step', () => {
    const d = desk(body, state);
    const part = el(d, 'runway');
    const input = d.one<HTMLInputElement>('input.runway-input');
    expect([input.type, input.getAttribute('aria-label'), input.getAttribute('aria-valuetext')]).toEqual([
      'range',
      'Takeoff on 08',
      '900 ft from the start, 4,950 ft remaining',
    ]);
    input.focus();
    // A step of 50 ft on: step 19.
    expect(key(input, 'ArrowRight').defaultPrevented).toBe(true);
    expect(d.sent).toEqual([viewMark(d.at('runway'), 19)]);
    expect(d.item('runway').mark).toBe(950);
    // Where the slider is put is the nearest step.
    slide(input, 2010);
    expect(d.sent[1]).toBe(viewMark(d.at('runway'), 40));
    expect(d.item('runway').mark).toBe(2000);
    key(input, 'End');
    expect(d.sent[2]).toBe(viewMark(d.at('runway'), 117));
    expect(d.one('[data-primitive="text"]').textContent).toBe('At 5850');
    expect([el(d, 'runway'), d.one('input.runway-input')]).toEqual([part, input]);
    expect(document.activeElement).toBe(input);
    const { controls, shows } = d.report();
    expect(controls).toEqual([{ label: 'Takeoff on 08', value: '5,850 ft from the start, 0 ft remaining' }, { label: 'Heavier', value: undefined }].slice(0, controls.length));
    expect(shows).toEqual(
      expect.arrayContaining(['Takeoff on 08: Runway 08/26, 5,850 ft long', 'Ground roll to 1,815 ft', '2,900 ft remaining, keeps the 15% margin of 442.5 ft'])
    );
    expect(partSettings(d.item('runway'))).toEqual([['Takeoff on 08', '5,850 ft from the start, 0 ft remaining']]);
    // What is left of the runway is worked out by the page, and said when the answer changes it.
    d.one<HTMLButtonElement>('button[data-primitive="button"]').click();
    expect(el(d, 'runway')).toBe(part);
    expect(partResults(d.item('runway'))).toEqual([expect.stringMatching(/^1,535 ft remaining/)]);
    expect(d.said()).toMatch(/1,535 ft remaining/);
    expect(d.refused).toEqual([]);
    d.disable(true);
    expect(d.one<HTMLInputElement>('input.runway-input').disabled).toBe(true);
    slide(input, 100);
    expect(d.sent).toHaveLength(4);
  });
  test('steps count from a displaced threshold when distances do', () => {
    const d = desk(
      '<runway label="Landing 26" name="26" length={5850} displaced={430} from="threshold" spans={[[0,1000,"Air distance"],[1000,2300,"Ground roll","info"]]} mark={at} step={50} onMark={setAt} /><text>At {at}</text>',
      'const [at,setAt]=useState(0)'
    );
    const input = d.one<HTMLInputElement>('input.runway-input');
    // At the threshold, which is step 9. One step on is 50 ft beyond it, and one back from there is the threshold again.
    key(input, 'ArrowRight');
    expect(d.sent).toEqual([viewMark(d.at('runway'), 10)]);
    expect(d.one('[data-primitive="text"]').textContent).toBe('At 50');
    key(input, 'ArrowLeft');
    key(input, 'ArrowLeft');
    expect(d.sent.slice(1)).toEqual([viewMark(d.at('runway'), 9), viewMark(d.at('runway'), 8)]);
    expect(d.one('[data-primitive="text"]').textContent).toBe('At -50');
    expect(d.item('runway').mark).toBe(380);
    key(input, 'Home');
    expect(d.sent[3]).toBe(viewMark(d.at('runway'), 0));
    expect(d.one('[data-primitive="text"]').textContent).toBe('At -430');
    expect(d.refused).toEqual([]);
  });
  test('without onMark it is a picture with its words', () => {
    const d = desk('<runway name="08" length={5000} spans={[[0,1800,"Roll"]]} mark={900} />');
    expect(el(d, 'runway').querySelector('button, input, [tabindex]')).toBeNull();
    expect(d.report().controls).toEqual([]);
    expect(d.report().shows).toEqual(expect.arrayContaining(['Runway 08: Runway 08/26, 5,000 ft long', 'Roll to 1,800 ft']));
    expect(partSettings(d.item('runway'))).toEqual([]);
  });
});

describe('player', () => {
  const walk = (more = '') =>
    `<player label="Binary search" step={n} captions={["Start","Look at the middle","Go right","Found"]} ${more} onChange={setN} /><cells label="Sorted" items={[2,5,8,12]} mark={[n]} />`;
  const does = (d: ReturnType<typeof desk>, name: string) => d.one<HTMLButtonElement>(`.player [data-do='${name}']`);
  /** Whether its clock runs. The page has other timers, for what it says aloud. */
  const playing = (d: ReturnType<typeof desk>) => playerPlaying(el(d, 'player'));
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  test('Next, Previous, the track and the keys take a step, and send it', () => {
    const d = desk(walk());
    const part = el(d, 'player');
    expect(part.getAttribute('role')).toBe('group');
    expect(part.getAttribute('aria-label')).toBe('Binary search');
    const [previous, next] = [does(d, 'previous'), does(d, 'next')];
    expect([previous.getAttribute('aria-label'), next.getAttribute('aria-label')]).toEqual(['Previous step', 'Next step']);
    // Without play there is no button for it.
    expect(does(d, 'play').hidden).toBe(true);
    expect(d.one('.player-caption').textContent).toBe('Step 1 of 4: Start');
    next.focus();
    next.click();
    expect(d.sent).toEqual([viewMark(d.at('player'), 1)]);
    expect(d.item('player').step).toBe(1);
    expect(d.one('.player-caption').textContent).toBe('Step 2 of 4: Look at the middle');
    // What it steps follows in the same frame.
    expect(d.item('cells').mark).toEqual([1]);
    expect([el(d, 'player'), does(d, 'previous'), does(d, 'next')]).toEqual([part, previous, next]);
    expect(document.activeElement).toBe(next);
    const track = d.one<HTMLInputElement>('input.player-track');
    expect(track.getAttribute('aria-valuetext')).toBe('Step 2 of 4');
    // The track counts from 1, as a person does. The answer gets the step from 0.
    slide(track, 4);
    expect(d.sent[1]).toBe(viewMark(d.at('player'), 3));
    key(part, 'Home');
    expect(d.sent[2]).toBe(viewMark(d.at('player'), 0));
    key(part, 'ArrowRight');
    expect(d.sent[3]).toBe(viewMark(d.at('player'), 1));
    previous.click();
    expect(d.item('player').step).toBe(0);
    // At the first step there is nowhere back to go.
    previous.click();
    expect(d.sent).toHaveLength(5);
    const { controls } = d.report();
    expect(controls).toEqual([{ label: 'Binary search', value: 'Step 1 of 4: Start' }]);
    expect(partSettings(d.item('player'))).toEqual([['Binary search', 'Step 1 of 4: Start']]);
    expect(describePart(d.item('player'))).toBe('Binary search. Step 1 of 4: Start');
    expect(d.refused).toEqual([]);
    d.disable(true);
    expect(track.disabled).toBe(true);
    next.click();
    key(part, 'ArrowRight');
    expect(d.sent).toHaveLength(5);
    expect(playing(d)).toBe(false);
  });
  test('Play is a clock of the page: a step each beat until the last, and nothing in the answer ticks', () => {
    const d = desk(walk('play={800}'));
    const play = does(d, 'play');
    expect([play.hidden, play.getAttribute('aria-label')]).toEqual([false, 'Play']);
    // It never starts by itself.
    vi.advanceTimersByTime(60000);
    expect(d.sent).toEqual([]);
    expect(playing(d)).toBe(false);
    play.focus();
    play.click();
    expect(play.getAttribute('aria-label')).toBe('Pause');
    expect(playing(d)).toBe(true);
    expect(d.sent).toEqual([]);
    vi.advanceTimersByTime(799);
    expect(d.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(d.sent).toEqual([viewMark(d.at('player'), 1)]);
    expect(d.item('cells').mark).toEqual([1]);
    vi.advanceTimersByTime(1600);
    expect(d.sent).toEqual([1, 2, 3].map((step) => viewMark(d.at('player'), step)));
    // At the last step it is at rest, with nothing left waiting.
    expect(play.getAttribute('aria-label')).toBe('Play');
    expect(playing(d)).toBe(false);
    vi.advanceTimersByTime(60000);
    expect(d.sent).toHaveLength(3);
    // The button is the one it was and still has the keyboard, and Play at the end starts over.
    expect(does(d, 'play')).toBe(play);
    expect(document.activeElement).toBe(play);
    play.click();
    expect(d.sent[3]).toBe(viewMark(d.at('player'), 0));
    // Anything else a person does with it ends the play.
    does(d, 'next').click();
    expect(play.getAttribute('aria-label')).toBe('Play');
    expect(playing(d)).toBe(false);
    expect(d.sent).toHaveLength(5);
    vi.advanceTimersByTime(60000);
    expect(d.sent).toHaveLength(5);
    expect(d.refused).toEqual([]);
    // The answer was only ever told a step: it has no clock of its own for this.
    expect(d.clocks()).toEqual([]);
  });
  test('with loop it goes round, until it is paused', () => {
    const d = desk(walk('play={500} loop'));
    const play = does(d, 'play');
    play.click();
    vi.advanceTimersByTime(500 * 6);
    expect(d.sent).toEqual([1, 2, 3, 0, 1, 2].map((step) => viewMark(d.at('player'), step)));
    expect(play.getAttribute('aria-label')).toBe('Pause');
    play.click();
    expect(play.getAttribute('aria-label')).toBe('Play');
    expect(playing(d)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(6);
  });
  test('it stops when the view is switched off, and does not start in a view that is', () => {
    const d = desk(walk('play={500} loop'));
    const play = does(d, 'play');
    play.click();
    vi.advanceTimersByTime(500);
    expect(d.sent).toHaveLength(1);
    d.disable(true);
    expect(play.getAttribute('aria-label')).toBe('Play');
    expect(playing(d)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(1);
    // Switched off, Play does nothing: a view that is only shown never has a clock.
    play.click();
    expect(playing(d)).toBe(false);
    d.disable(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(1);
    // A view drawn switched off from the first, as for a picture of it.
    const still = desk(walk('play={500} loop'), undefined, true);
    expect(playing(still)).toBe(false);
    does(still, 'play').click();
    expect(playing(still)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(still.sent).toEqual([]);
  });
  test('it stops when the answer puts something else in its place', () => {
    // After the second step the answer shows a meter where the player was.
    const d = desk(
      '{n < 2 ? <player label="Walk" step={n} count={5} play={500} loop onChange={setN} /> : <meter label="Done" value={n} max={5} />}<text>Step {n}</text>'
    );
    const part = el(d, 'player');
    does(d, 'play').click();
    vi.advanceTimersByTime(1000);
    expect(d.sent).toEqual([viewMark(d.at('text') - 1, 1), viewMark(d.at('text') - 1, 2)]);
    expect(d.all('[data-primitive="player"]')).toEqual([]);
    expect(el(d, 'meter').textContent).toContain('Done');
    // The clock went with the element, at once and not at its next beat.
    expect(playerPlaying(part)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(2);
    expect(d.refused).toEqual([]);
  });
  test('it stops when another player takes its place, which starts at rest', () => {
    const d = desk(
      '{n < 2 ? <player label="First walk" step={n} count={5} play={500} loop onChange={setN} /> : <player label="Second walk" step={m} count={3} play={500} loop onChange={setM} />}<text>Step {n} {m}</text>',
      'const [n,setN]=useState(0); const [m,setM]=useState(0)'
    );
    does(d, 'play').click();
    vi.advanceTimersByTime(1000);
    expect(d.sent).toHaveLength(2);
    expect(el(d, 'player').getAttribute('aria-label')).toBe('Second walk');
    expect(does(d, 'play').getAttribute('aria-label')).toBe('Play');
    expect(playing(d)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(2);
    expect(d.one('[data-primitive="text"]').textContent).toBe('Step 2 0');
    // It plays when it is asked to.
    does(d, 'play').click();
    vi.advanceTimersByTime(500);
    expect(d.one('[data-primitive="text"]').textContent).toBe('Step 2 1');
  });
  test('it stops when the view is taken away', () => {
    const d = desk(walk('play={500} loop'));
    const part = el(d, 'player');
    does(d, 'play').click();
    vi.advanceTimersByTime(500);
    expect(d.sent).toHaveLength(1);
    expect(playerPlaying(part)).toBe(true);
    d.destroy();
    expect(playerPlaying(part)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(d.sent).toHaveLength(1);
    // And one whose element was only taken out of the page ends at its next beat.
    const other = desk(walk('play={500} loop'));
    const left = el(other, 'player');
    does(other, 'play').click();
    other.host.remove();
    vi.advanceTimersByTime(500);
    expect(other.sent).toEqual([]);
    expect(playerPlaying(left)).toBe(false);
  });
  test('it asks for one step at a time, so its steps never pile up behind a slow answer', () => {
    // As the bindings do it: what the page sends waits in a queue, and the frame comes when the answer has run.
    const guest = engine.open();
    const delivery = createFrameDelivery(() => undefined);
    let frame = compileAnswerUi(':::jsx\nfunction Answer(){\nconst [n,setN]=useState(0)\nreturn (<stack><stack>\n' + walk('play={500} loop') + '\n</stack></stack>)\n}\n:::')
      .map((p) => guest.install(p))
      .at(-1) as Frame;
    delivery.publish(frame);
    const host = document.body.appendChild(document.createElement('div'));
    const view = createAnswerUiView(host);
    const draw = () => view.render(frame, (node, code) => delivery.enqueue(node, code));
    /** The answer runs what waits, one at a time, and the page shows the frame after the last. */
    const answer = () => {
      const told: number[] = [];
      for (let edit = delivery.take(); edit; edit = delivery.take()) {
        told.push(edit[1] as number);
        frame = delivery.reconcile(guest.input(frame.revision, ...edit), true);
        delivery.publish(frame);
      }
      draw();
      return told;
    };
    try {
      draw();
      host.querySelector<HTMLButtonElement>("[data-do='play']")?.click();
      // Three beats without an answer: it asked once, and waits.
      vi.advanceTimersByTime(1500);
      expect(answer()).toEqual([viewMark(1, 1)]);
      expect(itemsOf(frame)[1].step).toBe(1);
      // The answer came, and it goes on from the step that is shown.
      vi.advanceTimersByTime(500);
      expect(answer()).toEqual([viewMark(1, 2)]);
      vi.advanceTimersByTime(500);
      vi.advanceTimersByTime(500);
      expect(answer()).toEqual([viewMark(1, 3)]);
      // An answer that never comes ends the play after a few beats, with nothing left in the queue behind it.
      vi.advanceTimersByTime(500);
      vi.advanceTimersByTime(5000);
      expect(host.querySelector("[data-do='play']")?.getAttribute('aria-label')).toBe('Play');
      expect(playerPlaying(host.querySelector('.player') as HTMLElement)).toBe(false);
      expect(answer()).toEqual([viewMark(1, 0)]);
      expect(answer()).toEqual([]);
    } finally {
      view.destroy();
      delivery.dispose();
      guest.dispose();
    }
  });
});

describe('scales, fractions and listings', () => {
  test('both neighbors are reachable when the supplied point is between stops', () => {
    for (const [step, start, left, right] of [[0.1, 0.98, 0.9, 1], [1 / 3, 0.5, 1 / 3, 2 / 3]]) {
      for (const direction of [-1, 1]) {
        const d = desk(
          '<numberline min={0} max={1} step={' + step + '} mark={n} onMark={setN} />',
          'const [n,setN]=useState(' + start + ')'
        );
        const input = d.one<HTMLInputElement>('input[type="range"]');
        expect(input.getAttribute('aria-valuetext')).toBe(String(start));
        slide(input, input.valueAsNumber + direction);
        expect(d.item('numberline').mark).toBe(direction < 0 ? left : right);
        expect(input.max).toBe(String(Math.round(1 / step)));
      }
    }
  });
  test('keeps the thumb, tick positions and spoken bounds consistent at large offsets', () => {
    const d = desk(
      '<numberline label="Distance" min={100000000000} max={100000000001} step={0.1} interval={[100000000000,100000000001,"(]"]} mark={n} onMark={setN} />',
      'const [n,setN]=useState(100000000000)'
    );
    const input = d.one<HTMLInputElement>('input[type="range"]');
    expect(d.one('.nl-bounds').getAttribute('aria-label')).toBe('Interval from 100000000000 excluded to 100000000001 included');
    expect(d.one('.nl-closed')).toBeTruthy();
    expect(d.one('.nl-open')).toBeTruthy();
    expect(parseFloat(d.one('.nl-division').style.left)).toBeCloseTo(10, 2);
    slide(input, 1);
    expect(input.valueAsNumber).toBe(1);
    expect(input.getAttribute('aria-valuetext')).toBe('100000000000.1');
    slide(input, 2);
    expect(input.valueAsNumber).toBe(2);
    expect(input.getAttribute('aria-valuetext')).toBe('100000000000.2');
  });
  test('keeps close ticks distinct and shows hundredths without a DOM node per piece', () => {
    const d = desk(`<numberline min={0} max={1} ticks={[[2/3,"2/3"],[0.63,"0.63"]]} />
      <strip fractions={[["A",75,100],["B",15,30]]} />`);
    expect(d.all('.nl-name').map((n) => n.textContent)).toEqual(['2/3 · ≈0.666667', '0.63']);
    expect(d.all('.strip-dense').map((n) => n.style.getPropertyValue('--share'))).toEqual(['75%', '50%']);
  });
  test('two editable parts can sum past 100 without losing the exact fraction or drawing extra rules', () => {
    const d = desk(`<strip fractions={[["Blue",b,b+w],["White",w,b+w]]} />
      <input type="number" label="Blue parts" min={1} max={100} value={b} onChange={setB} />
      <input type="number" label="White parts" min={1} max={100} value={w} onChange={setW} />`,
      'const [b,setB]=useState(3)\nconst [w,setW]=useState(5)');
    const [blue, white] = d.all<HTMLInputElement>('input[type="number"]');
    for (const [b, w] of [[100, 5], [100, 100], [3, 100], [3, 97]]) {
      if (blue.valueAsNumber !== b) slide(blue, b);
      if (white.valueAsNumber !== w) slide(white, w);
      const total = b + w;
      expect(partResults(d.item('strip'))).toEqual(['Blue · ' + b + '/' + total, 'White · ' + w + '/' + total]);
      const bars = d.all('.strip-dense');
      expect(bars).toHaveLength(2);
      bars.forEach((bar, i) => {
        expect(bar.childElementCount).toBe(0);
        expect(parseFloat(bar.style.getPropertyValue('--share'))).toBeCloseTo(100 * [b, w][i] / total);
        expect(bar.classList.contains('strip-ruled')).toBe(total === 100);
        expect(bar.style.getPropertyValue('--piece')).toBe(total === 100 ? '1%' : '');
      });
    }
    expect(d.refused).toEqual([]);
  });
  test('seven rows keep equal wholes and unreduced divisions, then return to six rows of pieces', () => {
    const d = desk(`<strip fractions={[["A",2,4],["B",1,2],["Sum",9,4],["Zero",0,3],["C",2,7],["D",3,8],["Max",400,100]].slice(0,7-n)} />
      <button onPress={() => setN(1-n)}>Toggle last row</button>`);
    const compact = () => {
      const tracks = d.all('.strip-compact .strip-track');
      expect(tracks).toHaveLength(7);
      expect(tracks.every((t) => t.children.length === 4 && t.getAttribute('aria-hidden') === 'true')).toBe(true);
      const shares = (row: number) => Array.from(tracks[row].children, (whole) =>
        (whole as HTMLElement).style.getPropertyValue('--share'));
      expect(shares(0)).toEqual(['50%', '0%', '0%', '0%']);
      expect(shares(1)).toEqual(shares(0));
      expect(shares(2)).toEqual(['100%', '100%', '25%', '0%']);
      expect(shares(3)).toEqual(['0%', '0%', '0%', '0%']);
      expect(shares(6)).toEqual(['100%', '100%', '100%', '100%']);
      expect(d.all('.strip-whole:first-child').slice(0, 2).map((el) => el.style.getPropertyValue('--piece')))
        .toEqual(['25%', '50%']);
    };
    compact();
    d.one<HTMLButtonElement>('button').click();
    expect(d.all('.strip-compact')).toHaveLength(0);
    expect(d.all('.strip-whole')).toHaveLength(6 * 3);
    expect(d.all('.strip-filled')).toHaveLength(17);
    d.one<HTMLButtonElement>('button').click();
    compact();
  });
  test('24 labelled rows use at most one drawing element per whole, even with 24 divisions', () => {
    const name = 'W'.repeat(60);
    const rows = Array.from({ length: 24 }, (_, i) => [i ? 'Row ' + (i + 1) : name, i * 4 + 4, 24]);
    const d = desk('<strip label="Totals" fractions={' + JSON.stringify(rows) + '} />');
    const strip = d.one('.strip-compact');
    expect(strip.querySelector('strong')?.textContent).toBe('Totals');
    expect(d.all('.strip-track')).toHaveLength(24);
    expect(d.all('.strip-dense')).toHaveLength(24 * 4);
    expect(strip.querySelectorAll('*').length).toBeLessThanOrEqual(1 + 24 * (2 + 4));
    expect(partResults(d.item('strip'))).toEqual(rows.map(([name, n]) => name + ' · ' + n + '/24'));
    expect(strip.textContent).toContain(name + ' · 4/24');
    expect(strip.textContent).toContain('Row 24 · 96/24');
  });
  test('shows a rounded endpoint and avoids repeating a name written with a minus sign', () => {
    const d = desk('<numberline min={-5} max={30} ticks={[[-3,"−3"],[29.999999999999996,"End"]]} />');
    expect(d.all('.nl-name').map((n) => n.textContent)).toEqual(['-3', 'End · 30']);
  });
  test('keeps the unit on a rescaled interval and distinguishes a mark just below the upper bound', () => {
    const d = desk(`<numberline min={0} max={2e12} unit="m" interval={[1e12, 2e12, "[)"]}
      ticks={[[1e12, "1000000000000 m"], [2e12, "2000000000000"]]} mark={1999999999999.9998} />`);
    expect(d.one('.nl-bounds').textContent).toBe('[1, 2) ×10¹² m');
    expect(d.all('.nl-name').map((el) => el.textContent)).toEqual(['1 ×10¹² m', '2 ×10¹² m']);
    expect(d.one('.nl-value').textContent).toBe('1.9999999999999998 ×10¹² m');
    expect(describePart(d.item('numberline'))).toContain('Interval [1, 2) ×10¹² m');
  });
  test('keeps the slider focused while a single edit updates all linked representations', () => {
    const d = desk(`<numberline label="Sixths" min={0} max={12} step={1} ticks={[[6,"One whole"]]} mark={n} onMark={setN} />
      <strip label="Parts" fractions={[["Total",n,6],["Half",1,2]]} />
      <code lines={["n = read()", "print(n)"]} skip={[2]} notes={[[2, "n = " + n]]} />`);
    const input = d.one<HTMLInputElement>('input[type="range"]');
    input.focus();
    slide(input, 7);
    expect(document.activeElement).toBe(input);
    expect(d.refused).toEqual([]);
    expect(input.getAttribute('aria-valuetext')).toBe('7');
    expect(input.style.getPropertyValue('--filled')).toBe(String(7 / 12));
    expect(partSettings(d.item('numberline'))).toEqual([['Sixths', '7']]);
    expect(describePart(d.item('strip'))).toContain('7/6');
    expect(d.all('.strip-whole')).toHaveLength(4);
    expect(d.all('.strip-filled')).toHaveLength(8);
    expect(d.one('.listing-note').textContent).toBe('n = 7');
    expect(describePart(d.item('code'))).toContain('n = 7');
    expect(d.item('code').lines).toEqual(['n = read()', 'print(n)']);
    slide(input, 0);
    expect(d.all('.strip-whole')).toHaveLength(2);
    expect(d.one('.listing-note').textContent).toBe('n = 0');
    expect(desk('<numberline min={-1} max={1} mark={n} onMark={setN} />', undefined, true).one<HTMLInputElement>('input').disabled).toBe(true);
  });
});

describe('all figures', () => {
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
<map label="Pattern" unit="NM" places={[["KBFI", 0, 0], ["You", pos[0], pos[1], "aircraft"]]} rings={[["KBFI", 5]]} step={0.5} onMove={(b, r) => setPos([b, r])} />
<cells label="Legs" items={["Out", "Back", "Hold"]} mark={[leg]} onPress={setLeg} />
<compass label="Course" needles={[[course, "Course"]]} step={5} onChange={setCourse} />
<vectors label="Wind" unit="kt" arrows={[["Wind", wind[0], wind[1], "signal", "from"]]} resolve={140} step={10} lengthStep={1} onChange={(b, l) => setWind([b, l])} />
<runway label="Takeoff" name="14R" length={10000} spans={[[0, 1800, "Ground roll"]]} mark={roll} onMark={setRoll} />
<player label="Leg" step={leg} count={3} onChange={setLeg} />
<numberline min={0} max={2} mark={leg} />
<strip fractions={[["Done",leg,3]]} />
<distribution label="Distance" kind="box" values={[5,10,10,20]} />
<input type="range" label="Gust" min={0} max={40} value={gust} onChange={setGust} />
<button onPress={() => setBank(0)}>Level</button>`;
  const state = `const [part,setPart]=useState(2); const [bank,setBank]=useState(30); const [cg,setCg]=useState([41, 2000]); const [at,setAt]=useState(900)
const [said,setSaid]=useState(0); const [node,setNode]=useState(0); const [done,setDone]=useState([false, false, false]); const [gust,setGust]=useState(22)
const [pos,setPos]=useState([90,8]); const [leg,setLeg]=useState(1); const [course,setCourse]=useState(185); const [wind,setWind]=useState([240,18]); const [roll,setRoll]=useState(900)`;
  test('stand together in one view, each drawn by its own part and each sending from its own place', () => {
    const d = desk(everything, state);
    const tags = Object.keys(tagParts);
    // Private tools live in a separate view. Adding one to the main
    // example would (correctly) suppress the settings report below.
    const local = desk(`
<lineage records={[["A",12],["B",8]]} matches={[["A","red"],["A","blue"],["B","red"]]} />
<equation original="2(x+3)=10" attempt="2x+3=10" />
<traces before="a@1" after="b@1" />
<edits original="Hello world" changes={[["Hello","Hi"]]} />
<regions before="old@1" after="new@1" boxes={[["Save",10,20,30,40]]} />
<slice offset={1.5} />
<solid vertices={[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]} />
<frames calls={[["main",1,[]]]} />
<unicode original="café" />
<motion mode="velocity" points={[[0,6],[4,-2]]} />
<counterexample limit={2} length={3} />
<balance total={90} terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,3]]} />
`, '');
    expect(local.report()).toEqual({ controls: [], shows: [] });
    expect(tags).toHaveLength(30);
    for (const tag of tags) {
      expect(isPart({ tag } as ViewItem)).toBe(true);
      const selector = `[data-primitive="${tag}"]`;
      expect(d.all(selector).length + local.all(selector).length).toBeGreaterThan(0);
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
    // And to each of the six that came later.
    key(d.one('.map-mover'), 'ArrowRight');
    d.all<HTMLButtonElement>('button.cell')[2].click();
    key(d.one('.compass-face'), 'ArrowRight');
    key(d.one('.vectors-handle'), 'ArrowUp');
    key(d.one('input.runway-input'), 'ArrowRight');
    d.one<HTMLButtonElement>(".player [data-do='previous']").click();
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
      // Half a mile east, the third cell, a step of 5 degrees, a knot more, 50 ft on, and a step back from the third.
      viewHandle(at('map'), 90, 17),
      viewMark(at('cells'), 2),
      viewMark(at('compass'), 38),
      viewHandle(at('vectors'), 24, 19),
      viewMark(at('runway'), 19),
      viewMark(at('player'), 1),
    ]);
    expect(d.item(at('tokens')).mark).toBe(0);
    expect(d.item(at('plot')).mark).toBe(60);
    expect(d.item(at('timeline')).mark).toBe(750);
    expect(d.item(at('sequence')).mark).toBe(1);
    expect(d.item(at('graph')).marked).toEqual([2]);
    expect(d.item(at('steps')).done).toEqual([false, true, false]);
    expect(d.item(at('facts')).rows).toEqual([['Bank', '60'], ['Step', '1']]);
    expect(d.item(at('map')).places?.[1]).toEqual(['You', 8.5, 0, 'aircraft']);
    expect(d.item(at('compass')).needles?.[0][0]).toBe(190);
    expect(d.item(at('vectors')).arrows?.[0]).toEqual(['Wind from 240°, 19 kt', 240, 19, 'signal', 'from']);
    expect(d.item(at('runway')).mark).toBe(950);
    // The cells and the player show the same step, which either of them sets.
    expect([d.item(at('cells')).mark, d.item(at('player')).step]).toEqual([[1], 1]);
    // Thirteen frames on, every element is the one first made.
    expect(d.all('[data-primitive]')).toEqual(made);
    // A reader gets each control by its name, and the rest as lines.
    const { controls, shows } = d.report();
    expect(controls.map((control) => control.label)).toEqual([
      'METAR', 'Stall speed', 'Envelope, handle', 'TAF', 'Radio', 'Flow', 'Before takeoff',
      'You', 'Legs', 'Course', 'Wind', 'Takeoff', 'Leg',
      'Gust',
    ]);
    expect(controls.map((control) => control.value)).toEqual([
      'KBFI', 'Bank 60: Vs 68', '41.1, 2,000, inside Normal', '12:30: VFR', 'Step 2 of 2', 'Fly', 'Trim',
      '8.5 NM from KBFI on the 090 bearing', 'Back', 'Course 190°', 'Wind from 240°, 19 kt', '950 ft from the start, 9,050 ft remaining', 'Leg 2 of 3',
      22,
    ]);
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
  test('the six that came later keep their elements and the keyboard too when something arrives before them', () => {
    const d = desk(
      `{n > 0 && <note tone="info">Picked {n}</note>}
<cells label="Legs" items={["Out", "Back", "Hold"]} mark={[n]} onPress={setN} />
<map label="Pattern" places={[["KBFI", 0, 0], ["You", 90, n + 1, "aircraft"]]} step={1} onMove={(b, r) => setN(r)} />
<compass label="Course" needles={[[n * 10, "Course"]]} step={10} onChange={(c) => setN(c / 10)} />
<vectors label="Wind" arrows={[["Wind", 240, n + 1]]} lengthStep={1} onChange={(b, l) => setN(l)} />
<runway label="Roll" length={1000} unit="m" step={100} mark={n * 100} onMark={(at) => setN(at / 100)} />
<player label="Leg" step={n} count={3} onChange={setN} />`
    );
    const six = ['cells', 'map', 'compass', 'vectors', 'runway', 'player'];
    const before = itemsOf(d.frame());
    const kept = six.map((tag) => el(d, tag));
    const cell = d.all<HTMLButtonElement>('button.cell')[1];
    cell.focus();
    cell.click();
    const after = itemsOf(d.frame());
    expect(after.map((p) => p.tag)).toEqual(['stack', 'note', ...six]);
    // Each is matched to the one it was, a place further on, though what it shows has changed.
    expect(matchItems(before, after)).toEqual([0, -1, 1, 2, 3, 4, 5, 6]);
    expect(six.map((tag) => el(d, tag))).toEqual(kept);
    expect(document.activeElement).toBe(cell);
    // And what each sends next is from its new place.
    key(d.one('.compass-face'), 'ArrowRight');
    d.one<HTMLButtonElement>(".player [data-do='previous']").click();
    key(d.one('input.runway-input'), 'ArrowRight');
    expect(d.sent).toEqual([viewMark(1, 1), viewMark(4, 2), viewMark(7, 1), viewMark(6, 2)]);
    expect(six.map((tag) => el(d, tag))).toEqual(kept);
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
  test('a player at its fastest over cells that change is no flashing, and neither is a needle swung to and fro', () => {
    vi.useFakeTimers();
    try {
      const d = desk(
        `<player label="Walk" step={n} count={8} play={300} loop onChange={setN} />
<cells label="Bits" items="10110010" mark={[n]} dim={n % 2 ? [0, 1, 2, 3] : [4, 5, 6, 7]} spans={[[n % 2 ? 0 : 4, n % 2 ? 3 : 7, "window", n % 2 ? "bad" : "good"]]} />
<compass label="Course" needles={[[n % 2 ? 90 : 270, "Course"]]} sectors={[[n % 2 ? 0 : 180, n % 2 ? 179 : 359, "Now", "warn"]]} />
<runway label="Roll" length={5000} spans={[[0, n % 2 ? 4500 : 500, "Roll", n % 2 ? "bad" : "good"]]} remaining />`
      );
      const guard = createFlashGuard();
      expect(guard.show(d.frame(), false)).toBe(0);
      d.one<HTMLButtonElement>(".player [data-do='play']").click();
      for (let i = 0; i < 16; i++) {
        vi.advanceTimersByTime(300);
        // The clock of the page asks as a person does, and no faster than a person may.
        expect(guard.wait(d.frame())).toBe(0);
        expect(guard.show(d.frame(), false)).toBe(0);
      }
      expect(d.sent).toHaveLength(16);
      expect(d.refused).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
