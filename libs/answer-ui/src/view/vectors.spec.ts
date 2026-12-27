// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { vectorsSteps } from '../parts/vectors';
import { bearingTo, nearestOn } from './bearing';
import { describeVectors, drawVectors, vectorsReach, type VectorsAct, type VectorsItem } from './vectors';
import { vectorsStyles } from './vectors-styles';

function mount(p: VectorsItem, act?: VectorsAct, options?: { disabled?: boolean }) {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  drawVectors(el, p, act, options);
  return el;
}
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
/** What the parts say, with the spaces that keep a number by its unit read as spaces. */
const texts = (el: Element, selector: string) => all(el, selector).map((part) => (part.textContent ?? '').replace(/\u00a0/g, ' '));
const handle = (el: Element) => one<SVGGElement>(el, '.vectors-handle');
const numbers = (d: string | null) => (d?.match(/-?[\d.]+/g) ?? []).map(Number);
/** Every arrow as it is drawn: its kind, where its tail and its head are, how long it is and where it points. */
function strokes(el: Element) {
  return all(el, '.vectors-arrow').map((arrow) => {
    const [tx, ty] = numbers(one(arrow, '.vectors-shaft').getAttribute('d'));
    const [hx, hy] = numbers(one(arrow, '.vectors-tip').getAttribute('d'));
    return { kind: arrow.getAttribute('data-kind'), tail: [tx, ty], head: [hx, hy], long: Math.hypot(hx - tx, hy - ty), way: bearingTo(hx - tx, hy - ty) };
  });
}

const triangle: VectorsItem = {
  label: 'Wind triangle',
  unit: 'kt',
  arrows: [['Heading 075°, 120 kt', 75, 120, 'ink', 'to'], ['Wind from 330° at 30 kt', 330, 30, 'signal', 'from']],
  sum: 'Track and groundspeed 088°, 131 kt',
  angle: 13,
};
const crosswind: VectorsItem = {
  label: 'Crosswind on runway 26',
  unit: 'kt',
  arrows: [['Wind 300° at 15', 300, 15, 'signal', 'from']],
  resolve: 260,
  parts: ['Headwind 11.5 kt', 'Crosswind 9.6 kt from the right'],
};
const forces: VectorsItem = {
  label: 'Level flight at a steady speed',
  unit: 'lb',
  north: false,
  arrows: [['Lift 2,400 lb', 0, 2400, 'info', 'to'], ['Weight 2,400 lb', 180, 2400, 'ink', 'to'], ['Thrust 400 lb', 90, 400, 'good', 'to'], ['Drag 400 lb', 270, 400, 'bad', 'to']],
};
const wind = (bearing: number, length: number, more: Partial<VectorsItem> = {}): VectorsItem => ({
  label: 'Wind on runway 26',
  unit: 'kt',
  arrows: [[`Wind ${String(bearing).padStart(3, '0')}° at ${length}`, bearing, length, 'signal', 'from']],
  drag: true,
  step: 10,
  lengthStep: 1,
  ...more,
});

test('arrows from one place, each with its name, to one scale that is said', () => {
  const el = mount(forces);
  expect(el.classList.contains('vectors')).toBe(true);
  expect(el.getAttribute('role')).toBe('group');
  expect(el.getAttribute('aria-label')).toBe('Level flight at a steady speed');
  expect(texts(el, '.vectors-head > span')).toEqual(['Level flight at a steady speed', 'lb']);
  const drawn = strokes(el);
  expect(drawn.map(({ kind }) => kind)).toEqual(['arrow', 'arrow', 'arrow', 'arrow']);
  expect(all(el, '.vectors-arrow').map((arrow) => arrow.getAttribute('data-paint'))).toEqual(['info', 'ink', 'good', 'bad']);
  // True angles: up, down, right and left.
  expect(drawn.map(({ way }) => Math.round(way) % 360)).toEqual([0, 180, 90, 270]);
  // One scale: an arrow six times as long is drawn six times as long, all from the same place.
  const each = drawn[0].long / 2400;
  for (const [i, { long, tail }] of drawn.entries()) {
    expect(long / forces.arrows[i][2]).toBeCloseTo(each, 3);
    expect(tail).toEqual(drawn[0].tail);
  }
  // The scale is a round length, drawn to that scale.
  const foot = one(el, '.vectors-foot');
  expect(foot.hasAttribute('data-scale')).toBe(true);
  const said = Number(one(el, '.vectors-scale').textContent?.replace(/[^\d.]/g, ''));
  expect(one(el, '.vectors-scale').textContent).toBe(said.toLocaleString('en-US') + ' lb');
  expect([1, 2, 5]).toContain(Number(String(said).replace(/0+$/, '').replace('.', '')[0]));
  expect(parseFloat(one(el, '.vectors-rule').style.width) / said).toBeCloseTo(each, 2);
  expect(parseFloat(one(el, '.vectors-rule').style.width)).toBeLessThanOrEqual(72);
  // Up is only up here: north is not marked.
  expect(foot.hasAttribute('data-north')).toBe(false);
  expect(texts(el, '.vectors-name')).toEqual(['Lift 2,400 lb', 'Weight 2,400 lb', 'Thrust 400 lb', 'Drag 400 lb']);
  for (const name of all(el, '.vectors-name')) expect([name.style.left, name.style.top, name.style.width].every(Boolean)).toBe(true);
  // Nothing to move: no handle, and the words say all of it.
  expect(handle(el).hasAttribute('hidden')).toBe(true);
  expect(handle(el).hasAttribute('role')).toBe(false);
  expect(handle(el).hasAttribute('tabindex')).toBe(false);
  expect(one(el, '.vectors-drawn').getAttribute('aria-hidden')).toBe('true');
  expect(one(el, '.vectors-names').getAttribute('aria-hidden')).toBe('true');
  expect(one(el, '.vectors-words').textContent).toBe('Lift 2,400 lb, up. Weight 2,400 lb, down. Thrust 400 lb, to the right. Drag 400 lb, to the left.');
});

