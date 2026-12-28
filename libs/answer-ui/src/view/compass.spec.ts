// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { describeCompass, drawCompass, type CompassAct, type CompassItem } from './compass';
import { compassStyles } from './compass-styles';

function mount(p: CompassItem, act?: CompassAct, options?: { disabled?: boolean }) {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  drawCompass(el, p, act, options);
  return el;
}
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
/** What the parts say, with the spaces that keep a number by its unit read as spaces. */
const texts = (el: Element, selector: string) => all(el, selector).map((part) => (part.textContent ?? '').replace(/\u00a0/g, ' '));
const turns = (el: Element, selector: string) => all<SVGElement>(el, selector).map((part) => part.style.transform);
const face = (el: Element) => one<SVGSVGElement>(el, 'svg.compass-face');

const both: CompassItem = {
  label: 'Course and heading',
  up: 0,
  needles: [[185, 'Course 185°', 'ink', 'solid'], [176, 'Heading 176°', 'signal', 'dash']],
  gap: true,
  sectors: [[0, 179, 'Odd thousands + 500', 'tint'], [180, 359, 'Even thousands + 500', '']],
  winds: [[240, '240° at 18 kt']],
  strips: [[270, '27', '09']],
};
const course = (at: number, more: Partial<CompassItem> = {}): CompassItem => ({
  label: 'Set the course',
  up: 0,
  needles: [[at, `Course ${String(at).padStart(3, '0')}°`, 'ink', 'solid']],
  change: true,
  step: 5,
  ...more,
});

