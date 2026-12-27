// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { describeMap, drawMap, type MapAct, type MapItem } from './map';

function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing value');
  return value;
}
function fire(el: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, init);
  el.dispatchEvent(event);
  return event;
}
const pointer = { pointerId: 7, isPrimary: true, button: 0 };
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function draw(p: MapItem, act?: MapAct, options?: { disabled?: boolean }, tag = 'figure') {
  const el = document.body.appendChild(document.createElement(tag));
  drawMap(el, p, act, options);
  return {
    el,
    q: <E extends Element = Element>(selector: string) => must(el.querySelector<E>(selector)),
    all: (selector: string) => Array.from(el.querySelectorAll(selector)),
    again: (next: MapItem, act?: MapAct, options?: { disabled?: boolean }) => drawMap(el, next, act, options),
  };
}
/** Where a sign is in the picture, in pixels, and how far it is turned. */
function at(sign: Element) {
  const [, x, y, turn] = must(/translate\(([-\d.]+)px, ([-\d.]+)px\) rotate\(([-\d.]+)deg\)/.exec((sign as SVGElement).style.transform));
  return { x: Number(x), y: Number(y), turn: Number(turn) };
}
const words = (el: Element, selector = '.map-names text') =>
  Array.from(el.querySelectorAll(selector))
    .filter((text) => text.getAttribute('display') !== 'none')
    .map((text) => text.textContent);

const hold: MapItem = {
  label: 'Holding at ABC',
  unit: 'NM',
  places: [['ABC', 0, 0, 'vor'], ['You', -7.5, -2.7, 'aircraft', 70]],
  tracks: [
    ['Inbound 090', [[-4, 0], [0, 0]], 'solid'],
    ['Entry', [[-7.5, -2.7], [0, 0], [1, 1, 90], [3, 1]], 'dash', 'info'],
  ],
  rings: [[0, 0, 5, '5 NM']],
  arcs: [[0, 0, 12, 180, 270, '12 DME arc']],
  rays: [[0, 0, 183, 14, 'R-183 lead', 'muted']],
  sectors: [[0, 0, 4, 200, 270, 'Teardrop', 'info']],
  runways: [[0, 0, 270, 0.9, '27']],
  wind: [310, 15, 'kt'],
};
const live: MapItem = {
  label: 'Where are you?',
  unit: 'NM',
  span: 40,
  places: [['ABC', 0, 0, 'vor'], ['You', 3, 4, 'aircraft', 90]],
  move: 1,
  step: 1,
};

