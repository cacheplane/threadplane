// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Frame, InputValue, ViewItem } from '../api';
import { cardStyles } from './card-styles';
import { viewChange } from './codes';
import { cssColor, linear, tones } from './color';
import { createAnswerUiView } from './dom';
import { newResults } from './results';
import { describeFrame } from './settings-report';
import { answerUiStyles } from './styles';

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
  };
}
function key(el: Element, name: string) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event;
}
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('a note', () => {
  const note = (over: Partial<ViewItem> = {}): ViewItem[] => [
    { tag: 'note', depth: 0, tone: 'warn', label: 'Gusts', text: 'Add <b>half</b> the gust factor.', ...over },
  ];
  test('is a note with the sign of its tone, its label and its words as text', () => {
    const { one, draw } = mount();
    draw(note());
    const el = one('[data-primitive="note"]');
    expect(el.getAttribute('role')).toBe('note');
    expect(el.getAttribute('data-paint')).toBe('warn');
    expect([...el.children].map((child) => child.tagName.toLowerCase())).toEqual(['svg', 'b', 'span']);
    expect(one('b').textContent).toBe('Gusts');
    expect(one('span').textContent).toBe('Add <b>half</b> the gust factor.');
    expect(el.querySelectorAll('b')).toHaveLength(1);
    // Nothing is announced when it arrives.
    expect(el.closest('[role=alert], [aria-live]')).toBeNull();
  });
  test('says its tone in a word where the role does not', () => {
    const { one, draw } = mount();
    const said = (tone: ViewItem['tone']) => {
      draw(note({ tone }));
      const sign = one<SVGElement>('svg');
      return [sign.getAttribute('role'), sign.getAttribute('aria-label'), sign.getAttribute('aria-hidden')];
    };
    expect(said('good')).toEqual(['img', 'Good', null]);
    expect(said('warn')).toEqual(['img', 'Warning', null]);
    expect(said('bad')).toEqual(['img', 'Problem', null]);
    expect(said('info')).toEqual([null, null, 'true']);
    // Each tone has an outline of its own.
    const paths = (['info', 'good', 'warn', 'bad'] as const).map((tone) => {
      draw(note({ tone }));
      return one('path').getAttribute('d');
    });
    expect(new Set(paths).size).toBe(4);
  });
  test('is the same element with other words, and has no place for a label it lacks', () => {
    const { one, draw } = mount();
    draw(note());
    const el = one('[data-primitive="note"]');
    draw(note({ label: undefined, tone: 'bad', text: 'Stop.' }));
    expect(one('[data-primitive="note"]')).toBe(el);
    expect(one('b').hidden).toBe(true);
    expect(el.textContent).toBe('Stop.');
    expect(el.getAttribute('data-paint')).toBe('bad');
  });
});

test('a badge is its words in the color of its tone', () => {
  const { one, draw, host } = mount();
  draw([
    { tag: 'row', depth: 0 },
    { tag: 'text', depth: 1, text: 'KJFK' },
    { tag: 'badge', depth: 1, tone: 'good', text: '<i>VFR</i>' },
  ]);
  const el = one('[data-primitive="badge"]');
  expect(el.tagName).toBe('SPAN');
  expect(el.getAttribute('data-paint')).toBe('good');
  expect(el.textContent).toBe('<i>VFR</i>');
  expect(el.children).toHaveLength(0);
  expect(host.textContent).toBe('KJFK<i>VFR</i>');
  draw([
    { tag: 'row', depth: 0 },
    { tag: 'text', depth: 1, text: 'KJFK' },
    { tag: 'badge', depth: 1, tone: 'bad', text: 'IFR' },
  ]);
  expect(one('[data-primitive="badge"]')).toBe(el);
  expect([el.getAttribute('data-paint'), el.textContent]).toEqual(['bad', 'IFR']);
});

