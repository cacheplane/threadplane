import { expect, test } from 'vitest';
import { highlight, languageOf } from './highlight';

/** The pieces of each line as `kind(text)`, and plain text as it is. */
const pieces = (language: string, ...lines: string[]) =>
  highlight(lines, language).map((line) => line.map(([kind, text]) => (kind ? `${kind}(${text})` : text)).join('|'));

test('names a language however the answer wrote it', () => {
  const named = (written?: string) => languageOf(written).name;
  expect(['ts', ' TypeScript ', 'TSX', 'js', 'node', 'py', 'Python3', 'c++', 'C#', 'golang', 'rs', 'yml', 'jsonc'].map(named)).toEqual(
    ['TypeScript', 'TypeScript', 'TSX', 'JavaScript', 'JavaScript', 'Python', 'Python', 'C++', 'C#', 'Go', 'Rust', 'YAML', 'JSON']
  );
  // One it does not know keeps the name it was given, and is not colored.
  expect(languageOf(' COBOL ')).toEqual({ name: 'COBOL', rules: undefined, look: undefined });
  expect(pieces('cobol', 'MOVE "A" TO B.', '')).toEqual(['MOVE "A" TO B.', '']);
  // No language is no name.
  for (const none of [undefined, '', ' ', 'text', 'plain', 'none']) expect(named(none)).toBe('');
  expect(pieces('text', 'if "x" // y')).toEqual(['if "x" // y']);
  // A name of something every object has is not a language.
  for (const key of ['constructor', 'toString', '__proto__']) expect(languageOf(key).rules).toBeUndefined();
  expect(['bash', 'sh', 'zsh', 'console', 'shell-session', 'pwsh'].map((l) => languageOf(l).look)).toEqual(Array(6).fill('terminal'));
  expect(['diff', 'patch'].map((l) => languageOf(l).look)).toEqual(['diff', 'diff']);
  expect(languageOf('ts').look).toBeUndefined();
});

test('colors TypeScript, and what a line leaves open goes on in the next', () => {
  expect(pieces('ts', 'const n: number = 0x1f; // hex', 'let s = `a ${n}', 'b` + "q\\"" + \'x\'', '/* open', 'still */ return @Input() x')).toEqual([
    'keyword(const)| n: |keyword(number)| = |number(0x1f)|; |comment(// hex)',
    'keyword(let)| s = |string(`a ${n})',
    'string(b`)| + |string("q\\"")| + |string(\'x\')',
    'comment(/* open)',
    'comment(still */)| |keyword(return)| |name(@Input)|() x',
  ]);
  // A keyword inside a longer word is not one, and neither is one in a text.
  expect(pieces('js', 'format(iffy, "if") // for')).toEqual(['format(iffy, |string("if")|) |comment(// for)']);
  // A text without its end stops at the end of its line.
  expect(pieces('js', 'a = "open', 'b = 1')).toEqual(['a = |string("open)', 'b = |number(1)']);
});

test('colors Python', () => {
  expect(pieces('py', 'def f(n):  # doubles', '    """Doc', '    more""" ', "    return f'{n}' if n else None", '@cache')).toEqual([
    'keyword(def)| f(n):  |comment(# doubles)',
    '    |string("""Doc)',
    'string(    more""")| ',
    "    |keyword(return)| |string(f'{n}')| |keyword(if)| n |keyword(else)| |keyword(None)",
    'name(@cache)',
  ]);
});

