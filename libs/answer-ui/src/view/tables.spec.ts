// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Frame, InputValue, ViewItem } from '../api';
import { viewChange, viewMark } from './codes';
import { linear, tones } from './color';
import { createAnswerUiView } from './dom';
import { newResults } from './results';
import { describeFrame } from './settings-report';
import { answerUiStyles } from './styles';

// What the page makes of a table with rows to point out and to press, of
// cells and metrics with a tone, and of a time of day.

const frame = (items: ViewItem[], revision = 1) =>
  ({ revision, nodes: [{ type: 'view', items }] } as unknown as Frame);
function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const view = createAnswerUiView(host);
  const sent: InputValue[] = [];
  let revision = 0;
  return {
    host,
    sent,
    draw: (items: ViewItem[], state?: { disabled?: boolean }) =>
      view.render(frame(items, ++revision), (_, code) => sent.push(code), state),
    one: <T extends Element = HTMLElement>(selector: string) => {
      const el = host.querySelector<T>(selector);
      if (!el) throw Error('Missing ' + selector);
      return el;
    },
    all: <T extends Element = HTMLElement>(selector: string) => [...host.querySelectorAll<T>(selector)],
  };
}
function key(el: Element, name: string, more: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(event);
  return event;
}
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

const table = (over: Partial<ViewItem> = {}): ViewItem[] => [
  { tag: 'stack', depth: 0 },
  {
    tag: 'table',
    depth: 1,
    label: 'Plans',
    head: ['Plan', 'Price', 'Seats'],
    rows: [['Free', '$0', '1'], ['Pro', '$20', '5'], ['Team', '$50', '<b>25</b>']],
    ...over,
  },
];

describe('a table', () => {
  test('without marks or tones is what it was: headings for columns and rows, and numbers to the right', () => {
    const { one, all, draw } = mount();
    draw(table());
    const el = one<HTMLTableElement>('table');
    expect(el.getAttribute('aria-label')).toBe('Plans');
    expect(el.outerHTML).toBe(
      '<table aria-label="Plans"><thead><tr><th scope="col">Plan</th><th scope="col" data-number="">Price</th><th scope="col">Seats</th></tr></thead>' +
        '<tbody><tr><th scope="row">Free</th><td data-number="">$0</td><td>1</td></tr>' +
        '<tr><th scope="row">Pro</th><td data-number="">$20</td><td>5</td></tr>' +
        '<tr><th scope="row">Team</th><td data-number="">$50</td><td>&lt;b&gt;25&lt;/b&gt;</td></tr></tbody></table>'
    );
    expect(all('button, [aria-current], svg, [data-tone]')).toHaveLength(0);
  });
  test('says which rows are pointed out, to the eye and to a screen reader', () => {
    const { one, all, draw } = mount();
    draw(table({ marks: [1] }));
    const rows = all<HTMLTableRowElement>('tbody tr');
    expect(rows.map((tr) => tr.getAttribute('aria-current'))).toEqual([null, 'true', null]);
    // Every row leaves room for the edge of a marked one.
    expect(one('table').hasAttribute('data-marks')).toBe(true);
    // It is still a table of rows and cells, and nothing in it can be pressed.
    expect(all('button, [role], [tabindex]')).toHaveLength(0);
    expect(one('table').onclick).toBeNull();
    // The mark moves, and the rows stay the elements they were.
    draw(table({ marks: [0, 2] }));
    expect(all('tbody tr')).toEqual(rows);
    expect(rows.map((tr) => tr.getAttribute('aria-current'))).toEqual(['true', null, 'true']);
    draw(table());
    expect(rows.map((tr) => tr.getAttribute('aria-current'))).toEqual([null, null, null]);
    expect(one('table').hasAttribute('data-marks')).toBe(false);
  });
  test('follows its rows and columns when there are more or fewer', () => {
    const { one, all, draw } = mount();
    draw(table({ marks: [2] }));
    const el = one('table');
    draw(table({ head: ['Plan', 'Price'], rows: [['Free', '$0'], ['Pro', '$20']], marks: [1] }));
    expect(one('table')).toBe(el);
    expect(all('thead th').map((th) => th.textContent)).toEqual(['Plan', 'Price']);
    expect(all('tbody tr').map((tr) => [tr.textContent, tr.getAttribute('aria-current')])).toEqual([
      ['Free$0', null],
      ['Pro$20', 'true'],
    ]);
  });
});