test('a rose with ticks every 10 degrees and the numbers a pilot reads', () => {
  const el = mount({ label: 'Compass', up: 0 });
  expect(el.classList.contains('compass')).toBe(true);
  expect(el.getAttribute('role')).toBe('group');
  expect(el.getAttribute('aria-label')).toBe('Compass');
  expect(all(el, '.compass-ticks path')).toHaveLength(36);
  expect(texts(el, '.compass-numbers text')).toEqual(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33']);
  expect(all(el, '.compass-numbers text.compass-point')).toHaveLength(4);
  // Each number is on its bearing: the spoke it is on is turned there.
  expect(all(el, '.compass-numbers > g').map((spoke) => spoke.getAttribute('transform'))).toEqual(
    Array.from({ length: 12 }, (_, i) => `rotate(${i * 30})`)
  );
  // A tick every 30 degrees is longer.
  const long = (d: string) => Math.hypot(...(d.match(/-?[\d.]+/g) ?? []).map(Number).reduce((to, n, i, list) => (i < 2 ? [...to, n - list[i + 2]] : to), [] as number[]));
  const ticks = all(el, '.compass-ticks path').map((tick) => Math.round(long(tick.getAttribute('d') ?? '')));
  expect(ticks.slice(0, 4)).toEqual([9, 5, 5, 9]);
  // Nothing to turn: the picture is for the eye, and there is nothing else to say.
  expect(face(el).getAttribute('aria-hidden')).toBe('true');
  expect(face(el).hasAttribute('role')).toBe(false);
  expect(face(el).hasAttribute('tabindex')).toBe(false);
  expect(one(el, '.compass-words').textContent).toBe('');
  expect(all(el, '.compass-needle, .compass-wind, .compass-strip, .compass-sectors path, .compass-name')).toHaveLength(0);
});

test('needles, the angle between them, sectors, a wind and a runway, each with its name', () => {
  const el = mount(both);
  expect(one(el, '.compass-head').textContent).toBe('Course and heading');
  // Each needle on its true bearing, in its color and its line.
  expect(turns(el, '.compass-needle')).toEqual(['rotate(185deg)', 'rotate(176deg)']);
  expect(all(el, '.compass-needle').map((needle) => [needle.getAttribute('data-paint'), needle.getAttribute('data-style')])).toEqual([
    ['ink', 'solid'],
    ['signal', 'dash'],
  ]);
  expect(all(el, '.compass-needle .compass-tip')).toHaveLength(2);
  expect(turns(el, '.compass-wind')).toEqual(['rotate(240deg)']);
  expect(turns(el, '.compass-strips .compass-strip')).toEqual(['rotate(270deg)']);
  // One lands on 27 from the east: its number is at the east end, and both stay upright.
  expect(texts(el, '.compass-ends text')).toEqual(['09', '27']);
  expect(turns(el, '.compass-ends text')).toEqual(['rotate(-270deg)', 'rotate(-270deg)']);
  // A sector written up to 179 meets the next from 180. Each has a shade, and two that touch have two.
  const wedges = all(el, '.compass-sectors path');
  expect(wedges.map((wedge) => [wedge.getAttribute('data-paint'), wedge.getAttribute('data-shade')])).toEqual([['tint', '0'], [null, '1']]);
  expect(wedges[0].getAttribute('d')).toBe('M0 0L0 -88A88 88 0 0 1 0 88Z');
  expect(wedges[1].getAttribute('d')).toBe('M0 0L0 88A88 88 0 0 1 0 -88Z');
  expect(one(el, '.compass-gap').getAttribute('d')).toMatch(/^M-?[\d.]+ -?[\d.]+A50 50 0 0 1 -?[\d.]+ -?[\d.]+$/);
  // The names: needles, winds, sectors, then the angle.
  expect(texts(el, '.compass-name')).toEqual(['Course 185°', 'Heading 176°', '240° at 18 kt', 'Odd thousands + 500', 'Even thousands + 500', '9°']);
  expect(all(el, '.compass-name').map((name) => name.getAttribute('data-kind'))).toEqual(['needle', 'needle', 'wind', 'sector', 'sector', 'gap']);
  expect(all(el, '.compass-name').map((name) => name.getAttribute('data-paint'))).toEqual(['ink', 'signal', 'info', null, null, null]);
  // Every name has a place of its own, and the box is as high as they take.
  for (const name of all(el, '.compass-name')) expect([name.style.left, name.style.top, name.style.width].every(Boolean)).toBe(true);
  // In a column of 320 the rose gives way to the names beside it, down to seven tenths of its size.
  expect(parseFloat(one(el, '.compass-box').style.height)).toBeGreaterThanOrEqual(154);
  expect(face(el).style.width).toBe('154px');
  expect(face(el).style.getPropertyValue('--small')).toBe('0.7');
  expect(face(el).getAttribute('viewBox')).toMatch(/^-110 -?[\d.]+ 220 [\d.]+$/);
  // The same in words, for a reader who does not see the picture.
  expect(one(el, '.compass-names').getAttribute('aria-hidden')).toBe('true');
  expect(one(el, '.compass-words').textContent).toBe(
    'Course 185°. Heading 176°. 9° between Course and Heading. 000° to 179°: Odd thousands + 500. 180° to 359°: Even thousands + 500. Wind from 240° at 18 kt. Runway 27/09 on 270°.'
  );
});

test('the text equivalent says every needle, the angle, the sectors, the winds and the runways', () => {
  expect(describeCompass(both)).toBe(
    'Course and heading. Course 185°. Heading 176°. 9° between Course and Heading. 000° to 179°: Odd thousands + 500. 180° to 359°: Even thousands + 500. Wind from 240° at 18 kt. Runway 27/09 on 270°.'
  );
  expect(describeCompass({ label: 'Compass', up: 0 })).toBe('Compass.');
  expect(
    describeCompass({ label: 'Bearing to the station', up: 310, needles: [[310, 'Heading 310°', 'ink', 'solid'], [355, 'Station 355°', 'signal', 'solid']], gap: true })
  ).toBe('Bearing to the station. Heading 310°. Station 355°. 45° between Heading and Station. 310° is at the top.');
  expect(
    describeCompass({
      label: 'Hold',
      up: 0,
      sectors: [[270, 380, 'Parallel', ''], [0, 360, 'Everywhere', ''], [90, 180, '', 'bad']],
      winds: [[20, 'Gusting 31 kt aloft'], [300, '300°']],
      strips: [[160, '16L', '34R']],
    })
  ).toBe('Hold. 270° to 020°: Parallel. All bearings: Everywhere. 090° to 180°. Wind from 020°, Gusting 31 kt aloft. Wind from 300°. Runway 16L/34R on 160°.');
  // The angle is the short way round, to a tenth of a degree.
  const apart = (a: number, b: number) =>
    describeCompass({ label: 'A', up: 0, needles: [[a, 'Course ' + a, 'ink', 'solid'], [b, 'Heading (true) ' + b + '°', 'ink', 'solid']], gap: true });
  expect(apart(350, 10)).toBe('A. Course 350. Heading (true) 10°. 20° between Course and Heading (true).');
  expect(apart(10.25, 12)).toContain('1.8° between');
  expect(apart(90, 90)).toContain('0° between');
});

test('with a heading at the top the card turns, and every number stays upright', () => {
  const el = mount({ label: 'Relative', up: 310, needles: [[310, 'Heading 310°', 'ink', 'solid'], [355, 'Station 355°', 'signal', 'solid']], strips: [[160, '16L', '34R']] });
  expect(one<SVGElement>(el, '.compass-card').style.transform).toBe('rotate(-310deg)');
  // On the card the needles keep their bearings: the heading is at the top of the page.
  expect(turns(el, '.compass-needle')).toEqual(['rotate(310deg)', 'rotate(355deg)']);
  const numbers = turns(el, '.compass-numbers text');
  expect(numbers[0]).toBe('rotate(310deg)');
  expect(numbers[3]).toBe('rotate(220deg)');
  expect(turns(el, '.compass-ends text')).toEqual(['rotate(150deg)', 'rotate(150deg)']);
  expect(one(el, '.compass-lubber').hasAttribute('data-on')).toBe(true);
  expect(one(el, '.compass-words').textContent).toContain('310° is at the top.');
  // North up again: no mark at the top.
  drawCompass(el, { label: 'Relative', up: 0 });
  expect(one(el, '.compass-lubber').hasAttribute('data-on')).toBe(false);
  // The card goes the short way round to north, which is 50 degrees on.
  expect(one<SVGElement>(el, '.compass-card').style.transform).toBe('rotate(-360deg)');
  expect(turns(el, '.compass-numbers text')[0]).toBe('rotate(360deg)');
});

test('a needle to turn makes the rose a slider that says the needle', () => {
  const el = mount(course(185), { change: () => undefined });
  const told = ['role', 'tabindex', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'aria-disabled', 'aria-hidden'].map((name) =>
    face(el).getAttribute(name)
  );
  expect(told).toEqual(['slider', '0', 'Set the course', '0', '359', '185', 'Course 185°', null, null]);
  expect(face(el).hasAttribute('data-turn')).toBe(true);
  expect(all(el, '.compass-needle[data-turn]')).toHaveLength(1);
  // Its grip is over every needle, where one that lies on it does not hide it.
  expect(all(el, '.compass-hold[data-on] .compass-grip')).toHaveLength(1);
  expect(one<SVGElement>(el, '.compass-hold').style.transform).toBe('rotate(185deg)');
  expect(one(el, '.compass-needles').compareDocumentPosition(one(el, '.compass-hold')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Only the first needle turns.
  drawCompass(el, { ...course(185), needles: [[185, 'Course 185°', 'ink', 'solid'], [90, 'Wind 090°', 'info', 'solid']] });
  expect(all(el, '.compass-needle').map((needle) => needle.hasAttribute('data-turn'))).toEqual([true, false]);
});

function key(el: Element, name: string, more: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  face(el).dispatchEvent(event);
  return event;
}

test('the arrow keys turn the needle a step, the page keys 30 degrees, and Home north', () => {
  const onChange = vi.fn();
  const el = mount(course(185), { change: onChange });
  const heard = (name: string) => {
    onChange.mockClear();
    expect(key(el, name).defaultPrevented).toBe(true);
    return onChange.mock.calls[0]?.[0];
  };
  expect(['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'PageUp', 'PageDown', 'Home'].map(heard)).toEqual([190, 190, 180, 180, 215, 155, 0]);
  // Round the top both ways.
  drawCompass(el, course(355), { change: onChange });
  expect(heard('ArrowRight')).toBe(0);
  expect(heard('PageUp')).toBe(25);
  drawCompass(el, course(0), { change: onChange });
  expect(heard('ArrowLeft')).toBe(355);
  expect(heard('PageDown')).toBe(330);
  drawCompass(el, course(185, { step: 2.5 }), { change: onChange });
  expect(heard('ArrowRight')).toBe(187.5);
  drawCompass(el, course(185, { step: undefined }), { change: onChange });
  expect(heard('ArrowLeft')).toBe(184);
  // Other keys are the page's, and so is a key with Control or Command.
  onChange.mockClear();
  expect(key(el, 'a').defaultPrevented).toBe(false);
  expect(key(el, 'Tab').defaultPrevented).toBe(false);
  expect(key(el, 'ArrowRight', { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(key(el, 'ArrowRight', { metaKey: true }).defaultPrevented).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
});

/** A pointer on a rose that is 220 across from 50, 10 on the page. */
function pointer(el: Element) {
  const svg = face(el);
  svg.getBoundingClientRect = () => ({ left: 50, top: 10, width: 220 }) as DOMRect;
  const top = Number(svg.getAttribute('viewBox')?.split(' ')[1]);
  const [cx, cy] = [160, 10 - top];
  /** An event at a place given from the center of the rose. */
  return (type: string, x: number, y: number, more: object = {}) => {
    const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx + x, clientY: cy + y }), { pointerId: 1, isPrimary: true, ...more });
    one(el, '.compass-reach').dispatchEvent(event);
    return event;
  };
}

test('a press anywhere on the rose puts the needle there, and it follows the finger', () => {
  const onChange = vi.fn();
  const el = mount(course(185), { change: onChange });
  const send = pointer(el);
  // Moving over it without pressing does nothing.
  send('pointermove', 60, 0);
  expect(onChange).not.toHaveBeenCalled();
  const down = send('pointerdown', 60, 0);
  expect(onChange).toHaveBeenLastCalledWith(90);
  // The press selects no text, the keys work from then on, and nothing eases to its place under a finger.
  expect(down.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(face(el));
  expect(el.hasAttribute('data-held')).toBe(true);
  send('pointermove', 0, 60);
  expect(onChange).toHaveBeenLastCalledWith(180);
  // On a step: 47 degrees is 45.
  send('pointermove', 60 * Math.sin((47 * Math.PI) / 180), -60 * Math.cos((47 * Math.PI) / 180));
  expect(onChange).toHaveBeenLastCalledWith(45);
  // The same step again is not sent again, and at the center there is no bearing.
  send('pointermove', 61 * Math.sin((46 * Math.PI) / 180), -61 * Math.cos((46 * Math.PI) / 180));
  send('pointermove', 2, 2);
  expect(onChange).toHaveBeenCalledTimes(3);
  // Past the rim it still follows, as long as it is held.
  send('pointermove', -300, 0);
  expect(onChange).toHaveBeenLastCalledWith(270);
  send('pointerup', -300, 0);
  expect(el.hasAttribute('data-held')).toBe(false);
  send('pointermove', 0, -60);
  expect(onChange).toHaveBeenCalledTimes(4);
});

test('what is not a press on the rose is left alone', () => {
  const onChange = vi.fn();
  const el = mount(course(185), { change: onChange });
  const send = pointer(el);
  // Beside the rose, another finger, another button, and another pointer while one holds.
  expect(send('pointerdown', 130, 0).defaultPrevented).toBe(false);
  send('pointerdown', 60, 0, { isPrimary: false });
  one(el, '.compass-reach').dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: 220, clientY: 100, button: 2 }), { pointerId: 1, isPrimary: true }));
  expect(onChange).not.toHaveBeenCalled();
  send('pointerdown', 60, 0);
  send('pointermove', 0, 60, { pointerId: 2 });
  send('pointerup', 0, 60, { pointerId: 2 });
  expect(el.hasAttribute('data-held')).toBe(true);
  expect(onChange).toHaveBeenCalledTimes(1);
  // A press where the needle is asks for nothing new.
  send('pointercancel', 0, 0);
  onChange.mockClear();
  send('pointerdown', 60 * Math.sin((185 * Math.PI) / 180), -60 * Math.cos((185 * Math.PI) / 180));
  expect(onChange).not.toHaveBeenCalled();
});

test('with a heading at the top, a press gives the bearing that is drawn there', () => {
  const onChange = vi.fn();
  const el = mount(course(185, { up: 90 }), { change: onChange });
  const send = pointer(el);
  send('pointerdown', 0, -60);
  expect(onChange).toHaveBeenLastCalledWith(90);
  send('pointermove', 60, 0);
  expect(onChange).toHaveBeenLastCalledWith(180);
});

test('a rose that is disabled says so and turns for nothing', () => {
  for (const [p, options] of [[course(185), { disabled: true }], [course(185, { disabled: true }), {}]] as const) {
    const onChange = vi.fn();
    const el = mount(p, { change: onChange }, options);
    expect(face(el).getAttribute('role')).toBe('slider');
    expect(face(el).getAttribute('aria-disabled')).toBe('true');
    expect(face(el).hasAttribute('data-turn')).toBe(false);
    expect(key(el, 'ArrowRight').defaultPrevented).toBe(false);
    const send = pointer(el);
    expect(send('pointerdown', 60, 0).defaultPrevented).toBe(false);
    send('pointermove', 0, 60);
    expect(onChange).not.toHaveBeenCalled();
    // Able again in the same element.
    drawCompass(el, course(185), { change: onChange });
    expect(face(el).hasAttribute('aria-disabled')).toBe(false);
    key(el, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith(190);
  }
});

test('the same elements take the next frame: the needle turns, and the focus stays', () => {
  const onChange = vi.fn();
  const el = mount(course(350), { change: onChange });
  const kept = [face(el), one(el, '.compass-card'), one(el, '.compass-needle'), one(el, '.compass-name'), one(el, '.compass-words'), one(el, '.compass-box')];
  face(el).focus();
  expect(document.activeElement).toBe(face(el));
  drawCompass(el, course(10), { change: onChange });
  const now = [face(el), one(el, '.compass-card'), one(el, '.compass-needle'), one(el, '.compass-name'), one(el, '.compass-words'), one(el, '.compass-box')];
  now.forEach((part, i) => expect(part).toBe(kept[i]));
  expect(document.activeElement).toBe(face(el));
  // From 350 to 010 is 20 degrees on, not 340 back.
  expect(turns(el, '.compass-needle')).toEqual(['rotate(370deg)']);
  expect(face(el).getAttribute('aria-valuenow')).toBe('10');
  expect(face(el).getAttribute('aria-valuetext')).toBe('Course 010°');
  expect(texts(el, '.compass-name')).toEqual(['Course 010°']);
  expect(one(el, '.compass-words').textContent).toBe('Course 010°.');
  // The newest function is the one that hears.
  const later = vi.fn();
  drawCompass(el, course(10), { change: later });
  key(el, 'ArrowRight');
  expect(later).toHaveBeenLastCalledWith(15);
  expect(onChange).not.toHaveBeenCalled();
  // More and fewer things, in the same picture.
  drawCompass(el, both);
  expect(face(el)).toBe(kept[0]);
  expect(one(el, '.compass-needle')).toBe(kept[2]);
  expect(all(el, '.compass-needle')).toHaveLength(2);
  expect(face(el).hasAttribute('role')).toBe(false);
  expect(face(el).getAttribute('aria-hidden')).toBe('true');
  drawCompass(el, { label: 'Compass', up: 0 });
  expect(all(el, '.compass-needle, .compass-wind, .compass-strip, .compass-sectors path, .compass-name, .compass-leaders path')).toHaveLength(0);
  expect(one(el, '.compass-gap').hasAttribute('d')).toBe(false);
  // An element someone else emptied is built again.
  el.replaceChildren();
  drawCompass(el, both);
  expect(all(el, '.compass-needle')).toHaveLength(2);
  expect(all(el, 'svg.compass-face')).toHaveLength(1);
});

test('the name of the needle that turns stays under the rose', () => {
  const el = mount(course(90), { change: () => undefined });
  const name = one(el, '.compass-name');
  const [left, top] = [name.style.left, name.style.top];
  expect(name.getAttribute('data-side')).toBe('mid');
  drawCompass(el, course(275), { change: () => undefined });
  expect([name.style.left, name.style.top]).toEqual([left, top]);
  expect(all(el, '.compass-leaders path')).toHaveLength(0);
  // A needle that does not turn has its name at its bearing.
  drawCompass(el, { ...course(90), change: undefined, step: undefined });
  expect(name.getAttribute('data-side')).toBe('right');
});

/** The corners of a box around a place, turned by so many degrees about the center of the rose. */
const cornersOf = (x: number, y: number, w: number, h: number, turn: number) => {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([dx, dy]) => [(x + dx) * c - (y + dy) * s, (x + dx) * s + (y + dy) * c]);
};
/** Two shapes with straight edges and no dents are apart where an edge of either has the other all beyond it. */
const apart = (a: number[][], b: number[][]) =>
  [a, b].some((shape) =>
    shape.some(([x1, y1], i) => {
      const [x2, y2] = shape[(i + 1) % shape.length];
      const along = (list: number[][]) => list.map(([x, y]) => (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1));
      const [pa, pb] = [along(a), along(b)];
      return Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6;
    })
  );
/** What is drawn of the runways of a rose, on the card: each strip, and each number with its text. */
function runways(el: Element, strips: NonNullable<CompassItem['strips']>) {
  const small = Number(face(el).style.getPropertyValue('--small'));
  return strips.map(([heading], i) => {
    const [rect] = Array.from(all(el, '.compass-strips .compass-strip')[i].children);
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)));
    const numbers = Array.from(all(el, '.compass-ends .compass-strip')[i].children).map((number) => {
      const [[nx, ny]] = cornersOf(Number(number.getAttribute('x')), Number(number.getAttribute('y')), 0, 0, heading);
      const text = number.textContent ?? '';
      // Upright, about seven pixels for a figure and as many high as wide.
      return { text, box: cornersOf(nx, ny, (text.length * 7) / 2 / small, 5 / small, 0) };
    });
    return { strip: cornersOf(x + w / 2, y + h / 2, w / 2, h / 2, heading), long: h, numbers };
  });
}
const field = (...strips: NonNullable<CompassItem['strips']>) => strips;
const fields = {
  one: field([300, '30', '12']),
  two: field([330, '33', '15'], [240, '24', '06']),
  three: field([330, '33', '15'], [40, '4', '22'], [90, '9', '27']),
  parallel: field([270, '27R', '09L'], [270, '27L', '09R']),
  north: field([360 % 360, '36L', '18R'], [0, '36C', '18C'], [0, '36R', '18L']),
};

