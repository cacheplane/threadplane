// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { describeDistribution, drawDistribution, type DistributionItem } from './distribution';
import { distributionStyles } from './distribution-styles';

const books: DistributionItem = {
  label: 'Books read', kind: 'histogram', samples: [0, 3, 4, 5, 5, 6, 9, 10, 12, 14], binWidth: 5, binStart: 0,
};
const box: DistributionItem = {
  label: 'Readings', kind: 'box', samples: [20, 1, 7, 3, 4, 6, 5, 2],
};
function mount(p: DistributionItem) {
  const el = document.createElement('div');
  drawDistribution(el, p);
  expect(el.getAttribute('role')).toBe('img');
  expect(el.getAttribute('aria-label')).toBe(describeDistribution(p));
  return el;
}
const parts = (el: HTMLElement, name: string) => Array.from(el.querySelectorAll<HTMLElement>('.dist-' + name));
const texts = (el: HTMLElement, name: string) => parts(el, name).map((node) => node.textContent);

test('adjacent bins are half-open and count repeated observations at the lower boundary', () => {
  const el = mount(books);
  expect(texts(el, 'range')).toEqual(['0 ≤ x < 5', '5 ≤ x < 10', '10 ≤ x < 15']);
  expect(texts(el, 'count')).toEqual(['3', '4', '3']);
  expect(parts(el, 'bar').map((bar) => bar.style.width)).toEqual(['75%', '100%', '75%']);
  expect(el.textContent).toContain('Count');
  expect(el.textContent).toContain('Books read');
  expect(describeDistribution(books)).toContain('5 to under 10, count 4');
  drawDistribution(el, { ...books, binWidth: 3 });
  expect(texts(el, 'count')).toEqual(['1', '4', '1', '2', '2']);
  drawDistribution(el, { ...books, binWidth: 1 });
  expect(parts(el, 'bar')).toHaveLength(15);
  expect(texts(el, 'count')[5]).toBe('2');
});

test('fractional boundaries, negative observations and empty bins retain the same scale', () => {
  const el = mount({ ...books, samples: [-0.1, 0, 0.3], binStart: -0.2, binWidth: 0.1 });
  expect(texts(el, 'count')).toEqual(['0', '1', '1', '0', '0', '1']);
  expect(texts(el, 'range').at(-1)).toBe('0.3 ≤ x < 0.4');
  expect(parts(el, 'bar')[0].style.width).toBe('0%');
});

test('automatic bins always cover the sample, including constant data and extreme spans', () => {
  for (const samples of [[5], [2, 2, 2], [0, 0.000001], [-1e8, 0, 1e8]]) {
    const el = mount({ label: 'Values', kind: 'histogram', samples });
    const counts = texts(el, 'count').map(Number);
    expect(counts.length).toBeLessThanOrEqual(24);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(samples.length);
    if (samples[0] === samples.at(-1)) expect(counts).toHaveLength(1);
  }
});

test('the box uses medians of halves and observed whiskers, with the extreme point shown separately', () => {
  const before = [...box.samples];
  const el = mount(box);
  expect(texts(el, 'stat')).toEqual(['Q1 2.5', 'Median 4.5', 'Q3 6.5']);
  expect(describeDistribution(box)).toContain('Whiskers 1 to 7');
  expect(describeDistribution(box)).toContain('IQR 4');
  expect(el.textContent).toContain('Fences −3.5 to 12.5');
  expect(el.textContent).toContain('Outliers 20');
  expect(parts(el, 'outlier')[0].style.left).toBe('100%');
  expect(box.samples).toEqual(before);
});

test('the largest fences keep the quarter-millionth from an even half', () => {
  const p = { ...box, samples: [-1e8, -99999999.999999, 1e8, 1e8] };
  expect(describeDistribution(p)).toContain('Fences −399999999.99999875 to 399999999.99999925');
});

test('odd data omit the center from each half, and observations on a fence remain inside', () => {
  const el = mount({ ...box, samples: [1, 2, 3, 5, 7] });
  expect(texts(el, 'stat')).toEqual(['Q1 1.5', 'Median 3', 'Q3 6']);
  drawDistribution(el, { ...box, samples: [-3, 0, 0, 1, 2, 2, 2, 5] });
  expect(parts(el, 'outlier')).toHaveLength(0);
  expect(el.textContent).toContain('Whiskers −3 to 5');
});

test('with zero spread, coincident outliers retain a dot apiece and a singleton has one central mark', () => {
  const el = mount({ ...box, samples: [-1, -1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 9] });
  const dots = parts(el, 'outlier');
  expect(dots).toHaveLength(3);
  expect(dots[0].style.left).toBe(dots[1].style.left);
  expect(dots[0].style.top).not.toBe(dots[1].style.top);
  drawDistribution(el, { ...box, samples: [7] });
  expect(parts(el, 'outlier')).toHaveLength(0);
  expect(parts(el, 'median')[0].style.left).toBe('50%');
  expect(el.innerHTML).not.toMatch(/NaN|Infinity/);
});

test('the label stays plain text, long values wrap, and switching kinds leaves no stale picture or controls', () => {
  const el = mount(books);
  const next = { ...box, label: '<img src=x>' };
  drawDistribution(el, next);
  expect(el.textContent).toContain('<img src=x>');
  expect(el.querySelector('img, .dist-bar, button, input, [tabindex]')).toBeNull();
  expect(el.getAttribute('aria-label')).toBe(describeDistribution(next));
  expect(distributionStyles).toContain('overflow-wrap: anywhere');
  expect(distributionStyles).toContain('forced-colors: active');
});