test('a chain puts each arrow at the head of the one before, and the sum from first tail to last head', () => {
  const el = mount(triangle);
  const [sum, heading, blown] = strokes(el);
  expect([sum.kind, heading.kind, blown.kind]).toEqual(['sum', 'arrow', 'arrow']);
  expect(blown.tail[0]).toBeCloseTo(heading.head[0], 1);
  expect(blown.tail[1]).toBeCloseTo(heading.head[1], 1);
  expect(sum.tail).toEqual(heading.tail);
  expect(sum.head[0]).toBeCloseTo(blown.head[0], 1);
  expect(sum.head[1]).toBeCloseTo(blown.head[1], 1);
  // A wind from 330 is drawn blowing toward 150.
  expect(heading.way).toBeCloseTo(75, 0);
  expect(blown.way).toBeCloseTo(150, 0);
  // What is drawn is what the words say: 131 kt on 088.
  expect(sum.way).toBeCloseTo(87.8, 0);
  expect((sum.long / heading.long) * 120).toBeCloseTo(131, 0);
  // North is up, and that is marked.
  expect(one(el, '.vectors-foot').hasAttribute('data-north')).toBe(true);
  expect(one(el, '.vectors-north').textContent).toBe('N');
  // The angle between the heading and the track, with its arc.
  expect(one(el, '.vectors-angle').getAttribute('d')).toMatch(/^M-?[\d.]+ -?[\d.]+A[\d.]+ [\d.]+ 0 0 1 -?[\d.]+ -?[\d.]+$/);
  expect(texts(el, '.vectors-name')).toEqual(['Track and groundspeed 088°, 131 kt', 'Heading 075°, 120 kt', 'Wind from 330° at 30 kt', '13°']);
  expect(all(el, '.vectors-name').map((name) => name.getAttribute('data-kind'))).toEqual(['sum', 'arrow', 'arrow', 'angle']);
  expect(one(el, '.vectors-axis').hasAttribute('d')).toBe(false);
  expect(one(el, '.vectors-corner').hasAttribute('d')).toBe(false);
});

test('an arrow in two parts: along the bearing, then across it, with a right angle between', () => {
  const el = mount(crosswind);
  const [along, across, blown] = strokes(el);
  expect([along.kind, across.kind, blown.kind]).toEqual(['part', 'part', 'arrow']);
  // Head to tail from the tail of the wind to its head.
  expect(along.tail).toEqual(blown.tail);
  expect(across.tail[0]).toBeCloseTo(along.head[0], 1);
  expect(across.tail[1]).toBeCloseTo(along.head[1], 1);
  expect(across.head[0]).toBeCloseTo(blown.head[0], 1);
  expect(across.head[1]).toBeCloseTo(blown.head[1], 1);
  // The wind blows toward 120: against a runway heading of 260, and from its right.
  expect(blown.way).toBeCloseTo(120, 0);
  expect(along.way).toBeCloseTo(80, 0);
  expect(across.way).toBeCloseTo(170, 0);
  expect((along.long / blown.long) * 15).toBeCloseTo(11.5, 1);
  expect((across.long / blown.long) * 15).toBeCloseTo(9.6, 1);
  // The parts are in the color of the arrow they are parts of.
  expect(all(el, '.vectors-arrow').map((arrow) => arrow.getAttribute('data-paint'))).toEqual(['signal', 'signal', 'signal']);
  expect(one(el, '.vectors-corner').getAttribute('d')).toMatch(/^M.*L.*L/);
  expect(one(el, '.vectors-axis').getAttribute('d')).toMatch(/^M.*L/);
  expect(texts(el, '.vectors-name')).toEqual(['Headwind 11.5 kt', 'Crosswind 9.6 kt from the right', 'Wind 300° at 15']);
});