describe('what is drawn', () => {
  test('a figure gets its caption, the picture, a key and the same in words', () => {
    const { el, q, all } = draw(hold);
    expect(el.classList.contains('map')).toBe(true);
    expect(Array.from(el.children).map((child) => child.tagName.toLowerCase() + '.' + child.className)).toEqual([
      'figcaption.map-title',
      'div.map-pic',
      'div.map-key',
      'p.map-said',
    ]);
    expect(q('.map-title').textContent).toBe('Holding at ABC');
    expect(el.hasAttribute('role')).toBe(false);
    // The picture is for the eye, and the words under it are for everyone.
    expect(q('svg > g').getAttribute('aria-hidden')).toBe('true');
    expect(q('.map-said').textContent).toBe(describeMap(hold));
    expect(q('.map-pic').getAttribute('dir')).toBe('ltr');
    expect(all('.map-places > g').map((sign) => sign.getAttribute('data-kind'))).toEqual(['vor', 'aircraft']);
    expect(all('.map-tracks > g').map((track) => [track.getAttribute('data-style'), track.getAttribute('data-paint')])).toEqual([
      ['solid', null],
      ['dash', 'info'],
    ]);
    expect(all('.map-tracks .map-head')).toHaveLength(2);
    expect(all('.map-rings circle')).toHaveLength(1);
    expect(all('.map-arcs path')).toHaveLength(1);
    expect(all('.map-rays line').map((ray) => ray.getAttribute('data-paint'))).toEqual(['muted']);
    expect(all('.map-sectors path').map((wedge) => wedge.getAttribute('data-paint'))).toEqual(['info']);
    expect(all('.map-runways > g')).toHaveLength(1);
    expect(q<HTMLElement>('.map-key').hidden).toBe(true);
  });

  test('a div gets a role and a name instead of a caption', () => {
    const { el, q, again } = draw(hold, undefined, undefined, 'div');
    expect(q('.map-title').tagName).toBe('DIV');
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Holding at ABC');
    again({ ...hold, label: 'Another' });
    expect(el.getAttribute('aria-label')).toBe('Another');
  });

  test('it is to scale, with north up and east to the right', () => {
    const { q, all } = draw(hold);
    const [abc, you] = all('.map-places > g').map(at);
    const scale = Number(q('.map-rings circle').getAttribute('r')) / 5;
    expect(scale).toBeGreaterThan(5);
    // West of ABC is to its left, and south of it is below.
    expect(abc.x - you.x).toBeCloseTo(7.5 * scale, 1);
    expect(you.y - abc.y).toBeCloseTo(2.7 * scale, 1);
    // The same number of pixels is a mile both ways.
    expect(Number(q('.map-rings circle').getAttribute('cx'))).toBeCloseTo(abc.x, 1);
    expect(Number(q('.map-rings circle').getAttribute('cy'))).toBeCloseTo(abc.y, 1);
    const ray = q('.map-rays line');
    const long = Math.hypot(
      Number(ray.getAttribute('x2')) - Number(ray.getAttribute('x1')),
      Number(ray.getAttribute('y2')) - Number(ray.getAttribute('y1'))
    );
    expect(long).toBeCloseTo(14 * scale, 0);
    // Bearing 183 points down the page, a little to the left.
    expect(Number(ray.getAttribute('y2'))).toBeGreaterThan(Number(ray.getAttribute('y1')));
    expect(Number(ray.getAttribute('x2'))).toBeLessThan(Number(ray.getAttribute('x1')));
    // An aircraft points where it is heading, and nothing else is turned.
    expect([abc.turn, you.turn]).toEqual([0, 70]);
    // The scale under the picture is a round length in the unit of the map.
    const [bar] = words(q('.map-scale'), 'text');
    expect(bar).toMatch(/^(1|2|5)0* NM$/);
    const rule = must(/H([\d.]+)V/.exec(q('.map-scale path').getAttribute('d') ?? ''));
    expect(Number(rule[1]) - 1).toBeCloseTo(parseFloat(bar ?? '') * scale, 1);
  });

  test('everything has its name in the picture, and a runway its two numbers', () => {
    const { el, q } = draw(hold);
    expect(words(el).sort()).toEqual(
      ['09', '12 DME arc', '27', '5 NM', 'ABC', 'Entry', 'Inbound 090', 'R-183 lead', 'Teardrop', 'You'].sort()
    );
    expect(q('.map-north text').textContent).toBe('N');
    expect(q('.map-wind text').textContent).toBe('Wind 310° at 15 kt');
    // The arrow of the wind points where it blows to.
    expect(q('.map-wind path').getAttribute('transform')).toMatch(/rotate\(490\)$/);
    // The numbers of a runway are where one lands that way: 27 at the east end.
    const number = (text: string) => must(Array.from(el.querySelectorAll('.map-number')).find((el) => el.textContent === text));
    expect(Number(number('27').getAttribute('x'))).toBeGreaterThan(Number(number('09').getAttribute('x')));
  });

  test('names and labels are text, whatever is in them', () => {
    const markup = '<img src=x onerror=alert(1)>';
    const { el, q } = draw({
      label: '<b>Bold</b>',
      unit: '<i>',
      places: [[markup, 0, 0, 'fix'], ['A&B', 5, 5, 'airport']],
      tracks: [['<script>alert(1)</script>', [[0, 0], [5, 5]], 'solid']],
      wind: [10, 5, '"><svg>'],
    });
    expect(el.querySelector('img, b, i, script, svg svg svg')).toBeNull();
    expect(q('.map-title').textContent).toBe('<b>Bold</b>');
    expect(words(el)).toContain(markup);
    expect(words(el)).toContain('<script>alert(1)</script>');
    expect(q('.map-wind text').textContent).toBe('Wind 010° at 5 "><svg>');
    expect(q('.map-said').textContent).toContain(markup);
    // Nothing of the item is in an attribute but numbers and the names of kinds, styles and paints.
    for (const node of [el, ...Array.from(el.querySelectorAll('*'))])
      for (const { name, value } of Array.from(node.attributes))
        if (name !== 'aria-label') expect(value, name).not.toMatch(/[<>&]|alert|onerror/);
  });

  test('a runway of no known length is the sign of an airport with its runway across it', () => {
    const { el, q, all, again } = draw({ label: 'One place', places: [['KXYZ', 0, 0, 'airport']], runways: [[0, 0, 130, 0, '13']] });
    expect(q('.map-disc').getAttribute('d')).not.toBe('');
    // The runway is the sign of its airport.
    expect(all('.map-places > g').map((sign) => sign.getAttribute('display'))).toEqual(['none']);
    expect(words(el).sort()).toEqual(['13', '31', 'KXYZ']);
    expect(q('.map-scale text').textContent).toMatch(/^\d+$/);
    expect(q('.map-wind').getAttribute('display')).toBe('none');
    again({ label: 'One place', unit: 'NM', places: [['KXYZ', 0, 0, 'airport']], runways: [[0, 0, 130, 1, '13L']], wind: [0, 0, 'kt'] });
    expect(q('.map-disc').getAttribute('d')).toBe('');
    expect(words(el).sort()).toEqual(['13L', '31R', 'KXYZ']);
    expect(q('.map-wind').hasAttribute('display')).toBe(false);
    expect(q('.map-wind text').textContent).toBe('Wind calm');
    expect(q('.map-wind path').getAttribute('display')).toBe('none');
  });

  test('a turn in a track is an arc of the circle its ends and its angle say', () => {
    const { q } = draw({ label: 'Turn', tracks: [['', [[0, 0], [0, 2], [1, 3, 90], [3, 3]], 'ghost', 'bad']] });
    const d = q('.map-track').getAttribute('d') ?? '';
    const arc = must(/A([\d.]+) ([\d.]+) 0 0 1 /.exec(d));
    const [, x1, y1, x2, y2] = must(/^M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)A/.exec(d)).map(Number);
    // The radius is half the leg before it, which is two long.
    expect(Number(arc[1])).toBeCloseTo(Math.hypot(x2 - x1, y2 - y1) / 2, 1);
    expect(arc[2]).toBe(arc[1]);
    // A left turn goes round the other way.
    const left = draw({ label: 'Turn', tracks: [['', [[0, 0], [0, 2], [-1, 3, -90], [-3, 3]], 'solid']] });
    expect(left.q('.map-track').getAttribute('d')).toMatch(/A[\d.]+ [\d.]+ 0 0 0 /);
    expect(q('.map-tracks > g').getAttribute('data-style')).toBe('ghost');
    expect(q('.map-tracks > g').getAttribute('data-paint')).toBe('bad');
  });

  test('what finds no room in the picture has a number there and its words in a key', () => {
    const long = 'A very long name of a place that no picture has room for at all';
    const { el, q, all, again } = draw({
      label: 'Crowded',
      places: [[long.slice(0, 60), 0, 0, 'fix'], ['B', 5, 5, 'airport']],
      tracks: [['T'.repeat(80), [[0, 0], [5, 5]], 'dash', 'warn']],
    });
    const key = q<HTMLElement>('.map-key');
    expect(key.hidden).toBe(false);
    expect(all('.map-key > span').map((entry) => [entry.getAttribute('data-look'), entry.getAttribute('data-paint'), entry.textContent])).toEqual([
      ['place', null, '1' + long.slice(0, 60)],
      ['dash', 'warn', 'T'.repeat(80)],
    ]);
    expect(words(el).sort()).toEqual(['1', 'B']);
    again({ label: 'Crowded', places: [['A', 0, 0, 'fix'], ['B', 5, 5, 'airport']] });
    expect(key.hidden).toBe(true);
    expect(all('.map-key > span')).toHaveLength(0);
    expect(words(el).sort()).toEqual(['A', 'B']);
  });

  test('sixteen places at 320 px all have their name or their number', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
    const places = Array.from({ length: 16 }, (_, i): [string, number, number, 'airport'] => {
      const bearing = ((i * 137) % 360) * (Math.PI / 180);
      const range = 2 + ((i * 7) % 9);
      return ['K' + String(100 + i), range * Math.sin(bearing), range * Math.cos(bearing), 'airport'];
    });
    const { el, all } = draw({ label: 'Airports', unit: 'NM', places });
    const shown = words(el);
    const keyed = all('.map-key > span');
    expect(shown.filter((text) => /^K\d+$/.test(text ?? ''))).toHaveLength(16 - keyed.length);
    expect(shown.filter((text) => /^\d+$/.test(text ?? ''))).toHaveLength(keyed.length);
    // No name is on another, and none leaves the picture.
    const boxes = all('.map-names text')
      .filter((text) => text.getAttribute('display') !== 'none')
      .map((text) => ({ x: Number(text.getAttribute('x')), y: Number(text.getAttribute('y')), w: (text.textContent ?? '').length * 3.45 }));
    const [, , width, height] = must(el.querySelector('.map-field')?.getAttribute('viewBox')).split(' ').map(Number);
    expect(width).toBe(320);
    boxes.forEach((a, i) => {
      expect(a.x - a.w).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(width);
      expect(a.y).toBeGreaterThan(0);
      expect(a.y).toBeLessThan(height);
      for (const b of boxes.slice(i + 1)) expect(Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < 14, `${i}`).toBe(false);
    });
  });
});

