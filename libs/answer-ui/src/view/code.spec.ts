// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { codeStyles } from './code-styles';
import { describeCode, drawCode, type CodeItem } from './code';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, 'clipboard');
});
function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing');
  return value;
}
/** A clipboard that takes every text, or refuses each. */
function clipboard(refuse = false) {
  const writeText = vi.fn((text: string) => (refuse ? Promise.reject(Error('No')) : Promise.resolve(void text)));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
}
function mounted(p: CodeItem) {
  const el = document.createElement('div');
  document.body.append(el);
  drawCode(el, p);
  return el;
}
const all = (el: Element, selector: string) => [...el.querySelectorAll<HTMLElement>(selector)];
const lines = (el: Element) => all(el, '.listing-line');
/** Each line as the reader sees it: its number, its sign and its text. */
const seen = (el: Element) =>
  lines(el).map((line) =>
    [
      line.hasAttribute('data-mark') ? '*' : '',
      must(line.querySelector('.listing-no')).textContent,
      must(line.querySelector('.listing-sign')).textContent,
      must(line.querySelector('.listing-text')).textContent,
    ].join('|')
  );
const python = ['def f(n):', '    return n * 2', '', 'print(f(4))'];

test('draws a head with the name, the language and a button, then the lines', () => {
  clipboard();
  const el = mounted({ label: 'main.py', language: 'py', lines: python, mark: [2] });
  expect(el.className).toBe('listing');
  expect([...el.children].map((child) => child.className)).toEqual(['listing-head', 'listing-scroll']);
  const [head, box] = [...el.children] as HTMLElement[];
  expect(head.hidden).toBe(false);
  expect(must(head.querySelector('.listing-name')).textContent).toBe('main.py');
  expect(must(head.querySelector('.listing-kind')).textContent).toBe('Python');
  const copy = must(head.querySelector('button'));
  expect([copy.type, copy.textContent, copy.getAttribute('aria-label'), copy.hidden]).toEqual(['button', 'Copy', 'Copy code', false]);
  expect(must(head.querySelector('[role=status]')).textContent).toBe('');
  // Code and a file name read from left to right on every page.
  expect([box.dir, must(head.querySelector<HTMLElement>('.listing-name')).dir]).toEqual(['ltr', 'ltr']);
  expect(must(box.querySelector('pre > code')).children).toHaveLength(4);
  expect(seen(el)).toEqual(['|1||def f(n):\n', '*|2||    return n * 2\n', '|3||\n', '|4||print(f(4))\n']);
  expect([el.hasAttribute('data-numbers'), el.hasAttribute('data-diff'), el.getAttribute('data-look')]).toEqual([true, false, null]);
  // What is selected and copied by hand is the code and nothing else.
  expect(all(el, '.listing-text').map((text) => text.textContent).join('')).toBe(python.join('\n') + '\n');
  expect(codeStyles).toMatch(/\.listing-gutter \{[^}]*user-select: none/);
  expect(all(el, '.listing-gutter').every((gutter) => gutter.getAttribute('aria-hidden') === 'true')).toBe(true);
  // The pieces are colored by an attribute from a fixed set.
  expect(all(lines(el)[0], '[data-token]').map((piece) => [piece.dataset['token'], piece.textContent])).toEqual([['keyword', 'def']]);
  expect(all(el, '[data-token]').every((piece) => /^(keyword|string|number|comment|name|command|flag|prompt|output)$/.test(must(piece.dataset['token'])))).toBe(true);
});