test('the text equivalent says every arrow, then what they come to', () => {
  expect(describeVectors(triangle)).toBe(
    'Wind triangle. Heading 075°, 120 kt. Wind from 330° at 30 kt. Sum: Track and groundspeed 088°, 131 kt. 13° between Heading and Track and groundspeed.'
  );
  expect(describeVectors(crosswind)).toBe('Crosswind on runway 26. Wind 300° at 15. Along 260° and across it: Headwind 11.5 kt, Crosswind 9.6 kt from the right.');
  expect(describeVectors(forces)).toBe('Level flight at a steady speed. Lift 2,400 lb, up. Weight 2,400 lb, down. Thrust 400 lb, to the right. Drag 400 lb, to the left.');
  // An arrow whose name does not say its bearing gets it, and a wind says where it comes from.
  expect(
    describeVectors({ label: 'Legs', arrows: [['Leg 1 12 NM', 30, 12, 'ink', 'to'], ['3,000 ft 12 kt', 200, 12, 'ink', 'from'], ['Calm 0', 0, 0, 'ink', 'to']], angle: 10 })
  ).toBe('Legs. Leg 1 12 NM, on 030°. 3,000 ft 12 kt, from 200°. Calm 0. 10° between Leg and 3,000 ft 12 kt.');
  expect(
    describeVectors({
      label: 'Bank',
      north: false,
      arrows: [['Lift 1.4 g', 45, 1.414, 'info', 'to'], ['Gust 3', 300, 3, 'ink', 'from']],
      resolve: 0,
      parts: ['Vertical 1 g', 'Horizontal 1 g to the right'],
    })
  ).toBe('Bank. Lift 1.4 g, 45° right of up. Gust 3, from 60° left of up. Along up and across it: Vertical 1 g, Horizontal 1 g to the right.');
});