test('colors JSON, markup and style sheets', () => {
  expect(pieces('json', '{ "name": "a:b", "n": -1.5e3, "ok": true, "none": null }')).toEqual([
    '{ |name("name")|: |string("a:b")|, |name("n")|: |number(-1.5e3)|, |name("ok")|: |keyword(true)|, |name("none")|: |keyword(null)| }',
  ]);
  expect(pieces('html', '<a href="x" class=\'y\' hidden>Text &amp; more</a><!-- note', '--> <br/>', '<div', '  id="main">')).toEqual([
    '<|keyword(a)| |name(href)|=|string("x")| |name(class)|=|string(\'y\')| |name(hidden)|>Text &amp; more</|keyword(a)|>|comment(<!-- note)',
    'comment(-->)| <|keyword(br)|/>',
    '<|keyword(div)',
    '  |name(id)|=|string("main")|>',
  ]);
  // A sign of comparison in a text is no tag.
  expect(pieces('html', 'a < b and c > d')).toEqual(['a < b and c > d']);
  expect(pieces('css', '@media (min-width: 320px) {', '  a:hover { color: #1d5fc4; margin: 0 1.5rem; --gap: 4px }', '  /* note */ background: url("x.png");')).toEqual([
    'keyword(@media)| (|name(min-width)|: |number(320px)|) {',
    '  a:hover { |name(color)|: |number(#1d5fc4)|; |name(margin)|: |number(0)| |number(1.5rem)|; |name(--gap)|: |number(4px)| }',
    '  |comment(/* note */)| |name(background)|: url(|string("x.png")|);',
  ]);
});

test('colors SQL in capitals or not', () => {
  expect(pieces('sql', 'SELECT a.icao, COUNT(*) AS n FROM flights f -- note', "where f.at >= '2024-06-01' LIMIT 10;")).toEqual([
    'keyword(SELECT)| a.icao, COUNT(*) |keyword(AS)| n |keyword(FROM)| flights f |comment(-- note)',
    "keyword(where)| f.at >= |string('2024-06-01')| |keyword(LIMIT)| |number(10)|;",
  ]);
});

test('colors a script: the command, its flags, and what it reads', () => {
  expect(
    pieces(
      'bash',
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'for env in staging prod; do',
      '  echo "Deploying $env" | tee -a out.log && FOO=1 kubectl apply -f "k8s/$env.yaml" --namespace=$env',
      'done',
      'curl -s https://example.com/a-b#c \\',
      '  --header "x: y"'
    )
  ).toEqual([
    'comment(#!/usr/bin/env bash)',
    'command(set)| |flag(-euo)| pipefail',
    'keyword(for)| env in staging prod; |keyword(do)',
    '  |command(echo)| |string("Deploying $env")| | |command(tee)| |flag(-a)| out.log && FOO=1 |command(kubectl)| apply |flag(-f)| |string("k8s/$env.yaml")| |flag(--namespace)|=|name($env)',
    'keyword(done)',
    // A dash or a number sign inside a word is part of the word.
    'command(curl)| |flag(-s)| https://example.com/a-b#c \\',
    '  |flag(--header)| |string("x: y")',
  ]);
  expect(pieces('powershell', 'Get-ChildItem -Recurse | Select-Object -First 5')).toEqual([
    'command(Get-ChildItem)| |flag(-Recurse)| | |command(Select-Object)| |flag(-First)| 5',
  ]);
});

test('in a session, lines without a prompt are what was printed', () => {
  expect(
    pieces(
      'console',
      '$ git status --short',
      ' M src/retry.ts',
      '',
      '(venv) me@host:~/app$ npm test -- --run',
      '> vitest',
      'root@box:/# ls -la',
      'PS C:\\Users\\me> dir',
      '% echo hi',
      '\u276f ls \\',
      '  -la',
      '# Heading of a file'
    )
  ).toEqual([
    'prompt($)| |command(git)| status |flag(--short)',
    'output( M src/retry.ts)',
    '',
    'prompt((venv) me@host:~/app$)| |command(npm)| test -- |flag(--run)',
    // Package scripts print lines that begin with this sign.
    'output(> vitest)',
    'prompt(root@box:/#)| |command(ls)| |flag(-la)',
    'prompt(PS C:\\Users\\me>)| |command(dir)',
    'prompt(%)| |command(echo)| hi',
    'prompt(\u276f)| |command(ls)| \\',
    // The command went on.
    '  |flag(-la)',
    'output(# Heading of a file)',
  ]);
  // Without any prompt every line is a command.
  expect(pieces('console', 'npm install --save-dev vitest', '# then', 'npm test')).toEqual([
    'command(npm)| install |flag(--save-dev)| vitest',
    'comment(# then)',
    'command(npm)| test',
  ]);
  // Answers write a prompt in a script as well.
  expect(pieces('bash', '$ ls', 'a.txt')).toEqual(['prompt($)| |command(ls)', 'output(a.txt)']);
});