test('the arrow of a wind keeps off every runway and its numbers, from wherever it blows', () => {
  for (const width of [320, 408]) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    for (const [name, strips] of Object.entries(fields))
      for (let from = 0; from < 360; from += 5) {
        const el = mount({ label: 'A', up: 0, strips, winds: [[from, `${from}° at 14 kt`]], mark: 0 });
        // The tail of the arrow is at the rim, and its head is where its tip is drawn.
        const tip = Number(/^M0 (-[\d.]+)l/.exec(one(el, '.compass-wind .compass-tip').getAttribute('d') ?? '')?.[1]);
        const arrow = cornersOf(0, (tip - 86) / 2, 5, (86 + tip) / 2, from);
        for (const { strip, numbers } of runways(el, strips)) {
          expect(apart(arrow, strip), `${name} ${width} ${from}`).toBe(true);
          for (const { text, box } of numbers) expect(apart(arrow, box), `${name} ${width} ${from} ${text}`).toBe(true);
        }
      }
  }
  vi.restoreAllMocks();
  // Without a runway it is as long as it was, and without a wind so is the runway.
  expect(one(mount({ label: 'A', up: 0, winds: [[240, '240°']] }), '.compass-wind .compass-tip').getAttribute('d')).toMatch(/^M0 -42l/);
  expect(one(mount({ label: 'A', up: 0, strips: fields.one }), '.compass-strips rect').getAttribute('height')).toBe('104');
});

