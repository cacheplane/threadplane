// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api';
import { viewPointer } from './codes';
import { createAnswerUiView } from './dom';

let still = false;
beforeEach(() => {
  still = false;
  document.body.replaceChildren();
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
  vi.stubGlobal('matchMedia', () => ({ matches: still }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const board = (...shapes: Partial<ViewItem>[]) => [
  { tag: 'svg', depth: 0, width: 200, height: 100, label: 'Board' },
  ...shapes.map((p) => ({ depth: 1, fill: 'ink', ...p })),
];
function mounted(items: unknown[]) {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const sent: unknown[] = [];
  let latest: Frame | undefined;
  /** What a binding does: it says which frame it gave last. */
  const input = (_: number, code: unknown) => {
    sent.push(code);
    return latest;
  };
  /** A frame the answer gave, and the page draws it later. */
  const give = (items: unknown[]) => {
    const frame = (latest = { revision: 1, nodes: [{ type: 'view', items }] } as Frame);
    return () => view.render(frame, input);
  };
  const frame = (nodes: unknown[], disabled = false) =>
    view.render((latest = { revision: 1, nodes } as Frame), input, { disabled });
  let shown: unknown;
  const render = (next: unknown[], disabled?: boolean) =>
    frame([(shown = { type: 'view', items: next })], disabled);
  /** An answer that changed nothing gives the same nodes. */
  const same = () => frame([shown]);
  render(items);
  const at = (name: string, tag = 'circle') =>
    Number(host.querySelector(tag)?.getAttribute(name));
  return { host, view, render, give, same, sent, at };
}
const ball = (cx: number, more = {}): Partial<ViewItem> => ({
  tag: 'circle',
  cx,
  cy: 50,
  r: 8,
  ...more,
});
const pass = (ms: number) => vi.advanceTimersByTime(ms);
/** The pointer on the first shape one can drag. A unit is a pixel. */
function hand(host: Element, pointerType = 'mouse') {
  const surface = host.querySelector('.primitive-view') as HTMLElement;
  Object.assign(surface, {
    setPointerCapture: () => undefined,
    hasPointerCapture: () => false,
  });
  Object.assign(host.querySelector('svg') as Element, {
    getScreenCTM: () => ({ inverse: () => ({ a: 1, d: 1 }) }),
  });
  const send = (type: string, x: number, el: Element = surface) =>
    el.dispatchEvent(
      Object.assign(new Event(type, { bubbles: true }), {
        pointerId: 1,
        pointerType,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: x,
        clientY: 50,
      })
    );
  return {
    press: (x: number) =>
      send('pointerdown', x, host.querySelector('[data-drag]') as Element),
    move: (x: number) => send('pointermove', x),
    up: (x: number) => send('pointerup', x),
    cancel: () => send('pointercancel', 0),
  };
}

test('a shape moves to its new place, and starts in its first', () => {
  const { render, at } = mounted(board(ball(20)));
  expect(at('cx')).toBe(20);
  pass(1000);
  render(board(ball(120, { fill: 'signal' })));
  expect(at('cx')).toBe(20);
  pass(80);
  expect(at('cx')).toBeGreaterThan(40);
  expect(at('cx')).toBeLessThan(119);
  pass(200);
  expect(at('cx')).toBe(120);
  expect(vi.getTimerCount()).toBe(0);
});
test('its value for a screen reader is the last one at once', () => {
  const knob = (cx: number) =>
    board(ball(cx, { drag: true, label: 'Knob', display: cx + ' m', dragX: [0, 200] }));
  const { host, render } = mounted(knob(20));
  pass(1000);
  render(knob(120));
  const slider = host.querySelector('[role=slider]');
  expect(slider?.getAttribute('aria-valuetext')).toBe('120 m');
  expect(slider?.getAttribute('aria-valuenow')).toBe('60');
});
test('another change takes over from where the shape is', () => {
  const { render, at } = mounted(board(ball(20)));
  pass(1000);
  render(board(ball(120)));
  pass(80);
  const middle = at('cx');
  render(board(ball(20)));
  expect(at('cx')).toBe(middle);
  pass(32);
  expect(at('cx')).toBeLessThan(middle);
  pass(300);
  expect(at('cx')).toBe(20);
});
test('steps that follow each other closely take no longer than the step', () => {
  const { render, at } = mounted(board(ball(20)));
  pass(1000);
  render(board(ball(21)));
  for (let cx = 22; cx < 30; cx++) {
    pass(48);
    render(board(ball(cx)));
  }
  pass(64);
  expect(at('cx')).toBe(29);
  // Back to the start of a loop, not all the way through it.
  render(board(ball(120)));
  expect(at('cx')).toBe(120);
});
test('nothing moves for a reader who asked for less motion', () => {
  still = true;
  const { render, at } = mounted(board(ball(20)));
  pass(1000);
  render(board(ball(120)));
  expect(at('cx')).toBe(120);
  expect(vi.getTimerCount()).toBe(0);
});
test('a drawing of other parts is drawn at once', () => {
  const { render, at } = mounted(board(ball(20), ball(90)));
  pass(1000);
  render(board({ tag: 'line', x1: 0, y1: 0, x2: 9, y2: 9 }, ball(120), ball(60)));
  expect(at('cx')).toBe(120);
  // The same shapes on another scale are.
  pass(1000);
  const [svg, ...rest] = board({ tag: 'line', x1: 0, y1: 0, x2: 9, y2: 9 }, ball(12), ball(6));
  render([{ ...svg, width: 20 }, ...rest]);
  expect(at('cx')).toBe(12);
});
test('text, points and sectors move with the shapes', () => {
  const scene = (n: number) =>
    board(
      { tag: 'text', x: n, y: 10, text: 'At ' + n },
      { tag: 'polyline', stroke: 'ink', points: [[0, 0], [n, n]] },
      { tag: 'sector', cx: 50, cy: 50, r: 40, from: n === 20 ? 350 : 10, to: n === 20 ? 360 : 40 }
    );
  const { host, render, at } = mounted(scene(20));
  const path = () => host.querySelector('path')?.getAttribute('d');
  const first = path();
  pass(1000);
  render(scene(80));
  expect(host.querySelector('text')?.textContent).toBe('At 80');
  expect(at('x', 'text')).toBe(20);
  expect(path()).toBe(first);
  pass(96);
  expect(at('x', 'text')).toBeGreaterThan(20);
  // The short way round, past the top. It starts near the top in between.
  const [, x, y] = path()?.match(/^M([\d.]+) ([\d.]+)/)?.map(Number) ?? [];
  expect(y).toBeLessThan(12);
  expect(x).toBeGreaterThan(42);
  expect(x).toBeLessThan(58);
  pass(300);
  expect(host.querySelector('polyline')?.getAttribute('points')).toBe('0,0 80,80');
});
test('an ellipse is drawn and moves like the other shapes', () => {
  const bird = (cx: number, ry: number) => board({ tag: 'ellipse', cx, cy: 50, rx: 30, ry, fill: 'ink' });
  const { host, render, at } = mounted(bird(20, 10));
  expect(host.querySelector('ellipse')?.getAttribute('data-fill')).toBe('ink');
  expect([at('cx', 'ellipse'), at('rx', 'ellipse'), at('ry', 'ellipse')]).toEqual([20, 30, 10]);
  pass(1000);
  render(bird(80, 20));
  expect(at('ry', 'ellipse')).toBe(10);
  pass(96);
  expect(at('ry', 'ellipse')).toBeGreaterThan(10);
  pass(300);
  expect([at('cx', 'ellipse'), at('ry', 'ellipse')]).toEqual([80, 20]);
});
test('a line in a chart moves to its new values', () => {
  const chart = (values: number[], more = {}) => [
    { tag: 'chart', depth: 0, kind: 'line', label: 'Rain', labels: ['a', 'b', 'c'], series: [['', values]], ...more },
  ];
  const { host, render } = mounted(chart([0, 5, 10]));
  const points = () => host.querySelector('polyline')?.getAttribute('points');
  const first = points();
  pass(1000);
  render(chart([10, 5, 0]));
  expect(points()).toBe(first);
  expect(host.querySelector('td')?.textContent).toBe('10');
  pass(300);
  expect(points()).toBe('0,0 50,50 100,100');
  expect(host.querySelector<HTMLElement>('.dot')?.style.top).toBe('0%');
  render(chart([1, 2], { labels: ['a', 'b'] }));
  expect(points()?.split(' ')).toHaveLength(2);
});
test('removing a chart and destroying its sibling cancel their own pending frames', () => {
  const chart = (n: number) => ({
    tag: 'chart', depth: 0, kind: 'line', label: 'Rain',
    labels: ['a', 'b'], series: [['', [n, 10]]],
  });
  const { render, view } = mounted([...board(ball(20)), chart(0)]);
  render([...board(ball(70)), chart(5)]);
  expect(vi.getTimerCount()).toBe(2);
  render(board(ball(70)));
  expect(vi.getTimerCount()).toBe(1);
  view.destroy();
  expect(vi.getTimerCount()).toBe(0);
});
test('clearing a standalone chart cancels its pending frame', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const render = (n: number) => view.render({
    revision: 1,
    nodes: [{ type: 'chart', title: 'Rain', unit: 'mm', kind: 'line', points: [['a', n], ['b', 10]] }],
  }, vi.fn());
  render(0);
  render(5);
  expect(vi.getTimerCount()).toBe(1);
  view.render(null, vi.fn());
  expect(vi.getTimerCount()).toBe(0);
});
test('Zone.js sees no frame of it, so Angular checks nothing', () => {
  const own = vi.fn(() => 1);
  const seen = vi.fn(() => 1);
  const cancel = vi.fn();
  vi.stubGlobal('Zone', { __symbol__: (name: string) => '__own__' + name });
  vi.stubGlobal('__own__requestAnimationFrame', own);
  vi.stubGlobal('__own__cancelAnimationFrame', cancel);
  vi.stubGlobal('requestAnimationFrame', seen);
  const { render, view } = mounted(board(ball(20)));
  render(board(ball(120)));
  expect(own).toHaveBeenCalledOnce();
  expect(seen).not.toHaveBeenCalled();
  view.destroy();
  expect(cancel).toHaveBeenCalledWith(1);
});
test('what a person holds is where they put it, and glides again once let go', () => {
  const knob = (cx: number) => board(ball(cx, { drag: true, label: 'Knob' }), ball(cx));
  const { host, render } = mounted(knob(20));
  const places = () =>
    [...host.querySelectorAll('circle')].map((el) => Number(el.getAttribute('cx')));
  const { press, move, cancel } = hand(host);
  pass(1000);
  press(20);
  move(60);
  render(knob(60));
  expect(places()).toEqual([60, 60]);
  pass(1000);
  cancel();
  render(knob(120));
  expect(places()).toEqual([60, 60]);
  pass(300);
  expect(places()).toEqual([120, 120]);
});
describe('a shape picked up on its way', () => {
  /** A knob with its name and its rail, and something a clock moves. */
  const scene = (x: number, tick = 0) =>
    board(
      { tag: 'text', x, y: 30, text: 'Knob' },
      { tag: 'line', x1: 0, y1: 90, x2: x, y2: 50, stroke: 'ink' },
      ball(x, { drag: true, label: 'Knob', dragX: [10, 190] }),
      { tag: 'rect', x: tick, y: 0, width: 5, height: 5 }
    );
  /** From 20 to 180, and taken hold of in between. */
  function caught(pointerType?: string) {
    const all = mounted(scene(20));
    const pointer = hand(all.host, pointerType);
    pass(1000);
    all.render(scene(180));
    pass(48);
    const x = all.at('cx');
    expect(x).toBeGreaterThan(40);
    expect(x).toBeLessThan(150);
    pointer.press(x + 3);
    const places = () => [all.at('cx'), all.at('x', 'text'), all.at('x2', 'line')];
    const told = (at: number) => viewPointer(3, 'move', Math.round(at), 50);
    return { ...all, ...pointer, x, places, told };
  }
  test.each(['mouse', 'touch', 'pen'])('stays under a %s that does nothing, with its name', (type) => {
    const { x, places, sent } = caught(type);
    expect(places()).toEqual([x, x, x]);
    pass(1000);
    expect(places()).toEqual([x, x, x]);
    expect(sent).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
  test.each(['mouse', 'touch', 'pen'])('follows a %s from there, and so does the amount', (type) => {
    const { x, places, sent, told, move, up, render } = caught(type);
    move(x + 13);
    expect(sent).toEqual([told(x + 10)]);
    // Until the answer comes it is where it was, not on its way elsewhere.
    pass(100);
    expect(places()).toEqual([x, x, x]);
    for (const by of [10, 25, -8]) {
      if (by !== 10) move(x + 3 + by);
      expect(sent.at(-1)).toEqual(told(x + by));
      const to = Math.round(x + by);
      render(scene(to));
      expect(places()).toEqual([to, to, to]);
    }
    up(x - 5);
    pass(1000);
    expect(sent).toHaveLength(3);
    expect(places()[0]).toBe(Math.round(x - 8));
  });
  test('a frame about something else leaves it in the hand', () => {
    const { x, at, render, move, told, sent } = caught();
    render(scene(180, 40));
    render(scene(170, 40));
    pass(1000);
    expect(at('cx')).toBe(x);
    expect(at('x', 'rect')).toBe(40);
    move(x + 13);
    expect(sent).toEqual([told(x + 10)]);
  });
  test('a frame from before the move, drawn after it, moves nothing under the hand', () => {
    const { x, places, give, move, render, at } = caught();
    const tick = give(scene(180, 40));
    move(x + 13);
    tick();
    pass(48);
    expect(places()).toEqual([x, x, x]);
    pass(300);
    expect(places()).toEqual([x, x, x]);
    expect(at('x', 'rect')).toBe(40);
    render(scene(100, 40));
    expect(places()).toEqual([100, 100, 100]);
  });
  test('an answer that comes at once is one too', () => {
    const { host, view } = mounted(scene(60));
    const { press, move } = hand(host);
    const draw = (x: number) =>
      view.render({ revision: 1, nodes: [{ type: 'view', items: scene(x) }] } as Frame, () => draw(60));
    draw(60);
    pass(1000);
    draw(180);
    pass(48);
    press(100);
    move(120);
    pass(300);
    expect(Number(host.querySelector('text')?.getAttribute('x'))).toBe(60);
  });
  test('a frame between two moves answers the first of them', () => {
    const { x, places, give, move } = caught();
    move(x + 13);
    const to = Math.round(x + 10);
    const first = give(scene(to));
    move(x + 23);
    first();
    expect(places()).toEqual([to, to, to]);
    const second = give(scene(to + 10));
    move(x + 33);
    second();
    expect(places()).toEqual([to + 10, to + 10, to + 10]);
  });
  test('at rest it keeps its name with it while another edit moves both', () => {
    const { host, render, at } = mounted(scene(60));
    const { press, move, cancel } = hand(host);
    pass(1000);
    press(60);
    const places = () => [at('cx'), at('x', 'text'), at('x2', 'line')];
    render(scene(160));
    pass(100);
    render(scene(170, 20));
    pass(300);
    expect(places()).toEqual([60, 60, 60]);
    expect(at('x', 'rect')).toBeLessThan(21);
    move(80);
    render(scene(80, 20));
    expect(places()).toEqual([80, 80, 80]);
    cancel();
    pass(1000);
    press(80);
    render(scene(160, 20));
    cancel();
    pass(300);
    expect(places()).toEqual([160, 160, 160]);
  });
  test('is put down where one sees it, also without a move', () => {
    const { x, places, sent, told, up, render } = caught();
    up(x + 3);
    expect(sent).toEqual([told(x)]);
    pass(100);
    expect(places()[0]).toBe(x);
    const to = Math.round(x);
    render(scene(to));
    expect(places()).toEqual([to, to, to]);
  });
  test('goes on to its place when the browser takes the pointer away', () => {
    const { x, places, sent, cancel } = caught();
    pass(500);
    cancel();
    expect(places()[0]).toBe(x);
    pass(48);
    expect(places()[0]).toBeGreaterThan(x);
    pass(300);
    expect(places()).toEqual([180, 180, 180]);
    expect(sent).toEqual([]);
  });
  test('goes to where the answer has it when that did not move it', () => {
    const { x, places, same, move, up, sent, told } = caught();
    move(x + 13);
    same();
    pass(300);
    expect(places()).toEqual([180, 180, 180]);
    // What one sees after that is again what counts.
    move(x + 23);
    expect(sent.at(-1)).toBe(told(x + 20));
    up(x + 23);
    same();
    expect(places()).toEqual([180, 180, 180]);
  });
  test('is let go by an answer that takes nothing any more', () => {
    const { places, render, press, move, sent } = caught();
    render(scene(180), true);
    pass(300);
    expect(places()).toEqual([180, 180, 180]);
    render(scene(20), true);
    pass(48);
    press(places()[0]);
    pass(300);
    expect(places()).toEqual([20, 20, 20]);
    move(100);
    expect(sent).toEqual([]);
  });
  test('at rest it keeps its place too, until it is moved or let go', () => {
    const { host, at, render, sent } = mounted(scene(60));
    const { press, up, cancel } = hand(host);
    pass(1000);
    press(60);
    render(scene(100));
    pass(300);
    expect(at('cx')).toBe(60);
    cancel();
    pass(300);
    expect(at('cx')).toBe(100);
    // A press alone changes nothing.
    press(100);
    up(100);
    expect(sent).toEqual([]);
    press(100);
    render(scene(60));
    up(100);
    expect(sent).toEqual([viewPointer(3, 'move', 100, 50)]);
  });
  test('lets a clock beside it go on evenly, whatever a frame is about', () => {
    const { host, render, at } = mounted(scene(60));
    const { press, move } = hand(host);
    let x = 60;
    let tick = 0;
    let last = 0;
    const steps: number[] = [];
    for (let ms = 0; ms < 2400; ms += 16) {
      // Ten a second. Every third comes with an answer to the pointer.
      if (ms % 112 === 0) tick += 10;
      const alone = ms % 336 !== 0;
      if (ms === 608) press(60);
      if (ms > 608 && ms % 48 === 0) {
        x = 60 + ((ms / 48) % 40);
        move(x);
        if (!alone) render(scene(x, tick));
        else {
          render(scene(x, last));
          if (last !== tick) render(scene(x, tick));
        }
        expect(at('cx')).toBe(x);
        expect(at('x', 'text')).toBe(x);
      } else if (last !== tick) render(scene(x, tick));
      last = tick;
      const before = at('x', 'rect');
      pass(16);
      if (ms > 608) steps.push(at('x', 'rect') - before);
    }
    expect(Math.max(...steps)).toBeLessThan(3);
    expect(steps.filter((n) => n === 0).length).toBeLessThan(12);
  });
  test('what a handle turns does not lag, also when the handle stands still', () => {
    const wheel = (n: number) =>
      board(
        { tag: 'line', x1: 100, y1: 50, x2: n, y2: 0, stroke: 'ink' },
        ball(100, { drag: true, label: 'Hub' })
      );
    const { host, render, at } = mounted(wheel(20));
    const { press, move } = hand(host);
    pass(1000);
    press(100);
    move(140);
    render(wheel(60));
    expect(at('x2', 'line')).toBe(60);
  });
  test('nor after a button turned it, or an answer changed nothing, or a frame came late', () => {
    const wheel = (n: number) =>
      board(
        { tag: 'line', x1: 100, y1: 50, x2: n, y2: 0, stroke: 'ink' },
        ball(100, { drag: true, label: 'Hub' })
      );
    const { host, render, give, at } = mounted(wheel(20));
    const { press, move } = hand(host);
    pass(1000);
    press(100);
    render(wheel(90));
    let n = 60;
    for (let x = 110; x < 190; x += 10) {
      move(x);
      // Every second one rounds to the same.
      if (x % 20) n += 10;
      const draw = give(wheel(n));
      if (x % 30 === 0) move(x + 1);
      draw();
      expect(at('x2', 'line')).toBe(n);
      if (x % 30 === 0) {
        render(wheel(n + 5));
        expect(at('x2', 'line')).toBe(n + 5);
      }
      pass(16);
    }
  });
  test('nor what a clock moves as well, when the shape goes from stop to stop', () => {
    const pair = (x: number, tick: number) =>
      board(
        ball(x, { drag: true, label: 'Knob' }),
        { tag: 'rect', x: x + tick, y: 0, width: 5, height: 5 }
      );
    const { host, render, at } = mounted(pair(50, 0));
    const { press, move } = hand(host);
    pass(1000);
    press(50);
    let tick = 0;
    for (let x = 60; x < 180; x += 10) {
      move(x);
      const stop = 50 + Math.floor((x - 50) / 30) * 30;
      render(pair(stop, tick));
      if (x % 30 === 20) expect(at('x', 'rect')).toBe(stop + tick);
      pass(32);
      render(pair(stop, ++tick));
      pass(80);
    }
  });
  test('a drawing one presses on, with a pointer of its own, does not lag either', () => {
    const plate = (n: number) => {
      const [svg, ...rest] = board(ball(n));
      return [{ ...svg, pointer: true }, ...rest];
    };
    const { host, render, at } = mounted(plate(20));
    pass(1000);
    hand(host);
    const svg = host.querySelector('svg') as Element;
    Object.assign(svg, { getScreenCTM: () => ({ inverse: () => ({}) }) });
    vi.stubGlobal('DOMPoint', class {
      constructor(readonly x: number, readonly y: number) {}
      matrixTransform() { return this; }
    });
    svg.dispatchEvent(
      Object.assign(new Event('pointerdown', { bubbles: true }), {
        pointerId: 1, isPrimary: true, button: 0, clientX: 90, clientY: 50,
      })
    );
    render(plate(90));
    expect(at('cx')).toBe(90);
  });
});
test('a line whose values a person moves is under the pointer at once', () => {
  const chart = (values: number[]) => [
    { tag: 'chart', depth: 0, kind: 'line', label: 'Rain', labels: ['a', 'b'], series: [['', values]], change: true, min: 0, max: 10, step: 1 },
  ];
  const { host, render } = mounted(chart([0, 10]));
  pass(1000);
  render(chart([10, 0]));
  expect(host.querySelector('polyline')?.getAttribute('points')).toBe('0,0 100,100');
});
test('nothing waits for a page no one can see', () => {
  const { render, at } = mounted(board(ball(20)));
  pass(1000);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  render(board(ball(120)));
  hidden.mockRestore();
  expect(at('cx')).toBe(120);
});