test('the head of the first arrow is a slider in two directions', () => {
  const el = mount(wind(300, 15), { change: () => undefined });
  const told = ['role', 'tabindex', 'aria-roledescription', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'aria-disabled', 'hidden'].map(
    (name) => handle(el).getAttribute(name)
  );
  expect(told).toEqual(['slider', '0', '2D slider', 'Wind on runway 26', '0', '359', '300', 'Wind 300° at 15', null, null]);
  expect(handle(el).hasAttribute('data-move')).toBe(true);
  // The ring is around the head, with room for a finger around it.
  const [reach, ring] = all<SVGCircleElement>(el, '.vectors-handle circle');
  expect([reach.getAttribute('r'), ring.getAttribute('r')]).toEqual(['24', '17']);
  // It is behind the arrows, so the head and what starts at it are seen, and a press on them is a press on it.
  expect(handle(el).compareDocumentPosition(one(el, '.vectors-arrow')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const [{ head }] = strokes(el);
  expect(Math.hypot(Number(ring.getAttribute('cx')) - head[0], Number(ring.getAttribute('cy')) - head[1])).toBeLessThan(6);
  expect(vectorsReach).toBe(vectorsSteps);
});

function key(el: Element, name: string, more: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  handle(el).dispatchEvent(event);
  return event;
}

test('the slider says the bearing, also of an arrow whose name does not', () => {
  const said = (text: string, more: Partial<VectorsItem> = {}) =>
    handle(mount({ label: 'A', arrows: [[text, 30, 50, 'ink', 'to']], drag: true, step: 1, lengthStep: 1, ...more })).getAttribute('aria-valuetext');
  expect(said('Pull 50 N')).toBe('Pull 50 N, on 030°');
  expect(said('Pull 030°, 50 N')).toBe('Pull 030°, 50 N');
  // Where up is only up the name has the words already.
  expect(said('Pull 50 N, 30° right of up', { north: false })).toBe('Pull 50 N, 30° right of up');
  expect(said('Pull 50 N', { north: false })).toBe('Pull 50 N, 30° right of up');
});

test('the angle is between two names that differ, also where a number is all that does', () => {
  const said = (a: string, b: string) => describeVectors({ label: 'A', unit: 'NM', angle: 90, arrows: [[a, 90, 20, 'ink', 'to'], [b, 180, 9, 'ink', 'to']] });
  expect(said('Leg 1 090°, 20 NM', 'Leg 2 180°, 9 NM')).toContain('90° between Leg 1 and Leg 2.');
  expect(said('Leg 1 20 NM', 'Leg 2 9 NM, 80° right of up')).toContain('90° between Leg 1 and Leg 2.');
  expect(said('Course 090°, 20 NM', 'Track 180°, 9 NM')).toContain('90° between Course and Track.');
});

test('Left and Right turn the arrow a step, Up and Down change its length', () => {
  const onChange = vi.fn();
  const el = mount(wind(300, 15), { change: onChange });
  const heard = (name: string) => {
    onChange.mockClear();
    expect(key(el, name).defaultPrevented).toBe(true);
    return onChange.mock.calls[0];
  };
  expect(['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].map(heard)).toEqual([[310, 15], [290, 15], [300, 16], [300, 14], [300, 25], [300, 5]]);
  // Round the top, and never shorter than one step or longer than the page can send.
  drawVectors(el, wind(350, 1, { step: 10, lengthStep: 0.5 }), { change: onChange });
  expect(heard('ArrowRight')).toEqual([0, 1]);
  expect(heard('ArrowDown')).toEqual([350, 0.5]);
  expect(heard('PageDown')).toEqual([350, 0.5]);
  // One that is not on a step goes to the nearest step from there.
  drawVectors(el, wind(355, 1), { change: onChange });
  expect(heard('ArrowRight')).toEqual([10, 1]);
  drawVectors(el, wind(0, 9999), { change: onChange });
  expect(heard('ArrowLeft')).toEqual([350, 9999]);
  expect(heard('ArrowUp')).toBeUndefined();
  drawVectors(el, wind(300, 0.3, { step: 2.5, lengthStep: 0.1 }), { change: onChange });
  expect(heard('ArrowRight')).toEqual([302.5, 0.3]);
  expect(heard('ArrowUp')).toEqual([300, 0.4]);
  // Other keys are the page's, and so is a key with Control or Command.
  onChange.mockClear();
  expect(key(el, 'a').defaultPrevented).toBe(false);
  expect(key(el, 'Home').defaultPrevented).toBe(false);
  expect(key(el, 'ArrowRight', { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
});

/** A pointer on a picture that is drawn at its own size from the corner of the page. */
function pointer(el: Element) {
  const svg = one<SVGSVGElement>(el, 'svg.vectors-pic');
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320 }) as DOMRect;
  const top = Number(svg.getAttribute('viewBox')?.split(' ')[1]);
  /** An event at a place in the drawing. */
  return (type: string, x: number, y: number, more: object = {}) => {
    const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y - top }), { pointerId: 1, isPrimary: true, ...more });
    one(el, '.vectors-ring').dispatchEvent(event);
    return event;
  };
}

test('the head follows a finger, and the answer hears a bearing and a length on their steps', () => {
  const onChange = vi.fn();
  const el = mount(wind(300, 15), { change: onChange });
  const send = pointer(el);
  const [{ tail, head, long }] = strokes(el);
  const each = long / 15;
  // Where the head is taken to, as the answer would write it: a wind by where it comes from.
  const at = (x: number, y: number) => [
    (Math.round((bearingTo(x - tail[0], y - tail[1]) + 180) / 10) * 10) % 360,
    Math.max(1, Math.round(Math.hypot(x - tail[0], y - tail[1]) / each)),
  ];
  // Moving over it without pressing does nothing, and neither does a press alone.
  send('pointermove', head[0] + 20, head[1]);
  const down = send('pointerdown', head[0] + 3, head[1] - 2);
  expect(onChange).not.toHaveBeenCalled();
  // The press selects no text, and the keys work from then on.
  expect(down.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(handle(el));
  expect(el.hasAttribute('data-held')).toBe(true);
  // The head keeps its distance from the finger: 30 to the left of where it was.
  send('pointermove', head[0] + 3 - 30, head[1] - 2);
  expect(onChange).toHaveBeenLastCalledWith(...at(head[0] - 30, head[1]));
  send('pointermove', head[0] + 3 - 30, head[1] - 2 - 40);
  expect(onChange).toHaveBeenLastCalledWith(...at(head[0] - 30, head[1] - 40));
  expect(onChange.mock.calls.at(-1)).not.toEqual([300, 15]);
  // The same steps again are not sent again.
  const times = onChange.mock.calls.length;
  send('pointermove', head[0] + 3 - 30, head[1] - 2 - 40);
  expect(onChange).toHaveBeenCalledTimes(times);
  // While it is held the picture keeps its scale: the frame the answer sends back is drawn to it.
  const [bearing, length] = onChange.mock.calls.at(-1) as [number, number];
  drawVectors(el, wind(bearing, length), { change: onChange });
  expect(strokes(el)[0].tail).toEqual(tail);
  expect(strokes(el)[0].long / length).toBeCloseTo(each, 3);
  send('pointerup', 0, 0);
  expect(el.hasAttribute('data-held')).toBe(false);
  send('pointermove', head[0], head[1] + 30);
  expect(onChange).toHaveBeenCalledTimes(times);
});

test('what is not a press on the head is left alone', () => {
  const onChange = vi.fn();
  const el = mount(wind(300, 15), { change: onChange });
  const send = pointer(el);
  const [{ head }] = strokes(el);
  send('pointerdown', head[0], head[1], { isPrimary: false });
  one(el, '.vectors-ring').dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: head[0], clientY: head[1], button: 2 }), { pointerId: 1, isPrimary: true }));
  send('pointermove', head[0] - 40, head[1]);
  expect(el.hasAttribute('data-held')).toBe(false);
  // Another pointer while one holds.
  send('pointerdown', head[0], head[1]);
  send('pointermove', head[0] - 40, head[1], { pointerId: 2 });
  send('pointerup', head[0], head[1], { pointerId: 2 });
  expect(el.hasAttribute('data-held')).toBe(true);
  expect(onChange).not.toHaveBeenCalled();
});