test('runways on one heading lie side by side, the left one on the left', () => {
  for (const name of ['parallel', 'north'] as const) {
    const el = mount({ label: 'A', up: 0, strips: fields[name], winds: [[20, '020° at 9 kt']] });
    const drawnAt = runways(el, fields[name]);
    drawnAt.forEach((a, i) => {
      expect(a.long).toBeGreaterThan(24);
      for (const b of drawnAt.slice(i + 1)) {
        expect(apart(a.strip, b.strip), name).toBe(true);
        for (const { box, text } of a.numbers) for (const other of b.numbers) expect(apart(box, other.box), `${text} ${other.text}`).toBe(true);
      }
    });
  }
  const x = (el: Element) => all(el, '.compass-strips rect').map((rect) => Math.sign(Number(rect.getAttribute('x')) + 7));
  expect(x(mount({ label: 'A', up: 0, strips: fields.north }))).toEqual([-1, 0, 1]);
  // In whatever order, and also where one is written by its other end: 09R is the runway 27L.
  expect(x(mount({ label: 'A', up: 0, strips: fields.parallel }))).toEqual([1, -1]);
  expect(x(mount({ label: 'A', up: 0, strips: [[270, '27R', '09L'], [90, '09R', '27L']] }))).toEqual([1, 1]);
});

