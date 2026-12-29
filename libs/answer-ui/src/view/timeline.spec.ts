// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { arrange, describeTimeline, drawTimeline, timelineTicks, type TimelineItem } from './timeline';
import { daysOf } from './timeline-dates';
import { answerUiStyles } from './styles';
import { timelineStyles } from './timeline-styles';

function mount(p: TimelineItem, act?: Parameters<typeof drawTimeline>[2], options?: Parameters<typeof drawTimeline>[3]) {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  drawTimeline(el, p, act, options);
  return el;
}
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
const texts = (el: Element, selector: string) => all(el, selector).map((part) => part.textContent);

// A page without layout draws on 320 pixels, with letters of about their size.
const plan: TimelineItem = {
  label: 'Release train',
  unit: 'week',
  min: 0,
  max: 10,
  spans: [
    ['Development', 0, 5, 'info'],
    ['Freeze', 5, 5, 'signal'],
    ['Stabilization', 5, 8, 'warn', 'Fixes only'],
    ['Rollout', 8, 10, 'good'],
  ],
  mark: 7,
};

test('each name has a row, with bars for spans and a diamond for a moment', () => {
  const el = mount(plan);
  expect(el.className).toBe('timeline');
  expect(texts(el, '.timeline-head > *')).toEqual(['Release train', 'week']);
  // Positions grow from left to right on a page that reads the other way too.
  expect(one(el, '.timeline-plot').dir).toBe('ltr');
  const rows = all(el, '.timeline-row');
  expect(rows).toHaveLength(4);
  const marks = rows.map((row) => one(row, '.timeline-line').children[0] as HTMLElement);
  expect(marks.map((mark) => [mark.className, mark.style.marginLeft, mark.style.width, mark.getAttribute('data-paint')])).toEqual([
    ['timeline-bar', '0%', '50%', 'info'],
    ['timeline-point', 'calc(50% - 5.5px)', '', 'signal'],
    ['timeline-bar', '50%', '30%', 'warn'],
    ['timeline-bar', '80%', '20%', 'good'],
  ]);
  expect(texts(el, '.timeline-name b')).toEqual(['Development', 'Freeze', 'Stabilization', 'Rollout']);
  expect(texts(el, '.timeline-name small')).toEqual(['', '', 'Fixes only', '']);
  // Nothing in it can be pressed or focused.
  expect(all(el, 'button, input, a, [tabindex]')).toEqual([]);
});

test('a name goes on its span, after it or before it, where it has room', () => {
  const el = mount(plan);
  const names = all(el, '.timeline-name');
  expect(names.map((name) => [name.getAttribute('data-side'), name.getAttribute('data-part'), name.getAttribute('data-on')])).toEqual([
    ['in', 'name', 'info'],
    ['after', 'name', null],
    // Too long for its bar and for what is left after it. It says both where it stands.
    ['before', 'both', null],
    ['in', 'name', 'good'],
  ]);
  expect([names[0].style.marginLeft, names[0].style.width]).toEqual(['0%', '50%']);
  expect(names[1].style.marginLeft).toBe('calc(50% + 12px)');
  expect(names[2].style.marginRight).toBe('calc(50% + 6px)');
  // No row needs its name on a line above.
  expect(all(el, '.timeline-title').map((title) => title.hasAttribute('data-off'))).toEqual([true, true, true, true]);
});

test('a name with no room beside its span goes on a line above it', () => {
  const long = 'A name far too long for any place beside its span';
  const el = mount({ label: 'a', min: 0, max: 10, spans: [[long, 4, 6, 'signal'], ['Short', 4, 6, 'signal', 'With a note that is long enough']] });
  const [first, second] = all(el, '.timeline-title');
  expect(first.hasAttribute('data-off')).toBe(false);
  expect(texts(first, '*')).toEqual([long, '']);
  expect(first.style.getPropertyValue('--at')).toBe('40');
  // Never wider than the axis.
  expect(first.style.getPropertyValue('--w')).toBe('320');
  // A span alone whose note fits nowhere beside it says both above.
  expect(second.hasAttribute('data-off')).toBe(false);
  expect(texts(second, '*')).toEqual(['Short', 'With a note that is long enough']);
  expect(all(el, '.timeline-name').map((name) => name.getAttribute('data-side'))).toEqual(['none', 'none']);
});

test('spans of one name share a row, in the order the names first appear', () => {
  const el = mount({
    label: 'What runs when',
    min: 0,
    max: 10,
    spans: [
      ['Call stack', 0, 3, 'ink', 'script'],
      ['Microtasks', 3, 5, 'info'],
      ['Call stack', 5, 6, 'ink', 'timer'],
      ['Legs', 0, 4, 'info'],
      ['Legs', 5, 9, 'info'],
    ],
  });
  const rows = all(el, '.timeline-row');
  expect(rows.map((row) => all(row, '.timeline-bar').length)).toEqual([2, 1, 2]);
  expect(rows.map((row) => one(row, '.timeline-title b').textContent)).toEqual(['Call stack', 'Microtasks', 'Legs']);
  // Spans that say more have their name once above, and each says its own on it or beside it.
  expect(one(rows[0], '.timeline-title').hasAttribute('data-off')).toBe(false);
  expect(all(rows[0], '.timeline-name').map((name) => [name.getAttribute('data-side'), name.getAttribute('data-part')])).toEqual([
    ['in', 'detail'],
    ['after', 'detail'],
  ]);
  // Where the name fits on every span it is on each of them.
  expect(one(rows[2], '.timeline-title').hasAttribute('data-off')).toBe(true);
  expect(all(rows[2], '.timeline-name').map((name) => [name.getAttribute('data-side'), name.getAttribute('data-part')])).toEqual([
    ['in', 'name'],
    ['in', 'name'],
  ]);
});