test('arrows that are disabled say so and move for nothing', () => {
  for (const [p, options] of [[wind(300, 15), { disabled: true }], [wind(300, 15, { disabled: true }), {}]] as const) {
    const onChange = vi.fn();
    const el = mount(p, { change: onChange }, options);
    expect(handle(el).getAttribute('role')).toBe('slider');
    expect(handle(el).getAttribute('aria-disabled')).toBe('true');
    expect(handle(el).hasAttribute('data-move')).toBe(false);
    expect(key(el, 'ArrowRight').defaultPrevented).toBe(false);
    const send = pointer(el);
    const [{ head }] = strokes(el);
    expect(send('pointerdown', head[0], head[1]).defaultPrevented).toBe(false);
    send('pointermove', head[0] - 40, head[1]);
    expect(onChange).not.toHaveBeenCalled();
    // Able again in the same element.
    drawVectors(el, wind(300, 15), { change: onChange });
    expect(handle(el).hasAttribute('aria-disabled')).toBe(false);
    key(el, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith(310, 15);
  }
});

test('the same elements take the next frame, and the focus stays on the head', () => {
  const onChange = vi.fn();
  const el = mount(wind(300, 15, { resolve: 260, parts: ['Headwind 11.5 kt', 'Crosswind 9.6 kt from the right'] }), { change: onChange });
  const parts = () => [one(el, 'svg.vectors-pic'), handle(el), ...all(el, '.vectors-arrow'), ...all(el, '.vectors-name'), one(el, '.vectors-words'), one(el, '.vectors-foot')];
  const kept = parts();
  const before = strokes(el);
  handle(el).focus();
  expect(document.activeElement).toBe(handle(el));
  drawVectors(el, wind(200, 25, { resolve: 260, parts: ['Headwind 12.5 kt', 'Crosswind 21.7 kt from the left'] }), { change: onChange });
  parts().forEach((part, i) => expect(part).toBe(kept[i]));
  expect(document.activeElement).toBe(handle(el));
  expect(handle(el).getAttribute('aria-valuenow')).toBe('200');
  expect(handle(el).getAttribute('aria-valuetext')).toBe('Wind 200° at 25');
  expect(texts(el, '.vectors-name')).toEqual(['Headwind 12.5 kt', 'Crosswind 21.7 kt from the left', 'Wind 200° at 25']);
  expect(one(el, '.vectors-words').textContent).toBe('Wind 200° at 25. Along 260° and across it: Headwind 12.5 kt, Crosswind 21.7 kt from the left.');
  expect(strokes(el)[2].way).toBeCloseTo(20, 0);
  expect(strokes(el)[2].way).not.toBeCloseTo(before[2].way, 0);
  // The newest function is the one that hears.
  const later = vi.fn();
  drawVectors(el, wind(200, 25), { change: later });
  key(el, 'ArrowUp');
  expect(later).toHaveBeenLastCalledWith(200, 26);
  expect(onChange).not.toHaveBeenCalled();
  // Fewer and more arrows in the same picture, and nothing left over.
  expect(all(el, '.vectors-arrow')).toHaveLength(1);
  expect(one(el, '.vectors-corner').hasAttribute('d')).toBe(false);
  drawVectors(el, triangle);
  expect(one(el, 'svg.vectors-pic')).toBe(kept[0]);
  expect(all(el, '.vectors-arrow')).toHaveLength(3);
  expect(handle(el).hasAttribute('hidden')).toBe(true);
  expect(handle(el).hasAttribute('role')).toBe(false);
  // An element someone else emptied is built again.
  el.replaceChildren();
  drawVectors(el, forces);
  expect(all(el, '.vectors-arrow')).toHaveLength(4);
  expect(all(el, 'svg.vectors-pic')).toHaveLength(1);
});

test('tiny and huge lengths are drawn to the same rules', () => {
  const el = mount({ label: 'Drift', unit: '°/s', north: false, arrows: [['Roll 0.002°/s', 90, 0.002, 'info', 'to'], ['Pitch 0.0013°/s', 0, 0.0013, 'good', 'to']] });
  expect(strokes(el)[0].long / strokes(el)[1].long).toBeCloseTo(0.002 / 0.0013, 2);
  expect(one(el, '.vectors-scale').textContent).toMatch(/^0\.000[125]°\/s$/);
  drawVectors(el, { label: 'Thrust', unit: 'lbf', north: false, arrows: [['Left 40,000 lbf', 85, 40000, 'info', 'to'], ['Right 31,500 lbf', 95, 31500, 'warn', 'to']] });
  expect(strokes(el)[0].long / strokes(el)[1].long).toBeCloseTo(40000 / 31500, 2);
  expect(one(el, '.vectors-scale').textContent).toMatch(/^[125]0,000 lbf$/);
  // Beside one that is huge, one that is tiny is a dot where it starts. It keeps its name.
  drawVectors(el, { label: 'Push', unit: 'N', north: false, arrows: [['Push 40,000 N', 90, 40000, 'ink', 'to'], ['Pull 0.002 N', 270, 0.002, 'bad', 'to']] });
  const [, pull] = all(el, '.vectors-arrow');
  expect(one(pull, '.vectors-shaft').hasAttribute('d')).toBe(false);
  expect(one(pull, '.vectors-tip').getAttribute('d')).toContain('a3 3');
  expect(texts(el, '.vectors-name')).toEqual(['Push 40,000 N', 'Pull 0.002 N']);
  // Arrows without a length have no scale to say.
  drawVectors(el, { label: 'Calm', arrows: [['Calm 0', 0, 0, 'ink', 'to']] });
  expect(one(el, '.vectors-foot').hasAttribute('data-scale')).toBe(false);
  expect(one(el, '.vectors-words').textContent).toBe('Calm 0.');
});

test('six arrows in a column of 320 each keep a name of their own inside it', () => {
  const el = mount({
    label: 'Six winds aloft',
    unit: 'kt',
    arrows: [200, 220, 240, 250, 260, 270].map((from, i) => [`${(i + 1) * 3},000 ft`, from, 12 + i * 10, 'ink', 'from']),
  });
  const boxes = all(el, '.vectors-name').map((name) => {
    const [left, top, width] = [name.style.left, name.style.top, name.style.width].map(parseFloat);
    return [left, top, left + width, top + 15];
  });
  expect(boxes).toHaveLength(6);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], `${a} over ${b}`).toBe(false);
  for (const [left, , right] of boxes) expect(left >= 0 && right <= 320, `${left} to ${right}`).toBe(true);
  for (const { tail, head } of strokes(el)) for (const x of [tail[0], head[0]]) expect(x >= 0 && x <= 320).toBe(true);
});

