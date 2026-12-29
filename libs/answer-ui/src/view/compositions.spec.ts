// @vitest-environment jsdom
import { afterEach, assert, expect, onTestFinished, test } from 'vitest';
import comparison from '../../demo/answer-comparison.txt?raw';
import diagram from '../../demo/answer-diagram.txt?raw';
import frames from '../../demo/answer-frames.txt?raw';
import playback from '../../demo/answer-playback.txt?raw';
import simulation from '../../demo/answer-simulation.txt?raw';
import solid from '../../demo/answer-solid.txt?raw';
import type { ViewItem } from '../api';
import { compileMessage } from '../compiler-api';
import { validateFrame } from '../protocol';
import { createRuntime } from '../runtime';
import { createAnswerUiView } from './dom';
import { viewChange, viewMark } from './codes';

const engine = await createRuntime();
afterEach(() => document.body.replaceChildren());

function open(source: string) {
  const [programs] = compileMessage('```answer-ui-v1\n' + source + '\n```');
  const guest = engine.open();
  const host = document.body.appendChild(document.createElement('div'));
  const page = createAnswerUiView(host);
  onTestFinished(() => {
    page.destroy();
    guest.dispose();
  });
  const initial = programs.map((program) => guest.install(program)).at(-1);
  assert.isDefined(initial);
  let frame = initial;
  function send(node: number, code: number) {
    frame = guest.input(frame.revision, node, code);
    draw();
  }
  function draw(disabled = false) {
    validateFrame(frame);
    page.render(
      frame,
      (node, code) => {
        if (typeof code !== 'number') throw Error('Unexpected text edit');
        send(node, code);
      },
      { disabled }
    );
  }
  draw();
  function item(tag: ViewItem['tag'], index = 0): ViewItem {
    return frame.nodes
      .flatMap((node) => (node.type === 'view' ? node.items : []))
      .filter((p) => p.tag === tag)[index];
  }
  return { host, draw, send, item };
}

test('one slice stays measured while the apex shears and the camera rotates', () => {
  const { host, send, draw } = open(solid);
  const left = host.querySelector<HTMLButtonElement>(
    '[aria-label="Rotate solid left"]'
  );
  assert.isNotNull(left);
  const views = host.querySelectorAll('svg');
  const shapes = () =>
    Array.from(views, (v) =>
      v.querySelector('polygon.slice-section')?.getAttribute('points')
    );
  const [before, flat] = shapes();
  left.focus();
  left.click();
  expect(shapes()[0]).not.toBe(before);
  expect(shapes()[1]).toBe(flat);
  const camera = views[0].getAttribute('aria-label');
  send(2, viewChange(0, -2));
  expect(views[0].getAttribute('aria-label')).toBe(camera);
  expect(host.textContent).toContain('4 sides · Area ≈ 9');
  send(1, viewChange(0, 4));
  expect(host.textContent).toContain('Point · Area 0');
  expect(views[1].querySelectorAll('circle')).toHaveLength(1);
  expect(document.activeElement).toBe(left);
  draw(true);
  left.click();
  expect(views[0].getAttribute('aria-label')).toContain('Azimuth 348°');
});

test('inspect a waiting caller without advancing, then unwind through the empty stack', () => {
  const { host, item, send } = open(frames);
  const callers = host.querySelectorAll<HTMLButtonElement>(
    '[data-primitive="frames"] button'
  );
  expect(callers).toHaveLength(3);
  expect(callers[2].textContent).toContain('Active');
  expect(item('code').mark).toEqual([2]);
  callers[0].focus();
  callers[0].click();
  expect(item('code').mark).toEqual([3]);
  expect(item('player').step).toBe(2);
  expect(host.textContent).toContain('n = 3');
  expect(document.activeElement).toBe(callers[0]);
  expect(callers[0].getAttribute('aria-current')).toBe('true');
  expect(callers[2].textContent).toContain('Active');
  callers[0].dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
  );
  expect(document.activeElement).toBe(callers[1]);
  send(0, viewMark(0, 3));
  expect(item('frames')).toMatchObject({
    mark: 1,
    calls: [
      ['factorial(3)', 3, [['n', 3]]],
      [
        'factorial(2)',
        4,
        [
          ['n', 2],
          ['rest', 1],
        ],
      ],
    ],
  });
  expect(item('code').mark).toEqual([4]);
  send(0, viewMark(0, 5));
  expect(item('frames').scrub).toBeUndefined();
  expect(host.textContent).toContain('No active calls');
  send(0, viewMark(0, 0));
  expect(item('frames').calls).toHaveLength(1);
});

test('a sampled damped oscillator and the mass use the same parameter and time', () => {
  const { send, item } = open(simulation);
  send(0, viewChange(0, 0));
  send(2, viewMark(0, 0));
  expect(item('rect').x).toBe(252);
  send(2, viewMark(0, 20));
  expect(item('rect').x).toBeCloseTo(152 + 100 * Math.cos(4));
  send(0, viewChange(0, 2));
  expect(item('plot').mark).toBe(1);
  expect(item('svg').label).toContain('cm');
});

test('both growth rules follow the same day through the crossover and back', () => {
  const { send, item } = open(comparison);
  for (const day of [0, 1, 10, 2]) {
    send(0, viewMark(0, day));
    expect(item('meter').value).toBe(100 + 20 * day);
    expect(item('meter', 1).value).toBeCloseTo(100 * 1.2 ** day);
  }
});

test('selecting a node changes the outgoing actions, which follow the graph', () => {
  const { host, item } = open(diagram);
  host
    .querySelectorAll('g.node')[0]
    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(item('button').text).toBe('Submit');
  host
    .querySelector<HTMLButtonElement>('button[data-primitive="button"]')
    ?.click();
  expect(item('graph').marked).toEqual([1]);
  expect(item('button', 1).text).toBe('Approve');
});

test('the player and timeline each control the same water level', () => {
  const { item, send } = open(playback);
  send(0, viewMark(0, 24));
  expect(item('timeline').mark).toBe(6);
  expect(item('rect').height).toBe(100);
  send(2, viewMark(0, 48));
  expect(item('player').step).toBe(48);
  expect(item('rect').height).toBe(20);
});