test('where names go is worked out from how wide they are', () => {
  const span = (from: number, to: number, name: number, detail = 0) => ({ from, to, name, detail });
  const side = (row: ReturnType<typeof span>[], room: number) => {
    const { above, sides } = arrange(row, room);
    return [above, ...sides.map((s) => s.side + (s.name ? ' name' : '') + (s.detail ? ' detail' : ''))];
  };
  // Alone: on it, after it, before it, above it.
  expect(side([span(0, 100, 50)], 300)).toEqual([false, 'in name']);
  expect(side([span(0, 100, 120)], 300)).toEqual([false, 'after name']);
  expect(side([span(200, 300, 120)], 300)).toEqual([false, 'before name']);
  expect(side([span(100, 200, 150)], 300)).toEqual([true, 'none']);
  // A moment has no width, and keeps its name further off.
  expect(side([span(100, 100, 50)], 300)).toEqual([false, 'after name']);
  expect(side([span(290, 290, 50)], 300)).toEqual([false, 'before name']);
  // With what it says: both in one place, else both above.
  expect(side([span(0, 100, 50, 80)], 300)).toEqual([false, 'in name detail']);
  expect(side([span(0, 100, 50, 120)], 300)).toEqual([false, 'after name detail']);
  expect(side([span(100, 200, 60, 150)], 300)).toEqual([true, 'none']);
  expect(side([span(100, 200, 60, 150)], 210)).toEqual([true, 'none']);
  // Sharing a row: the name on each, or once above with what each says.
  expect(side([span(0, 100, 20), span(150, 250, 20)], 300)).toEqual([false, 'in name', 'in name']);
  expect(side([span(0, 100, 40, 30), span(150, 250, 40)], 300)).toEqual([true, 'in detail', 'none']);
  expect(side([span(0, 10, 40), span(20, 30, 40)], 300)).toEqual([true, 'none', 'none']);
  // What stands after one span leaves no room before the next. Then a key says it for all of them.
  expect(side([span(0, 50, 0, 60), span(130, 140, 0, 60)], 200)).toEqual([true, 'none', 'none']);
  expect(arrange([span(0, 50, 0, 60), span(130, 140, 0, 60)], 200).keyed).toBe(true);
  expect(arrange([span(130, 140, 0, 60), span(0, 50, 0, 60)], 300).keyed).toBe(false);
  expect(side([span(130, 140, 0, 60), span(0, 50, 0, 60)], 300)).toEqual([true, 'after detail', 'after detail']);
});

test('a name that would reach past the mark or into the next span goes before its own', () => {
  const span = (from: number, to: number, name: number, detail = 0) => ({ from, to, name, detail });
  const side = (row: ReturnType<typeof span>, around: Parameters<typeof arrange>[2], room = 300) => arrange([row], room, around).sides[0].side;
  const short = span(100, 140, 60);
  expect(side(short, {})).toBe('after');
  // The mark where it ends, or anywhere the name would be.
  for (const mark of [140, 170, 205]) expect(side(short, { mark })).toBe('before');
  // On it, further on, or on its left.
  for (const mark of [120, 206, 80, 100]) expect(side(short, { mark })).toBe('after');
  // Another span that begins there. One that began earlier is not the next.
  expect(side(short, { begins: [140] })).toBe('before');
  expect(side(short, { begins: [0, 100, 210] })).toBe('after');
  // The mark counts for more than the next span.
  expect(side(short, { mark: 80, begins: [140] })).toBe('after');
  // Without room before it the name stays after it, and one that fits is on it.
  expect(side(span(20, 60, 60), { mark: 60 })).toBe('after');
  expect(side(span(100, 240, 60), { mark: 240, begins: [240] })).toBe('in');
  // The name of a moment keeps to its place beside the next span, and out of the time after the mark.
  expect(side(span(140, 140, 60), { begins: [150] })).toBe('after');
  expect(side(span(140, 140, 60), { mark: 140 })).toBe('after');
  expect(side(span(140, 140, 60), { mark: 160 })).toBe('before');
});

test('where a span ends and another begins, the readout and the names keep them apart', () => {
  const p: TimelineItem = { label: 'Flights', min: 0, max: 200, spans: [['First', 0, 80, 'good'], ['Solo only', 80, 110, 'bad'], ['Three', 110, 200, 'good']], mark: 110 };
  const el = mount(p);
  expect(texts(el, '.timeline-here > *')).toEqual(['110', 'Three']);
  expect(all(el, '.timeline-name').map((name) => name.getAttribute('data-side'))).toEqual(['in', 'before', 'in']);
  // Both ends of a span are a part of it where nothing else begins.
  const at = (mark: number, spans = p.spans) => {
    drawTimeline(el, { ...p, spans, mark });
    return texts(el, '.timeline-here > span')[0];
  };
  expect([at(0), at(79), at(80), at(200)]).toEqual(['First', 'First', 'Solo only', 'Three']);
  expect(at(80, p.spans.slice(0, 1))).toBe('First');
  // A span that goes on is named, and so is a moment where another ends.
  expect(at(110, [...p.spans, ['All along', 0, 200, 'ink']])).toBe('Three, All along');
  expect(at(80, [p.spans[0], ['Exam', 80, 80, 'ink']])).toBe('First, Exam');
  // Sums of the same steps that differ by a hair are one place.
  expect(at(0.3, [['A', 0, 0.1 + 0.2, 'ink'], ['B', 0.3, 5, 'ink']])).toBe('B');
});