describe('a cell with a tone', () => {
  const toned = (tones: ViewItem['tones'], over: Partial<ViewItem> = {}) => table({ tones, ...over });
  test('has the color of its tone, and the sign of the tone before its words', () => {
    const { all, draw } = mount();
    draw(toned([[0, 1, 'good'], [1, 1, 'warn'], [2, 1, 'bad'], [2, 2, 'info']]));
    const cells = all<HTMLTableCellElement>('tbody [data-tone]');
    expect(cells.map((cell) => [cell.tagName, cell.getAttribute('data-tone'), cell.textContent])).toEqual([
      ['TD', 'good', '$0'],
      ['TD', 'warn', '$20'],
      ['TD', 'bad', '$50'],
      ['TD', 'info', '<b>25</b>'],
    ]);
    // The color is not all that says it: each has a sign, named for those who cannot see it.
    const signs = cells.map((cell) => cell.firstElementChild as SVGElement);
    expect(signs.map((sign) => [sign.tagName, sign.getAttribute('role'), sign.getAttribute('aria-label')])).toEqual([
      ['svg', 'img', 'Good'],
      ['svg', 'img', 'Warning'],
      ['svg', 'img', 'Problem'],
      ['svg', 'img', 'Info'],
    ]);
    expect(new Set(signs.map((sign) => sign.querySelector('path')?.getAttribute('d'))).size).toBe(4);
    // Words are text, whatever they look like.
    expect(cells[3].querySelector('b')).toBeNull();
    // A numeric column stays one.
    expect(cells[0].hasAttribute('data-number')).toBe(true);
  });
  test('is a plain cell again when its tone goes, and can be the heading of its row', () => {
    const { one, all, draw } = mount();
    draw(toned([[1, 0, 'bad'], [1, 2, 'warn']]));
    const head = one<HTMLTableCellElement>('tbody tr:nth-child(2) th');
    expect([head.getAttribute('scope'), head.getAttribute('data-tone'), head.textContent]).toEqual(['row', 'bad', 'Pro']);
    expect(all('svg')).toHaveLength(2);
    draw(toned([[1, 2, 'good']]));
    expect(one('tbody tr:nth-child(2) th')).toBe(head);
    expect([head.getAttribute('data-tone'), head.innerHTML]).toEqual([null, 'Pro']);
    expect(all('svg').map((sign) => sign.getAttribute('aria-label'))).toEqual(['Good']);
    draw(toned(undefined));
    expect(all('svg, [data-tone]')).toHaveLength(0);
  });
  test('headings of columns have none', () => {
    const { all, draw } = mount();
    draw(toned([[0, 0, 'bad']]));
    expect(all('thead [data-tone], thead svg')).toHaveLength(0);
  });
});

describe('the label of a table', () => {
  const title = (el: Element) => {
    const span = el.querySelector<HTMLElement>('.table-title');
    return span && !span.hidden ? span.textContent : null;
  };
  test('is its title, outside of the box that scrolls, and is read out once', () => {
    const { host, draw, one } = mount();
    draw(table());
    expect(title(host)).toBe('Plans');
    expect(one('.table-title').getAttribute('aria-hidden')).toBe('true');
    expect(one('table').getAttribute('aria-label')).toBe('Plans');
    expect(one('.sheet').contains(one('.table-title'))).toBe(false);
    draw(table({ label: 'Offers' }));
    expect(title(host)).toBe('Offers');
    draw(table({ label: undefined }));
    expect(title(host)).toBeNull();
    expect(answerUiStyles).toContain('.table-title[hidden] { display: none; }');
  });
  test('is not written again under words that say the same', () => {
    const { host, draw } = mount();
    const [stack, plans] = table();
    draw([stack, { tag: 'text', depth: 1, text: 'plans:' }, plans]);
    expect(title(host)).toBeNull();
    draw([stack, { tag: 'text', depth: 1, text: 'Our plans' }, plans]);
    expect(title(host)).toBe('Plans');
    draw([stack, { tag: 'details', depth: 1, label: 'Plans' }, { ...plans, depth: 2 }]);
    expect(title(host)).toBeNull();
    // Below it they are no heading.
    draw([stack, plans, { tag: 'text', depth: 1, text: 'Plans' }]);
    expect(title(host)).toBe('Plans');
  });
  test('nor where those words are in the part before it', () => {
    const host = document.body.appendChild(document.createElement('div'));
    createAnswerUiView(host).render(
      {
        revision: 1,
        nodes: [
          { type: 'view', items: [{ tag: 'text', depth: 0, text: 'Plans' }] },
          { type: 'view', items: table() },
        ],
      } as unknown as Frame,
      () => undefined
    );
    expect(title(host)).toBeNull();
  });
  test('and comes and goes with those words when only they change', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const view = createAnswerUiView(host);
    const plans = { type: 'view', items: table() };
    let revision = 0;
    const after = (text: string) => {
      const first = { type: 'view', items: [{ tag: 'text', depth: 0, text }] };
      view.render({ revision: ++revision, nodes: [first, plans] } as unknown as Frame, () => undefined);
      return title(host);
    };
    expect(after('Plans')).toBeNull();
    expect(after('Something else')).toBe('Plans');
    expect(after('Plans')).toBeNull();
  });
  test('shows also when it has no letters', () => {
    const { host, draw } = mount();
    const [stack, plans] = table({ label: '€' });
    draw([stack, { tag: 'text', depth: 1, text: '→' }, plans]);
    expect(title(host)).toBe('€');
  });
});