describe('facts', () => {
  const facts = (over: Partial<ViewItem> = {}): ViewItem[] => [
    { tag: 'facts', depth: 0, label: 'Decoded', rows: [['Wind', '240° at 18 kt'], ['Sky', '<b>Clear</b>']], ...over },
  ];
  test('are a list of names and values under one name', () => {
    const { one, draw, host } = mount();
    draw(facts());
    const el = one('[data-primitive="facts"]');
    expect([el.getAttribute('role'), el.getAttribute('aria-label')]).toEqual(['group', 'Decoded']);
    // The label is read once, as the name.
    expect(one('p').getAttribute('aria-hidden')).toBe('true');
    expect(one('p').textContent).toBe('Decoded');
    expect([...one('dl').children].map((child) => [child.tagName, child.textContent])).toEqual([
      ['DT', 'Wind'],
      ['DD', '240° at 18 kt'],
      ['DT', 'Sky'],
      ['DD', '<b>Clear</b>'],
    ]);
    expect(host.querySelector('dd b')).toBeNull();
  });
  test('without a label are a plain list, and follow their rows', () => {
    const { one, draw } = mount();
    draw(facts());
    const list = one('dl');
    draw(facts({ label: undefined, rows: [['QNH', '1013']] }));
    const el = one('[data-primitive="facts"]');
    expect(one('dl')).toBe(list);
    expect([el.getAttribute('role'), el.getAttribute('aria-label'), one('p').hidden]).toEqual([null, null, true]);
    expect(list.textContent).toBe('QNH1013');
  });
});

describe('details', () => {
  const details = (over: Partial<ViewItem> = {}, more: ViewItem[] = []): ViewItem[] => [
    { tag: 'stack', depth: 0 },
    ...more,
    { tag: 'details', depth: 1, label: 'How this is worked out', ...over },
    { tag: 'text', depth: 2, text: 'Speed times time.' },
    { tag: 'input', depth: 2, type: 'checkbox', label: 'Round', checked: false, change: true },
    { tag: 'text', depth: 1, text: 'After' },
  ];
  test('are a native disclosure, closed at first, with their children inside', () => {
    const { one, draw, sent } = mount();
    draw(details());
    const el = one<HTMLDetailsElement>('details[data-primitive="details"]');
    expect(el.open).toBe(false);
    expect(one('summary').textContent).toBe('How this is worked out');
    expect(el.firstElementChild).toBe(one('summary'));
    const inside = el.lastElementChild as HTMLElement;
    expect([...inside.children].map((child) => child.getAttribute('data-primitive'))).toEqual(['text', 'input']);
    // What comes after it is beside it, not in it.
    expect(el.nextElementSibling?.textContent).toBe('After');
    one<HTMLInputElement>('input').click();
    expect(sent).toEqual([viewChange(3, true)]);
  });
  test('start open when the answer says so', () => {
    const { one, draw } = mount();
    draw(details({ open: true }));
    expect(one<HTMLDetailsElement>('details').open).toBe(true);
  });
  test('stay as the reader left them while the answer changes around them', () => {
    const { one, draw } = mount();
    draw(details());
    const el = one<HTMLDetailsElement>('details');
    el.open = true;
    one('summary').focus();
    // Other words inside, a new item before it, and another label.
    draw(details().map((p) => (p.text === 'Speed times time.' ? { ...p, text: 'Speed × time.' } : p)));
    draw(details({}, [{ tag: 'text', depth: 1, text: 'New' }]));
    draw(details({ label: 'How this was worked out' }, [{ tag: 'text', depth: 1, text: 'New' }]));
    expect(one('details')).toBe(el);
    expect(el.open).toBe(true);
    expect(document.activeElement).toBe(one('summary'));
    expect(one('summary').textContent).toBe('How this was worked out');
    el.open = false;
    draw(details({ open: true, label: 'How this was worked out' }));
    // The answer opened it. That it started open is no news to one the reader closed.
    expect(el.open).toBe(true);
    el.open = false;
    draw(details({ open: true, label: 'How this was worked out' }, [{ tag: 'text', depth: 1, text: 'New' }]));
    expect(el.open).toBe(false);
    draw(details({ label: 'How this was worked out' }));
    el.open = true;
    draw(details({ label: 'How this was worked out' }));
    expect(el.open).toBe(true);
  });
  test('each of several keeps its own state when one of them goes', () => {
    const { host, draw } = mount();
    const two = (...labels: string[]): ViewItem[] => [
      { tag: 'stack', depth: 0 },
      ...labels.flatMap((label): ViewItem[] => [
        { tag: 'details', depth: 1, label },
        { tag: 'text', depth: 2, text: 'In ' + label },
      ]),
    ];
    draw(two('First', 'Second'));
    const [first, second] = [...host.querySelectorAll('details')];
    first.open = true;
    draw(two('Second'));
    expect([...host.querySelectorAll('details')]).toEqual([second]);
    expect(second.open).toBe(false);
    second.open = true;
    draw(two('First', 'Second'));
    expect([...host.querySelectorAll('details')].map((el) => [el.querySelector('summary')?.textContent, el.open])).toEqual([
      ['First', false],
      ['Second', true],
    ]);
    expect(host.querySelectorAll('details')[1]).toBe(second);
  });
  test('can still be opened in a block that is switched off', () => {
    const { one, draw } = mount();
    draw(details(), { disabled: true });
    expect(one<HTMLInputElement>('input').disabled).toBe(true);
    one<HTMLDetailsElement>('details').open = true;
    draw(details(), { disabled: true });
    expect(one<HTMLDetailsElement>('details').open).toBe(true);
  });
});

