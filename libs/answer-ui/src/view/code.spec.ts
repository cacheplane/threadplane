// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { codeStyles } from './code-styles';
import { describeCode, drawCode, lineMost, type CodeItem } from './code';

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
  expect([...el.children].map((child) => child.className)).toEqual(['listing-head', '']);
  const [head, pre] = [...el.children] as HTMLElement[];
  expect(head.hidden).toBe(false);
  expect(must(head.querySelector('.listing-name')).textContent).toBe('main.py');
  expect(must(head.querySelector('.listing-kind')).textContent).toBe('Python');
  const copy = must(head.querySelector('button'));
  expect([copy.type, copy.textContent, copy.getAttribute('aria-label'), copy.hidden]).toEqual(['button', 'Copy', 'Copy code', false]);
  expect(must(head.querySelector('[role=status]')).textContent).toBe('');
  // Code and a file name read from left to right on every page.
  expect([pre.dir, must(head.querySelector<HTMLElement>('.listing-name')).dir]).toEqual(['ltr', 'ltr']);
  expect(must(el.querySelector('pre > code')).children).toHaveLength(4);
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
      expect(name).toMatch(/^(class|dir|type|role|aria-label|aria-hidden|hidden|style|data-(numbers|diff|look|mark|change|gap|token|split|whole))$/);
      if (name === 'style') expect(value).toMatch(/^--(digits: ?\d|hang: ?\d+ch);?$/);
      if (name !== 'class') expect(value).not.toContain('onerror');
    }
  // The same in HTML, where the pieces are the tags themselves.
  const html = mounted({ language: 'html', lines: ['<img src=x onerror=alert(1)>'] });
  expect(html.querySelector('img')).toBeNull();
  expect(must(html.querySelector('.listing-text')).textContent).toBe('<img src=x onerror=alert(1)>\n');
});