test('the line from a name to its arrow runs through no other name', () => {
  // Winds aloft, as a pilot has them: close together, and each with its height, its bearing and its speed.
  const el = mount({
    label: 'Winds aloft',
    unit: 'kt',
    arrows: ([['3,000 ft', 240, 18], ['6,000 ft', 260, 27], ['9,000 ft', 275, 35], ['12,000 ft', 280, 44], ['18,000 ft', 290, 60], ['Surface', 200, 9]] as const).map(
      ([name, from, speed]) => [`${name} from ${from}°, ${speed} kt`, from, speed, 'ink', 'from']
    ),
  });
  const top = Number((one(el, 'svg').getAttribute('viewBox') as string).split(' ')[1]);
  const ties = all(el, '.vectors-leaders path').map((path) => numbers(path.getAttribute('d')));
  expect(ties.length).toBeGreaterThan(0);
  for (const name of all(el, '.vectors-name')) {
    const [left, up, width] = [name.style.left, name.style.top, name.style.width].map(parseFloat);
    for (const [ax, ay, bx, by] of ties)
      for (let n = 0; n < 40; n++) {
        const [x, y] = [ax + ((bx - ax) * n) / 40, ay + ((by - ay) * n) / 40 - top];
        // The line ends at the edge of its own.
        expect(x > left + 1 && x < left + width - 1 && y > up + 1 && y < up + 14, `${name.textContent} at ${x} ${y}`).toBe(false);
      }
  }
});