/** The words in the picture with half their size, as a page that lays nothing out measures them. */
const wordBoxes = (el: Element) =>
  Array.from(el.querySelectorAll('.map-names text'))
    .filter((text) => text.getAttribute('display') !== 'none')
    .map((text) => ({
      text: text.textContent ?? '',
      x: Number(text.getAttribute('x')),
      y: Number(text.getAttribute('y')) - 4,
      w: ((text.textContent ?? '').length * (text.getAttribute('class') === 'map-name' ? 6.9 : 6)) / 2,
      h: 7,
    }));

describe('words that are apart from their thing', () => {
  const crowd: MapItem = {
    label: 'Crowd',
    places: [['Alpha field', 0, 0, 'airport'], ['Bravo field', 0.6, 0, 'airport'], ['Charlie field', 0, -0.6, 'airport'], ['Delta field', -0.6, 0, 'airport'], ['Echo field', 0, 0.6, 'airport'], ['Far', 6, 6, 'vor']],
  };
  /** As a glide with a wind: a small ring inside a larger one, both downwind of the aircraft. */
  const glide: MapItem = {
    label: 'Glide',
    span: 20,
    center: [0, 0],
    places: [['Engine quits', 0, 0, 'aircraft', 0]],
    rings: [[0.95, 0, 2.25, 'Reach', 'signal'], [0.32, 0, 0.75, '1,000 ft to spare', 'good']],
  };
  const nested: MapItem = {
    label: 'Rings',
    span: 20,
    center: [0, 0],
    places: [['Field', 0, 0, 'airport']],
    rings: [[0, 0, 2, 'Two miles out'], [0, 0, 4, 'Four miles out', 'signal'], [0, 0, 3, 'Three miles out', 'good']],
  };

  test('the line of a name ends at that name', () => {
    for (const p of [crowd, glide, nested]) {
      const { el, all } = draw(p);
      const boxes = wordBoxes(el);
      const lines = all('.map-leaders line');
      expect(lines.length, p.label).toBeGreaterThan(0);
      for (const line of lines) {
        const [x, y] = ['x2', 'y2'].map((name) => Number(line.getAttribute(name)));
        const far = boxes.map((box) => Math.hypot(Math.max(0, Math.abs(x - box.x) - box.w), Math.max(0, Math.abs(y - box.y) - box.h)));
        expect(Math.min(...far), p.label).toBeLessThan(5);
      }
    }
  });

  test('the name of a ring lies across no ring where there is room, and its line has its color', () => {
    for (const p of [glide, nested]) {
      const { el, all, q } = draw(p);
      expect(q<HTMLElement>('.map-key').hidden).toBe(true);
      const circles = all('.map-rings circle').map((ring) => ['cx', 'cy', 'r'].map((name) => Number(ring.getAttribute(name))));
      for (const { text, x, y, w, h } of wordBoxes(el).filter(({ text }) => p.rings?.some((ring) => ring[3] === text)))
        for (const [cx, cy, r] of circles) {
          const near = Math.hypot(Math.max(0, Math.abs(x - cx) - w), Math.max(0, Math.abs(y - cy) - h));
          const far = Math.hypot(Math.abs(x - cx) + w, Math.abs(y - cy) + h);
          expect(near < r - 1 && far > r + 1, text).toBe(false);
        }
      expect(all('.map-leaders line').map((line) => line.getAttribute('data-paint'))).toContain('good');
    }
    // One ring, or two with room between them, need no line.
    expect(draw({ label: 'Range', rings: [[0, 0, 5, '5 NM'], [0, 0, 10, '10 NM']] }).all('.map-leaders line')).toHaveLength(0);
  });
});