describe('a choice', () => {
  const choice = (over: Partial<ViewItem> = {}): ViewItem[] => [
    { tag: 'stack', depth: 0 },
    { tag: 'choice', depth: 1, label: 'Runway', options: ['27', '22', '09'], value: 1, change: true, ...over },
    { tag: 'text', depth: 1, text: 'Crosswind' },
  ];
  const radios = (host: Element) => [...host.querySelectorAll<HTMLButtonElement>('[role=radio]')];
  const state = (host: Element) =>
    radios(host).map((radio) => [radio.textContent, radio.getAttribute('aria-checked'), radio.tabIndex]);
  test('a grid fills its own button without widening the individual options of a choice', () => {
    const style = document.createElement('style');
    style.textContent = cardStyles;
    document.body.append(style);
    const { draw, one } = mount();
    draw([
      { tag: 'grid', depth: 0, columns: 2 },
      { tag: 'button', depth: 1, text: 'Reset', press: true },
      choice()[1],
    ]);
    expect(getComputedStyle(one('[data-primitive="button"]')).width).toBe('100%');
    expect(getComputedStyle(one('[role="radio"]')).width).not.toBe('100%');
  });
  test('is a group of radio buttons with the label as its name and one tab stop', () => {
    const { host, one, draw } = mount();
    draw(choice());
    const group = one('[role=radiogroup]');
    expect(group.getAttribute('aria-label')).toBe('Runway');
    expect(group.hidden).toBe(false);
    expect(one('select').hidden).toBe(true);
    // The caption is what one sees. The group says it.
    expect(one('[data-primitive="choice"] > span').getAttribute('aria-hidden')).toBe('true');
    expect(state(host)).toEqual([
      ['27', 'false', -1],
      ['22', 'true', 0],
      ['09', 'false', -1],
    ]);
    expect(radios(host).every((radio) => radio.type === 'button')).toBe(true);
  });
  test('a press chooses, at once and as a select tells it', () => {
    const { host, sent, draw } = mount();
    draw(choice());
    const [first, second] = radios(host);
    first.click();
    expect(sent).toEqual([viewChange(1, 0)]);
    expect(document.activeElement).toBe(first);
    expect(state(host).map(([, checked]) => checked)).toEqual(['true', 'false', 'false']);
    // The one that is chosen has nothing to tell.
    first.click();
    expect(sent).toHaveLength(1);
    // The answer has the last word: it kept the second.
    draw(choice());
    expect(state(host).map(([, checked, tab]) => [checked, tab])).toEqual([
      ['false', -1],
      ['true', 0],
      ['false', -1],
    ]);
    expect(radios(host)[1]).toBe(second);
    // The reader is still where they were.
    expect(document.activeElement).toBe(first);
  });
  test('the arrow keys move the choice, round the ends, and Home and End go to them', () => {
    const { host, sent, draw } = mount();
    draw(choice());
    const all = radios(host);
    all[1].focus();
    const press = (name: string) => {
      const event = key(document.activeElement as Element, name);
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      // As the answer would, so the next key starts from what is chosen.
      draw(choice({ value: at }));
      return [at, event.defaultPrevented];
    };
    expect(press('ArrowRight')).toEqual([2, true]);
    expect(press('ArrowDown')).toEqual([0, true]);
    expect(press('ArrowLeft')).toEqual([2, true]);
    expect(press('ArrowUp')).toEqual([1, true]);
    expect(press('Home')).toEqual([0, true]);
    expect(press('End')).toEqual([2, true]);
    expect(sent).toEqual([2, 0, 2, 1, 0, 2].map((at) => viewChange(1, at)));
    // Other keys are the page's, and Tab leaves the group.
    expect(press('Tab')).toEqual([2, false]);
    expect(press('a')).toEqual([2, false]);
    expect(sent).toHaveLength(6);
    expect(state(host).map(([, , tab]) => tab)).toEqual([-1, -1, 0]);
  });
  test('keeps the focus when the answer rebuilds it', () => {
    const { host, draw } = mount();
    draw(choice());
    const before = radios(host)[1];
    before.focus();
    // In a row now, which is another element. The reader is on the new one.
    draw([{ tag: 'stack', depth: 0 }, { tag: 'row', depth: 1 }, { ...choice()[1], depth: 2 }]);
    expect(before.isConnected).toBe(false);
    expect(document.activeElement).toBe(radios(host)[1]);
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
  });
  test('with nothing chosen has no radio checked, and the first is the way in', () => {
    const { host, sent, draw } = mount();
    draw(choice({ value: -1 }));
    expect(state(host).map(([, checked, tab]) => [checked, tab])).toEqual([
      ['false', 0],
      ['false', -1],
      ['false', -1],
    ]);
    radios(host)[0].click();
    expect(sent).toEqual([viewChange(1, 0)]);
  });
  test('switched off it shows its choice and tells nothing', () => {
    const { host, sent, one, draw } = mount();
    draw(choice({ disabled: true }));
    expect(radios(host).every((radio) => radio.disabled)).toBe(true);
    expect(one<HTMLSelectElement>('select').disabled).toBe(true);
    expect(state(host)[1][1]).toBe('true');
    radios(host)[0].click();
    expect(sent).toEqual([]);
    // The same for a whole block that is switched off.
    draw(choice());
    expect(radios(host).every((radio) => !radio.disabled)).toBe(true);
    radios(host)[2].focus();
    draw(choice(), { disabled: true });
    // The one in use stays where the reader is, and does nothing.
    expect(document.activeElement).toBe(radios(host)[2]);
    expect(radios(host).map((radio) => [radio.disabled, radio.getAttribute('aria-disabled')])).toEqual([
      [true, null],
      [true, null],
      [false, 'true'],
    ]);
    key(radios(host)[2], 'ArrowLeft');
    radios(host)[2].click();
    expect(sent).toEqual([]);
  });
  test.each([
    ['more than five', ['a', 'b', 'c', 'd', 'e', 'f']],
    ['one', ['a']],
  ])('with %s it is a select', (_, options) => {
    const { host, sent, one, draw } = mount();
    draw(choice({ options, value: 0 }));
    const select = one<HTMLSelectElement>('select');
    expect(select.hidden).toBe(false);
    expect(one('[role=radiogroup]').hidden).toBe(true);
    expect(radios(host)).toEqual([]);
    expect(select.getAttribute('aria-label')).toBe('Runway');
    expect([...select.options].map((option) => option.text)).toEqual(options);
    select.selectedIndex = options.length - 1;
    select.dispatchEvent(new Event('change'));
    expect(sent).toEqual([viewChange(1, options.length - 1)]);
    // Nothing chosen shows as an empty control.
    draw(choice({ options, value: -1 }));
    expect(select.selectedIndex).toBe(-1);
  });
  test('removing a choice stops observing it and cancels the pending layout', () => {
    let resize!: () => void;
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(look: () => void) { resize = look; }
      observe() { return undefined; }
      disconnect = disconnect;
    });
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => 42);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const { draw } = mount();
    draw(choice());
    resize();
    draw([]);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledWith(42);
  });
  test('where the choices have no room side by side it is a select, and the reader stays in it', () => {
    const looks: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(look: () => void) {
          looks.push(look);
        }
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      }
    );
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
    const { host, sent, one, draw } = mount();
    draw(choice());
    const group = one('[role=radiogroup]');
    const select = one<HTMLSelectElement>('select');
    const room = (needed: number, there: number) => {
      Object.defineProperties(group, {
        scrollWidth: { value: needed, configurable: true },
        clientWidth: { value: there, configurable: true },
      });
      looks.forEach((look) => look());
      return [group.hidden, select.hidden];
    };
    expect(room(200, 240)).toEqual([false, true]);
    radios(host)[1].focus();
    expect(room(200, 160)).toEqual([true, false]);
    expect(document.activeElement).toBe(select);
    expect(select.selectedIndex).toBe(1);
    select.selectedIndex = 2;
    select.dispatchEvent(new Event('change'));
    expect(sent).toEqual([viewChange(1, 2)]);
    draw(choice({ value: 2 }));
    expect([group.hidden, select.hidden]).toEqual([true, false]);
    // Room again: the buttons are back, with the choice made in the list.
    expect(room(200, 240)).toEqual([false, true]);
    expect(document.activeElement).toBe(radios(host)[2]);
    // Other choices are measured as they come.
    Object.defineProperties(group, { scrollWidth: { value: 500 } });
    draw(choice({ options: ['Half standard rate', 'Standard rate'], value: 0 }));
    expect([group.hidden, select.hidden]).toEqual([true, false]);
  });
});