test('no runway is lost, whichever way it lies and however small the rose', () => {
  const two = (n: number) => String(n || 36).padStart(2, '0');
  for (const width of [288, 320, 408]) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    for (const sides of ['LR', 'LCR'])
      for (let heading = 0; heading < 180; heading += 10) {
        const strips = Array.from(sides, (side) => [heading, two(heading / 10) + side, two(heading / 10 + 18) + { L: 'R', C: 'C', R: 'L' }[side]] as const);
        const parts = strips.flatMap(([, name, other]) => [[name, 13.8, 4.8], [other, -13.8, -4.8]] as [string, number, number][]);
        const el = mount({ label: 'A', up: 0, strips, winds: [[290, '290° at 14 kt']], unit: 'kt', parts, mark: 0 });
        const small = Number(face(el).style.getPropertyValue('--small'));
        for (const { long } of runways(el, strips)) expect(long * small, `${sides} ${width} ${heading}`).toBeGreaterThan(17.9);
      }
  }
  vi.restoreAllMocks();
});

const choice: CompassItem = {
  label: 'Which runway',
  up: 0,
  winds: [[300, '300° at 15 kt']],
  strips: fields.two,
  parts: [['33', 13, -7.5], ['15', -13, 7.5], ['24', 7.5, 13], ['06', -7.5, -13]],
  unit: 'kt',
};