test('code is text: nothing in it becomes markup, an attribute or a style', () => {
  const evil = '<img src=x onerror=alert(1)> <script>x</script> " onload="y" style="color:red';
  const el = mounted({ label: evil, language: evil.slice(0, 24), lines: [evil, '</code></pre><b>'] });
  expect(el.querySelector('img, script, b')).toBeNull();
  expect(must(el.querySelector('.listing-name')).textContent).toBe(evil);
  expect(must(el.querySelector('.listing-kind')).textContent).toBe(evil.slice(0, 24));
  expect(lines(el).map((line) => must(line.querySelector('.listing-text')).textContent)).toEqual([evil + '\n', '</code></pre><b>\n']);
  for (const node of all(el, '*'))
    for (const { name, value } of [...node.attributes]) {
      expect(name).toMatch(/^(class|dir|type|role|aria-label|aria-hidden|hidden|style|data-(numbers|diff|look|mark|change|token|more))$/);
      if (name === 'style') expect(value).toMatch(/^--digits: ?\d;?$/);
      if (name !== 'class') expect(value).not.toContain('onerror');
    }
  // The same in HTML, where the pieces are the tags themselves.
  const html = mounted({ language: 'html', lines: ['<img src=x onerror=alert(1)>'] });
  expect(html.querySelector('img')).toBeNull();
  expect(must(html.querySelector('.listing-text')).textContent).toBe('<img src=x onerror=alert(1)>\n');
});

test('lines that stand out say so in the margin and in words, not by color alone', () => {
  const el = mounted({ language: 'ts', lines: ['a', 'b', 'c', 'd'], mark: [2, 4], add: [3, 4], remove: [1] });
  expect(seen(el)).toEqual(['|1|\u2212|a\n', '*|2||b\n', '|3|+|c\n', '*|4|+|d\n']);
  expect(lines(el).map((line) => line.getAttribute('data-change'))).toEqual(['remove', null, 'add', 'add']);
  expect(lines(el).map((line) => must(line.querySelector('.listing-said')).textContent)).toEqual([
    'Line 1, removed: ',
    'Line 2, marked: ',
    'Line 3, added: ',
    'Line 4, added, marked: ',
  ]);
  expect(el.hasAttribute('data-diff')).toBe(true);
  // The style sheet draws a bar and a bold number for a mark, and keeps both in forced colors.
  expect(codeStyles).toMatch(/\.listing-line\[data-mark\] \.listing-gutter \{[^}]*border-left/);
  expect(codeStyles).toMatch(/\.listing-line\[data-mark\] \.listing-gutter \{[^}]*font-weight: 700/);
  expect(codeStyles.split('forced-colors: active')[1]).toMatch(/data-mark/);
});

test('numbers begin where the answer says, and are off for one line and for a terminal', () => {
  const shown = (p: CodeItem) => {
    const el = mounted(p);
    return [el.hasAttribute('data-numbers'), ...all(el, '.listing-no').map((no) => no.textContent)];
  };
  expect(shown({ lines: ['a', 'b'] })).toEqual([true, '1', '2']);
  expect(shown({ lines: ['a', 'b'], start: 99 })).toEqual([true, '99', '100']);
  expect(shown({ lines: ['a', 'b'], numbers: false })).toEqual([false, '1', '2']);
  expect(shown({ lines: ['a'] })).toEqual([false, '1']);
  expect(shown({ lines: ['a'], start: 7 })).toEqual([true, '7']);
  expect(shown({ lines: ['a'], numbers: true })).toEqual([true, '1']);
  expect(shown({ language: 'bash', lines: ['a', 'b'] })).toEqual([false, '1', '2']);
  expect(shown({ language: 'bash', lines: ['a', 'b'], numbers: true })).toEqual([true, '1', '2']);
  // The margin is as wide as the last number.
  const digits = (p: CodeItem) => must(mounted(p).querySelector<HTMLElement>('code')).style.getPropertyValue('--digits');
  expect([digits({ lines: ['a'] }), digits({ lines: Array(10).fill('a') }), digits({ lines: ['a', 'b'], start: 99 })]).toEqual(['1', '2', '3']);
  // A mark is by place, whatever the first number is.
  const el = mounted({ lines: ['a', 'b'], start: 40, mark: [2] });
  expect(seen(el)).toEqual(['|40||a\n', '*|41||b\n']);
  expect(must(lines(el)[1].querySelector('.listing-said')).textContent).toBe('Line 41, marked: ');
});