test('the paint of a span is a name for the style sheet, or a color of its own', () => {
  const el = mount({ label: 'a', min: 0, max: 10, spans: [['Dark', 0, 9, '#112233'], ['Pale', 0, 9, '#ffeeaa'], ['Tint', 0, 9, 'tint']] });
  const bars = all(el, '.timeline-bar');
  expect(bars.map((bar) => [bar.getAttribute('data-paint'), bar.style.backgroundColor])).toEqual([
    ['own', 'rgb(17, 34, 51)'],
    ['own', 'rgb(255, 238, 170)'],
    ['tint', ''],
  ]);
  // Words on a color of the answer's own are black or white, whichever reads.
  const names = all(el, '.timeline-name');
  expect(names.map((name) => name.getAttribute('data-on'))).toEqual([null, null, 'tint']);
  expect(names[0].style.color).toMatch(/fff|255, 255, 255/);
  expect(names[1].style.color).toMatch(/000|0, 0, 0/);
  expect(names[2].style.color).toBe('');
  // A name that leaves its span takes the color of the page again.
  drawTimeline(el, { label: 'a', min: 0, max: 10, spans: [['Dark', 0, 1, '#112233']] });
  expect(one(el, '.timeline-name').getAttribute('data-side')).toBe('after');
  expect(one(el, '.timeline-name').style.color).toBe('');
});

test('the picture is for the eye, and a list says the same in words', () => {
  const el = mount(plan);
  for (const part of ['.timeline-rows', '.timeline-axis']) expect(one(el, part).getAttribute('aria-hidden')).toBe('true');
  expect(texts(el, 'ul.timeline-said li')).toEqual([
    'Development from 0 to 5',
    'Freeze at 5',
    'Stabilization from 5 to 8 (Fixes only)',
    'Rollout from 8 to 10',
  ]);
  expect(one(el, '.timeline-said').closest('[aria-hidden]')).toBeNull();
  // What the mark is at is read too, where no slider says it.
  expect(one(el, '.timeline-here').hasAttribute('aria-hidden')).toBe(false);
  expect(texts(el, '.timeline-here > *')).toEqual(['7 week', 'Stabilization']);
  expect(describeTimeline(plan)).toBe(
    'Release train (week): Development from 0 to 5; Freeze at 5; Stabilization from 5 to 8 (Fixes only); Rollout from 8 to 10. Marked at 7 week: Stabilization.'
  );
});

test('the mark is a rule across all rows, with the names of what it crosses under it', () => {
  const el = mount(plan);
  expect(one(el, '.timeline-rule').style.left).toBe('70%');
  expect(one(el, '.timeline-here').style.getPropertyValue('--at')).toBe('70');
  // Where one span ends and the next begins it is in the one that begins, and at a moment it says the moment.
  drawTimeline(el, { ...plan, mark: 5 });
  expect(texts(el, '.timeline-here > *')).toEqual(['5 week', 'Freeze, Stabilization']);
  drawTimeline(el, { ...plan, mark: 9.5 });
  expect(texts(el, '.timeline-here > *')).toEqual(['9.5 week', 'Rollout']);
  // In no span it says where it is.
  drawTimeline(el, { ...plan, spans: [['Late', 9, 10, 'ink']], mark: 2 });
  expect(texts(el, '.timeline-here > *')).toEqual(['2 week', '']);
  expect(describeTimeline({ ...plan, spans: [['Late', 9, 10, 'ink']], mark: 2 })).toBe('Release train (week): Late from 9 to 10. Marked at 2 week.');
  // Without a mark there is no rule and nothing under the axis.
  drawTimeline(el, { ...plan, mark: undefined });
  expect([one(el, '.timeline-rule').hidden, one(el, '.timeline-here').hidden]).toEqual([true, true]);
  drawTimeline(el, plan);
  expect([one(el, '.timeline-rule').hidden, one(el, '.timeline-here').hidden]).toEqual([false, false]);
});