test('a column that stands out has no sign, and a cell in it keeps its tone', () => {
  const { draw, all } = mount();
  draw(table({ strong: [1], tones: [[2, 1, 'bad']] }));
  expect(all('[data-strong]').map((el) => el.textContent)).toEqual(['Price', '$0', '$20', '$50']);
  expect(all('[data-strong] .sign')).toHaveLength(1);
  draw(table());
  expect(all('[data-strong]')).toHaveLength(0);
});

describe('a table with rows to press', () => {
  const pressable = (over: Partial<ViewItem> = {}) => table({ scrub: true, marks: [1], ...over });
  const buttons = (host: Element) => [...host.querySelectorAll<HTMLButtonElement>('tbody button')];
  test('has a button in the first cell of each row that says whether its row is marked', () => {
    const { host, one, all, draw } = mount();
    draw(pressable());
    expect(buttons(host).map((button) => [button.type, button.textContent, button.getAttribute('aria-pressed')])).toEqual([
      ['button', 'Free', 'false'],
      ['button', 'Pro', 'true'],
      ['button', 'Team', 'false'],
    ]);
    // It is the heading of its row, in a table that is still one.
    for (const button of buttons(host)) {
      expect(button.parentElement?.tagName).toBe('TH');
      expect(button.parentElement?.getAttribute('scope')).toBe('row');
      expect(button.tabIndex).toBe(0);
      expect(button.hasAttribute('aria-label')).toBe(false);
    }
    expect(all('tbody tr').map((tr) => tr.getAttribute('aria-current'))).toEqual([null, 'true', null]);
    expect(all('table [role], tr[tabindex], td[tabindex]')).toHaveLength(0);
    expect(all('thead button')).toHaveLength(0);
    expect(one('table').hasAttribute('data-press')).toBe(true);
    expect(one('table').hasAttribute('data-marks')).toBe(true);
  });
  test('a press anywhere on a row tells its place, once, also for the row that is marked', () => {
    const { host, sent, one, draw } = mount();
    draw(pressable());
    buttons(host)[2].click();
    expect(sent).toEqual([viewMark(1, 2)]);
    one('tbody tr:nth-child(1) td:last-child').click();
    one('tbody tr:nth-child(2) td').click();
    expect(sent).toEqual([viewMark(1, 2), viewMark(1, 0), viewMark(1, 1)]);
    // The headings and the table around the rows take none.
    one('thead th').click();
    one('table').click();
    expect(sent).toHaveLength(3);
  });
  test('shows the mark the answer gives, on the same buttons, and keeps the focus', () => {
    const { host, draw } = mount();
    draw(pressable());
    const before = buttons(host);
    before[2].focus();
    before[2].click();
    draw(pressable({ marks: [2] }));
    expect(buttons(host)).toEqual(before);
    expect(document.activeElement).toBe(before[2]);
    expect(before.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    // None, and several.
    draw(pressable({ marks: undefined }));
    expect(before.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    draw(pressable({ marks: [0, 1] }));
    expect(before.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false']);
    expect(document.activeElement).toBe(before[2]);
  });
  test('the arrow keys, Home and End go from row to row without pressing', () => {
    const { host, sent, draw } = mount();
    draw(pressable());
    const all = buttons(host);
    all[0].focus();
    const press = (name: string, more?: KeyboardEventInit) => {
      const event = key(document.activeElement as Element, name, more);
      return [all.indexOf(document.activeElement as HTMLButtonElement), event.defaultPrevented];
    };
    expect(press('ArrowDown')).toEqual([1, true]);
    expect(press('ArrowDown')).toEqual([2, true]);
    // The ends are ends.
    expect(press('ArrowDown')).toEqual([2, false]);
    expect(press('Home')).toEqual([0, true]);
    expect(press('ArrowUp')).toEqual([0, false]);
    expect(press('End')).toEqual([2, true]);
    expect(press('ArrowUp')).toEqual([1, true]);
    // Other keys are the page's: Tab leaves, and Enter and Space are the button's own press.
    for (const name of ['Tab', 'Enter', ' ', 'ArrowLeft', 'a']) expect(press(name)).toEqual([1, false]);
    expect(press('ArrowDown', { ctrlKey: true })).toEqual([1, false]);
    expect(sent).toEqual([]);
  });
  test('a row with nothing in its first cell goes by the rest of it, or by its number', () => {
    const { host, draw } = mount();
    draw(pressable({ rows: [['', '$0', '1'], [' ', '', ''], ['Team', '$50', '25']] }));
    expect(buttons(host).map((button) => button.getAttribute('aria-label'))).toEqual(['$0, 1', '2', null]);
  });
  test('a cell with a tone in a row to press keeps its sign inside the button', () => {
    const { host, one, draw } = mount();
    draw(pressable({ tones: [[0, 0, 'warn']] }));
    const [first] = buttons(host);
    expect(first.parentElement?.getAttribute('data-tone')).toBe('warn');
    expect(first.firstElementChild?.getAttribute('aria-label')).toBe('Warning');
    expect(first.textContent).toBe('Free');
    expect(one('tbody th').children).toHaveLength(1);
  });
  test('someone who marks words in it to copy them presses nothing', () => {
    const { sent, one, draw } = mount();
    draw(pressable());
    const cell = one('tbody tr:nth-child(3) td');
    const range = document.createRange();
    range.selectNodeContents(cell);
    document.getSelection()?.addRange(range);
    cell.click();
    expect(sent).toEqual([]);
    document.getSelection()?.removeAllRanges();
    cell.click();
    expect(sent).toEqual([viewMark(1, 2)]);
  });
  test('in a block that is switched off it shows its marks and tells nothing', () => {
    const { host, sent, one, draw } = mount();
    draw(pressable());
    buttons(host)[0].focus();
    draw(pressable(), { disabled: true });
    // The one in use stays where the reader is, and does nothing.
    expect(document.activeElement).toBe(buttons(host)[0]);
    expect(buttons(host).map((button) => [button.disabled, button.getAttribute('aria-disabled'), button.getAttribute('aria-pressed')])).toEqual([
      [false, 'true', 'false'],
      [true, null, 'true'],
      [true, null, 'false'],
    ]);
    expect(one('table').hasAttribute('data-press')).toBe(false);
    buttons(host)[0].click();
    one('tbody tr:nth-child(3) td').click();
    expect(sent).toEqual([]);
    draw(pressable());
    one('tbody tr:nth-child(3) td').click();
    expect(sent).toEqual([viewMark(1, 2)]);
  });
  test('is rebuilt when it stops or starts taking presses, and when it is another table the reader stays in it', () => {
    const { host, sent, one, all, draw } = mount();
    draw(pressable());
    draw(table({ marks: [1] }));
    expect(all('button')).toHaveLength(0);
    one('tbody tr td').click();
    expect(sent).toEqual([]);
    draw(pressable({ marks: [2] }));
    buttons(host)[0].focus();
    // In a card now, which is another element. The reader is on the row that is marked.
    draw([{ tag: 'stack', depth: 0 }, { tag: 'box', depth: 1 }, { ...pressable({ marks: [2] })[1], depth: 2 }]);
    expect(document.activeElement).toBe(buttons(host)[2]);
    expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('a metric', () => {
  const metric = (over: Partial<ViewItem> = {}): ViewItem[] => [
    { tag: 'metric', depth: 0, label: 'Latency', text: '480 <i>ms</i>', ...over },
  ];
  test('a value of several words is marked as long, and a figure is not', () => {
    const { one, draw } = mount();
    for (const [text, long] of [
      ['1,234.5 kt', null],
      ['about 9.7 nm', null],
      ['MVFR at times, briefly', 'some'],
      ['Read committed, unless you need repeatable reads', 'more'],
    ] as const) {
      draw(metric({ text }));
      expect(one('.metric b').getAttribute('data-long')).toBe(long);
    }
  });
  test('without a tone or a detail is what it was', () => {
    const { one, draw } = mount();
    draw(metric());
    expect(one('.metric').outerHTML).toBe(
      '<div data-primitive="metric" class="metric"><span>Latency</span><b>480 &lt;i&gt;ms&lt;/i&gt;</b></div>'
    );
  });
  test('with a tone has its value in that color, after a sign that is named', () => {
    const { one, draw } = mount();
    const said = (tone: ViewItem['tone']) => {
      draw(metric({ tone }));
      const sign = one('b').firstElementChild;
      return [one('b').getAttribute('data-tone'), sign?.tagName, sign?.getAttribute('role'), sign?.getAttribute('aria-label')];
    };
    expect(said('good')).toEqual(['good', 'svg', 'img', 'Good']);
    expect(said('warn')).toEqual(['warn', 'svg', 'img', 'Warning']);
    expect(said('bad')).toEqual(['bad', 'svg', 'img', 'Problem']);
    expect(said('info')).toEqual(['info', 'svg', 'img', 'Info']);
    expect(one('b').textContent).toBe('480 <i>ms</i>');
    expect(one('b').querySelector('i')).toBeNull();
    // The name of the metric keeps the color of the page.
    expect(one('.metric > span').hasAttribute('data-tone')).toBe(false);
    const value = one('b');
    draw(metric());
    expect(one('b')).toBe(value);
    expect([value.getAttribute('data-tone'), value.children.length]).toEqual([null, 0]);
  });
  test('with a detail has one quiet line under the value, as text', () => {
    const { one, all, draw } = mount();
    draw(metric({ detail: 'above the <b>300 ms</b> limit' }));
    const el = one('.metric');
    expect([...el.children].map((child) => child.tagName)).toEqual(['SPAN', 'B', 'SMALL']);
    const small = one('small');
    expect([small.textContent, small.getAttribute('data-tone'), small.children.length]).toEqual([
      'above the <b>300 ms</b> limit',
      'muted',
      0,
    ]);
    draw(metric({ detail: 'at the limit', tone: 'warn' }));
    expect(one('small')).toBe(small);
    expect(small.textContent).toBe('at the limit');
    draw(metric());
    expect(all('small')).toHaveLength(0);
    expect(one('.metric')).toBe(el);
  });
  test('on a card that is one button its tone and its detail are in the name of the button', () => {
    const { one, draw } = mount();
    draw([
      { tag: 'box', depth: 0, press: true, label: 'Plan A' },
      { tag: 'metric', depth: 1, label: 'Cost', text: '$40', tone: 'bad', detail: 'over budget' },
    ]);
    expect(one('button').getAttribute('aria-label')).toBe('Plan A, Cost $40, Problem, over budget');
  });
});

describe('metrics beside each other', () => {
  afterEach(() => vi.restoreAllMocks());
  /** A page on which a letter is 0.6 of its size wide, and a column is as wide as it is told to be. */
  function laid(room: () => number) {
    const size = (el: HTMLElement) => (el.tagName === 'B' ? 16 * (parseFloat(el.style.fontSize) || 2) : 16);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(room);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? '').length * 0.6 * size(this);
    });
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => ({ fontSize: size(el as HTMLElement) + 'px' }) as CSSStyleDeclaration);
  }
  const pair = (...texts: string[]): ViewItem[] => [
    { tag: 'row', depth: 0 },
    ...texts.map((text, i): ViewItem => ({ tag: 'metric', depth: 1, label: 'Tank ' + (i + 1), text })),
  ];

  test('a long value steps down in size until it is on one line, and one longer still breaks', () => {
    laid(() => 150);
    const { all, draw } = mount();
    const sizes = () => all<HTMLElement>('.metric b').map((el) => el.style.fontSize);
    draw(pair('40 l', '1,250 l', '1,250,000 l'));
    // At its own size 7 letters take 134 px and 11 take 211 px.
    expect(sizes()).toEqual(['', '', '1.35em']);
    draw(pair('40 l', '1,250,000 l', '40 l'));
    expect(sizes()).toEqual(['', '1.35em', '']);
    draw(pair('40 l', '1,250,000,000,000 l per day', '40 l'));
    expect(sizes()).toEqual(['', '1em', '']);
    // Nothing of the measuring stays.
    expect(all('[data-measured]')).toHaveLength(0);
  });
  /** A metric by itself: 16 px letters, a headline of 30 px, or 20 for more than 14 letters. */
  function single(room: () => number) {
    const size = (el: HTMLElement) =>
      el.tagName !== 'B' ? 16 : el.style.fontSize ? 16 * parseFloat(el.style.fontSize) : el.hasAttribute('data-long') ? 20 : 30;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(room);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? '').length * 0.6 * size(this);
    });
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (el) => ({ display: 'flex', columnGap: '12px', fontSize: size(el as HTMLElement) + 'px' }) as CSSStyleDeclaration
    );
    const { one, draw } = mount();
    return (text: string, label = 'Ways to cut it') => {
      draw([{ tag: 'metric', depth: 0, label, text }]);
      const value = one<HTMLElement>('.metric b');
      return [one('.metric').hasAttribute('data-under'), value.style.fontSize, value.style.getPropertyValue('--was')];
    };
  }
  test('a value that gets longer stays beside its name, in a line as high as before', () => {
    // The name takes 134 px and leaves 246.
    const say = single(() => 392);
    expect(say('524,288')).toEqual([false, '', '']);
    // 13 letters take 234 px. 16 of them are set smaller by the style sheet.
    expect(say('1,073,741,824')).toEqual([false, '', '']);
    expect(say('1,099,511,627,776')).toEqual([false, '', '1.5']);
    expect(say('1,125,899,906,842,624')).toEqual([false, '1.2em', '1.56']);
    expect(say('524,288')).toEqual([false, '', '']);
    expect(document.querySelectorAll('[data-measured], [data-long]')).toHaveLength(0);
    // The line of a headline, whatever the size of the words in it.
    expect(answerUiStyles).toMatch(/b\[style\*='--was'\]::before \{[^}]*font-size: calc\(var\(--was\) \* 1em\)/);
  });
  test('a value without room beside its name goes under it, and does not come back while it changes', () => {
    let room = 300;
    const say = single(() => room);
    expect(say('8')[0]).toBe(false);
    // 154 px are left. At the least size its 13 letters take 137, and 21 take 222.
    expect(say('1,073,741,824')).toEqual([false, '1.2em', '1.56']);
    expect(say('1,125,899,906,842,624')).toEqual([true, '', '1.5']);
    expect(say('8')[0]).toBe(true);
    expect(say('9')[0]).toBe(true);
    // Another name, or another width of the page, and it is worked out again.
    expect(say('9', 'Ways')[0]).toBe(false);
    expect(say('1,125,899,906,842,624')[0]).toBe(true);
    room = 400;
    expect(say('8')[0]).toBe(false);
  });
  test('a value as wide as its room has a smaller size, since a page rounds both', () => {
    // 13 letters at 30 px take 234 px, and the name and the space between them 146.
    expect(single(() => 381)('1,073,741,824')).toEqual([false, '1.6em', '1.17']);
    expect(single(() => 383)('1,073,741,824')).toEqual([false, '', '']);
  });
  test('a metric with room for its value has no size of its own', () => {
    laid(() => 408);
    const { one, draw } = mount();
    draw([{ tag: 'metric', depth: 0, label: 'Tank', text: '1,250,000 l' }]);
    expect(one('.metric').outerHTML).toBe('<div data-primitive="metric" class="metric"><span>Tank</span><b>1,250,000 l</b></div>');
  });
  test('the value is under its name from one edge in a row or in columns, and beside it at full width', () => {
    const { host, draw } = mount();
    const beside = answerUiStyles.match(/^(.+) \{ display: grid; grid-template-columns: minmax\(0, 1fr\);[^\n]*justify-items: start;/m)?.[1] ?? '';
    expect(beside).toContain('.metric:is(');
    const met = () => [...host.querySelectorAll('.metric')].map((el) => el.matches(beside));
    const inside = (parent: ViewItem) => {
      draw([parent, { tag: 'metric', depth: 1, label: 'A', text: '1' }, { tag: 'metric', depth: 1, label: 'B', text: '2' }]);
      return met();
    };
    expect(inside({ tag: 'row', depth: 0 })).toEqual([true, true]);
    expect(inside({ tag: 'grid', depth: 0, columns: 2 })).toEqual([true, true]);
    // Two are above each other in a column, and one is alone in its row.
    expect(inside({ tag: 'stack', depth: 0 })).toEqual([false, false]);
    expect(inside({ tag: 'grid', depth: 0, columns: 1 })).toEqual([false, false]);
    draw([{ tag: 'row', depth: 0 }, { tag: 'metric', depth: 1, label: 'A', text: '1' }]);
    expect(met()).toEqual([false]);
    draw([{ tag: 'metric', depth: 0, label: 'A', text: '1' }]);
    expect(met()).toEqual([false]);
    // On cards beside each other too.
    draw([
      { tag: 'grid', depth: 0, columns: 2 },
      ...['A', 'B'].flatMap((label): ViewItem[] => [{ tag: 'box', depth: 1 }, { tag: 'metric', depth: 2, label, text: '1' }]),
    ]);
    expect(met()).toEqual([true, true]);
  });
  test('names line up with names and values with values', () => {
    // Tiles to press as well: one with a line more does not push its name up.
    const tile = answerUiStyles.match(/^(.+) \{ align-items: stretch; justify-content: flex-start;[^\n]*text-align: start; \}/m)?.[1] ?? '';
    const { one, draw } = mount();
    const tiles = (child: ViewItem) => draw([{ tag: 'grid', depth: 0, columns: 2 }, { tag: 'box', depth: 1, press: true, label: 'Pick' }, child]);
    tiles({ tag: 'metric', depth: 2, label: 'A', text: '1' });
    expect(one('button').matches(tile)).toBe(true);
    tiles({ tag: 'text', depth: 2, text: 'A' });
    expect(one('button').matches(tile)).toBe(false);
    expect(answerUiStyles).toMatch(/> \.metric \{ grid-row: span 3; grid-template-rows: subgrid;/);
    expect(answerUiStyles).not.toMatch(/\.metric > small \{[^}]*margin-top: -/);
  });
  test('the least width of a long cell is for cells, not for the value of a metric', () => {
    expect(answerUiStyles).toContain(':is(th, td)[data-long] { min-width: 12em;');
    expect(answerUiStyles).not.toMatch(/\.tp-answer-ui-view \[data-long\] \{/);
  });
});

describe('a time of day', () => {
  const time = (over: Partial<ViewItem> = {}): ViewItem[] => [
    { tag: 'stack', depth: 0 },
    { tag: 'input', depth: 1, type: 'time', label: 'Departure', value: 870, min: 0, max: 1439, change: true, ...over },
  ];
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  test('is the time field of the browser, named by its label, with the time as HH:MM', () => {
    const { one, draw } = mount();
    draw(time());
    const input = one<HTMLInputElement>('input');
    expect([input.type, input.value, input.getAttribute('aria-label'), input.step]).toEqual(['time', '14:30', 'Departure', '60']);
    // The whole day needs no limits.
    expect([input.hasAttribute('min'), input.hasAttribute('max')]).toEqual([false, false]);
    const label = one('label');
    expect([label.className, label.getAttribute('data-primitive'), one('label > span').textContent]).toEqual([
      'choice',
      'input',
      'Departure',
    ]);
    draw(time({ value: 5, min: 0, max: 1439 }));
    expect(one('input')).toBe(input);
    expect(input.value).toBe('00:05');
  });
  test('has its limits as times and its step in seconds', () => {
    const { one, draw } = mount();
    draw(time({ min: 360, max: 1320, step: 15 }));
    const input = one<HTMLInputElement>('input');
    expect([input.min, input.max, input.step]).toEqual(['06:00', '22:00', '900']);
    draw(time());
    expect([input.hasAttribute('min'), input.hasAttribute('max'), input.step]).toEqual([false, false, '60']);
  });
  test('tells the minutes of a whole time, once', () => {
    const { sent, one, draw } = mount();
    draw(time());
    const input = one<HTMLInputElement>('input');
    type(input, '15:05');
    expect(sent).toEqual([viewChange(1, 905)]);
    type(input, '00:00');
    type(input, '23:59');
    expect(sent).toEqual([905, 0, 1439].map((minutes) => viewChange(1, minutes)));
    // What the answer has already is no news.
    draw(time({ value: 1439 }));
    type(input, '23:59');
    expect(sent).toHaveLength(3);
  });
  test('an empty field tells nothing, and has the last time again when the reader leaves it', () => {
    const { sent, one, draw } = mount();
    draw(time());
    const input = one<HTMLInputElement>('input');
    input.focus();
    type(input, '');
    expect(sent).toEqual([]);
    expect(input.value).toBe('');
    // A frame from something else does not fill it in under the reader's hands.
    draw(time());
    expect(input.value).toBe('');
    input.blur();
    expect(input.value).toBe('14:30');
    expect(sent).toEqual([]);
  });
  test('a time outside its limits waits until the reader leaves, and is then the nearest one', () => {
    const { sent, one, draw } = mount();
    draw(time({ min: 360, max: 1320 }));
    const input = one<HTMLInputElement>('input');
    input.focus();
    // On the way to 14:00 the hour is 01.
    type(input, '01:30');
    expect(sent).toEqual([]);
    type(input, '14:00');
    expect(sent).toEqual([viewChange(1, 840)]);
    type(input, '23:10');
    input.blur();
    expect(input.value).toBe('22:00');
    expect(sent).toEqual([viewChange(1, 840), viewChange(1, 1320)]);
  });
  test('is not rewritten while the reader sets it, and shows what the answer made of it afterwards', () => {
    const { sent, one, draw } = mount();
    draw(time());
    const input = one<HTMLInputElement>('input');
    input.focus();
    type(input, '15:07');
    // The answer rounds to quarters of an hour.
    draw(time({ value: 900 }));
    expect(input.value).toBe('15:07');
    input.blur();
    draw(time({ value: 900 }));
    expect(input.value).toBe('15:00');
    expect(sent).toEqual([viewChange(1, 907)]);
    // A field nobody is using follows the answer at once.
    draw(time({ value: 600 }));
    expect(input.value).toBe('10:00');
  });
  test('switched off it shows its time and tells nothing', () => {
    const { sent, one, draw } = mount();
    draw(time({ disabled: true }));
    const input = one<HTMLInputElement>('input');
    expect([input.disabled, input.value]).toEqual([true, '14:30']);
    draw(time(), { disabled: true });
    expect(input.disabled).toBe(true);
    input.blur();
    expect(sent).toEqual([]);
  });
  test('keeps the focus and what the reader set when the answer rebuilds it', () => {
    const { one, draw } = mount();
    draw(time());
    const before = one<HTMLInputElement>('input');
    before.focus();
    type(before, '09:15');
    draw([{ tag: 'stack', depth: 0 }, { tag: 'row', depth: 1 }, { ...time()[1], depth: 2 }]);
    const input = one<HTMLInputElement>('input');
    expect(input).not.toBe(before);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('09:15');
  });
});

describe('what a block says of them', () => {
  const items: ViewItem[] = [
    { tag: 'stack', depth: 0 },
    { tag: 'input', depth: 1, type: 'time', label: 'Departure', value: 870, min: 0, max: 1439, change: true },
    { tag: 'metric', depth: 1, label: 'Latency', text: '480 ms', tone: 'bad', detail: 'above the limit' },
    { tag: 'metric', depth: 1, label: 'Uptime', text: '99.9%' },
    {
      tag: 'table',
      depth: 1,
      label: 'Plans',
      head: ['Plan', 'Load'],
      rows: [['Free', '12%'], ['Pro', '92%']],
      marks: [1],
      tones: [[0, 1, 'good'], [1, 1, 'bad']],
      scrub: true,
    },
    { tag: 'table', depth: 1, head: ['A', 'B'], rows: [['a', 'b'], ['c', 'd']], marks: [0] },
  ];
  test('the next message has the time as a clock shows it, the rows a person marked, and what the colors say', () => {
    expect(describeFrame(frame(items))).toEqual({
      controls: [
        { label: 'Departure', value: '14:30' },
        { label: 'Plans', value: 'Pro' },
      ],
      shows: [
        'Latency: 480 ms (Problem), above the limit',
        'Uptime: 99.9%',
        'Free · 12% (Good)',
        'Pro · 92% (Problem) (marked)',
        'a · b (marked)',
        'c · d',
      ],
    });
    const none = items.map((p): ViewItem => (p.scrub ? { ...p, marks: undefined } : p));
    expect(describeFrame(frame(none)).controls[1]).toEqual({ label: 'Plans', value: 'none' });
    const two = items.map((p): ViewItem => (p.scrub ? { ...p, marks: [0, 1] } : p));
    expect(describeFrame(frame(two)).controls[1]).toEqual({ label: 'Plans', value: 'Free, Pro' });
  });
  test('a screen reader hears a metric with what its color says and the line under it', () => {
    const after = items.map((p): ViewItem =>
      p.label === 'Latency' ? { ...p, text: '120 ms', tone: 'good', detail: 'within the limit' } : p
    );
    expect(newResults(frame(items), frame(after))).toBe('Latency: 120 ms (Good): within the limit');
    const plain = items.map((p): ViewItem => (p.label === 'Uptime' ? { ...p, text: '98%' } : p));
    expect(newResults(frame(items), frame(plain))).toBe('Uptime: 98%');
  });
});

describe('their colors', () => {
  const names = Object.keys(tones) as (keyof typeof tones)[];
  const light = (color: string) => {
    const [r, g, b] = linear(color);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  const mix = (a: string, b: string, share: number) =>
    '#' +
    [1, 3, 5]
      .map((at) => {
        const part = (color: string) => parseInt(color.slice(at, at + 2), 16);
        return Math.round(part(a) * share + part(b) * (1 - share)).toString(16).padStart(2, '0');
      })
      .join('');
  const schemes = [
    { paper: '#ffffff', tint: '#f6f7f9', ink: '#0a0a0a', muted: '#5b626d', accent: '#cb7800' },
    { paper: '#15253e', tint: '#1b2e4d', ink: '#f5f5f5', muted: '#a0a0a0', accent: '#ffaf00' },
  ];
  test('the words of a tone read on the paper, on a card and on a marked row of either, light and dark', () => {
    for (const [scheme, { paper, tint, ink, accent }] of schemes.entries()) {
      // A marked row, at rest and under the pointer, on the paper and on a card.
      const backs = [paper, tint].flatMap((back) => [back, mix(accent, back, 0.16), mix(accent, back, 0.26), mix(ink, back, 0.07)]);
      for (const back of backs) {
        expect(contrast(ink, back), 'ink' + back).toBeGreaterThan(4.5);
        for (const name of names) {
          // As the style sheet mixes words in a tone.
          const said = mix(tones[name][scheme], ink, 0.6);
          expect(contrast(said, back), name + back).toBeGreaterThan(4.5);
        }
      }
    }
  });
  test('a selected row has a readable outline on both paper and tinted surfaces', () => {
    for (const { paper, tint, ink, accent } of schemes)
      for (const back of [paper, tint])
        for (const strength of [0, 0.16, 0.26])
          expect(contrast(mix(accent, ink, 0.65), mix(accent, back, strength))).toBeGreaterThan(3);
  });
  test('the detail of a metric reads on the paper and on a card', () => {
    for (const { paper, tint, muted, ink } of schemes)
      for (const back of [paper, tint]) expect(contrast(mix(muted, ink, 0.75), back), back).toBeGreaterThan(4.5);
    expect(answerUiStyles).toContain(
      '.metric > small[data-tone] { color: color-mix(in srgb, var(--tp-answer-ui-muted-used) 75%, var(--tp-answer-ui-ink-used)); }'
    );
    // On a colored card every word has the color of the card's words, and this rule gives way.
    expect(answerUiStyles).toContain("[data-card]:not([data-card='tint'], [data-card='paper']) [data-tone]");
  });
  test('the style sheet has them, after the rules for buttons that a row to press undoes', () => {
    const mark = 'var(--tp-answer-ui-mark-used)';
    expect(answerUiStyles).toContain(
      `tr[aria-current='true'] > * { background-color: color-mix(in srgb, ${mark} 16%, transparent); }`
    );
    expect(answerUiStyles).toContain(
      `tr[aria-current='true'] { outline: 1px solid color-mix(in srgb, ${mark} 65%, var(--tp-answer-ui-ink-used)); outline-offset: -1px; }`
    );
    expect(answerUiStyles).not.toContain("tr[aria-current='true'] > :first-child");
    expect(answerUiStyles).toContain(`table[data-press] tbody tr[aria-current='true']:hover > * { background-color: color-mix(in srgb, ${mark} 26%, transparent); }`);
    expect(answerUiStyles).toContain('svg.sign {');
    expect(answerUiStyles).toContain(".metric > small {");
    expect(answerUiStyles).toContain(".choice input[type='time'] {");
    const row = answerUiStyles.indexOf("[data-primitive='table'] tbody button {");
    expect(row).toBeGreaterThan(answerUiStyles.indexOf(".tp-answer-ui-view button[aria-pressed='false']"));
    expect(row).toBeGreaterThan(answerUiStyles.indexOf('.tp-answer-ui-view button, .tp-answer-ui__retry'));
    expect(answerUiStyles.slice(row, answerUiStyles.indexOf('}', row))).toMatch(/background: none;.*box-shadow: none;/);
    const forced = answerUiStyles.slice(answerUiStyles.indexOf('@media (forced-colors: active)', row));
    expect(forced).toContain("tr[aria-current='true'] { outline: 2px solid Highlight; outline-offset: -2px; }");
  });
});