describe('from frame to frame', () => {
  test('the elements stay the ones they are, and move to where the answer says', () => {
    const { el, q, all, again } = draw(hold);
    const kept = [q('svg'), q('.map-title'), q('.map-said'), q('.map-mover'), ...all('.map-places > g'), ...all('.map-tracks > g'), ...all('.map-rings circle'), ...all('.map-names text')];
    const before = all('.map-places > g').map(at);
    again({
      ...hold,
      label: 'Holding at ABC, later',
      places: [['ABC', 0, 0, 'vor'], ['You', -3, -1, 'aircraft', 250]],
      rings: [[0, 0, 6, '6 NM']],
      wind: [240, 18, 'kt'],
    });
    const now = [q('svg'), q('.map-title'), q('.map-said'), q('.map-mover'), ...all('.map-places > g'), ...all('.map-tracks > g'), ...all('.map-rings circle'), ...all('.map-names text')];
    expect(now).toHaveLength(kept.length);
    now.forEach((node, i) => expect(node).toBe(kept[i]));
    expect(el.children).toHaveLength(4);
    expect(q('.map-title').textContent).toBe('Holding at ABC, later');
    const after = all('.map-places > g').map(at);
    expect(after[1].x).toBeGreaterThan(before[1].x);
    // Half a turn is as short either way.
    expect(((after[1].turn % 360) + 360) % 360).toBe(250);
    expect(words(el)).toContain('6 NM');
    expect(words(el)).not.toContain('5 NM');
    expect(q('.map-wind text').textContent).toBe('Wind 240° at 18 kt');
    expect(q('.map-said').textContent).toContain('Wind from 240° at 18 kt.');
  });

  test('an aircraft turns the short way to its next heading', () => {
    const fly = (heading: number): MapItem => ({ label: 'Turning', places: [['You', 0, 0, 'aircraft', heading]] });
    const { q, again } = draw(fly(350));
    const sign = q('.map-places > g');
    expect(at(sign).turn).toBe(350);
    again(fly(10));
    expect(at(sign).turn).toBe(370);
    again(fly(300));
    expect(at(sign).turn).toBe(300);
    again(fly(120));
    expect([120, 480]).toContain(at(sign).turn);
  });

  test('things come and go, and what stays is what it was', () => {
    const { el, q, all, again } = draw(hold);
    const first = q('.map-places > g');
    const track = q('.map-tracks > g');
    again({ label: 'Less', places: [['ABC', 0, 0, 'vor']], tracks: [['Only', [[0, 0], [3, 3]], 'ghost']] });
    expect(all('.map-places > g')).toEqual([first]);
    expect(all('.map-tracks > g')).toEqual([track]);
    expect(track.getAttribute('data-style')).toBe('ghost');
    expect(track.hasAttribute('data-paint')).toBe(false);
    for (const gone of ['.map-rings circle', '.map-arcs path', '.map-rays line', '.map-sectors path', '.map-runways > g'])
      expect(all(gone)).toHaveLength(0);
    expect(q('.map-wind').getAttribute('display')).toBe('none');
    expect(words(el).sort()).toEqual(['ABC', 'Only']);
    again(hold);
    expect(all('.map-places > g')[0]).toBe(first);
    expect(all('.map-places > g')).toHaveLength(2);
    expect(q('.map-said').textContent).toBe(describeMap(hold));
    // Something else altogether, in the same element.
    again({ label: 'A ring', rings: [[100, 100, 5, '']] });
    expect(all('.map-places > g')).toHaveLength(0);
    expect(words(el)).toEqual([]);
    expect(q('.map-said').textContent).toBe('A ring. A map from above, north up. A ring of 5 around 141 from the center on the 045 bearing.');
  });

  test('an element that lost its picture gets it again', () => {
    const { el, q, again } = draw(hold);
    el.replaceChildren();
    again(hold);
    expect(q('svg')).toBeTruthy();
    expect(el.children).toHaveLength(4);
  });

  test.each<[string, MapItem]>([
    ['one place alone', { label: 'One', places: [['A', 0, 0, 'point']] }],
    ['one place far away', { label: 'One', places: [['A', 4e6, -4e6, 'tower']] }],
    ['places on each other', { label: 'Same', places: Array.from({ length: 16 }, (_, i): [string, number, number, 'fix'] => ['P' + i, 1, 1, 'fix']) }],
    ['a line due north', { label: 'North', tracks: [['', [[0, 0], [0, 5]], 'solid']] }],
    ['a line due east', { label: 'East', rays: [[0, 0, 90, 5, '090°']] }],
    ['a view of nothing that is drawn', { label: 'Away', span: 1, center: [500, 500], places: [['A', 0, 0, 'vor']], rings: [[0, 0, 3, 'x']], move: 0, step: 1 }],
    ['a tiny map', { label: 'Tiny', places: [['A', 0, 0, 'vor'], ['B', 1e-9, 1e-9, 'fix']] }],
    ['a huge map', { label: 'Huge', span: 4e6, rings: [[0, 0, 4e6, 'far']], arcs: [[0, 0, 3e6, 10, -300, '']] }],
    ['a full sector and an arc that runs back', { label: 'Round', sectors: [[0, 0, 5, 0, 360, 'All']], arcs: [[0, 0, 6, 10, -10, 'Back'], [0, 0, 7, 0, 360, 'Whole']] }],
    ['a turn of nearly a whole circle', { label: 'Round', tracks: [['Orbit', [[0, 0], [0.01, 0, 359], [5, 5]], 'dash']] }],
    ['a runway alone', { label: 'Strip', runways: [[0, 0, 0, 0, '36C']] }],
    ['a place to move at the center with a huge step', { label: 'Move', places: [['You', 0, 0, 'aircraft']], move: 0, step: 4e6 }],
    ['a place to move that is not there', { label: 'Move', places: [['You', 0, 0, 'aircraft']], move: 3, step: 1 }],
    ['a wind and a unit of many letters', { label: 'W'.repeat(120), unit: 'u'.repeat(16), rings: [[0, 0, 1, 'r'.repeat(80)]], wind: [359.9, 999, 'x'.repeat(12)] }],
  ])('it draws %s, and nothing in it is not a number', (_, p) => {
    for (const width of [0, 320, 440]) {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      const { el, again } = draw(hold);
      expect(() => again(p, { move: () => undefined })).not.toThrow();
      expect(el.outerHTML).not.toMatch(/NaN|Infinity|undefined/);
      expect(describeMap(p)).not.toMatch(/NaN|Infinity|undefined/);
      expect(() => drawMap(document.createElement('div'), p)).not.toThrow();
    }
  });
});

