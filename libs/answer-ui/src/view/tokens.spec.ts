// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { tokensStyles } from './tokens-styles';
import { describeTokens, drawTokens, type TokensItem } from './tokens';

afterEach(() => document.body.replaceChildren());
function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing');
  return value;
}
function mounted(p: TokensItem, ...rest: [Parameters<typeof drawTokens>[2]?, Parameters<typeof drawTokens>[3]?]) {
  const el = document.createElement('div');
  document.body.append(el);
  drawTokens(el, p, ...rest);
  return el;
}
const all = (el: Element, selector: string) => [...el.querySelectorAll<HTMLElement>(selector)];
const chips = (el: Element) => all(el, '.tokens-row > .token');
const press = (el: Element, key: string, more: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(event);
  return event.defaultPrevented;
};
const metar: TokensItem = {
  label: 'METAR',
  parts: [
    ['KJFK', 'Station: New York John F. Kennedy'],
    ['121851Z', 'Observed on day 12 at 18:51 UTC'],
    ['24018G25KT', 'Wind from 240\u00b0 at 18 knots, gusting to 25', 'warn'],
  ],
  mark: 2,
};
const pattern: TokensItem = {
  label: 'Pattern',
  parts: [
    ['^', 'Start of the line'],
    ['(', ''],
    ['\\d{3}', 'Three digits', 'info'],
    [')', ''],
    ['$', 'End of the line'],
  ],
  mark: 2,
  scrub: true,
};
/** Draws again with the mark where the person put it, as a host does. */
function live(first: TokensItem, options?: { disabled?: boolean }) {
  let p = first;
  const mark = vi.fn((at: number) => {
    p = { ...p, mark: at };
    drawTokens(el, p, { mark }, options);
  });
  const el = mounted(p, { mark }, options);
  return { el, mark };
}

test('without a way to move the mark it is the string and a list of every meaning', () => {
  const el = mounted(metar);
  expect(el.className).toBe('tokens');
  expect([...el.children].map((child) => [child.localName, child.className, (child as HTMLElement).hidden])).toEqual([
    ['div', 'tokens-name', false],
    ['div', 'tokens-row', false],
    ['div', 'tokens-meaning', true],
    ['dl', 'tokens-list', false],
  ]);
  expect(el.children[0].textContent).toBe('METAR');
  const row = el.children[1] as HTMLElement;
  // The string reads from left to right on every page.
  expect([row.dir, row.getAttribute('role'), row.getAttribute('aria-label')]).toEqual(['ltr', null, null]);
  expect(chips(el).map((chip) => [chip.localName, chip.textContent, chip.hasAttribute('data-mark'), chip.dataset['paint']])).toEqual([
    ['span', 'KJFK', false, undefined],
    ['span', '121851Z', false, undefined],
    ['span', '24018G25KT', true, 'warn'],
  ]);
  expect(el.querySelector('button')).toBeNull();
  // A list of terms, which a screen reader reads as pairs.
  expect(all(el, 'dl > div').map((entry) => [...entry.children].map((child) => child.localName + ':' + child.textContent))).toEqual(
    metar.parts.map(([text, means]) => ['dt:' + text, 'dd:' + means])
  );
  expect(all(el, 'dl > div').map((entry) => [entry.hasAttribute('data-mark'), must(entry.querySelector('dt')).getAttribute('aria-current')])).toEqual([
    [false, null],
    [false, null],
    [true, 'true'],
  ]);
  expect(must(el.querySelector('dl > div:last-child .token')).getAttribute('data-paint')).toBe('warn');
  // An item that says the mark moves, drawn where nothing listens, is the list too.
  expect(mounted({ ...metar, scrub: true }).querySelector('button')).toBeNull();
  expect(mounted(metar, { mark: () => undefined }).querySelector('button')).toBeNull();
});