test('a terminal, a difference and no language at all', () => {
  const shell = mounted({ language: 'console', lines: ['$ npm test', 'ok'] });
  expect(shell.getAttribute('data-look')).toBe('terminal');
  expect(must(shell.querySelector('.listing-kind')).textContent).toBe('Terminal');
  expect(all(shell, '[data-token]').map((piece) => piece.dataset['token'])).toEqual(['prompt', 'command', 'output']);
  drawCode(shell, { language: 'ts', lines: ['$ npm test', 'ok'] });
  expect(shell.hasAttribute('data-look')).toBe(false);

  // The signs go to the margin, and with them the space of the other lines.
  const diff = mounted({ language: 'diff', lines: ['@@ -1,2 +1,2 @@', ' keep', '-old', '+new', ''] });
  expect(seen(diff)).toEqual(['|1||@@ -1,2 +1,2 @@\n', '|2||keep\n', '|3|\u2212|old\n', '|4|+|new\n', '|5||\n']);
  expect(diff.hasAttribute('data-diff')).toBe(true);
  // Many answers leave that space out. Then no line loses a character.
  expect(seen(mounted({ language: 'diff', lines: ['keep', '-old', '+new'] }))).toEqual(['|1||keep\n', '|2|\u2212|old\n', '|3|+|new\n']);
  // Lines the answer named count as well.
  expect(seen(mounted({ language: 'diff', lines: [' a', ' b'], add: [2] }))).toEqual(['|1||a\n', '|2|+|b\n']);

  // Nothing to name: no head, and the lines as they are.
  const plain = mounted({ lines: ['a "b"'] });
  expect(must(plain.querySelector<HTMLElement>('.listing-head')).hidden).toBe(true);
  expect(plain.querySelector('[data-token]')).toBeNull();
  const none = mounted({ label: 'empty.py', lines: [] });
  expect(lines(none)).toHaveLength(0);
  expect(must(none.querySelector<HTMLElement>('.listing-head')).hidden).toBe(false);
});

test('Copy puts the lines as they were given on the clipboard and says so for a while', async () => {
  vi.useFakeTimers();
  const writeText = clipboard();
  const given = ['@@ -1 +1 @@', '-old', '+new'];
  const el = mounted({ language: 'diff', lines: given });
  const copy = must(el.querySelector('button'));
  const said = must(el.querySelector('[role=status]'));
  copy.click();
  expect(writeText).toHaveBeenCalledWith(given.join('\n'));
  await vi.advanceTimersByTimeAsync(0);
  expect([copy.textContent, said.textContent, copy.getAttribute('aria-label')]).toEqual(['Copied', 'Copied', 'Copy code']);
  // A new frame in the meantime changes neither the button nor its word.
  drawCode(el, { language: 'diff', lines: [...given, ' more'] });
  expect(must(el.querySelector('button'))).toBe(copy);
  expect(copy.textContent).toBe('Copied');
  await vi.advanceTimersByTimeAsync(1999);
  expect(copy.textContent).toBe('Copied');
  await vi.advanceTimersByTimeAsync(1);
  expect([copy.textContent, said.textContent]).toEqual(['Copy', '']);
  // It copies what is drawn now.
  copy.click();
  expect(writeText).toHaveBeenLastCalledWith([...given, ' more'].join('\n'));
});

test('a page that may not write to the clipboard loses nothing, and one without it has no button', async () => {
  const writeText = clipboard(true);
  const el = mounted({ lines: ['a', 'b'] });
  const copy = must(el.querySelector('button'));
  copy.click();
  await Promise.resolve();
  await Promise.resolve();
  expect(writeText).toHaveBeenCalledOnce();
  expect(copy.textContent).toBe('Copy');
  Reflect.deleteProperty(navigator, 'clipboard');
  drawCode(el, { lines: ['a', 'b'] });
  expect(copy.hidden).toBe(true);
  expect(() => copy.click()).not.toThrow();
});