test('the axis has the ticks the answer named, or four to seven round ones', () => {
  const at = (p: Partial<TimelineItem>) => timelineTicks({ ...plan, ...p }).map(([place, text]) => [place, text]);
  expect(at({})).toEqual([[0, '0'], [2, '2'], [4, '4'], [6, '6'], [8, '8'], [10, '10']]);
  expect(at({ min: 0, max: 610 }).map(([place]) => place)).toEqual([0, 100, 200, 300, 400, 500, 600]);
  expect(at({ min: 0, max: 79 }).map(([place]) => place)).toEqual([0, 20, 40, 60]);
  expect(at({ min: 0.2, max: 0.9 }).map(([place]) => place)).toEqual([0.2, 0.4, 0.6, 0.8]);
  expect(at({ min: -50, max: 50 }).map(([place]) => place)).toEqual([-40, -20, 0, 20, 40]);
  expect(at({ min: 1000, max: 9000 }).map(([, text]) => text)).toEqual(['2,000', '4,000', '6,000', '8,000']);
  for (const [min, max] of [[0, 1], [0, 7], [3, 9], [0, 15], [0, 29], [0, 39], [18, 32], [0, 1e6], [-3, 3], [0.5, 15.5]]) {
    const count = at({ min, max }).length;
    expect(count, `${min} to ${max}`).toBeGreaterThanOrEqual(4);
    expect(count, `${min} to ${max}`).toBeLessThanOrEqual(7);
  }
  // Those of the answer, as it named them. One without a name is its number.
  expect(at({ ticks: [[0, 'start'], [4], [10, 'frame']] })).toEqual([[0, 'start'], [4, '4'], [10, 'frame']]);
  const el = mount({ ...plan, ticks: [[0, 'start'], [4], [10, 'frame']] });
  expect(texts(el, '.timeline-axis span')).toEqual(['start', '4', 'frame']);
  expect(all(el, '.timeline-grid span').map((line) => line.style.left)).toEqual(['0%', '40%', '100%']);
  expect(all(el, '.timeline-axis span').map((name) => name.style.getPropertyValue('--at'))).toEqual(['0', '40', '100']);
  // A position with a name is said by that name everywhere.
  expect(describeTimeline({ ...plan, ticks: [[5, 'freeze'], [10, 'ship']], mark: 10 })).toBe(
    'Release train (week): Development from 0 to freeze; Freeze at freeze; Stabilization from freeze to 8 (Fixes only); Rollout from 8 to ship. Marked at ship: Rollout.'
  );
});

test('a tick the answer named always has its name, on a line below where another is in its way', () => {
  const names = (el: Element) => all(el, '.timeline-axis span');
  const tops = (el: Element) => names(el).map((name) => Number(name.style.getPropertyValue('--top')));
  const ticks = Array.from({ length: 12 }, (_, i) => [i, 'Checkpoint ' + i] as const);
  const el = mount({ label: 'a', min: 0, max: 11, spans: [['b', 0, 11, 'ink']], ticks });
  expect(names(el).some((name) => name.hasAttribute('data-off'))).toBe(false);
  expect(new Set(tops(el)).size).toBeGreaterThan(1);
  // The names of one line are clear of each other.
  const boxes = names(el).map((name, i) => {
    const wide = Number(name.style.getPropertyValue('--w'));
    const left = Math.max(0, Math.min(320 - wide, (i / 11) * 320 - wide / 2));
    return { top: tops(el)[i], left, right: left + wide };
  });
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.top !== b.top || a.right <= b.left || b.right <= a.left).toBe(true)));
  // The axis is as tall as its lines, and the line of a tick goes down to its name.
  expect(Number(one(el, '.timeline-axis').style.getPropertyValue('--tall'))).toBe(Math.max(...tops(el)) + 18);
  const lines = all(el, '.timeline-grid span');
  expect(lines).toHaveLength(12);
  expect(lines.map((line) => Number(line.style.getPropertyValue('--drop')) > 0)).toEqual(tops(el).map((top) => top > 0));
  // Two at the very end of the axis both say their names.
  drawTimeline(el, { label: 'a', min: 0, max: 100, spans: [['b', 0, 100, 'ink']], ticks: [[0, 'Start'], [97, 'Doors close'], [100, 'Departure']] });
  expect(tops(el)).toEqual([0, 0, 18]);
  drawTimeline(el, { label: 'a', min: 0, max: 11, spans: [['b', 0, 11, 'ink']], ticks: [[0, 'a'], [5, 'b'], [11, 'c']] });
  expect(all(el, '.timeline-axis span').map((name) => name.hasAttribute('data-off'))).toEqual([false, false, false]);
});

test('round ticks the host chose are thinned out where they would cover each other', () => {
  const el = mount({ label: 'a', min: 0, max: 6e6, spans: [['b', 0, 6e6, 'ink']] });
  const off = all(el, '.timeline-axis span').map((name) => name.hasAttribute('data-off'));
  expect(off).toEqual([false, true, false, true, false, true, false]);
  expect(all(el, '.timeline-axis span').every((name) => name.style.getPropertyValue('--top') === '0')).toBe(true);
});

test('spans of one name that say more than there is room for say it in a key under the row', () => {
  const el = mount({
    label: 'Shift',
    min: 0,
    max: 100,
    spans: [
      ['Crew', 0, 20, 'info', 'Handover and briefing'],
      ['Crew', 20, 40, 'good', 'Inspection'],
      ['Crew', 40, 100, 'ink'],
      ['Office', 0, 100, 'muted', 'All day'],
    ],
  });
  const [crew, office] = all(el, '.timeline-key');
  expect(texts(crew, 'b')).toEqual(['0–20', '20–40']);
  expect(texts(crew, 'span > span')).toEqual(['Handover and briefing', 'Inspection']);
  expect(all(crew, 'i').map((swatch) => swatch.getAttribute('data-paint'))).toEqual(['info', 'good']);
  expect(all(office, '*')).toEqual([]);
  // It goes when there is nothing left to say in it.
  drawTimeline(el, { label: 'Shift', min: 0, max: 100, spans: [['Crew', 0, 100, 'info', 'On site']] });
  expect(all(el, '.timeline-key > *')).toEqual([]);
});