test('each name is nearest to its own arrow, or a line ties it to that one', () => {
  const boat = (heading: number): VectorsItem => ({
    label: 'Boat across a stream',
    unit: 'm/min',
    arrows: [['Boat 50 m/min', heading, 50, 'signal', 'to'], ['Stream 12 m/min', 90, 12, 'muted', 'to']],
    sum: 'Over the bed 52 m/min',
  });
  const fan: VectorsItem = {
    label: 'Three lines on one ring',
    unit: 'N',
    arrows: [['Left line 40 N', 12, 40, 'signal', 'to'], ['Middle line 39 N', 22, 39, 'info', 'to'], ['Right line 38 N', 33, 38, 'good', 'to']],
  };
  for (const [what, item] of Object.entries({ straight: boat(0), turned: boat(346), back: boat(180), east: boat(75), fan })) {
    const el = mount(item);
    const top = Number((one(el, 'svg').getAttribute('viewBox') as string).split(' ')[1]);
    // The names and the arrows are in one order.
    const drawnAt = strokes(el);
    const arrows = drawnAt.length;
    const named = texts(el, '.vectors-name');
    const tied = all(el, '.vectors-leaders path').length;
    let strays = 0;
    all(el, '.vectors-name').forEach((name, i) => {
      const [left, up, width] = [name.style.left, name.style.top, name.style.width].map(parseFloat);
      const box = [left, up + top, left + width, up + top + 15] as [number, number, number, number];
      const far = drawnAt.map(({ tail, head }) =>
        Math.min(
          ...Array.from({ length: 41 }, (_, n) => {
            const [x, y] = [0, 1].map((at) => tail[at] + ((head[at] - tail[at]) * n) / 40);
            const [bx, by] = nearestOn(box, x, y);
            return Math.hypot(bx - x, by - y);
          })
        )
      );
      if (far[i] > Math.min(...far) + 1) strays++;
    });
    expect(named).toHaveLength(arrows);
    expect(strays, what).toBeLessThanOrEqual(tied);
    if (what !== 'fan') expect([strays, tied], what).toEqual([0, 0]);
  }
});

test('dashes start where they are clear of the arrow that leaves with them, and end whole', () => {
  /** Where the drawn part of a shaft starts, from its tail, and where the paper edge of an arrow does. */
  const from = (el: Element, i: number, part: string) => {
    const d = one(all(el, '.vectors-arrow')[i], part).getAttribute('d') ?? '';
    const [x, y] = numbers(d.slice(d.lastIndexOf('M')));
    const { tail } = strokes(el)[i];
    return Math.hypot(x - tail[0], y - tail[1]);
  };
  const fly = (heading: number, wind: number): VectorsItem => {
    const [hx, hy, wx, wy] = [110 * Math.sin((heading * Math.PI) / 180), 110 * Math.cos((heading * Math.PI) / 180), -30 * Math.sin((wind * Math.PI) / 180), -30 * Math.cos((wind * Math.PI) / 180)];
    return {
      label: 'Triangle',
      unit: 'kt',
      arrows: [['Heading 1', heading, 110, 'signal', 'to'], ['Wind 1', wind, 30, 'info', 'from']],
      sum: 'Track 1',
      angle: Math.round(Math.abs(((bearingTo(hx + wx, -(hy + wy)) - heading + 540) % 360) - 180)),
    };
  };
  for (const [heading, wind] of [[41.2, 20], [75, 330], [0, 90], [200, 190]]) {
    const el = mount(fly(heading, wind));
    const [sum, first] = strokes(el);
    const turn = (Math.abs(((sum.way - first.way + 540) % 360) - 180) * Math.PI) / 180;
    const start = from(el, 0, '.vectors-shaft');
    // Half of the dashes and half of the paper edge of the other arrow, or as far as it can be.
    expect(start * Math.sin(turn) > 4.5 || start > 0.6 * sum.long, `${heading}`).toBe(true);
    // The edge of the solid arrow cuts nothing off before that either.
    expect(from(el, 1, '.vectors-halo')).toBeGreaterThan(start - 1);
    // A solid line starts at its tail all the same.
    expect(from(el, 1, '.vectors-shaft')).toBe(0);
    // A dash is 7 long and a gap 5, and the last dash is a whole one.
    expect((Number(one(all(el, '.vectors-arrow')[0], '.vectors-shaft').getAttribute('pathLength')) + 5) % 12).toBe(0);
    expect(one(all(el, '.vectors-arrow')[1], '.vectors-shaft').hasAttribute('pathLength')).toBe(false);
    // The arc of a small angle is long enough to be seen, and lies along both arrows.
    const [ax, ay, r, , , , , bx, by] = numbers(one(el, '.vectors-angle').getAttribute('d'));
    expect(Math.hypot(bx - ax, by - ay) > 12 || r > 0.6 * Math.min(sum.long, first.long), `${heading}`).toBe(true);
    expect(r).toBeLessThan(Math.min(sum.long, first.long) - 11);
  }
});