test('a new frame changes the lines in place and keeps every element it can', () => {
  clipboard();
  const first: CodeItem = { label: 'a.ts', language: 'ts', lines: ['let a = 1', 'let b = 2', 'let c = 3'], mark: [1] };
  const el = mounted(first);
  const kept = [el.children[0], el.children[1], must(el.querySelector('code')), ...lines(el)];
  const texts = all(el, '.listing-text').map((text) => [...text.childNodes]);
  // A selection in a line that does not change survives a new mark.
  drawCode(el, { ...first, mark: [3], add: [2] });
  expect([el.children[0], el.children[1], must(el.querySelector('code')), ...lines(el)]).toEqual(kept);
  all(el, '.listing-text').forEach((text, i) => expect([...text.childNodes]).toEqual(texts[i]));
  expect(seen(el)).toEqual(['|1||let a = 1\n', '|2|+|let b = 2\n', '*|3||let c = 3\n']);
  expect(lines(el).map((line) => must(line.querySelector('.listing-said')).textContent)).toEqual(['', 'Line 2, added: ', 'Line 3, marked: ']);

  // A changed line gets new pieces. Its neighbors keep theirs.
  drawCode(el, { ...first, lines: ['let a = 1', 'const b = "two"', 'let c = 3', 'let d'], label: 'b.ts', mark: undefined });
  expect(lines(el).slice(0, 3)).toEqual(kept.slice(3));
  expect([...all(el, '.listing-text')[0].childNodes]).toEqual(texts[0]);
  expect([...all(el, '.listing-text')[2].childNodes]).toEqual(texts[2]);
  expect(seen(el)).toEqual(['|1||let a = 1\n', '|2||const b = "two"\n', '|3||let c = 3\n', '|4||let d\n']);
  expect(must(el.querySelector('.listing-name')).textContent).toBe('b.ts');
  expect(el.querySelector('[data-mark], [data-change]')).toBeNull();

  // Fewer lines, another language, and none at all.
  drawCode(el, { language: 'py', lines: ['let a = 1'] });
  expect(lines(el)).toEqual(kept.slice(3, 4));
  expect(must(el.querySelector('.listing-kind')).textContent).toBe('Python');
  expect(all(el, '[data-token]').map((piece) => piece.textContent)).toEqual(['1']);
  expect(el.hasAttribute('data-numbers')).toBe(false);
  drawCode(el, { lines: [] });
  expect(lines(el)).toHaveLength(0);
  drawCode(el, first);
  expect(seen(el)).toEqual(['*|1||let a = 1\n', '|2||let b = 2\n', '|3||let c = 3\n']);
  expect([el.children[0], el.children[1]]).toEqual(kept.slice(0, 2));
  expect(el.children).toHaveLength(2);
});

test('an element that held something else is built once, and one emptied is built again', () => {
  const el = document.createElement('div');
  el.append('old', document.createElement('p'));
  document.body.append(el);
  drawCode(el, { lines: ['a'] });
  expect(el.children).toHaveLength(2);
  expect(el.textContent).not.toContain('old');
  const box = el.children[1];
  drawCode(el, { lines: ['b'] });
  expect(el.children[1]).toBe(box);
  el.replaceChildren();
  drawCode(el, { lines: ['c'] });
  expect(seen(el)).toEqual(['|1||c\n']);
});

test('lines too long for the box are reached with the keys, and only then', () => {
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
    }
  );
  const el = mounted({ label: 'main.py', language: 'py', lines: ['x = 1'] });
  const box = must(el.querySelector<HTMLElement>('.listing-scroll'));
  const size = (scroll: number, client: number) => {
    Object.defineProperties(box, {
      scrollWidth: { value: scroll, configurable: true },
      clientWidth: { value: client, configurable: true },
    });
    looks.forEach((look) => look());
    return ['tabindex', 'role', 'aria-label', 'data-more'].map((name) => box.getAttribute(name));
  };
  const none = [null, null, null, null];
  expect(size(300, 300)).toEqual(none);
  expect(size(400, 300)).toEqual(['0', 'group', 'main.py, Python code', '']);
  // The name follows the listing.
  drawCode(el, { language: 'bash', lines: ['x = 1'] });
  expect(box.getAttribute('aria-label')).toBe('Shell');
  box.scrollLeft = 100;
  box.dispatchEvent(new Event('scroll'));
  expect(box.hasAttribute('data-more')).toBe(false);
  // The person is in it. It stays a stop until they leave.
  box.focus();
  expect(size(300, 300).slice(0, 2)).toEqual(['0', 'group']);
  box.blur();
  expect(size(300, 300)).toEqual(none);
  // Lines never wrap: the box scrolls, and the page does not.
  expect(codeStyles).toMatch(/\.listing-scroll \{[^}]*overflow: auto hidden/);
  expect(codeStyles).toMatch(/\.listing pre \{[^}]*white-space: pre;/);
  expect(codeStyles).not.toMatch(/white-space: (pre-wrap|normal)/);
});