test('a name above its row has what is said about it beside it, or below where one line is too short', () => {
  const title = (detail: string) => {
    const el = mount({ label: 'a', min: 0, max: 10, spans: [['Preparation', 4.5, 5.5, 'signal', detail]] });
    const above = one(el, '.timeline-title');
    return [above.hasAttribute('data-off'), above.hasAttribute('data-stack'), Number(above.style.getPropertyValue('--w'))] as const;
  };
  expect(title('With all of the tools laid out')).toEqual([false, false, expect.any(Number)]);
  expect(title('With all of the tools laid out and every one of them counted')).toEqual([false, true, 320]);
});

test('what the mark is at wraps, and is never cut', () => {
  const rule = /\.timeline-here \{[^}]*\}/.exec(timelineStyles)?.[0] ?? '';
  expect(rule).toContain('overflow-wrap: anywhere');
  expect(rule).not.toMatch(/ellipsis|nowrap|overflow: hidden/);
});

test('a clock has one notation: a tick named with a.m. or p.m. is written as the rest are', () => {
  const day: TimelineItem = { label: 'Shop', format: 'clock', min: 480, max: 1290, spans: [['Open', 540, 1230, 'good']], mark: 1230 };
  const ticks = (...named: [number, string][]) => timelineTicks({ ...day, ticks: named }).map(([, ...said]) => said);
  expect(ticks([540, '9 am'], [720, '12:00 PM'], [1230, '8:30 p.m.'])).toEqual([['09:00'], ['12:00'], ['20:30']]);
  // A name in words has its time under it. One that is another time stays as it is.
  expect(ticks([540, 'Doors'], [1230, '9 p.m.'])).toEqual([['Doors', '09:00'], ['9 p.m.']]);
  const el = mount({ ...day, ticks: [[1230, 'Last orders']] });
  expect(texts(el, '.timeline-axis span')).toEqual(['Last orders20:30']);
  expect(texts(el, '.timeline-here > *')).toEqual(['20:30 · Last orders', 'Open']);
});

test('years are written as years', () => {
  const eras: TimelineItem = { label: 'Eras', min: 1961, max: 2011, spans: [['First', 1961, 1972, 'ink']], mark: 1969 };
  expect(timelineTicks(eras).map(([, text]) => text)).toEqual(['1970', '1980', '1990', '2000', '2010']);
  expect(describeTimeline(eras)).toBe('Eras: First from 1961 to 1972. Marked at 1969: First.');
  // The middle of a year is no whole number, and is one where the unit says years.
  const half: TimelineItem = { ...eras, unit: 'years', spans: [['First', 1961.5, 1972, 'ink']] };
  expect(describeTimeline(half)).toContain('First from 1961.5 to 1972');
  expect(describeTimeline(half)).toContain('Marked at 1969:');
  expect(describeTimeline({ ...half, unit: undefined })).toContain('First from 1,961.5 to 1,972');
  // Milliseconds of that size are numbers like any other.
  expect(describeTimeline({ ...eras, unit: 'ms' })).toContain('First from 1,961 to 1,972');
});

test('dates are said as dates, in full in the readout and short on the axis', () => {
  const lease: TimelineItem = {
    label: 'Lease',
    format: 'date',
    min: daysOf(2022, 5, 1),
    max: daysOf(2024, 4, 30),
    spans: [['Term', daysOf(2022, 5, 1), daysOf(2024, 4, 30), 'info'], ['Signed', daysOf(2022, 5, 1), daysOf(2022, 5, 1), 'ink']],
    ticks: [[daysOf(2024, 1, 31), 'Notice due']],
    mark: daysOf(2024, 1, 31),
  };
  expect(describeTimeline(lease)).toBe('Lease: Term from May 1, 2022 to Apr 30, 2024; Signed at May 1, 2022. Marked at Jan 31, 2024 · Notice due: Term.');
  const el = mount(lease);
  expect(texts(el, '.timeline-head > *')).toEqual(['Lease', '2022–2024']);
  expect(texts(el, '.timeline-axis span')).toEqual(['Notice dueJan 31, 2024']);
  expect(texts(el, '.timeline-here > *')).toEqual(['Jan 31, 2024 · Notice due', 'Term']);
  // The years stand above, so where there is one the axis leaves it out.
  const short = { ...lease, max: daysOf(2022, 5, 20), spans: [['Move', daysOf(2022, 5, 2), daysOf(2022, 5, 20), 'info']] as const, ticks: undefined, mark: undefined };
  drawTimeline(el, short);
  expect(texts(el, '.timeline-head > *')).toEqual(['Lease', '2022']);
  expect(texts(el, '.timeline-axis span')).toEqual(['May 1', 'May 8', 'May 15']);
  // A slider reads out the whole date.
  drawTimeline(el, { ...short, mark: daysOf(2022, 5, 9), scrub: true, step: 1 }, { onMark: vi.fn() });
  expect(one(el, 'input').getAttribute('aria-valuetext')).toBe('May 9, 2022, Move');
});

