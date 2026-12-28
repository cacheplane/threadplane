// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api';
import { viewMark } from './codes';
import { wordsOn } from './color';
import { createAnswerUiView } from './dom';
import { newResults } from './results';
import { describeFrame } from './settings-report';

function mount() {
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  const view = createAnswerUiView(host);
  const sent = vi.fn();
  let revision = 0;
  return {
    host,
    sent,
    draw: (items: ViewItem[]) =>
      view.render({ revision: ++revision, nodes: [{ type: 'view', items }] } as unknown as Frame, sent),
  };
}
const card = (over: Partial<ViewItem> = {}): ViewItem[] => [
  { tag: 'box', depth: 0, press: true, pressed: false, ...over },
  { tag: 'text', depth: 1, text: 'Oak' },
];

test('a grid switches to compact tiles as its column count grows', () => {
  const { host, draw } = mount();
  for (const columns of [2, 10, 3]) {
    draw([{ tag: 'grid', depth: 0, columns }, { tag: 'box', depth: 1, fill: 'tint' }]);
    const grid = host.querySelector('[data-primitive="grid"]') as HTMLElement;
    expect(grid.classList.contains('compact-grid')).toBe(columns === 10);
    expect(grid.style.gridTemplateColumns).toContain('repeat(' + columns + ',');
  }
});

test('a plain empty card shows its label only until it has content', () => {
  const { host, draw } = mount();
  const panel: ViewItem = { tag: 'box', depth: 0, label: 'Billing <b>panel</b>' };
  draw([panel]);
  const box = host.querySelector('[data-primitive="box"]') as HTMLDivElement;
  expect(box.textContent).toBe(panel.label);
  expect(box.classList.contains('box-label')).toBe(true);
  expect(box.childElementCount).toBe(0);
  expect(box.getAttribute('aria-label')).toBe(panel.label);
  draw([panel, { tag: 'text', depth: 1, text: 'Balance' }]);
  expect(box.textContent).toBe('Balance');
  expect(box.classList.contains('box-label')).toBe(false);
  draw([panel]);
  expect(box.textContent).toBe(panel.label);
  draw([{ ...panel, fill: 'tint' }]);
  expect(host.textContent).toBe('');
  draw([{ ...panel, press: true }]);
  expect(host.textContent).toBe('');
  expect(host.querySelector('button')?.getAttribute('aria-label')).toBe(panel.label);
});
test('changing tab labels are visible and only visible changes are announced', () => {
  const { host, draw } = mount();
  const tabs = (focus: string): ViewItem[] => [
    { tag: 'row', depth: 0 },
    { tag: 'box', depth: 1, label: 'Profile' },
    { tag: 'box', depth: 1, label: focus },
    { tag: 'box', depth: 1, label: 'Team · disabled' },
    { tag: 'box', depth: 0, label: focus + ' color', fill: 'tint' },
    { tag: 'box', depth: 0, label: focus + ' action', press: true },
    { tag: 'box', depth: 0, label: focus + ' panel' },
    { tag: 'text', depth: 1, text: 'Panel content' },
  ];
  const frame = (items: ViewItem[]): Frame => ({ revision: 1, nodes: [{ type: 'view', items }] });
  const before = tabs('Billing');
  const after = tabs('Billing · focus');
  draw(before);
  draw(after);
  expect(host.textContent).toBe('ProfileBilling · focusTeam · disabledPanel content');
  expect(newResults(frame(before), frame(after))).toBe('Billing · focus');
});