describe('what a block says of them', () => {
  const items: ViewItem[] = [
    { tag: 'stack', depth: 0 },
    { tag: 'choice', depth: 1, label: 'Runway', options: ['27', '22'], value: 1, change: true },
    { tag: 'choice', depth: 1, label: 'Flaps', options: ['Up', 'Down'], value: -1, change: true },
    { tag: 'note', depth: 1, tone: 'warn', label: 'Gusts', text: 'Add half.' },
    { tag: 'note', depth: 1, tone: 'info', text: 'Plain.' },
    { tag: 'badge', depth: 1, tone: 'good', text: 'VFR' },
    { tag: 'facts', depth: 1, label: 'Decoded', rows: [['Wind', '240°'], ['Sky', 'Clear']] },
    { tag: 'details', depth: 1, label: 'More' },
    { tag: 'text', depth: 2, text: 'Inside' },
  ];
  test('the next message has the choice a person made, and the words on screen', () => {
    expect(describeFrame(frame(items))).toEqual({
      controls: [
        { label: 'Runway', value: '22' },
        { label: 'Flaps', value: 'none' },
      ],
      shows: ['Gusts: Add half.', 'Plain.', 'VFR', 'Wind: 240°', 'Sky: Clear', 'Inside'],
    });
  });
  test('a screen reader hears which of them changed', () => {
    const after = items.map((p): ViewItem =>
      p.tag === 'badge'
        ? { ...p, text: 'IFR' }
        : p.label === 'Gusts'
        ? { ...p, text: 'Add all' }
        : p.tag === 'facts'
        ? { ...p, rows: [['Wind', '240°'], ['Sky', 'Overcast']] }
        : p
    );
    expect(newResults(frame(items), frame(after))).toBe('Gusts: Add all. IFR. Sky: Overcast');
  });
});