test('a clock writes minutes since midnight as a time of day, and says the day it runs into', () => {
  const night: TimelineItem = { label: 'Maintenance', unit: 'UTC', format: 'clock', min: 1320, max: 1530, spans: [['Upgrade', 1320, 1530, 'signal']], mark: 1450 };
  expect(timelineTicks(night).map(([, text]) => text)).toEqual(['22:00', '23:00', '00:00 +1', '01:00 +1']);
  expect(describeTimeline(night)).toBe('Maintenance (UTC): Upgrade from 22:00 to 01:30 +1. Marked at 00:10 +1 UTC: Upgrade.');
  const el = mount(night);
  expect(texts(el, '.timeline-head > *')).toEqual(['Maintenance', 'UTC']);
  expect(texts(el, '.timeline-here > *')).toEqual(['00:10 +1 UTC', 'Upgrade']);
  // A whole day, a few minutes, and the day before.
  expect(timelineTicks({ ...night, min: 0, max: 1440 }).map(([, text]) => text)).toEqual(['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '00:00 +1']);
  expect(timelineTicks({ ...night, min: 600, max: 625 }).map(([, text]) => text)).toEqual(['10:00', '10:05', '10:10', '10:15', '10:20', '10:25']);
  expect(timelineTicks({ ...night, min: -60, max: 60 }).map(([, text]) => text)).toEqual(['23:00 −1', '23:30 −1', '00:00', '00:30', '01:00']);
  expect(timelineTicks({ ...night, min: 0, max: 10080 }).map(([, text]) => text)).toEqual(['00:00', '00:00 +2', '00:00 +4', '00:00 +6']);
});

test('a duration writes time that has passed, in the unit of the axis', () => {
  const approach: TimelineItem = {
    label: 'Approach',
    unit: 's',
    format: 'duration',
    min: 0,
    max: 420,
    spans: [['Turn', 95, 215, 'signal'], ['Fix', 300, 300, 'bad']],
    mark: 240,
  };
  expect(timelineTicks(approach).map(([, text]) => text)).toEqual(['0:00', '2:00', '4:00', '6:00']);
  // The axis says how it is written, so the readout needs no unit.
  expect(describeTimeline(approach)).toBe('Approach (min:s): Turn from 1:35 to 3:35; Fix at 5:00. Marked at 4:00.');
  expect(texts(mount(approach), '.timeline-head > *')).toEqual(['Approach', 'min:s']);
  expect(describeTimeline({ ...approach, max: 4000, spans: [['Long', 0, 3725, 'ink']], mark: undefined })).toBe('Approach (min:s): Long from 0:00 to 1:02:05.');
  // Minutes and hours: 1:30 is an hour and a half.
  expect(describeTimeline({ ...approach, unit: 'min', spans: [['Cruise', 20, 90.5, 'ink']], mark: undefined })).toBe('Approach (h:min): Cruise from 0:20 to 1:30:30.');
  expect(describeTimeline({ ...approach, unit: 'h', max: 30, spans: [['Leg', 0.5, 26, 'ink']], mark: undefined })).toBe('Approach (h:min): Leg from 0:30 to 26:00.');
  expect(timelineTicks({ ...approach, unit: 'min', max: 240 }).map(([, text]) => text)).toEqual(['0:00', '1:00', '2:00', '3:00', '4:00']);
});

const sliding: TimelineItem = { ...plan, scrub: true, step: 0.5 };

test('a mark to move is a slider: a real range input that keys and assistive technology use', () => {
  const onMark = vi.fn();
  const el = mount(sliding, { onMark });
  const input = one<HTMLInputElement>(el, 'input.timeline-input');
  expect([input.type, input.min, input.max, input.step, input.value, input.disabled]).toEqual(['range', '0', '10', '0.5', '7', false]);
  expect(input.getAttribute('aria-label')).toBe('Release train');
  expect(input.getAttribute('aria-valuetext')).toBe('7 week, Stabilization');
  expect(all(el, 'input')).toHaveLength(1);
  expect(one(el, '.timeline-plot').hasAttribute('data-slide')).toBe(true);
  // The slider says where the mark is, so the line under the axis is not read as well.
  expect(one(el, '.timeline-here').getAttribute('aria-hidden')).toBe('true');
  // Arrow keys, Home and End are the input's own: it tells us where it went.
  input.value = '7.5';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(onMark).toHaveBeenLastCalledWith(7.5);
  input.value = '0';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(onMark).toHaveBeenLastCalledWith(0);
  expect(onMark).toHaveBeenCalledTimes(2);
  // Drawing never calls it.
  drawTimeline(el, { ...sliding, mark: 8 }, { onMark });
  expect(onMark).toHaveBeenCalledTimes(2);
  expect(one(el, 'input')).toBe(input);
  expect(input.value).toBe('8');
  expect(input.getAttribute('aria-valuetext')).toBe('8 week, Rollout');
  expect(one(el, '.timeline-rule').style.left).toBe('80%');
});

/** A pointer on the plot, whose rows are 200 wide from 100. */
function pointer(el: HTMLElement) {
  const plot = one(el, '.timeline-plot');
  let held = false;
  plot.setPointerCapture = () => void (held = true);
  plot.hasPointerCapture = () => held;
  one(el, '.timeline-list').getBoundingClientRect = () => ({ left: 100, width: 200 }) as DOMRect;
  return (type: string, clientX: number, more: object = {}) => {
    const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX }), { pointerId: 1, isPrimary: true, ...more });
    plot.dispatchEvent(event);
    return event;
  };
}