test('colors settings: YAML, TOML and files of names and values', () => {
  expect(
    pieces(
      'yaml',
      'name: CI # note',
      'on:',
      '  - push',
      '  - run: npm ci && npm test',
      'timeout-minutes: 15',
      'url: http://example.com:80/a#b',
      'ok: yes',
      '"quoted key": [1, two, 3.5]'
    )
  ).toEqual([
    'name(name)|: CI |comment(# note)',
    'name(on)|:',
    '  - push',
    '  - |name(run)|: npm ci && npm test',
    'name(timeout-minutes)|: |number(15)',
    // A colon or a number sign inside a word begins nothing.
    'name(url)|: http://example.com:80/a#b',
    'name(ok)|: |keyword(yes)',
    'string("quoted key")|: [|number(1)|, two, |number(3.5)|]',
  ]);
  expect(pieces('toml', '[tool.poetry]', 'name = "app"', 'version = 1.2', 'debug = true # note', '; old')).toEqual([
    'keyword([tool.poetry])',
    'name(name)| = |string("app")',
    'name(version)| = |number(1.2)',
    'name(debug)| = |keyword(true)| |comment(# note)',
    'comment(; old)',
  ]);
  expect(pieces('env', 'API_URL=https://example.com', 'PORT=8080')).toEqual(['name(API_URL)|=https://example.com', 'name(PORT)|=8080']);
  expect(pieces('dockerfile', 'FROM node:22 AS build', 'RUN npm ci --omit=dev')).toEqual([
    'keyword(FROM)| node:22 |keyword(AS)| build',
    'keyword(RUN)| npm ci |flag(--omit)|=dev',
  ]);
});

test('colors the heads of a difference and leaves its lines to the margin', () => {
  expect(pieces('diff', 'diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,4 +1,5 @@ function f()', ' same', '-old', '+new')).toEqual([
    'comment(diff --git a/x b/x)',
    'comment(--- a/x)',
    'comment(+++ b/x)',
    'keyword(@@ -1,4 +1,5 @@)| function f()',
    ' same',
    '-old',
    '+new',
  ]);
});

test('colors the languages with braces by their own words and texts', () => {
  expect(pieces('c', '#include <stdio.h>', "int main(void) { char c = 'a'; return 0; }")).toEqual([
    'keyword(#include)| <stdio.h>',
    "keyword(int)| main(|keyword(void)|) { |keyword(char)| c = |string('a')|; |keyword(return)| |number(0)|; }",
  ]);
  // The mark of a lifetime opens no text.
  expect(pieces('rust', "fn f<'a>(s: &'a str) -> char { 'x' } // life")).toEqual([
    "keyword(fn)| f<'a>(s: &'a str) -> char { |string('x')| } |comment(// life)",
  ]);
  expect(pieces('go', 'func main() { s := `raw', "text`; var r rune = '\\n' }")).toEqual([
    'keyword(func)| main() { s := |string(`raw)',
    "string(text`)|; |keyword(var)| r |keyword(rune)| = |string('\\n')| }",
  ]);
  expect(pieces('java', '@Override public String toString() { return """', '  text"""; }')).toEqual([
    'name(@Override)| |keyword(public)| String toString() { |keyword(return)| |string(""")',
    'string(  text""")|; }',
  ]);
  expect(pieces('kotlin', 'fun f(): Int = 1_000 // c')).toEqual(['keyword(fun)| f(): Int = |number(1_000)| |comment(// c)']);
  expect(pieces('swift', '@MainActor func f() async {}')).toEqual(['name(@MainActor)| |keyword(func)| f() |keyword(async)| {}']);
  expect(pieces('csharp', '#region A', 'var s = "x";')).toEqual(['keyword(#region)| A', 'keyword(var)| s = |string("x")|;']);
  expect(pieces('php', "<?php echo $a . 'b'; # note")).toEqual(["<?php |keyword(echo)| $a . |string('b')|; |comment(# note)"]);
  expect(pieces('ruby', 'def ok?(x) = x.nil? ? "no" : :yes # note')).toEqual([
    'keyword(def)| ok?(x) = x.nil? ? |string("no")| : :yes |comment(# note)',
  ]);
});