test('each end of a runway says its headwind and crosswind, and whether that is within a limit', () => {
  const el = mount(choice);
  const said = () => all(el, ".compass-name[data-kind='end']").map((name) => Array.from(name.children).map((line) => (line.textContent ?? '').replace(/\u00a0/g, ' ').trim()));
  expect(said()).toEqual([
    ['33', 'Head 13 kt', 'Cross 7.5 kt'],
    ['15', 'Tail 13 kt', 'Cross 7.5 kt'],
    ['24', 'Head 7.5 kt', 'Cross 13 kt'],
    ['06', 'Tail 7.5 kt', 'Cross 13 kt'],
  ]);
  expect(one(el, '.compass-foot').hidden).toBe(true);
  // Each has its number, so none needs a line to its runway.
  expect(all(el, '.compass-leaders path')).toHaveLength(0);
  expect(one(el, '.compass-words').textContent).toBe(
    'Wind from 300° at 15 kt. Runway 33/15 on 330°. Runway 24/06 on 240°. ' +
      'Runway 33: headwind 13 kt, crosswind 7.5 kt from the left. Runway 15: tailwind 13 kt, crosswind 7.5 kt from the right. ' +
      'Runway 24: headwind 7.5 kt, crosswind 13 kt from the right. Runway 06: tailwind 7.5 kt, crosswind 13 kt from the left.'
  );
  // An end with the wind behind it is never said to be within the limit.
  drawCompass(el, { ...choice, limit: 12, mark: 0 });
  expect(said().map(([end]) => end)).toEqual(['33 \u2713', '15', '24 \u2715', '06 \u2715']);
  expect(all(el, ".compass-name[data-kind='end']").map((name) => name.lastElementChild?.getAttribute('data-paint'))).toEqual(['good', null, 'bad', 'bad']);
  expect(texts(el, '.compass-foot')).toEqual(['Crosswind limit 12 kt: \u2713 within, \u2715 over']);
  expect(one(el, '.compass-foot').hidden).toBe(false);
  expect(one(el, '.compass-words').textContent).toContain('Runway 33: headwind 13 kt, crosswind 7.5 kt from the left, within the limit of 12 kt.');
  expect(one(el, '.compass-words').textContent).toContain('Runway 15: tailwind 13 kt, crosswind 7.5 kt from the right. Runway 24');
  expect(one(el, '.compass-words').textContent).toContain('crosswind 13 kt from the left, over the limit of 12 kt.');
  expect(one(el, '.compass-words').textContent).toContain('Runway 24/06 on 240°. Runway 33 is marked. Runway 33: headwind');
  // At the limit is within it.
  drawCompass(el, { ...choice, limit: 13 });
  expect(said().map(([end]) => end)).toEqual(['33 \u2713', '15', '24 \u2713', '06']);
  drawCompass(el, { label: 'A', up: 0 });
  expect(one(el, '.compass-foot').hidden).toBe(true);
});

test('with gusts an end is signed by the gust, and says both crosswinds', () => {
  const gusty: CompassItem = {
    ...choice,
    winds: [[300, '300° at 15, gusts 25 kt']],
    parts: [['33', 13, -7.5, -12.5], ['15', -13, 7.5, 12.5], ['24', 7.5, 13, 21.7], ['06', -7.5, -13, -21.7]],
    limit: 12,
  };
  const el = mount(gusty);
  const ends = () => all(el, ".compass-name[data-kind='end']").map((name) => Array.from(name.children).map((line) => (line.textContent ?? '').replace(/\u00a0/g, ' ').trim()));
  // 7.5 is within the limit of 12, and 12.5 in a gust is not.
  expect(ends()).toEqual([
    ['33 \u2715', 'Head 13 kt', 'Cross 7.5,', 'gusts 12.5 kt'],
    ['15 \u2715', 'Tail 13 kt', 'Cross 7.5,', 'gusts 12.5 kt'],
    ['24 \u2715', 'Head 7.5 kt', 'Cross 13,', 'gusts 21.7 kt'],
    ['06 \u2715', 'Tail 7.5 kt', 'Cross 13,', 'gusts 21.7 kt'],
  ]);
  // The sign and the amount it goes by have its color.
  const colors = () => all(el, ".compass-name[data-kind='end']").map((name) => Array.from(name.children).map((line) => line.getAttribute('data-paint')));
  expect(colors()[0]).toEqual(['bad', null, null, 'bad']);
  expect(texts(el, '.compass-foot')).toEqual(['Crosswind limit 12 kt in gusts: \u2713 within, \u2715 over']);
  expect(describeCompass(gusty)).toContain('Runway 33: headwind 13 kt, crosswind 7.5, gusts 12.5 kt from the left, over the limit of 12 kt.');
  drawCompass(el, { ...gusty, limit: 12.5 });
  expect(ends().map(([end]) => end)).toEqual(['33 \u2713', '15', '24 \u2715', '06 \u2715']);
  expect(colors()[0]).toEqual(['good', null, null, 'good']);
  expect(one(el, '.compass-words').textContent).toContain('Runway 33: headwind 13 kt, crosswind 7.5, gusts 12.5 kt from the left, within the limit of 12.5 kt.');
  // Without a limit it says both as well.
  expect(describeCompass({ ...gusty, limit: undefined })).toContain('crosswind 13, gusts 21.7 kt from the right.');
  drawCompass(el, { ...choice, limit: 12 });
  expect(texts(el, '.compass-foot')).toEqual(['Crosswind limit 12 kt: \u2713 within, \u2715 over']);
});