test('pressing and dragging on the plot moves the mark, a step at a time', () => {
  const onMark = vi.fn();
  const el = mount(sliding, { onMark });
  const send = pointer(el);
  // Moving over it without pressing does nothing.
  send('pointermove', 150);
  expect(onMark).not.toHaveBeenCalled();
  const down = send('pointerdown', 200);
  expect(onMark).toHaveBeenLastCalledWith(5);
  // The press selects no text, and keys go to the slider from then on.
  expect(down.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(one(el, 'input'));
  send('pointermove', 211);
  expect(onMark).toHaveBeenLastCalledWith(5.5);
  // The same step again is not sent again.
  send('pointermove', 213);
  expect(onMark).toHaveBeenCalledTimes(2);
  // Past the ends it stops at them.
  send('pointermove', 900);
  expect(onMark).toHaveBeenLastCalledWith(10);
  send('pointermove', -50);
  expect(onMark).toHaveBeenLastCalledWith(0);
  expect(onMark).toHaveBeenCalledTimes(4);
});

test('only the main button of the first pointer moves it', () => {
  const onMark = vi.fn();
  const el = mount(sliding, { onMark });
  const send = pointer(el);
  send('pointerdown', 200, { isPrimary: false });
  one(el, '.timeline-plot').dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: 200, button: 2 }), { pointerId: 1, isPrimary: true }));
  send('pointermove', 250);
  expect(onMark).not.toHaveBeenCalled();
});

test('a timeline that waits for an answer keeps its mark where it is', () => {
  const onMark = vi.fn();
  const el = mount(sliding, { onMark }, { disabled: true });
  const input = one<HTMLInputElement>(el, 'input');
  expect(input.disabled).toBe(true);
  expect(one(el, '.timeline-plot').hasAttribute('data-slide')).toBe(false);
  const send = pointer(el);
  send('pointerdown', 200);
  send('pointermove', 250);
  expect(onMark).not.toHaveBeenCalled();
  // It can be moved again once the answer is there, in the same slider.
  drawTimeline(el, sliding, { onMark });
  expect(one(el, 'input')).toBe(input);
  expect(input.disabled).toBe(false);
  pointer(el)('pointerdown', 300);
  expect(onMark).toHaveBeenLastCalledWith(10);
});

test('without someone to tell there is no slider, whatever the item says', () => {
  const el = mount(sliding);
  expect(all(el, 'input')).toEqual([]);
  expect(one(el, '.timeline-plot').hasAttribute('data-slide')).toBe(false);
  expect(one(el, '.timeline-here').hasAttribute('aria-hidden')).toBe(false);
  // Nor for a mark the answer did not let people move.
  drawTimeline(el, plan, { onMark: vi.fn() });
  expect(all(el, 'input')).toEqual([]);
  // A slider that is no longer wanted goes, and its presses with it.
  const onMark = vi.fn();
  drawTimeline(el, sliding, { onMark });
  expect(all(el, 'input')).toHaveLength(1);
  drawTimeline(el, plan, { onMark });
  expect(all(el, 'input')).toEqual([]);
  pointer(el)('pointerdown', 200);
  expect(onMark).not.toHaveBeenCalled();
  expect(one(el, '.timeline-here').hasAttribute('aria-hidden')).toBe(false);
});

test('a new frame moves what is there: no element is made again', () => {
  const onMark = vi.fn();
  const el = mount(sliding, { onMark });
  const parts = ['.timeline-head', '.timeline-plot', '.timeline-rows', '.timeline-rule', '.timeline-axis', '.timeline-here', 'input', '.timeline-said'];
  const kept = parts.map((selector) => one(el, selector));
  const rows = all(el, '.timeline-row');
  const bars = all(el, '.timeline-line > :first-child');
  const said = all(el, 'li');
  const ticks = all(el, '.timeline-axis span');
  one<HTMLInputElement>(el, 'input').focus();
  drawTimeline(
    el,
    {
      ...sliding,
      label: 'Release train, late',
      max: 12,
      spans: [
        ['Development', 0, 6, 'info'],
        ['Freeze', 6, 6, 'signal'],
        ['Stabilization', 6, 10, 'bad', 'Slipped'],
        ['Rollout', 10, 12, 'good'],
        ['Party', 12, 12, 'signal'],
      ],
      mark: 9,
    },
    { onMark }
  );
  expect(parts.map((selector) => one(el, selector))).toEqual(kept);
  // One row more. Those that were there are the ones they were, with new places.
  expect(all(el, '.timeline-row').slice(0, 4)).toEqual(rows);
  expect(all(el, '.timeline-row')).toHaveLength(5);
  expect(all(el, '.timeline-line > :first-child').slice(0, 4)).toEqual(bars);
  expect(bars.map((bar) => [bar.style.marginLeft, bar.style.width])).toEqual([
    ['0%', '50%'],
    ['calc(50% - 5.5px)', ''],
    ['50%', expect.stringMatching(/^33\.3333\d*%$/)],
    [expect.stringMatching(/^83\.3333\d*%$/), expect.stringMatching(/^16\.666\d*%$/)],
  ]);
  expect(bars[2].getAttribute('data-paint')).toBe('bad');
  expect(all(el, 'li').slice(0, 4)).toEqual(said);
  expect(all(el, '.timeline-axis span').slice(0, 6)).toEqual(ticks);
  expect(texts(el, '.timeline-head > *')).toEqual(['Release train, late', 'week']);
  expect(one(el, '.timeline-rule').style.left).toBe('75%');
  // The slider someone is using stays the one they are in.
  expect(document.activeElement).toBe(kept[6]);
  // Fewer rows, and a span that becomes a moment in the same element.
  drawTimeline(el, { ...sliding, spans: [['Development', 3, 3, 'info']] }, { onMark });
  expect(all(el, '.timeline-row')).toEqual([rows[0]]);
  expect(one(el, '.timeline-line > :first-child')).toBe(bars[0]);
  expect(bars[0].className).toBe('timeline-point');
});