test('with a way to move the mark the parts are buttons and the meaning is below', () => {
  const { el } = live(pattern);
  const [name, row, meaning, list] = [...el.children] as HTMLElement[];
  expect([name.textContent, name.getAttribute('aria-hidden')]).toEqual(['Pattern', 'true']);
  expect([row.getAttribute('role'), row.getAttribute('aria-label')]).toEqual(['toolbar', 'Pattern']);
  expect([meaning.hidden, list.hidden, list.children.length]).toEqual([false, true, 0]);
  expect(chips(el).map((chip) => [chip.localName, chip.textContent, chip.getAttribute('aria-pressed'), chip.getAttribute('tabindex')])).toEqual([
    ['button', '^', 'false', '-1'],
    // A separator is the string itself, and nothing to press.
    ['span', '(', null, null],
    ['button', '\\d{3}', 'true', '0'],
    ['span', ')', null, null],
    ['button', '$', 'false', '-1'],
  ]);
  expect(chips(el).map((chip) => chip.hasAttribute('data-plain'))).toEqual([false, true, false, true, false]);
  expect(all(el, 'button').every((button) => (button as HTMLButtonElement).type === 'button')).toBe(true);
  const now = must(meaning.querySelector('.tokens-now'));
  expect([now.getAttribute('aria-live'), now.getAttribute('aria-atomic')]).toEqual(['polite', 'true']);
  expect([...now.children].map((child) => child.textContent)).toEqual(['\\d{3}', 'Three digits']);
  // The longest meaning holds the height, unseen and unheard.
  const room = must(meaning.querySelector('.tokens-room'));
  expect(room.getAttribute('aria-hidden')).toBe('true');
  expect([...room.children].map((child) => child.textContent)).toEqual(['^', 'Start of the line']);
  // Without a name the row still has one.
  expect(must(mounted({ ...pattern, label: undefined }, { mark: () => undefined }).querySelector('[role=toolbar]')).getAttribute('aria-label')).toBe('Parts');
});

test('a press marks a part, and the meaning follows in place', () => {
  const { el, mark } = live(pattern);
  const kept = [...el.children, ...chips(el), must(el.querySelector('.tokens-now'))];
  chips(el)[4].click();
  expect(mark.mock.calls).toEqual([[4]]);
  expect([...el.children, ...chips(el), must(el.querySelector('.tokens-now'))]).toEqual(kept);
  expect(chips(el).map((chip) => chip.getAttribute('aria-pressed'))).toEqual(['false', null, 'false', null, 'true']);
  expect(all(el, '.tokens-now > *').map((child) => child.textContent)).toEqual(['$', 'End of the line']);
  expect(document.activeElement).toBe(chips(el)[4]);
  expect(chips(el).map((chip) => chip.getAttribute('tabindex'))).toEqual(['-1', null, '-1', null, '0']);
  // The one that is marked already says nothing new.
  chips(el)[4].click();
  expect(mark).toHaveBeenCalledOnce();
});

test('arrows move along the parts with a meaning, as one tab stop', () => {
  const { el, mark } = live(pattern);
  const buttons = () => all(el, 'button');
  buttons()[1].focus();
  expect(press(buttons()[1], 'ArrowRight')).toBe(true);
  expect([document.activeElement, mark.mock.lastCall]).toEqual([buttons()[2], [4]]);
  // The ends hold.
  expect(press(buttons()[2], 'ArrowRight')).toBe(true);
  expect([document.activeElement, mark.mock.calls.length]).toEqual([buttons()[2], 1]);
  press(buttons()[2], 'ArrowLeft');
  press(buttons()[1], 'ArrowUp');
  expect([document.activeElement, mark.mock.lastCall]).toEqual([buttons()[0], [0]]);
  press(buttons()[0], 'ArrowLeft');
  expect(document.activeElement).toBe(buttons()[0]);
  press(buttons()[0], 'End');
  expect([document.activeElement, mark.mock.lastCall]).toEqual([buttons()[2], [4]]);
  press(buttons()[2], 'Home');
  expect([document.activeElement, mark.mock.lastCall]).toEqual([buttons()[0], [0]]);
  press(buttons()[0], 'ArrowDown');
  expect([document.activeElement, mark.mock.lastCall]).toEqual([buttons()[1], [2]]);
  expect(buttons().map((button) => button.tabIndex)).toEqual([-1, 0, -1]);
  // Other keys, and keys with a modifier, are the browser's.
  const calls = mark.mock.calls.length;
  for (const [key, more] of [['Tab', {}], ['a', {}], [' ', {}], ['ArrowRight', { altKey: true }], ['ArrowLeft', { metaKey: true }], ['Home', { ctrlKey: true }]] as const)
    expect(press(buttons()[1], key, more)).toBe(false);
  expect(mark.mock.calls.length).toBe(calls);
  // A key on the row itself moves nothing.
  expect(press(el.children[1], 'ArrowRight')).toBe(false);
});