test('what the answer wrote is text and a validated color, never markup', () => {
  const el = mount({
    label: '<img src=x onerror=alert(1)>',
    unit: '<b>kt</b>',
    arrows: [['<i>Wind</i> 30', 330, 30, '#ff0000', 'to']],
    sum: '<script>alert(1)</script>',
  });
  expect(all(el, 'img, b, i, script')).toHaveLength(0);
  expect(texts(el, '.vectors-head > span')).toEqual(['<img src=x onerror=alert(1)>', '<b>kt</b>']);
  expect(texts(el, '.vectors-name')).toEqual(['<script>alert(1)</script>', '<i>Wind</i> 30']);
  expect(one(el, '.vectors-scale').textContent).toMatch(/ <b>kt<\/b>$/);
  // A color of the answer's own is a custom property, on the arrow and on its name.
  const arrow = all<SVGElement>(el, '.vectors-arrow')[1];
  expect(arrow.getAttribute('data-paint')).toBe('own');
  expect(arrow.style.getPropertyValue('--own')).toBe('#ff0000');
  expect(all(el, '.vectors-name')[1].style.getPropertyValue('--own')).toBe('#ff0000');
  drawVectors(el, { label: 'A', arrows: [['Wind 30', 330, 30, 'good', 'to']], sum: 'Sum 30' });
  expect(arrow.getAttribute('data-paint')).toBe('good');
  expect(arrow.style.getPropertyValue('--own')).toBe('');
});

test('its styles keep to the view, the theme and what a person asked of the page', () => {
  // Every rule is inside the view, so no page is styled by it.
  for (const rule of vectorsStyles.split('}\n')) {
    const selector = rule.split('{')[0].trim();
    if (selector && !selector.startsWith('@') && !selector.startsWith('/*')) expect(selector).toContain('.tp-answer-ui-view .vectors');
  }
  // Only the colors of the theme, and what the drawing sets itself.
  const names = new Set([...vectorsStyles.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name));
  for (const name of names) expect(name).toMatch(/^--(tp-answer-ui-(ink|paper|muted|signal|mark|good|warn|bad|info)-used|paint|own)$/);
  for (const name of ['good', 'warn', 'bad', 'info']) expect(vectorsStyles).toMatch(new RegExp(`var\\(--tp-answer-ui-${name}-used, #[0-9a-f]{6}\\)`));
  expect(vectorsStyles).toContain('@media (forced-colors: active)');
  // Nothing moves by itself, so there is nothing to stop for someone who asked for less motion.
  expect(vectorsStyles).not.toMatch(/transition|animation/);
  expect(vectorsStyles).toContain('tabular-nums');
  expect(vectorsStyles).not.toMatch(/url\(|@import|expression\(/);
});

test('a part that lies on the sum hides nothing of the sum', () => {
  // The nose 11.5 degrees into the wind, for a track of due north: the part to the north is the sum itself.
  const el = mount({
    label: 'Holding a track',
    unit: 'kt',
    arrows: [['Heading 1', 348.463, 100, 'signal', 'to'], ['Wind 1', 270, 20, 'muted', 'from']],
    sum: 'Track 1',
    resolve: 0,
    parts: ['North 98 kt', 'West 20 kt'],
  });
  const at = strokes(el).findIndex(({ kind }) => kind === 'sum');
  const d = one(all(el, '.vectors-arrow')[at], '.vectors-shaft').getAttribute('d') ?? '';
  const [, y] = numbers(d.slice(d.lastIndexOf('M')));
  // Its edge of paper covers the part, so the two sorts of dashes do not mix.
  const [, from, , to] = numbers(one(all(el, '.vectors-arrow')[at], '.vectors-halo').getAttribute('d'));
  expect([from, to]).toEqual([y, numbers(d.slice(d.lastIndexOf('L')))[1]]);
  // It starts where it is clear of the heading, a fifth of its length away.
  expect(strokes(el)[at].tail[1] - y).toBeLessThan(0.25 * strokes(el)[at].long);
});

test('a bearing the name says is not said again, also one of 360', () => {
  const said = (text: string, bearing: number) => describeVectors({ label: 'A', arrows: [[text, bearing, 15, 'ink', 'from']] });
  expect(said('Wind from 360°, 15 kt', 0)).toBe('A. Wind from 360°, 15 kt.');
  expect(said('Wind from 000°, 15 kt', 0)).toBe('A. Wind from 000°, 15 kt.');
  expect(said('Wind 15 kt', 0)).toBe('A. Wind 15 kt, from 360°.');
});

test('arrows that lie on each other leave the heads of each other whole', () => {
  const el = mount({ label: 'Up and down', arrows: [['Up 100', 0, 100, 'ink', 'to'], ['Down 40', 180, 40, 'ink', 'to']], sum: 'Sum 60' });
  const [, up, down] = strokes(el);
  // The edge of paper of the second starts clear of the head of the first, which is where it begins.
  const [, from] = numbers(one(all(el, '.vectors-arrow')[2], '.vectors-halo').getAttribute('d'));
  expect(from - up.head[1]).toBeGreaterThan(11);
  expect(down.head[1]).toBeGreaterThan(from);
});