describe('an aircraft that a reader moves', () => {
  test('it is a slider both ways, with its place in words', () => {
    const { q, all } = draw(live, { move: () => undefined });
    const mover = q('.map-mover');
    expect(Object.fromEntries(Array.from(mover.attributes).filter(({ name }) => name !== 'class' && name !== 'style').map(({ name, value }) => [name, value]))).toEqual({
      tabindex: '0',
      'data-move': '',
      role: 'slider',
      'aria-roledescription': '2D slider',
      'aria-label': 'You, Where are you?',
      'aria-valuemin': '0',
      'aria-valuemax': '25',
      'aria-valuenow': '5',
      'aria-valuetext': '037° at 5 NM from ABC',
    });
    // It is drawn once: as what a hand takes, on top of everything.
    expect(all('.map-places > g').map((sign) => sign.getAttribute('display'))).toEqual([null, 'none']);
    expect(at(mover)).toEqual(at(all('.map-places > g')[1]));
    expect(q('svg').lastElementChild).toBe(mover);
    expect(mover.closest('[aria-hidden]')).toBeNull();
    expect(q('.map-said').textContent).toBe(
      'Where are you? A map from above, north up, distances in NM. ABC (VOR): at the center. You (aircraft): 5 NM from ABC on the 037 bearing, heading 090. You can be moved.'
    );
  });

  test('a map with nothing to move has no slider', () => {
    const { q } = draw(hold, { move: () => undefined });
    const mover = q('.map-mover');
    expect(mover.getAttribute('display')).toBe('none');
    for (const name of ['role', 'tabindex', 'data-move', 'aria-label', 'aria-valuenow']) expect(mover.hasAttribute(name)).toBe(false);
  });

  test.each([
    ['ArrowUp', false, 31, 6],
    ['ArrowRight', false, 45, 6],
    ['ArrowLeft', false, 27, 4],
    ['ArrowDown', false, 45, 4],
    ['ArrowLeft', true, 300, 8],
    ['PageDown', false, 153, 7],
    // It stays in the picture.
    ['PageUp', false, 16, 11],
  ])('%s (shift: %s) asks for bearing %d at range %d', (key, shiftKey, bearing, range) => {
    const onMove = vi.fn();
    const { q } = draw(live, { move: onMove });
    const event = fire(q('.map-mover'), 'keydown', { key, shiftKey });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(bearing, range);
    expect(event.defaultPrevented).toBe(true);
  });

  test('other keys are left alone', () => {
    const onMove = vi.fn();
    const { q } = draw(live, { move: onMove });
    for (const init of [{ key: 'a' }, { key: 'Tab' }, { key: 'ArrowUp', ctrlKey: true }, { key: 'ArrowUp', metaKey: true }, { key: 'ArrowUp', altKey: true }])
      expect(fire(q('.map-mover'), 'keydown', init).defaultPrevented).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  test('steps too small to change the bearing or the range add up', () => {
    const onMove = vi.fn();
    const far: MapItem = { ...live, places: [['ABC', 0, 0, 'vor'], ['You', 0, 10, 'aircraft']], step: 0.05 };
    const { q } = draw(far, { move: onMove });
    fire(q('.map-mover'), 'keydown', { key: 'ArrowRight' });
    expect(onMove).not.toHaveBeenCalled();
    fire(q('.map-mover'), 'keydown', { key: 'ArrowRight' });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(1, 10);
  });

  test('the keys go on from where the answer put it', () => {
    const onMove = vi.fn();
    const { q, again } = draw(live, { move: onMove });
    fire(q('.map-mover'), 'keydown', { key: 'ArrowUp' });
    again({ ...live, places: [['ABC', 0, 0, 'vor'], ['You', 3.09, 5.14, 'aircraft', 90]] }, { move: onMove });
    expect(q('.map-mover').getAttribute('aria-valuetext')).toBe('031° at 6 NM from ABC');
    fire(q('.map-mover'), 'keydown', { key: 'ArrowUp' });
    expect(onMove.mock.calls).toEqual([[31, 6], [27, 7]]);
  });

  test('a hand takes it and it follows, and the map holds still meanwhile', () => {
    const onMove = vi.fn();
    const { q, all, again } = draw(live, { move: onMove });
    const svg = q('svg');
    const mover = q('.map-mover');
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 360, height: 210 } as DOMRect);
    const abc = at(all('.map-places > g')[0]);
    expect(at(mover)).toMatchObject({ x: 193.5, y: 72 });
    // Not with another button, and not with a second finger.
    fire(mover, 'pointerdown', { ...pointer, button: 2, clientX: 195, clientY: 74 });
    fire(mover, 'pointerdown', { ...pointer, isPrimary: false, clientX: 195, clientY: 74 });
    expect(svg.hasAttribute('data-held')).toBe(false);
    const down = fire(mover, 'pointerdown', { ...pointer, clientX: 195, clientY: 74 });
    expect(down.defaultPrevented).toBe(true);
    expect(svg.hasAttribute('data-held')).toBe(true);
    expect(onMove).not.toHaveBeenCalled();
    // It keeps its distance from the pointer: 90 px to the right are ten miles east.
    fire(mover, 'pointermove', { ...pointer, clientX: 285, clientY: 74 });
    expect(onMove).toHaveBeenLastCalledWith(73, 14);
    fire(mover, 'pointermove', { ...pointer, clientX: 285.4, clientY: 74 });
    fire(mover, 'pointermove', { ...pointer, pointerId: 9, clientX: 20, clientY: 20 });
    expect(onMove).toHaveBeenCalledTimes(1);
    // The answer draws it there. The map does not shift under the hand.
    again({ ...live, places: [['ABC', 0, 0, 'vor'], ['You', 13.39, 4.09, 'aircraft', 90]] }, { move: onMove });
    expect(at(all('.map-places > g')[0])).toEqual(abc);
    expect(svg.hasAttribute('data-held')).toBe(true);
    // It does not leave the picture.
    fire(mover, 'pointermove', { ...pointer, clientX: 2000, clientY: 74 });
    expect(onMove).toHaveBeenLastCalledWith(79, 21);
    expect(onMove).toHaveBeenCalledTimes(2);
    fire(mover, 'pointerup', pointer);
    expect(svg.hasAttribute('data-held')).toBe(false);
    // Let go, the map fits what it holds again.
    expect(at(all('.map-places > g')[0]).x).toBeLessThan(abc.x);
    fire(mover, 'pointermove', { ...pointer, clientX: 100, clientY: 74 });
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  test('a finger on it does not scroll the page', () => {
    const { q, again } = draw(live, { move: () => undefined });
    expect(fire(q('.map-mover'), 'touchstart', { touches: [{}] }).defaultPrevented).toBe(true);
    expect(fire(q('.map-mover'), 'touchstart', { touches: [{}, {}] }).defaultPrevented).toBe(false);
    again(live, {}, { disabled: true });
    expect(fire(q('.map-mover'), 'touchstart', { touches: [{}] }).defaultPrevented).toBe(false);
  });

  test('disabled, it is seen and said, and not moved', () => {
    const onMove = vi.fn();
    const { q, again } = draw(live, { move: onMove }, { disabled: true });
    const mover = q('.map-mover');
    expect(mover.getAttribute('role')).toBe('slider');
    expect(mover.getAttribute('aria-disabled')).toBe('true');
    expect(mover.hasAttribute('tabindex')).toBe(false);
    expect(mover.hasAttribute('data-move')).toBe(false);
    expect(mover.hasAttribute('display')).toBe(false);
    expect(fire(mover, 'keydown', { key: 'ArrowUp' }).defaultPrevented).toBe(false);
    fire(mover, 'pointerdown', { ...pointer, clientX: 195, clientY: 74 });
    fire(mover, 'pointermove', { ...pointer, clientX: 285, clientY: 74 });
    expect(q('svg').hasAttribute('data-held')).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
    again(live, { move: onMove });
    expect(mover.getAttribute('tabindex')).toBe('0');
    expect(mover.hasAttribute('aria-disabled')).toBe(false);
    fire(mover, 'keydown', { key: 'ArrowUp' });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(31, 6);
    // The latest handler is the one that hears.
    const later = vi.fn();
    again(live, { move: later });
    fire(mover, 'keydown', { key: 'ArrowDown' });
    expect(later).toHaveBeenCalledExactlyOnceWith(45, 4);
    expect(onMove).toHaveBeenCalledTimes(1);
    // And with no handler nothing breaks.
    again(live);
    expect(() => fire(mover, 'keydown', { key: 'ArrowDown' })).not.toThrow();
  });
});

describe('the width of the column', () => {
  const wide = (width: number) => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);

  test.each([
    [320, 320],
    [440, 440],
    [600, 600],
    [200, 240],
    [0, 360],
  ])('at %d px the picture is %d wide, so its words keep their size', (width, drawn) => {
    wide(width);
    const { q } = draw(hold);
    const [, , w, h] = must(q('svg').getAttribute('viewBox')).split(' ').map(Number);
    expect(w).toBe(drawn);
    // Never taller than wide, and with room under it for the scale and the wind.
    const [, , , field] = must(q('.map-field').getAttribute('viewBox')).split(' ').map(Number);
    expect(field).toBeLessThanOrEqual(Math.min(drawn, 420));
    expect(field).toBeGreaterThanOrEqual(drawn / 2);
    expect([field + 30, field + 52]).toContain(h);
  });

  test('on a narrow page the wind is under the scale', () => {
    wide(240);
    const { q } = draw({ ...hold, wind: [310, 15, 'knots (gust)'] });
    const y = (selector: string) => Number(q(selector).getAttribute('y'));
    expect(y('.map-wind text')).toBe(y('.map-scale text') + 22);
    wide(600);
    const roomy = draw(hold);
    expect(roomy.q('.map-wind text').getAttribute('y')).toBe(roomy.q('.map-scale text').getAttribute('y'));
  });

  test('a wind with no direction has words and no arrow, and long words for one go on in a second line', () => {
    const { q, again } = draw({ ...hold, wind: undefined, windNote: 'Wind variable at 3 kt' });
    const shown = () => [q('.map-wind').getAttribute('display'), q('.map-wind path').getAttribute('display')];
    expect(shown()).toEqual([null, 'none']);
    expect(words(q('.map-wind'), 'text')).toEqual(['Wind variable at 3 kt', '']);
    // Its words are in place of those for the bearing and the speed, beside the arrow.
    wide(600);
    const windNote = 'Wind 240° at 15 kt, varying 210° to 270°';
    again({ ...hold, wind: [240, 15, 'kt'], windNote });
    expect(shown()).toEqual([null, null]);
    expect(words(q('.map-wind'), 'text')).toEqual([windNote, '']);
    const roomy = Number(must(q('svg').getAttribute('viewBox')).split(' ')[3]) - Number(q('.map-field').getAttribute('height'));
    wide(240);
    again({ ...hold, wind: [240, 15, 'kt'], windNote });
    expect(words(q('.map-wind'), 'text')).toEqual(['Wind 240° at 15 kt,', 'varying 210° to 270°']);
    const high = Number(must(q('svg').getAttribute('viewBox')).split(' ')[3]);
    expect(high - Number(q('.map-field').getAttribute('height'))).toBe(roomy + 38);
    for (const text of Array.from(q('.map-wind').querySelectorAll('text'))) expect(Number(text.getAttribute('y'))).toBeLessThan(high);
    again({ ...hold, wind: undefined });
    expect(shown()[0]).toBe('none');
  });

  test('it is drawn again when the column changes, in the same elements', () => {
    const watched: Element[] = [];
    let changed: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe(el: Element) {
          watched.push(el);
        }
      }
    );
    const width = wide(440);
    const { el, q, again } = draw(hold);
    const svg = q('svg');
    const box = () => Number(must(svg.getAttribute('viewBox')).split(' ')[2]);
    expect(watched).toEqual([q('.map-pic')]);
    expect(box()).toBe(440);
    width.mockReturnValue(320);
    changed();
    expect(q('svg')).toBe(svg);
    expect(box()).toBe(320);
    // Hidden or off the page it has no width: the picture stays as it was.
    width.mockReturnValue(0);
    changed();
    el.remove();
    changed();
    expect(box()).toBe(320);
    document.body.append(el);
    width.mockReturnValue(400);
    changed();
    expect(box()).toBe(400);
    // A frame of the answer takes the width there is as well.
    width.mockReturnValue(300);
    again(hold);
    expect(box()).toBe(300);
    expect(watched).toHaveLength(1);
  });
});

