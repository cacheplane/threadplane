// The page of accent.ts: one block with everything the accent colors, drawn by
// the package's own renderer and style sheet.
import type { Frame, ViewItem } from '../src/api';
import { createAnswerUiView } from '../src/view/dom';
import { installAnswerUiStyles } from '../src/view/styles';

const items: ViewItem[] = [
  { tag: 'stack', depth: 0 },
  { tag: 'text', depth: 1, text: 'Words in the accent', tone: 'signal' },
  { tag: 'input', depth: 1, type: 'range', label: 'Hours', min: 0, max: 10, value: 6, change: true },
  { tag: 'chart', depth: 1, kind: 'bar', label: 'Balance', labels: ['May', 'June', 'July'], series: [['', [6, -3, 8]]] },
  {
    tag: 'chart',
    depth: 1,
    kind: 'line',
    label: 'Four lines',
    labels: ['One', 'Two', 'Three'],
    series: [
      ['North', [8, 9, 7]],
      ['East', [6, 5, 6]],
      ['South', [3, 4, 5]],
      ['West', [1, 3, 2]],
    ],
  },
  { tag: 'svg', depth: 1, width: 300, height: 50, label: 'Shapes' },
  { tag: 'circle', depth: 2, cx: 40, cy: 25, r: 18, fill: 'signal' },
  { tag: 'circle', depth: 2, cx: 100, cy: 25, r: 18, fill: 'ink' },
  { tag: 'box', depth: 1, fill: 'signal' },
  { tag: 'text', depth: 2, text: 'A card in the accent' },
  { tag: 'row', depth: 1 },
  { tag: 'button', depth: 2, text: 'Start', press: true },
];
const frame: Frame = { revision: 1, nodes: [{ type: 'view', items }] };

installAnswerUiStyles(document);
// Colors are read as soon as a theme is set. Waiting for transitions instead can
// take forever: Firefox never ends those inside closed details.
document.head.appendChild(document.createElement('style')).textContent =
  '*, ::before, ::after { transition: none !important; }';
const host = document.body.appendChild(document.createElement('main'));
const block = host.appendChild(document.createElement('div'));
block.className = 'tp-answer-ui';
const view = block.appendChild(document.createElement('div'));
view.className = 'tp-answer-ui-view';
createAnswerUiView(view).render(frame, () => undefined);

const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
/** The color as the screen gets it: red, green and blue. */
const shown = (value: string) => {
  if (!canvas) throw Error('No canvas');
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillStyle = value;
  canvas.fillRect(0, 0, 1, 1);
  return [...canvas.getImageData(0, 0, 1, 1).data];
};
const look = (selector: string, key: 'color' | 'backgroundColor' | 'fill' | 'stroke') => {
  const node = view.querySelector(selector);
  if (!node) throw Error('Nothing matches ' + selector);
  return shown(getComputedStyle(node)[key]);
};
const css = document.head.appendChild(document.createElement('style'));
/** Give the page a theme, and read every color that follows the accent. */
const dress = async (theme: string, attributes: Record<string, string> = {}) => {
  css.textContent = theme;
  for (const name of ['class', 'data-theme']) host.removeAttribute(name);
  for (const [name, value] of Object.entries(attributes)) host.setAttribute(name, value);
  const paper = view.appendChild(document.createElement('i'));
  paper.style.background = 'var(--tp-answer-ui-paper-used)';
  const slider = view.appendChild(document.createElement('i'));
  slider.style.background = 'var(--tp-answer-ui-mark-used)';
  await new Promise(requestAnimationFrame);
  try {
    return {
      paper: shown(getComputedStyle(paper).backgroundColor),
      button: look('button', 'backgroundColor'),
      buttonWords: look('button', 'color'),
      slider: shown(getComputedStyle(slider).backgroundColor),
      bar: look('.track span:not(.negative)', 'backgroundColor'),
      negative: look('.track span.negative', 'backgroundColor'),
      shape: look('circle[data-fill="signal"]', 'fill'),
      card: look('[data-card="signal"]', 'backgroundColor'),
      cardWords: look('[data-card="signal"]', 'color'),
      words: look('[data-tone="signal"]', 'color'),
      series: [0, 1, 2, 3].map((s) => look(`polyline[data-series="${s}"]`, 'stroke')),
    };
  } finally {
    paper.remove();
    slider.remove();
  }
};
export type Dress = typeof dress;
Object.assign(window, { dress, shown });