test('text from an answer is only ever text', () => {
  const sly = '<img src=x onerror=alert(1)>';
  const el = mount({ label: sly, unit: sly, min: 0, max: 10, spans: [[sly, 1, 2, 'ink', sly]], ticks: [[1, sly]], mark: 1 });
  expect(all(el, 'img')).toEqual([]);
  expect(one(el, '.timeline-name b').textContent).toBe(sly);
  expect(one(el, 'li').textContent).toContain(sly);
});

test('its styles keep to the view, the theme and what a person asked of the page', () => {
  // Every rule is inside the view, so no page is styled by it.
  for (const rule of timelineStyles.split('}\n')) {
    const selector = rule.replace(/\/\*[^]*?\*\//g, '').split('{')[0].trim();
    if (selector && !selector.startsWith('@')) expect(selector).toContain('.tp-answer-ui-view .timeline');
  }
  // The four colors with a meaning come from the theme, each with a color for a page that has none yet.
  for (const name of ['good', 'warn', 'bad', 'info']) expect(timelineStyles).toMatch(new RegExp(`var\\(--tp-answer-ui-${name}-used, #[0-9a-f]{6}\\)`));
  expect(timelineStyles).toContain('@media (forced-colors: active)');
  // Nothing moves for someone who asked for that.
  const still = timelineStyles.split('@media (prefers-reduced-motion: no-preference)')[0];
  expect(still).not.toMatch(/transition|animation/);
  expect(timelineStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  // A row is tall enough to touch.
  expect(timelineStyles).toContain('min-height: 28px');
  expect(timelineStyles).not.toMatch(/url\(|@import|expression\(/);
});

const forecast: TimelineItem = {
  label: 'Forecast',
  unit: 'min after 251800Z',
  min: 0,
  max: 360,
  spans: [['BKN040', 0, 180, 'good'], ['ETA window', 145, 265, 'signal']],
  ticks: [[0, '1800Z'], [180, '2100Z'], [360, '0000Z']],
};
const captioned = (p: TimelineItem) => {
  const unit = one(mount(p, { onMark: () => undefined }), '.timeline-unit');
  return [unit.textContent, !unit.hasAttribute('data-off')];
};
test('a unit that no number of the drawing is in stays out of sight', () => {
  // The words give places without a name as numbers, so there it is.
  expect(captioned(forecast)).toEqual(['min after 251800Z', false]);
  expect(answerUiStyles).toMatch(/\.timeline-unit\[data-off\] \{\s+position: absolute; width: 1px; height: 1px;/);
  expect(describeTimeline(forecast)).toBe('Forecast (min after 251800Z): BKN040 from 1800Z to 2100Z; ETA window from 145 to 265.');
  expect(captioned({ ...forecast, mark: 180 })[1]).toBe(false);
  expect(captioned({ ...forecast, format: 'duration', unit: 'min' })).toEqual(['h:min', false]);
});
test('the unit is in sight where the drawing has numbers in it', () => {
  // The line under the mark, now or as the reader moves it.
  expect(captioned({ ...forecast, mark: 200 })[1]).toBe(true);
  expect(captioned({ ...forecast, mark: 180, scrub: true, step: 1 })[1]).toBe(true);
  // A tick without a name, one named by its number, and round ones of the host.
  expect(captioned({ ...forecast, ticks: [[0, '1800Z'], [180]] })[1]).toBe(true);
  expect(captioned({ ...forecast, ticks: [[0, '0'], [180, '180']] })[1]).toBe(true);
  expect(captioned({ ...forecast, ticks: undefined })[1]).toBe(true);
  // The key of spans that share a row.
  const long = 'A detail far too long for its span';
  expect(captioned({ ...forecast, spans: [['Leg', 10, 20, 'ink', long], ['Leg', 20, 30, 'ink', long]] })[1]).toBe(true);
  // A zone, and how a clock or a duration writes the numbers that are there.
  expect(captioned({ ...forecast, unit: 'EDT', ticks: [[0, '18:00'], [180, '21:00']] })[1]).toBe(true);
  for (const unit of ['ET', 'min UTC', 'local time', 'minutes, Pacific time', 'Z'])
    expect(captioned({ ...forecast, unit, ticks: [[0, '18:00'], [180, '21:00']] })[1], unit).toBe(true);
  // These count from a time and name no zone of the ticks.
  for (const unit of ['min after 1800 UTC', 'elapsed time', 'ft'])
    expect(captioned({ ...forecast, unit, ticks: [[0, '18:00'], [180, '21:00']] })[1], unit).toBe(false);
  expect(captioned({ ...forecast, unit: 'UTC', format: 'clock' })[1]).toBe(true);
  expect(captioned({ ...forecast, unit: 'min', format: 'duration', ticks: [[0, 'Takeoff'], [180, 'Landing']] })[1]).toBe(true);
});
test('a mark in money has the sign before the number', () => {
  const spend: TimelineItem = { label: 'Spend', unit: '$', min: 0, max: 5000, spans: [['Free tier', 0, 1000, 'good']], mark: 1200.5 };
  expect(one(mount(spend), '.timeline-here b').textContent).toBe('$1,201');
  expect(describeTimeline(spend)).toContain('Marked at $1,201.');
  // The reader set this one.
  expect(describeTimeline({ ...spend, scrub: true, step: 0.5 })).toContain('Marked at $1,200.50.');
});