test('a card that can be pressed is a real button, named by what is on it', () => {
  const { host, sent, draw } = mount();
  draw(card());
  const button = host.querySelector('button') as HTMLButtonElement;
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.hasAttribute('aria-label')).toBe(false);
  button.focus();
  button.click();
  expect(sent).toHaveBeenCalledWith(0, 1);
  // The same button goes on, with the focus on it.
  draw(card({ pressed: true, label: 'Tree 1' }).map((p, i) => (i ? { ...p, text: 'Elm' } : p)));
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Tree 1, Elm');
});
test('the name follows the words also when the card itself did not change', () => {
  const { host, draw } = mount();
  draw(card({ label: 'Tree 1' }));
  draw(card({ label: 'Tree 1' }).map((p, i) => (i ? { ...p, text: 'Elm' } : p)));
  expect(host.querySelector('button')?.getAttribute('aria-label')).toBe('Tree 1, Elm');
});
test('a card becomes a button and back', () => {
  const { host, draw } = mount();
  const plain = card({ press: undefined, pressed: undefined });
  draw(plain);
  expect(host.querySelector('button')).toBeNull();
  draw(card());
  expect(host.querySelector('button')?.textContent).toBe('Oak');
  draw(plain);
  expect(host.querySelector('button')).toBeNull();
  expect(host.textContent).toBe('Oak');
});
test('words read well on any color', () => {
  const light = (hex: string) =>
    [1, 3, 5]
      .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (let r = 0; r < 256; r += 15)
    for (let g = 0; g < 256; g += 15)
      for (let b = 0; b < 256; b += 15) {
        const hex = '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
        const [low, high] = [light(hex), wordsOn(hex) === '#000' ? 0 : 1].sort((a, c) => a - c);
        expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
});
test('a color of its own is set, and a theme color is left to the style sheet', () => {
  const { host, draw } = mount();
  draw(card({ fill: '#2f4b9b' }));
  const button = host.querySelector('button') as HTMLElement;
  expect(button.style.backgroundColor).toBe('rgb(47, 75, 155)');
  expect(button.dataset['card']).toBe('own');
  draw(card({ fill: 'tint' }));
  expect(button.style.backgroundColor).toBe('');
  expect(button.style.color).toBe('');
});
test('words in a color of their own on a card in one too are a pair to look at, drawn as written', () => {
  const { host, draw } = mount();
  const words = () => Array.from(host.querySelectorAll<HTMLElement>("[data-primitive='text']"), (el) => el.style.color);
  const pair = (fill?: ViewItem['fill'], tone?: ViewItem['tone']): ViewItem[] => [
    { tag: 'box', depth: 0, fill },
    { tag: 'row', depth: 1 },
    { tag: 'text', depth: 2, text: 'Deep', tone },
    { tag: 'text', depth: 1, text: 'Plain' },
    { tag: 'text', depth: 0, text: 'After', tone },
  ];
  // Right there and no further: what follows the card keeps to the page.
  draw(pair('#fafafa', '#8a8a8a'));
  expect(words()).toEqual(['rgb(138, 138, 138)', '', '']);
  draw(pair('#fafafa', '#7a7a7a'));
  expect(words()).toEqual(['rgb(122, 122, 122)', '', '']);
  // A theme color on either side is left to the page, also after a pair.
  draw(pair('tint', '#7a7a7a'));
  expect(words()).toEqual(['', '', '']);
  draw(pair('#fafafa', '#7a7a7a'));
  draw(pair('#fafafa', 'bad'));
  expect(words()).toEqual(['', '', '']);
  // A card inside it with no color of its own is a page of its own.
  draw([{ tag: 'box', depth: 0, fill: '#fafafa' }, { tag: 'box', depth: 1 }, { tag: 'text', depth: 2, text: 'In', tone: '#7a7a7a' }]);
  expect(words()).toEqual(['']);
});
test.each(['line', 'bar'] as const)('a %s chart to slide along has one slider that says where it is', (kind) => {
  const { host, sent, draw } = mount();
  const chart = (mark: number): ViewItem[] => [
    { tag: 'chart', depth: 0, kind, label: 'Left', unit: 'USD', labels: ['A', 'B', 'C'], series: [['', [30, 20, 10]]], mark, scrub: true },
  ];
  draw(chart(0));
  const input = host.querySelector('input') as HTMLInputElement;
  expect([input.max, input.value, input.getAttribute('aria-valuetext')]).toEqual(['2', '0', 'A, 30 USD']);
  input.focus();
  input.value = '2';
  input.dispatchEvent(new Event('input'));
  expect(sent).toHaveBeenCalledWith(0, viewMark(0, 2));
  draw(chart(2));
  expect(document.activeElement).toBe(input);
  expect(host.querySelectorAll('input')).toHaveLength(1);
  expect(input.getAttribute('aria-valuetext')).toBe('C, 10 USD');
  // A frame that leaves the mark where it was takes the slider back there.
  input.value = '0';
  input.dispatchEvent(new Event('input'));
  draw(chart(2));
  expect(input.value).toBe('2');
});
test('the next message says which card is chosen and where a chart stands', () => {
  const frame = {
    revision: 1,
    nodes: [{ type: 'view', items: [
      { tag: 'row', depth: 0 },
      ...card({ pressed: true }).map((p) => ({ ...p, depth: p.depth + 1 })),
      { tag: 'chart', depth: 0, kind: 'line', label: 'Left', labels: ['A', 'B'], series: [['', [2, 1]]], mark: 1, scrub: true },
      { tag: 'text', depth: 0, text: 'Done' },
    ] }],
  } as unknown as Frame;
  expect(describeFrame(frame)).toEqual({
    controls: [{ label: 'Oak', value: true }, { label: 'Left', value: 'B' }],
    shows: ['Done'],
  });
});

test('words on a shape to press or to follow leave it the pointer, and others do not', () => {
  const { host, draw } = mount();
  const scene = (x: number, over: Partial<ViewItem>): ViewItem[] => [
    { tag: 'svg', depth: 0, width: 400, height: 100, label: 'Rooms' },
    { tag: 'circle', depth: 1, cx: 50, cy: 50, r: 30, fill: 'tint' },
    { tag: 'circle', depth: 1, cx: x, cy: 50, r: 30, fill: 'tint', label: 'Hall', ...over },
    { tag: 'text', depth: 1, x: 50, y: 54, text: 'Plain' },
    { tag: 'text', depth: 1, x: 200, y: 54, text: 'Hall' },
    { tag: 'text', depth: 1, x: 200, y: 96, text: 'Below' },
    { tag: 'svg', depth: 0, width: 400, height: 100, label: 'Other' },
    { tag: 'text', depth: 1, x: 200, y: 54, text: 'Alone' },
  ];
  const over = () =>
    [...host.querySelectorAll('[data-over]')].map((el) => el.textContent);
  draw(scene(200, { press: true }));
  expect(over()).toEqual(['Hall']);
  // The words are the same. The shape is somewhere else.
  draw(scene(50, { press: true }));
  expect(over()).toEqual(['Plain']);
  draw(scene(200, { pointer: true }));
  expect(over()).toEqual(['Hall']);
  draw(scene(200, {}));
  expect(over()).toEqual([]);
});