test('lines that stand out say so in the margin and in words, not by color alone', () => {
  const el = mounted({ language: 'ts', lines: ['a', 'b', 'c', 'd'], mark: [2, 4], add: [3, 4], remove: [1] });
  expect(seen(el)).toEqual(['|1|\u2212|a\n', '*|2||b\n', '||+|c\n', '*||+|d\n']);
  expect(lines(el).map((line) => line.getAttribute('data-change'))).toEqual(['remove', null, 'add', 'add']);
  expect(lines(el).map((line) => must(line.querySelector('.listing-said')).textContent)).toEqual([
    'Line 1, removed: ',
    'Line 2, marked: ',
    'Added line: ',
    'Added line, marked: ',
  ]);
  expect(el.hasAttribute('data-diff')).toBe(true);
  expect(codeStyles).not.toMatch(/border-left|box-shadow: inset 3px 0/);
  expect(codeStyles).toMatch(/\.listing-line \{[^}]*grid-template-columns: auto minmax\(0, 1fr\)/);
  expect(codeStyles).toMatch(/\.listing-note \{[^}]*grid-column: 2/);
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

test('in a difference the lines of the reader keep their numbers, and new ones have none', () => {
  const numbers = (p: CodeItem) => seen(mounted(p)).map((line) => line.split('|').slice(1, 3).join(''));
  const lines = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  // Line 3 was put right: what was line 4 is still line 4.
  expect(numbers({ lines, remove: [3], add: [4] })).toEqual(['1', '2', '3\u2212', '+', '4', '5', '6']);
  expect(numbers({ lines, start: 40, remove: [2, 3], add: [4, 7] })).toEqual(['40', '41\u2212', '42\u2212', '+', '43', '44', '+']);
  expect(numbers({ lines, add: [1, 2] })).toEqual(['+', '+', '1', '2', '3', '4', '5']);
  expect(numbers({ lines, remove: [1, 2] })).toEqual(['1\u2212', '2\u2212', '3', '4', '5', '6', '7']);
  // What is said of a line, on the page and in words, has the number that is shown.
  const fixed: CodeItem = { lines, remove: [3], add: [4], mark: [6] };
  expect(all(mounted(fixed), '.listing-line .listing-said').map((said) => said.textContent).filter(Boolean)).toEqual([
    'Line 3, removed: ',
    'Added line: ',
    'Line 5, marked: ',
  ]);
  expect(describeCode(fixed)).toMatch(/^Code\. 7 lines\. Line 3, removed\. 1 line added after line 3\. Line 5, marked\.\n/);
  // Whatever changes, no number is there twice or out of order.
  for (let bits = 0; bits < 3 ** 5; bits++) {
    const how = lines.slice(0, 5).map((_, i) => Math.floor(bits / 3 ** i) % 3);
    const of = (kind: number) => how.flatMap((k, i) => (k === kind ? [i + 1] : []));
    const there = seen(mounted({ lines: lines.slice(0, 5), start: 9, add: of(1), remove: of(2) })).map((line) => line.split('|')[1]);
    expect(there.filter(Boolean).map(Number)).toEqual(how.filter((k) => k !== 1).map((_, i) => 9 + i));
  }
  // Without a line of the reader there is no margin for a number.
  expect(mounted({ lines: ['a', 'b'], add: [1, 2] }).hasAttribute('data-numbers')).toBe(false);
  // The margin is as wide as the widest number there is.
  expect(must(mounted({ lines: Array(12).fill('a'), add: [10, 11] }).querySelector<HTMLElement>('code')).style.getPropertyValue('--digits')).toBe('2');
});

test('the head of each piece of a unified difference says where its lines are', () => {
  const given = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -3,2 +3,3 @@', ' a', '-b', '+B', '+C', '@@ -40 +41,2 @@ f()', ' d', '+e', '\\ No newline at end of file'];
  expect(seen(mounted({ language: 'diff', lines: given })).map((line) => line.split('|').slice(1, 3).join(''))).toEqual([
    '', '', '', '', '3', '4\u2212', '+', '+', '', '40', '+', '',
  ]);
  // A line of code that begins with such a word is a line.
  expect(seen(mounted({ language: 'diff', lines: ['index = 0', '+b'] }))[0]).toBe('|1||index = 0\n');
});

test('only what a difference writes around a file is without a number', () => {
  const numbers = (lines: string[]) => seen(mounted({ language: 'diff', lines })).map((line) => line.split('|').slice(1).join('|').trimEnd());
  // A comment of SQL and an option that are gone begin as the name of a file does.
  expect(numbers(['--- a/q', '+++ b/q', '@@ -10,4 +10,3 @@', ' a', '--- old way', '---flag', '+++i;', ' b'])).toEqual([
    '||--- a/q', '||+++ b/q', '||@@ -10,4 +10,3 @@', '10||a', '11|\u2212|-- old way', '12|\u2212|--flag', '|+|++i;', '13||b',
  ]);
  // All that git says of a file, and the lines after it lose their space as ever.
  const said = ['diff --git a/x b/y', 'old mode 100644', 'new mode 100755', 'similarity index 90%', 'rename from x', 'rename to y', 'index 3f2a1bc..0000000'];
  expect(numbers([...said, '@@ -5 +5 @@', ' a'])).toEqual([...said.map((line) => '||' + line), '||@@ -5 +5 @@', '5||a']);
  expect(numbers(['new file mode 100644', '@@ -0,0 +1 @@', '+a'])).toEqual(['||new file mode 100644', '||@@ -0,0 +1 @@', '|+|a']);
  // Lines of a file that look alike: a class variable, and what is between two documents of YAML.
  expect(numbers(['@@count = 0', '-b', '---', 'c'])).toEqual(['1||@@count = 0', '2|\u2212|b', '3||---', '4||c']);
  // No file has so many lines, and the margin has no room for the number.
  expect(numbers(['@@ -99999999999999999999 +1 @@', ' a'])[1]).toBe('1||a');
});

test('lines left out are one gap that says how many, and every other line keeps its number', () => {
  const lines = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const p: CodeItem = { lines, remove: [1], add: [2, 8], skip: [3, 4, 5, 6] };
  const el = mounted(p);
  const there = () => all(el, '.listing-line').filter((line) => !line.hidden).map((line) => must(line.textContent));
  const rows = [...must(el.querySelector('code')).children];
  expect(there()).toEqual(['1\u2212Line 1, removed: a\n', '+Added line: b\n', '\u22ee4 lines not shown', '6g\n', '+Added line: h\n']);
  expect(all(el, '[data-gap]')).toEqual([rows[2]]);
  // It is no line of the code: a selection passes over it. Copy has all lines.
  expect(codeStyles).toMatch(/\.listing-line\[data-gap\] \{[^}]*user-select: none/);
  expect(describeCode(p).split('\n').slice(1)).toEqual(['a', 'b', '(4 lines not shown)', 'g', 'h']);
  // Two gaps, and one of a single line. A line that is marked or changed is there all the same.
  drawCode(el, { lines, skip: [1, 3, 4, 5, 8], mark: [4] });
  expect(there()).toEqual(['\u22ee1 line not shown', '2b\n', '\u22ee1 line not shown', '4Line 4, marked: d\n', '\u22ee1 line not shown', '6f\n', '7g\n', '\u22ee1 line not shown']);
  // Without them every line is back in the element it had.
  drawCode(el, { lines });
  expect(there()).toEqual(lines.map((line, i) => i + 1 + line + '\n'));
  expect([...must(el.querySelector('code')).children]).toEqual(rows);
  expect(el.querySelector('[data-gap]')).toBeNull();
  // The signs of a unified difference count as well.
  expect(all(mounted({ language: 'diff', lines: [' a', ' b', '-c', '+d', ' e'], skip: [1, 2, 3, 4, 5] }), '.listing-line:not([hidden]) .listing-text').map((text) => text.textContent)).toEqual([
    '2 lines not shown', 'c\n', 'd\n', '1 line not shown',
  ]);
});

test('a line note opens a gap at its source line and Copy still gives the complete file', () => {
  const writeText = clipboard();
  const source: CodeItem = {
    lines: ['def double(n):', '    x = n', '    x *= 2', '    return x', 'print(double(4))'],
    start: 40,
    skip: [2, 3, 4],
  };
  const el = mounted(source);
  const row = lines(el)[2];
  expect(row.hidden).toBe(true);
  const explained: CodeItem = { ...source, notes: [[3, '4 becomes 8']] };
  drawCode(el, explained);
  expect(row.hidden).toBe(false);
  expect(seen(el)[2]).toBe('|42||    x *= 2\n');
  expect(must(row.querySelector('.listing-note')).textContent).toBe('4 becomes 8');
  expect(describeCode(explained).split('\n').slice(1)).toEqual([
    'def double(n):', '(1 line not shown)', '    x *= 2', '  ↳ 4 becomes 8', '(1 line not shown)', 'print(double(4))',
  ]);
  must(el.querySelector('button')).click();
  expect(writeText).toHaveBeenCalledWith(source.lines.join('\n'));
  expect(codeStyles).toMatch(/\.listing-note \{[^}]*user-select: none/);
  drawCode(el, source);
  expect(row.hidden).toBe(true);
  expect(el.querySelector('.listing-note')).toBeNull();
  expect(all(el, '[data-gap] .listing-text').map((text) => text.textContent)).toEqual(['3 lines not shown']);
});

test('a changing note stays plain text and leaves the highlighted source in place', () => {
  const source: CodeItem = { language: 'py', lines: python };
  const el = mounted(source);
  const row = lines(el)[1];
  const keyword = must(row.querySelector('[data-token=keyword]'));
  drawCode(el, { ...source, notes: [[2, 'n < 5 and <b>not markup</b>']] });
  const note = must(row.querySelector<HTMLElement>('.listing-note'));
  expect(note.childElementCount).toBe(0);
  expect(note.textContent).toBe('n < 5 and <b>not markup</b>');
  drawCode(el, { ...source, notes: [[2, 'النتيجة 8']] });
  expect(row.querySelector('.listing-note')).toBe(note);
  expect([note.dir, note.textContent]).toEqual(['auto', 'النتيجة 8']);
  drawCode(el, { ...source, notes: [[4, 'Prints 8']] });
  expect(row.querySelector('.listing-note')).toBeNull();
  expect(must(lines(el)[3].querySelector('.listing-note')).textContent).toBe('Prints 8');
  expect(row.querySelector('[data-token=keyword]')).toBe(keyword);
  expect(all(el, '.listing-text').map((text) => text.textContent).join('')).toBe(python.join('\n') + '\n');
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
  expect(seen(diff)).toEqual(['|||@@ -1,2 +1,2 @@\n', '|1||keep\n', '|2|\u2212|old\n', '||+|new\n', '|3||\n']);
  expect(diff.hasAttribute('data-diff')).toBe(true);
  // Many answers leave that space out. Then no line loses a character.
  expect(seen(mounted({ language: 'diff', lines: ['keep', '-old', '+new'] }))).toEqual(['|1||keep\n', '|2|\u2212|old\n', '||+|new\n']);
  // Lines the answer named count as well.
  expect(seen(mounted({ language: 'diff', lines: [' a', ' b'], add: [2] }))).toEqual(['|1||a\n', '||+|b\n']);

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

test('a line that is very long is drawn as far as it helps, says what is missing, and is copied whole', () => {
  const writeText = clipboard();
  const key = 'key = "' + 'x'.repeat(2000) + '"';
  const el = mounted({ language: 'py', lines: [key, 'n = 1  # one', 'done()'], mark: [1] });
  const [long, after] = lines(el).map((line) => must(line.querySelector('.listing-text')));
  expect(long.textContent).toBe(key.slice(0, lineMost) + '\u2026 1,408 characters not shown\n');
  expect(must(long.querySelector('[data-token=more]')).textContent).toBe('\u2026 1,408 characters not shown');
  // The colors after it are those of the whole line: its text ends where it ends.
  expect(all(after, '[data-token]').map((piece) => [piece.dataset['token'], piece.textContent])).toEqual([['number', '1'], ['comment', '# one']]);
  must(el.querySelector('button')).click();
  expect(writeText).toHaveBeenCalledWith([key, 'n = 1  # one', 'done()'].join('\n'));
  expect(describeCode({ lines: [key] })).toContain('x \u2026 1,408 characters not shown');
  // A few more than that are drawn, since the words for them would take the same room.
  const near = 'x'.repeat(lineMost + 40);
  drawCode(el, { lines: [near] });
  expect(must(lines(el)[0].querySelector('.listing-text')).textContent).toBe(near + '\n');
  // An emoji of several parts is not taken apart.
  const family = '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}';
  drawCode(el, { lines: [family.repeat(200)] });
  expect(must(lines(el)[0].querySelector('.listing-text')).textContent).toMatch(new RegExp(`^(?:${family}){75}\u2026 `));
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

test('a line that is not shown whole can be copied whole, with nothing to name in the head', async () => {
  const writeText = clipboard();
  const long = 'x'.repeat(2000);
  const el = mounted({ lines: [long] });
  expect(must(el.querySelector('.listing-text')).textContent?.length).toBeLessThan(long.length);
  expect(must(el.querySelector<HTMLElement>('.listing-head')).hidden).toBe(false);
  const copy = must(el.querySelector('button'));
  expect(copy.hidden).toBe(false);
  copy.click();
  expect(writeText).toHaveBeenCalledWith(long);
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
  expect(seen(el)).toEqual(['|1||let a = 1\n', '||+|let b = 2\n', '*|2||let c = 3\n']);
  expect(lines(el).map((line) => must(line.querySelector('.listing-said')).textContent)).toEqual(['', 'Added line: ', 'Line 2, marked: ']);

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

test('a line too long for the page goes on below, further in than it starts, and nothing scrolls', () => {
  const el = mounted({ language: 'bash', lines: ['a', '    b c', ' '.repeat(30) + 'd', '  ' + 'e'.repeat(40) + ' f', 'g'.repeat(40), '$ h --all --' + 'i'.repeat(30)] });
  const texts = all(el, '.listing-text');
  // In past its own indent, but never so far that a phone has no room left.
  expect(texts.map((text) => text.style.getPropertyValue('--hang'))).toEqual(['2ch', '6ch', '12ch', '4ch', '2ch', '2ch']);
  // Only a long word that follows an indent has to break where the line ends.
  expect(texts.map((text) => text.hasAttribute('data-split'))).toEqual([false, false, false, true, false, false]);
  // A flag stays whole, unless it has no room on a line of its own.
  expect(all(el, '[data-token=flag]').map((flag) => flag.hasAttribute('data-whole'))).toEqual([true, false]);
  // A line drawn again gets the indent it has now.
  drawCode(el, { language: 'bash', lines: ['  a'] });
  expect(all(el, '.listing-text').map((text) => text.style.getPropertyValue('--hang'))).toEqual(['4ch']);
  expect(el.querySelector('[tabindex]')).toBeNull();
  expect(codeStyles).toMatch(/\.listing pre \{[^}]*white-space: pre-wrap; overflow-wrap: anywhere;/);
  expect(codeStyles).toMatch(/\.listing-text \{[^}]*text-indent: calc\(-1 \* var\(--hang, 2ch\)\)/);
  expect(codeStyles).not.toMatch(/overflow: auto|mask-image|sticky/);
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
    'TypeScript code. 3 lines. Line 10, removed. 1 line added after line 10, marked.\na\nb\nc'
  );
  expect(describeCode({ language: 'diff', lines: [' keep', '-old', '+new'] })).toBe(
    'Diff. 3 lines. Line 2, removed. 1 line added after line 2.\nkeep\nold\nnew'
  );
  expect(describeCode({ lines: ['a', 'b', 'c', 'd', 'e'], add: [1, 2, 4, 5], mark: [5] })).toMatch(
    /^Code\. 5 lines\. 2 lines added before line 1\. 1 line added after line 1\. 1 line added after line 1, marked\.\n/
  );
  expect(describeCode({ lines: ['a', 'b'], add: [1, 2] })).toMatch(/^Code\. 2 lines\. 2 lines added\.\n/);
});

test('the largest listing, of lines of every kind of character, is drawn and drawn again', () => {
  const big = Array.from({ length: 80 }, (_, i) => (i % 2 ? '"\u{1f6eb}\u05e9' : '/* ') + 'x'.repeat(596));
  const el = mounted({ language: 'ts', lines: big, mark: [80] });
  expect(lines(el)).toHaveLength(80);
  expect(must(lines(el)[79].querySelector('.listing-text')).textContent).toBe(big[79] + '\n');
  expect(() => drawCode(el, { language: 'html', lines: big.map((line) => '<' + line.slice(1)) })).not.toThrow();
  expect(() => drawCode(el, { language: 'x'.repeat(24), lines: [''], mark: [1], add: [1], start: 999999 })).not.toThrow();
  expect(seen(el)).toEqual(['*||+|\n']);
});

test('styles keep to the view, to the colors of the theme, and to the reader', () => {
  // Every rule is inside the view. At-rules hold rules that are.
  const rules = codeStyles.replace(/\/\*.*?\*\//gs, '');
  for (const [, selector] of rules.matchAll(/(?:^|[}{])\s*([^{}@]+?)\s*\{/g))
    for (const part of selector.replace(/\([^)]*\)/g, '').split(',')) expect(part.trim()).toMatch(/^\.tp-answer-ui-view /);
  const used = new Set([...codeStyles.matchAll(/var\((--tp-[\w-]+)/g)].map(([, name]) => name));
  for (const name of used) expect(name).toMatch(/^--tp-answer-ui-(ink|paper|signal|mark|muted|tint|line|good|warn|bad|info|mono|sans|radius)-used$/);
  expect(codeStyles).toMatch(/\.listing pre \{[^}]*font-family: var\(--tp-answer-ui-mono-used\)/);
  expect(codeStyles).toMatch(/\.listing-note \{[^}]*font-family: var\(--tp-answer-ui-sans-used\)/);
  // The four that a host may not have set come with a color to fall back on.
  for (const [, tone, rest] of codeStyles.matchAll(/var\(--tp-answer-ui-(good|warn|bad|info)-used(.)/g)) expect([tone, rest]).toEqual([tone, ',']);
  expect(codeStyles).toContain('@media (forced-colors: active)');
  // Nothing moves unless the reader lets it.
  const [still, moving] = codeStyles.split('@media (prefers-reduced-motion: no-preference)');
  expect(still).not.toMatch(/transition|animation/);
  expect(moving).toContain('transition');
  expect(codeStyles).not.toMatch(/url\(|@import|expression\(/);
});