test('the tab stop is where the person is, else the marked part, else the first', () => {
  const stops = (el: Element) => all(el, 'button').map((button) => button.tabIndex);
  expect(stops(live(pattern).el)).toEqual([-1, 0, -1]);
  expect(stops(live({ ...pattern, mark: 1 }).el)).toEqual([0, -1, -1]);
  const { el } = live(pattern);
  all(el, 'button')[2].focus();
  // A frame that marks another part does not take the stop from under the person.
  drawTokens(el, { ...pattern, mark: 0 }, { mark: () => undefined });
  expect(stops(el)).toEqual([-1, -1, 0]);
  expect(document.activeElement).toBe(all(el, 'button')[2]);
  expect(all(el, 'button').map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
});

test('switched off, the parts say so and nothing is sent', () => {
  const { el, mark } = live(pattern);
  const buttons = all(el, 'button') as HTMLButtonElement[];
  buttons[1].focus();
  drawTokens(el, pattern, { mark }, { disabled: true });
  // The one in use stays where the person is. A browser would lose their place.
  expect(buttons.map((button) => [button.disabled, button.getAttribute('aria-disabled')])).toEqual([
    [true, null],
    [false, 'true'],
    [true, null],
  ]);
  expect(document.activeElement).toBe(buttons[1]);
  buttons[1].click();
  buttons[0].click();
  press(buttons[1], 'ArrowRight');
  press(buttons[1], 'Home');
  expect(mark).not.toHaveBeenCalled();
  expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
  // Left behind, it is switched off like the others.
  buttons[1].blur();
  expect([buttons[1].disabled, buttons[1].hasAttribute('aria-disabled')]).toEqual([true, false]);
  drawTokens(el, pattern, { mark });
  expect(buttons.map((button) => button.disabled)).toEqual([false, false, false]);
  buttons[0].click();
  expect(mark.mock.calls).toEqual([[0]]);
});

test('a new frame changes the parts in place and keeps every element it can', () => {
  const el = mounted(metar);
  const kept = [...el.children, ...chips(el), ...all(el, 'dl > div')];
  const texts = chips(el).map((chip) => chip.firstChild);
  drawTokens(el, { ...metar, mark: 0, parts: [metar.parts[0], ['121951Z', 'Observed on day 12 at 19:51 UTC', '#1A7F4B' as never], metar.parts[2]] });
  expect([...el.children, ...chips(el), ...all(el, 'dl > div')]).toEqual(kept);
  // Text that did not change is not written again.
  expect(chips(el).map((chip) => chip.firstChild === texts[chips(el).indexOf(chip)])).toEqual([true, false, true]);
  expect(chips(el).map((chip) => [chip.textContent, chip.hasAttribute('data-mark')])).toEqual([
    ['KJFK', true],
    ['121951Z', false],
    ['24018G25KT', false],
  ]);
  expect(all(el, 'dd').map((said) => said.textContent)[1]).toBe('Observed on day 12 at 19:51 UTC');
  expect(all(el, 'dl > div').map((entry) => entry.hasAttribute('data-mark'))).toEqual([true, false, false]);
  // A color that is not one of the page's own is refused by the draw as well.
  expect(chips(el)[1].hasAttribute('data-paint')).toBe(false);

  // Fewer and more parts, and from a list to buttons and back.
  drawTokens(el, { parts: [['a', 'A']] });
  expect([chips(el), all(el, 'dl > div')]).toEqual([[kept[4]], [kept[7]]]);
  expect((el.children[0] as HTMLElement).hidden).toBe(true);
  drawTokens(el, { ...pattern }, { mark: () => undefined });
  expect([...el.children]).toEqual(kept.slice(0, 4));
  expect(chips(el).map((chip) => chip.localName)).toEqual(['button', 'span', 'button', 'span', 'button']);
  drawTokens(el, { ...pattern, scrub: undefined });
  expect(el.querySelector('button, [role], [aria-pressed], [tabindex]')).toBeNull();
  expect(chips(el).map((chip) => [chip.localName, chip.hasAttribute('data-mark')])).toEqual([
    ['span', false],
    ['span', false],
    ['span', true],
    ['span', false],
    ['span', false],
  ]);
  expect(all(el, 'dt').map((term) => term.textContent)).toEqual(['^', '\\d{3}', '$']);
  expect((el.children[2] as HTMLElement).hidden).toBe(true);
  drawTokens(el, { parts: [] });
  expect([chips(el).length, all(el, 'dl > div').length]).toEqual([0, 0]);
});

test('an element that held something else is built once', () => {
  const el = document.createElement('div');
  el.append('old', document.createElement('p'));
  document.body.append(el);
  drawTokens(el, metar);
  expect(el.children).toHaveLength(4);
  expect(el.textContent).not.toContain('old');
});

test('a color is a name of the theme or a number the style sheet mixes, and nothing else', () => {
  const painted = (color: unknown) => {
    const chip = chips(mounted({ parts: [['a', 'A', color as never]] }))[0];
    return [chip.getAttribute('data-paint'), chip.style.getPropertyValue('--paint'), chip.getAttribute('style')];
  };
  for (const name of ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']) {
    expect(painted(name)).toEqual([name, '', null]);
    expect(tokensStyles).toContain(`.token[data-paint='${name}'] { --paint: `);
  }
  expect(painted('#1a7f4b')).toEqual(['own', '#1a7f4b', '--paint: #1a7f4b;']);
  for (const wrong of ['red', '#fff', '#1A7F4B', '#1a7f4b; background: url(x)', 'url(x)', 'var(--x)', 'own', '', 7, null])
    expect(painted(wrong).slice(0, 2)).toEqual([null, '']);
  // A color taken away leaves nothing behind.
  const el = mounted({ parts: [['a', 'A', '#1a7f4b']] });
  drawTokens(el, { parts: [['a', 'A']] });
  expect([chips(el)[0].hasAttribute('data-paint'), chips(el)[0].style.getPropertyValue('--paint')]).toEqual([false, '']);
});

test('parts are text: nothing in them becomes markup, an attribute or a style', () => {
  const evil = '<img src=x onerror=alert(1)>" onclick="x';
  for (const act of [undefined, { mark: () => undefined }]) {
    const el = mounted({ label: evil, parts: [[evil, evil, evil as never]], mark: 0, scrub: true }, act);
    expect(el.querySelector('img')).toBeNull();
    expect(chips(el)[0].textContent).toBe(evil);
    for (const node of all(el, '*'))
      for (const { name, value } of [...node.attributes]) {
        expect(name).toMatch(/^(class|dir|type|role|tabindex|hidden|aria-(label|hidden|live|atomic|pressed|current)|data-(mark|plain|long))$/);
        if (name !== 'aria-label') expect(value).not.toContain('onerror');
      }
  }
});

test('a part without text holds its place unseen, and one without a meaning is not listed', () => {
  const parts: TokensItem['parts'] = [['', 'gone'], ['a', 'A'], ['/', ''], ['b', 'B']];
  const el = mounted({ parts, mark: 3 });
  expect(chips(el).map((chip) => chip.hidden)).toEqual([true, false, false, false]);
  expect(all(el, 'dt').map((term) => term.textContent)).toEqual(['a', 'b']);
  expect(all(el, 'dl > div').map((entry) => entry.hasAttribute('data-mark'))).toEqual([false, true]);
  // The place a press sends is the place among all the parts.
  const { el: moving, mark } = live({ parts, mark: 1, scrub: true });
  all(moving, 'button:not([hidden])')[1].click();
  expect(mark.mock.calls).toEqual([[3]]);
  // A mark on a separator shows it with nothing to say, and no part is pressed.
  const odd = mounted({ parts, mark: 2, scrub: true }, { mark: () => undefined });
  expect(all(odd, '.tokens-now > *').map((child) => child.textContent)).toEqual(['/', '']);
  expect(all(odd, '[aria-pressed=true]')).toHaveLength(0);
  expect(all(odd, 'button').map((button) => button.tabIndex)).toEqual([0, -1, -1]);
});

test('long filler is one quiet part, and a long part has a line of the list to itself', () => {
  const filler = ' ' + 'request-'.repeat(60) + ' ';
  const parts: TokensItem['parts'] = [['GET', 'The method'], [filler, ''], ['/a/rather/long/path', 'The path'], [filler, '']];
  const el = mounted({ parts, mark: 2 });
  // Nothing is cut: the style sheet wraps it.
  expect(chips(el).map((chip) => [chip.textContent, chip.hasAttribute('data-plain'), chip.hasAttribute('data-mark')])).toEqual([
    ['GET', false, false],
    [filler, true, false],
    ['/a/rather/long/path', false, true],
    [filler, true, false],
  ]);
  expect(all(el, 'dl > div').map((entry) => [must(entry.querySelector('dt')).textContent, entry.hasAttribute('data-long')])).toEqual([
    ['GET', false],
    ['/a/rather/long/path', true],
  ]);
  // The same elements say so when the parts change.
  drawTokens(el, { parts: [['/a/rather/long/path', 'The path'], ['GET', 'The method']] });
  expect(all(el, 'dl > div').map((entry) => entry.hasAttribute('data-long'))).toEqual([true, false]);
});

test('says in words the string, each meaning, and the part that is marked', () => {
  expect(describeTokens(metar)).toBe(
    [
      'METAR: KJFK 121851Z 24018G25KT',
      'KJFK: Station: New York John F. Kennedy',
      '121851Z: Observed on day 12 at 18:51 UTC',
      '24018G25KT: Wind from 240\u00b0 at 18 knots, gusting to 25',
      'Marked: 24018G25KT',
    ].join('\n')
  );
  expect(describeTokens({ parts: [['^', 'Start'], ['(', ''], ['', 'gone']] })).toBe('^ (\n^: Start');
  expect(describeTokens({ label: 'Empty', parts: [] })).toBe('Empty: ');
  expect(describeTokens({ parts: [] })).toBe('');
});

test('the most parts of the longest texts are drawn both ways', () => {
  const parts = Array.from({ length: 40 }, (_, i): TokensItem['parts'][number] => ['\u{1f6eb}'.repeat(30), '\u05e9'.repeat(480), i % 2 ? 'bad' : '#000000']);
  const el = mounted({ label: 'x'.repeat(120), parts, mark: 39 });
  expect([chips(el).length, all(el, 'dd').length]).toEqual([40, 40]);
  expect(() => drawTokens(el, { parts, mark: 39, scrub: true }, { mark: () => undefined })).not.toThrow();
  expect(all(el, 'button')).toHaveLength(40);
  expect(() => drawTokens(el, { parts: [], mark: 0, scrub: true }, { mark: () => undefined }, { disabled: true })).not.toThrow();
  expect(all(el, '.tokens-now > *').map((child) => child.textContent)).toEqual(['', '']);
});

test('styles keep to the view, to the colors of the theme, and to the reader', () => {
  const rules = tokensStyles.replace(/\/\*.*?\*\//gs, '');
  for (const [, selector] of rules.matchAll(/(?:^|[}{])\s*([^{}@]+?)\s*\{/g))
    for (const part of selector.replace(/\([^)]*\)/g, '').split(',')) expect(part.trim()).toMatch(/^\.tp-answer-ui-view /);
  for (const [, name] of tokensStyles.matchAll(/var\((--tp-[\w-]+)/g))
    expect(name).toMatch(/^--tp-answer-ui-(ink|paper|signal|mark|muted|tint|line|good|warn|bad|info|mono|radius)-used$/);
  for (const [, rest] of tokensStyles.matchAll(/var\(--tp-answer-ui-(?:good|warn|bad|info)-used(.)/g)) expect(rest).toBe(',');
  // A part breaks inside only when it is wider than the page, and the row breaks between parts.
  expect(tokensStyles).not.toMatch(/\.tokens-row \{[^}]*display: (?:inline-)?(?:flex|grid)/);
  expect(tokensStyles).toMatch(/\.tokens-row \{ margin-block: -4px; \}/);
  expect(tokensStyles).toMatch(/\.token \{[^}]*display: inline-block[^}]*max-width: calc\(100% - 4px\)[^}]*overflow-wrap: anywhere/);
  // The filler between them runs on as text does and wraps where a line ends. A hidden one stays hidden.
  expect(tokensStyles).toMatch(/\.token\[data-plain\]:not\(\[data-paint\], \[hidden\]\) \{[^}]*display: inline;/);
  expect(tokensStyles).toMatch(/\.tokens-list > \[data-long\] > \* \{ grid-column: 1 \/ -1; \}/);
  // Keep the selected state distinguishable from a painted token.
  expect(tokensStyles).toMatch(/\.token\[data-mark\] \{[^}]*border-color/);
  expect(tokensStyles).toMatch(/\.token\[data-paint\] \{[^}]*border-color/);
  expect(tokensStyles).not.toContain('border-inline-start');
  expect(tokensStyles).toContain('@media (forced-colors: active)');
  // Nothing moves, so there is nothing to still.
  expect(tokensStyles).not.toMatch(/transition|animation|url\(|@import/);
});