test('a line of brackets that close is read once, however long it is', () => {
  // Each looked for the name of a value again, to the end of the line. This took seconds.
  const line = (length: number) => '}]'.repeat(length / 2);
  const start = process.cpuUsage();
  expect(pieces('yaml', line(48_000))).toEqual([line(48_000)]);
  expect(process.cpuUsage(start).user / 1000).toBeLessThan(1000);
  expect(pieces('yaml', '{a: 1}', '- }, b: 2')).toEqual(['{|name(a)|: |number(1)|}', '- |name(}, b)|: |number(2)']);
});

const languages = 'js ts jsx tsx py json html xml css scss sql bash powershell console c cpp java cs go rust swift kotlin php ruby yaml toml ini dockerfile diff text cobol'.split(' ');
// Lines made to trip a rule: nothing closed, signs alone, and odd characters.
const odd = [
  '',
  ' ',
  '"',
  "'",
  '`',
  '/*',
  '*/',
  '<!--',
  '-->',
  '"""',
  "'''",
  '\\',
  '"\\',
  '<',
  '</',
  '<a',
  '$',
  '${',
  '#',
  '--',
  '@',
  ':',
  '- ',
  '[',
  '$ ',
  '> ',
  'a\\',
  '0x',
  '1e',
  '1.2.3',
  '\u{1f6eb} = "\u05e9\u05dc\u05d5\u05dd" // \u4e2d\u6587',
  'e\u0301\u200d\ufe0f\u00a0x',
  'if (a < b && c > d) { return `${a}` /* b */ } // c',
];

test('gives back the text it was given, whatever it is', () => {
  for (const language of languages) {
    const lines = highlight(odd, language);
    expect(lines).toHaveLength(odd.length);
    lines.forEach((line, i) => {
      expect(line.map(([, text]) => text).join('')).toBe(odd[i]);
      // No piece is empty, so no element is.
      for (const [, text] of line) expect(text).not.toBe('');
    });
    // Each line alone too, where nothing is left open before it.
    for (const line of odd) expect(highlight([line], language).flat().map(([, text]) => text).join('')).toBe(line);
  }
});

test('the largest listing of the worst lines is colored at once', () => {
  // The most a listing holds: 80 lines of 600 characters.
  const worst = ['"', "'", '`', ',', '<', '\\', '/', '-', ':', '$', '#x', 'a:', '<a ', '"\\', '{"a":', '1.', ' ', '\u{1f6eb}'];
  // Its own work, whatever else the machine does.
  const from = process.cpuUsage();
  for (const language of languages)
    for (const piece of worst) {
      const line = piece.repeat(Math.floor(600 / piece.length));
      const lines = highlight(Array<string>(80).fill(line), language);
      expect(lines[79].map(([, text]) => text).join('')).toBe(line);
    }
  // 558 such listings. A rule that looked again and again would take minutes.
  expect(process.cpuUsage(from).user / 1000).toBeLessThan(15000);
}, 60_000);