describe('the same in words', () => {
  test('every place, track, ring, arc, ray, sector, runway and the wind is said', () => {
    expect(describeMap(hold)).toBe(
      'Holding at ABC. A map from above, north up, distances in NM. ' +
        'ABC (VOR): at the center. ' +
        'You (aircraft): 7.97 NM from ABC on the 250 bearing, heading 070. ' +
        'Inbound 090: 4 NM from ABC on the 270 bearing, then ABC. ' +
        'Entry (dashed): You, then ABC, then a right turn of 90° to 1.41 NM from ABC on the 045 bearing, then 3.16 NM from ABC on the 072 bearing. ' +
        'A ring of 5 NM around ABC. ' +
        '12 DME arc: an arc of 12 NM around ABC from the 180 to the 270 bearing. ' +
        'R-183 lead: a line from ABC on the 183 bearing, 14 NM long. ' +
        'Teardrop: a sector around ABC from the 200 bearing clockwise to the 270 bearing, out to 4 NM. ' +
        'Runway 27/09 at ABC, heading 270, 0.9 NM long. ' +
        'Wind from 310° at 15 kt.'
    );
  });

  test('a racetrack is said as a hold is cleared: its fix, its inbound course, its turns and its legs', () => {
    const racetrack = (way: 1 | -1): MapItem => ({
      label: 'Hold',
      unit: 'NM',
      places: [['ABC', 0, 0, 'vor']],
      tracks: [
        ['Hold, 270 inbound', [[0, 0], [0, 2.5465 * way, 180 * way], [4, 2.5465 * way], [4, 0, 180 * way], [0, 0]], 'solid'],
        // A track that only turns round is no hold: it does not come back to where it began.
        ['', [[0, 0], [0, 2, 180], [4, 2], [4, 0, 180], [1, 0]], 'dash'],
      ],
    });
    expect(describeMap(racetrack(1))).toBe(
      'Hold. A map from above, north up, distances in NM. ' +
        'ABC (VOR): at the center. ' +
        'Hold, 270 inbound: a hold at ABC, inbound course 270, right turns, legs of 4 NM. ' +
        'Track (dashed): ABC, then a right turn of 180° to 2 NM from ABC on the 360 bearing, then 4.47 NM from ABC on the 063 bearing, then a right turn of 180° to 4 NM from ABC on the 090 bearing, then 1 NM from ABC on the 090 bearing.'
    );
    expect(describeMap(racetrack(-1))).toContain('Hold, 270 inbound: a hold at ABC, inbound course 270, left turns, legs of 4 NM.');
  });

  test('a wind that a bearing and a speed do not say in full is said in its own words', () => {
    expect(describeMap({ ...hold, wind: undefined, windNote: 'Wind variable at 3 kt' })).toMatch(/ long\. Wind variable at 3 kt\.$/);
    expect(describeMap({ ...hold, windNote: 'Wind 310° at 15, gusts 25 kt' })).toMatch(/ long\. Wind 310° at 15, gusts 25 kt\.$/);
  });

  test('with no place at the center, positions are from the center, and north is 360', () => {
    expect(
      describeMap({
        label: 'Is it far?',
        places: [['A', 0, 5, 'airport'], ['B', 1500, 0, 'tower']],
        tracks: [['', [[0, 5], [1500, 0]], 'ghost'], ['Back', [[0, 0], [-1, 1, -90]], 'solid']],
        rings: [[0, 0, 2, 'Close']],
        rays: [[0, 5, 0, 3, '360°']],
        runways: [[0, 0, 4, 0, '36'], [0, 5, 90, 0, '09L']],
        wind: [0, 0, 'kt'],
      })
    ).toBe(
      'Is it far? A map from above, north up. ' +
        'A (airport): 5 from the center on the 360 bearing. ' +
        'B (tower): 1,500 from the center on the 090 bearing. ' +
        'Track (faint): A, then B. ' +
        'Back: the center, then a left turn of 90° to 1.41 from the center on the 315 bearing. ' +
        'Close: a ring of 2 around the center. ' +
        'A line from A on the 360 bearing, 3 long. ' +
        'Runway 36/18 at the center, heading 004. ' +
        'Runway 09L/27R at A, heading 090. ' +
        'Wind calm.'
    );
  });

  test('a place that can be moved is no place to count from', () => {
    const p: MapItem = { label: 'Glide', unit: 'NM', places: [['You', 0, 0, 'aircraft', 320], ['KSBP', 3, -5.2, 'airport']], move: 0, step: 0.1 };
    expect(describeMap(p)).toBe(
      'Glide. A map from above, north up, distances in NM. You (aircraft): at the center, heading 320. KSBP (airport): 6 NM from the center on the 150 bearing. You can be moved.'
    );
    expect(describeMap({ ...p, move: undefined, step: undefined })).toContain('KSBP (airport): 6 NM from You on the 150 bearing.');
    const { q } = draw(p);
    expect(q('.map-mover').getAttribute('aria-valuetext')).toBe('at the center');
    expect(q('.map-mover').getAttribute('aria-valuenow')).toBe('0');
  });
});