test('says in words what it is, which lines stand out, and the lines', () => {
  expect(describeCode({ label: 'main.py', language: 'py', lines: python, mark: [2] })).toBe(
    'main.py, Python code. 4 lines. Line 2, marked.\n' + python.join('\n')
  );
  expect(describeCode({ lines: ['npm test'] })).toBe('Code. 1 line.\nnpm test');
  expect(describeCode({ label: 'notes', lines: [] })).toBe('notes. 0 lines.');
  expect(describeCode({ language: 'console', lines: ['$ ls'] })).toBe('Terminal. 1 line.\n$ ls');
  expect(describeCode({ language: 'COBOL', lines: ['MOVE A TO B.'] })).toBe('COBOL code. 1 line.\nMOVE A TO B.');
  expect(describeCode({ language: 'ts', lines: ['a', 'b', 'c'], start: 10, add: [2], remove: [1], mark: [2] })).toBe(
    'TypeScript code. 3 lines. Line 10, removed. Line 11, added, marked.\na\nb\nc'
  );
  expect(describeCode({ language: 'diff', lines: [' keep', '-old', '+new'] })).toBe(
    'Diff. 3 lines. Line 2, removed. Line 3, added.\nkeep\nold\nnew'
  );
});

test('the largest listing, of lines of every kind of character, is drawn and drawn again', () => {
  const big = Array.from({ length: 80 }, (_, i) => (i % 2 ? '"\u{1f6eb}\u05e9' : '/* ') + 'x'.repeat(236));
  const el = mounted({ language: 'ts', lines: big, mark: [80] });
  expect(lines(el)).toHaveLength(80);
  expect(must(lines(el)[79].querySelector('.listing-text')).textContent).toBe(big[79] + '\n');
  expect(() => drawCode(el, { language: 'html', lines: big.map((line) => '<' + line.slice(1)) })).not.toThrow();
  expect(() => drawCode(el, { language: 'x'.repeat(24), lines: [''], mark: [1], add: [1], start: 999999 })).not.toThrow();
  expect(seen(el)).toEqual(['*|999999|+|\n']);
});

test('styles keep to the view, to the colors of the theme, and to the reader', () => {
  // Every rule is inside the view. At-rules hold rules that are.
  const rules = codeStyles.replace(/\/\*.*?\*\//gs, '');
  for (const [, selector] of rules.matchAll(/(?:^|[}{])\s*([^{}@]+?)\s*\{/g))
    for (const part of selector.replace(/\([^)]*\)/g, '').split(',')) expect(part.trim()).toMatch(/^\.tp-answer-ui-view /);
  const used = new Set([...codeStyles.matchAll(/var\((--tp-[\w-]+)/g)].map(([, name]) => name));
  for (const name of used) expect(name).toMatch(/^--tp-answer-ui-(ink|paper|signal|mark|muted|tint|line|good|warn|bad|info)-used$/);
  // The four that a host may not have set come with a color to fall back on.
  for (const [, tone, rest] of codeStyles.matchAll(/var\(--tp-answer-ui-(good|warn|bad|info)-used(.)/g)) expect([tone, rest]).toEqual([tone, ',']);
  expect(codeStyles).toContain('@media (forced-colors: active)');
  // Nothing moves unless the reader lets it.
  const [still, moving] = codeStyles.split('@media (prefers-reduced-motion: no-preference)');
  expect(still).not.toMatch(/transition|animation/);
  expect(moving).toContain('transition');
  expect(codeStyles).not.toMatch(/url\(|@import|expression\(/);
});
