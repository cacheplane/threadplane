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
  for (const name of names) expect(name).toMatch(/^--(tp-answer-ui-(ink|paper|muted|signal|mark|good|warn|bad|info)-used|paint|own|small)$/);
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