test('a wind with no direction is said under the rose, and has no arrow and no name beside it', () => {
  const p: CompassItem = { label: 'Landing', up: 0, strips: [[270, '27', '09']], windNote: 'Wind variable at 3 kt' };
  const el = mount(p);
  expect(all(el, '.compass-wind, .compass-name')).toHaveLength(0);
  expect(one(el, '.compass-foot').hidden).toBe(false);
  expect(texts(el, '.compass-foot')).toEqual(['Wind variable at 3 kt']);
  expect(one(el, '.compass-words').textContent).toBe('Wind variable at 3 kt. Runway 27/09 on 270°.');
  // With a limit both are there, each on its own line.
  drawCompass(el, { ...p, windNote: 'Wind calm', parts: [['27', 0, 0], ['09', 0, 0]], unit: 'kt', limit: 12 });
  expect(texts(el, '.compass-foot b')).toEqual(['Wind calm']);
  expect(texts(el, '.compass-foot')).toEqual(['Wind calmCrosswind limit 12 kt: \u2713 within, \u2715 over']);
  drawCompass(el, { ...p, windNote: undefined });
  expect(one(el, '.compass-foot').hidden).toBe(true);
  expect(one(el, '.compass-foot').textContent).toBe('');
});

test('one end can be pointed out, on the rose and beside it', () => {
  const el = mount({ ...choice, mark: 2 });
  const marked = () => [texts(el, '.compass-ends text[data-mark]'), texts(el, '.compass-name b[data-mark]'), all(el, '.compass-strips .compass-strip').map((strip) => strip.hasAttribute('data-mark'))];
  expect(marked()).toEqual([['24'], ['24'], [false, true]]);
  drawCompass(el, { ...choice, mark: 1 });
  expect(marked()).toEqual([['15'], ['15'], [true, false]]);
  drawCompass(el, choice);
  expect(marked()).toEqual([[], [], [false, false]]);
});

test('runways side by side say their wind once, from the left', () => {
  const el = mount({ label: 'A', up: 0, strips: fields.parallel, winds: [[290, '290° at 10 kt']], unit: 'kt', parts: [['27R', 9.4, 3.4], ['09L', -9.4, -3.4], ['27L', 9.4, 3.4], ['09R', -9.4, -3.4]] });
  expect(texts(el, '.compass-name > span:first-child')).toEqual(['27L 27R ', '09L 09R ']);
});

test('the parts of three runways cover no other name in a column of 320 or 408', () => {
  for (const width of [320, 408]) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    // Letters are about half as wide as they are high, and each line is 15.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return Math.max(...(this.children.length ? Array.from(this.children) : [this]).map((line) => (line.textContent ?? '').length)) * 6;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return 15 * Math.max(1, this.children.length);
    });
    for (let at = 0; at < 720; at += 15) {
      // Once round with gusts, which have a line of their own.
      const [from, gust] = [at % 360, at < 360 ? [] : [23.8]];
      const parts = fields.three.flatMap(
        ([, name, other]) => [[name, 13.8, 13.8, ...gust], [other, -13.8, -13.8, ...gust.map((n) => -n)]] as [string, number, number, number?][]
      );
      const el = mount({ label: 'A', up: 0, strips: fields.three, winds: [[from, '350° at 14 kt']], unit: 'kt', parts, limit: 8 });
      const boxes = all(el, '.compass-name').map((name) => {
        const [, sign, far] = /calc\(50% ([+-]) (-?[\d.]+)px\)/.exec(name.style.left) ?? [];
        const [left, top] = [Number(far) * (sign === '-' ? -1 : 1), parseFloat(name.style.top)];
        return [left, top, left + parseFloat(name.style.width), top + 15 * Math.max(1, name.children.length)];
      });
      expect(boxes).toHaveLength(7);
      for (const [i, a] of boxes.entries()) {
        expect(a[0] >= -width / 2 - 0.1 && a[2] <= width / 2 + 0.1, `${from}: ${a}`).toBe(true);
        for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], `${from}: ${a} over ${b}`).toBe(false);
      }
    }
    vi.restoreAllMocks();
  }
});

test('six needles close together each keep a name of their own', () => {
  const el = mount({
    label: 'Six bearings',
    up: 0,
    needles: ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((name, i) => [40 + i * 8, `${name} 0${40 + i * 8}°`, 'ink', 'solid']),
  });
  const boxes = all(el, '.compass-name').map((name) => {
    const [left, top, width] = [name.style.left.replace(/calc\(50% \+ (.*)px\)/, '$1'), name.style.top, name.style.width].map(parseFloat);
    return [left, top, left + width, top + 15];
  });
  expect(boxes).toHaveLength(6);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], `${a} over ${b}`).toBe(false);
  // None leaves a column of 320.
  for (const [left, , right] of boxes) expect(left >= -160 && right <= 160, `${left} to ${right}`).toBe(true);
});

test('two sectors that touch differ in the strength of their wash', () => {
  const shades = (...paints: NonNullable<CompassItem['sectors']>[number][3][]) => {
    const wide = 360 / paints.length;
    const el = mount({ label: 'Sectors', up: 0, sectors: paints.map((paint, i) => [i * wide, (i + 1) * wide - 1, '', paint]) });
    return all(el, '.compass-sectors path').map((path) => path.getAttribute('data-shade')).join('');
  };
  // Without a color they take turns, and the last touches the first as well.
  expect(shades('', '')).toBe('01');
  expect(shades('', '', '', '')).toBe('0121');
  // The two grays of the theme are a pale and a dark one.
  expect(shades('tint', 'muted')).toBe('02');
  expect(shades('tint', '')).toBe('01');
  expect(shades('muted', 'muted')).toBe('20');
  // Two colors are two already. Two of one color are not.
  expect(shades('good', 'warn')).toBe('00');
  expect(shades('good', 'good')).toBe('01');
  // With a gap between them they do not touch.
  const el = mount({ label: 'Apart', up: 0, sectors: [[0, 60, '', 'info'], [90, 150, '', 'info']] });
  expect(all(el, '.compass-sectors path').map((path) => path.getAttribute('data-shade'))).toEqual(['0', '0']);
});