describe('the colors that say what a thing means', () => {
  const names = Object.keys(tones) as (keyof typeof tones)[];
  const light = (color: string) => {
    const hex = color.length === 4 ? color.replace(/[^#]/g, '$&$&') : color;
    const [r, g, b] = linear(hex);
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
  // The paper, the tint and the ink of each scheme, and the canvas of its pages.
  const schemes = [
    { paper: '#ffffff', tint: cssColor('tint'), ink: cssColor('ink'), words: '#ffffff', pages: ['#ffffff'] },
    { paper: '#15253e', tint: '#1b2e4d', ink: '#f5f5f5', words: '#0a0a0a', pages: ['#121212', '#1e1e1e'] },
  ];
  test('each is a theme token with a light and a dark color', () => {
    const [base, later] = answerUiStyles.split('@supports (color: light-dark(#000, #fff)) {');
    for (const name of names) {
      const [day, night] = tones[name];
      // An old browser reads the first rule alone, and gets the light one.
      expect(base).toContain(`--tp-answer-ui-${name}-used: var(--tp-answer-ui-${name}, ${day});`);
      expect(later).toContain(`--tp-answer-ui-${name}-used: var(--tp-answer-ui-${name}, light-dark(${day}, ${night}));`);
      expect(base).toContain(`--tp-answer-ui-on-${name}-used: #fff;`);
      expect(later).toContain(`--tp-answer-ui-on-${name}-used: light-dark(#fff, #0a0a0a);`);
      // The attribute a page without the style sheet falls back on.
      expect(cssColor(name)).toBe(day);
    }
  });
  test('each can be told from what is behind it, as a drawing and as words, light and dark', () => {
    for (const [scheme, { paper, tint, ink, words, pages }] of schemes.entries())
      for (const name of names) {
        const color = tones[name][scheme];
        // A shape or a line, on the page, on its paper and on a card.
        for (const back of [...pages, paper, tint]) expect(contrast(color, back), name + back).toBeGreaterThan(3);
        // Words in it are mixed with the ink, as the style sheet does.
        const said = mix(color, ink, 0.6);
        for (const back of [...pages, paper, tint]) expect(contrast(said, back), name + back).toBeGreaterThan(4.5);
        // A filled card and the words on it.
        expect(contrast(words, color), name).toBeGreaterThan(4.5);
        // A badge keeps its own tint and letters even on a colored card.
        expect(contrast(mix(color, ink, 0.35), mix(color, paper, 0.1)), name).toBeGreaterThan(4.5);
        // A callout has its own pale background behind the sign and text.
        const pale = mix(color, paper, 0.08);
        expect(contrast(color, pale), name).toBeGreaterThan(3);
        expect(contrast(ink, pale), name).toBeGreaterThan(4.5);
      }
  });
  test('badges and callouts use readable pairs even inside a card with its own color', () => {
    const rule = (tag: string) =>
      answerUiStyles.split(`[data-primitive='${tag}'] {`)[1].split('}')[0];
    expect(rule('badge')).toContain('color: color-mix(in srgb, var(--paint) 35%, var(--tp-answer-ui-ink-used))');
    expect(rule('badge')).toContain('background: color-mix(in srgb, var(--paint) 10%, var(--tp-answer-ui-paper-used))');
    expect(rule('note')).toContain('color: var(--tp-answer-ui-ink-used)');
    expect(rule('note')).toContain('background: color-mix(in srgb, var(--paint) 8%, var(--tp-answer-ui-paper-used))');
    expect(rule('note')).not.toContain('border-inline-start');
    expect(rule('note')).toContain('grid-template-columns: 16px minmax(0, 1fr)');
    expect(answerUiStyles).toContain("[data-primitive='badge'] { color: CanvasText; background: Canvas; border-color: CanvasText; }");
  });
  test('the style sheet paints shapes, words, cards, callouts and badges in them', () => {
    for (const name of names) {
      const color = `var(--tp-answer-ui-${name}-used)`;
      expect(answerUiStyles).toContain(`:is([data-fill='${name}'], [data-head='${name}']) { fill: ${color}; }`);
      expect(answerUiStyles).toContain(`[data-stroke='${name}'] { stroke: ${color}; }`);
      expect(answerUiStyles).toContain(
        `[data-tone='${name}'] { color: color-mix(in srgb, ${color} 60%, var(--tp-answer-ui-ink-used)); }`
      );
      expect(answerUiStyles).toContain(
        `[data-card='${name}'] { background-color: ${color}; color: var(--tp-answer-ui-on-${name}-used); }`
      );
      expect(answerUiStyles).toContain(
        `[data-paint='${name}'] { --paint: ${color}; --on-paint: var(--tp-answer-ui-on-${name}-used); }`
      );
    }
    // Where a host gives one a color of its own, the words on it are worked out.
    const worked = answerUiStyles.slice(answerUiStyles.indexOf('@supports (color: color(from'));
    for (const name of names) {
      expect(worked).toMatch(new RegExp(`--tp-answer-ui-on-${name}-color: color\\(from `));
      expect(worked).toContain(`--tp-answer-ui-on-${name}-used: var(--tp-answer-ui-on-${name}-color);`);
    }
  });
  test('a person who chose their own colors gets those', () => {
    const forced = answerUiStyles.slice(answerUiStyles.lastIndexOf('@media (forced-colors: active)'));
    for (const name of names)
      expect(forced).toContain(`--tp-answer-ui-${name}-used: CanvasText; --tp-answer-ui-on-${name}-used: Canvas;`);
  });
  test('the page marks what has one of them, and never writes a color of the answer into a style', () => {
    const { host, draw } = mount();
    draw([
      { tag: 'stack', depth: 0 },
      { tag: 'text', depth: 1, text: 'Low fuel', tone: 'bad' },
      { tag: 'box', depth: 1, fill: 'good' },
      { tag: 'text', depth: 2, text: 'On time' },
      { tag: 'svg', depth: 1, width: 90, height: 40, label: 'Lights' },
      { tag: 'circle', depth: 2, cx: 20, cy: 20, r: 10, fill: 'warn', stroke: 'info' },
    ]);
    expect(host.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('bad');
    const card = host.querySelector<HTMLElement>('[data-card]');
    expect([card?.getAttribute('data-card'), card?.style.backgroundColor, card?.style.color]).toEqual(['good', '', '']);
    const circle = host.querySelector('circle');
    expect(['data-fill', 'fill', 'data-stroke', 'stroke'].map((key) => circle?.getAttribute(key))).toEqual([
      'warn',
      tones.warn[0],
      'info',
      tones.info[0],
    ]);
  });
});