/** Where the name of the first sector is, and whether that is on the rose. */
function caption(el: Element) {
  const name = one(el, ".compass-name[data-kind='sector']");
  return { inside: name.hasAttribute('data-in'), at: `${name.style.left}, ${name.style.top}` };
}

test('the name of a sector makes way for the needle that turns, inside its sector, and does not flicker', () => {
  const half = (at: number): CompassItem => course(at, { step: 1, sectors: [[0, 179, 'Harbor', ''], [180, 359, 'Sea', '']] });
  const el = mount(half(270), { change: () => undefined });
  const free = caption(el).at;
  // The needle on the other side leaves it where it is.
  drawCompass(el, half(300), { change: () => undefined });
  expect(caption(el).at).toBe(free);
  // Across it, step by step: it stays inside, moves out of the way, and changes its place only a few times.
  const seen: string[] = [];
  for (let at = 0; at < 180; at++) {
    drawCompass(el, half(at), { change: () => undefined });
    expect(caption(el).inside, String(at)).toBe(true);
    seen.push(caption(el).at);
  }
  expect(seen[90]).not.toBe(free);
  const moves = seen.filter((at, i) => i && at !== seen[i - 1]).length;
  expect(moves).toBeGreaterThan(0);
  expect(moves).toBeLessThanOrEqual(5);
  // To and fro by a degree at any bearing: once it has moved, it stays.
  for (let at = 1; at < 180; at++) {
    drawCompass(el, half(at), { change: () => undefined });
    const there: string[] = [];
    for (const next of [at + 1, at, at + 1, at]) {
      drawCompass(el, half(next), { change: () => undefined });
      there.push(caption(el).at);
    }
    expect(new Set(there.slice(1)).size, String(at)).toBe(1);
  }
});

test('what the answer wrote is text and a validated color, never markup', () => {
  const el = mount({
    label: '<img src=x onerror=alert(1)>',
    up: 0,
    needles: [[90, '<b>Course</b> 090°', '#ff0000', 'solid']],
    sectors: [[0, 90, '<script>alert(1)</script>', '#00aaff']],
    winds: [[240, '<i>240°</i>']],
  });
  expect(all(el, 'img, b, i, script')).toHaveLength(0);
  expect(one(el, '.compass-head').textContent).toBe('<img src=x onerror=alert(1)>');
  expect(el.getAttribute('aria-label')).toBe('<img src=x onerror=alert(1)>');
  expect(texts(el, '.compass-name')).toEqual(['<b>Course</b> 090°', '<i>240°</i>', '<script>alert(1)</script>']);
  // A color of the answer's own is a custom property, on the needle and on its name.
  const needle = one<SVGElement>(el, '.compass-needle');
  expect(needle.getAttribute('data-paint')).toBe('own');
  expect(needle.style.getPropertyValue('--own')).toBe('#ff0000');
  expect(one(el, '.compass-name').style.getPropertyValue('--own')).toBe('#ff0000');
  expect(one<SVGElement>(el, '.compass-sectors path').style.getPropertyValue('--own')).toBe('#00aaff');
  drawCompass(el, { label: 'A', up: 0, needles: [[90, 'Course 090°', 'good', 'ghost']] });
  expect(needle.getAttribute('data-paint')).toBe('good');
  expect(needle.getAttribute('data-style')).toBe('ghost');
  expect(needle.style.getPropertyValue('--own')).toBe('');
});

test('its styles keep to the view, the theme and what a person asked of the page', () => {
  // Every rule is inside the view, so no page is styled by it.
  for (const rule of compassStyles.split('}\n')) {
    const selector = rule.split('{')[0].trim();
    if (selector && !selector.startsWith('@') && !selector.startsWith('/*')) expect(selector).toContain('.tp-answer-ui-view .compass');
  }
  // Only the colors of the theme, and what the drawing sets itself.
  const names = new Set([...compassStyles.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name));
  for (const name of names) expect(name).toMatch(/^--(tp-answer-ui-(ink|paper|muted|signal|mark|good|warn|bad|info|sans)-used|paint|own|small)$/);
  for (const name of ['good', 'warn', 'bad', 'info']) expect(compassStyles).toMatch(new RegExp(`var\\(--tp-answer-ui-${name}-used, #[0-9a-f]{6}\\)`));
  expect(compassStyles).toContain('@media (forced-colors: active)');
  // Nothing moves for someone who asked for that.
  const still = compassStyles.split('@media (prefers-reduced-motion: no-preference)')[0];
  expect(still).not.toMatch(/transition|animation/);
  expect(compassStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(compassStyles).toContain('tabular-nums');
  expect(compassStyles).not.toMatch(/url\(|@import|expression\(/);
});

test('sectors side by side are of clearly different strength, and have an edge without colors', () => {
  const strength = (selector: string) => Number(new RegExp(selector.replace(/[[\]().*]/g, '\\$&') + '[^{]*\\{[^}]*fill-opacity: ([\\d.]+)').exec(compassStyles)?.[1]);
  const gray = ['0', '1', '2'].map((shade) => strength(`-sectors path[data-shade='${shade}']`));
  expect(gray[1] - gray[0]).toBeGreaterThanOrEqual(0.08);
  expect(gray[2] - gray[1]).toBeGreaterThanOrEqual(0.08);
  const forced = compassStyles.slice(compassStyles.indexOf('@media (forced-colors: active)'));
  expect(forced).toMatch(/path\[data-paint\]\[data-shade\] \{ fill: none; stroke: CanvasText; \}/);
});
