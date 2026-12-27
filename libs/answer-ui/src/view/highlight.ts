// Light coloring for a listing: strings, comments, numbers and the keywords of
// common languages. It is no parser. Each rule looks at a place once and takes
// what it finds or nothing, so the work grows with the length of the text and
// with nothing else. The pieces it gives back are the text it was given.

/** What a piece of a line is, for its color. Plain text is none. */
export type TokenKind =
  | 'keyword'
  | 'string'
  | 'number'
  | 'comment'
  | 'name'
  | 'command'
  | 'flag'
  | 'prompt'
  | 'output';
export type Token = readonly [kind: TokenKind | '', text: string];

/**
 * Something to find at a place. With `close` it runs to that text, on this
 * line or a later one. `to` names the rules that apply after it.
 */
type Rule = readonly [kind: TokenKind | '', at: RegExp, close?: string, to?: string];
interface Grammar {
  /** The rules to begin with are under the empty name. */
  readonly rules: Readonly<Record<string, readonly Rule[]>>;
  readonly words?: ReadonlySet<string>;
  /** Keywords in capitals or not, as in SQL. */
  readonly fold?: boolean;
  /** Every line begins with the first rules again. */
  readonly each?: boolean;
}
interface State {
  mode: string;
  /** What a line ended in the middle of, and what ends it. */
  open?: readonly [TokenKind | '', string];
}

const set = (words: string) => new Set(words.split(' '));
// A text without its end goes on to the end of the line.
const double: Rule = ['string', /"(?:[^"\\]|\\.)*"?/y];
const single: Rule = ['string', /'(?:[^'\\]|\\.)*'?/y];
/** One character, so that the mark of a lifetime in Rust opens nothing. */
const char: Rule = ['string', /'(?:[^'\\]|\\[^']{1,9})'/y];
const number: Rule = [
  'number',
  /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)\w*/y,
];
const space: Rule = ['', /\s+/y];
const word: Rule = ['', /[A-Za-z_$][\w$]*/y];
const hash: Rule = ['comment', /#.*/y];
const slashes: Rule = ['comment', /\/\/.*/y];
const block: Rule = ['comment', /\/\*/y, '*/'];
const tag: Rule = ['name', /@[A-Za-z_][\w.]*/y];
const long: Rule = ['string', /"""/y, '"""'];

// Languages with braces, whose comments begin with two slashes or a slash and a star.
const braces = (words: string, ...more: Rule[]): Grammar => ({
  rules: { '': [space, slashes, block, ...more, double, number, word] },
  words: set(words),
});
const script =
  'break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof new return super switch this throw try typeof var void while with yield let static async await of null undefined true false';
const typed =
  script +
  ' type interface enum implements namespace declare abstract readonly private protected public as is keyof infer satisfies any unknown never string number boolean object symbol bigint';
const template: Rule = ['string', /`/y, '`'];
const js = braces(script, template, single, tag);
const ts = braces(typed, template, single, tag);
const c =
  'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while NULL true false bool';
// Before the white space rule, which would take the indent of the line.
const directive: Rule = ['keyword', /^\s*#\s*[A-Za-z]+/y];
const python: Grammar = {
  rules: {
    '': [
      space,
      hash,
      ['string', /[rbfuRBFU]{0,2}"""/y, '"""'],
      ['string', /[rbfuRBFU]{0,2}'''/y, "'''"],
      ['string', /[rbfuRBFU]{0,2}"(?:[^"\\]|\\.)*"?/y],
      ['string', /[rbfuRBFU]{0,2}'(?:[^'\\]|\\.)*'?/y],
      tag,
      number,
      word,
    ],
  },
  words: set(
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'
  ),
};
const ruby: Grammar = {
  rules: { '': [space, hash, double, single, number, ['', /[A-Za-z_][\w]*[?!]?/y]] },
  words: set(
    'alias and begin break case class def defined? do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield require'
  ),
};
const json: Grammar = {
  rules: {
    '': [
      space,
      slashes,
      block,
      // A text before a colon is the name of a value.
      ['name', /"(?:[^"\\]|\\.)*"(?=\s*:)/y],
      double,
      ['number', /-?\d[\d.]*(?:[eE][+-]?\d+)?/y],
      word,
    ],
  },
  words: set('true false null'),
};
const sql: Grammar = {
  rules: { '': [space, ['comment', /--.*/y], block, single, double, number, word] },
  words: set(
    'select from where and or not null is in like between join inner left right full outer cross on as group by order having limit offset insert into values update set delete create table view index drop alter add column primary key foreign references unique default constraint distinct union all exists case when then else end asc desc with recursive returning over partition begin commit rollback transaction if int integer bigint smallint serial text varchar char boolean date timestamp numeric decimal float real true false using explain analyze grant revoke database schema trigger function returns declare'
  ),
  fold: true,
};
const markup: Grammar = {
  rules: {
    '': [
      ['comment', /<!--/y, '-->'],
      ['', /<\/?(?=[A-Za-z])/y, undefined, 'open'],
      ['', /[^<]+/y],
    ],
    open: [['keyword', /[A-Za-z][\w:.-]*/y, undefined, 'tag']],
    // Inside a tag, which may go on over several lines.
    tag: [
      space,
      double,
      single,
      ['', /\/?>/y, undefined, ''],
      ['name', /[^\s"'=<>/]+/y],
    ],
  },
};
const css: Grammar = {
  rules: {
    '': [
      // Not in the middle of a line, where an address has two slashes.
      ['comment', /^\s*\/\/.*/y],
      space,
      block,
      double,
      single,
      ['keyword', /@[\w-]+/y],
      // `color: red` and not `a:hover`.
      ['name', /-{0,2}[A-Za-z_][\w-]*(?=\s*:\s)/y],
      ['number', /#[\da-fA-F]{3,8}\b|-?(?:\d+\.?\d*|\.\d+)[a-zA-Z%]*/y],
      ['', /-{0,2}[A-Za-z_][\w-]*/y],
    ],
  },
};
// A word of a value, which may hold a number sign, a colon or a dot.
const bare: Rule = ['', /[^\s,[\]{}"'#][^\s,[\]{}]*/y];
const amount: Rule = ['number', /[-+]?\d[\d_.]*(?:[eE][+-]?\d+)?(?=[\s,\]}]|$)/y];
const value: Rule[] = [space, hash, double, single, amount, bare];
const yaml: Grammar = {
  rules: {
    // Up to the name of a value, which is looked for once on a line.
    '': [
      space,
      ['', /-(?=\s|$)/y],
      hash,
      ['name', /[^\s#:'"{[&*!|>-][^#:]*?(?=:(?:\s|$))/y, undefined, 'value'],
      ...value.slice(2).map(([kind, at]): Rule => [kind, at, undefined, 'value']),
      // Where no name begins at one of these, none does after it. Looked for again, it would read a long line once for each.
      ['', /[\]},]/y, undefined, 'value'],
    ],
    value,
  },
  words: set('true false null yes no on off ~'),
  fold: true,
  each: true,
};
/** TOML, INI and files of `NAME=value`. */
const settings: Grammar = {
  rules: {
    '': [
      ['keyword', /^\s*\[[^\]]*\]*/y],
      ['name', /^\s*[\w.-]+(?=\s*=)/y],
      ['comment', /^\s*;.*/y],
      space,
      hash,
      long,
      double,
      single,
      amount,
      bare,
    ],
  },
  words: set('true false'),
};
// A word of a command line. A dash or a number sign inside it is part of it,
// so a flag and a comment are found only where a word could begin.
const shellWord = /[^\s"'`|&;()<>#$\\-][^\s"'`|&;()<>$\\]*/y;
const variable: Rule = ['name', /\$\{[^}]*\}?|\$[A-Za-z_]\w*|\$[\d@#?*!$-]/y];
const shellText: Rule[] = [space, hash, double, ['string', /'[^']*'?/y], variable];
const shell: Grammar = {
  rules: {
    // Where a command is expected.
    '': [
      ...shellText,
      // Setting a variable leaves the command still to come.
      ['', /[A-Za-z_]\w*=[^\s"'`|&;()<>$\\]*/y],
      ['keyword', /(?:if|then|else|elif|do|while|until|time|sudo|exec)(?=\s|$)/y],
      ['keyword', /(?:fi|done|esac|for|case|in|function|select|export|local|return)(?=[\s;]|$)/y, undefined, 'rest'],
      ['command', shellWord, undefined, 'rest'],
    ],
    rest: [
      ...shellText,
      ['', /\d*[<>]+&?\d*/y],
      ['', /\|\||&&|[|;&(]|`/y, undefined, ''],
      ['flag', /--?[A-Za-z\d][\w-]*/y],
      ['', shellWord],
    ],
  },
};
const docker: Grammar = {
  rules: {
    '': [
      ['keyword', /^\s*(?:FROM|RUN|CMD|LABEL|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL)(?=\s)/iy],
      ...shellText,
      ['flag', /--?[A-Za-z\d][\w-]*/y],
      ['', shellWord],
    ],
  },
  words: set('AS as'),
};
const patch: Grammar = {
  rules: {
    '': [
      ['comment', /^(?:diff |index |--- |\+\+\+ |\\ ).*/y],
      ['keyword', /^@@.*?@@/y],
      ['', /.+/y],
    ],
  },
};

type Look = 'terminal' | 'diff';
/** A name to show, the rules, and what a model may call it. */
const known = new Map<string, readonly [name: string, rules?: Grammar, look?: Look]>();
for (const [name, rules, called, look] of [
  ['JavaScript', js, 'js javascript mjs cjs node'],
  ['TypeScript', ts, 'ts typescript mts cts'],
  ['JSX', js, 'jsx'],
  ['TSX', ts, 'tsx'],
  ['Python', python, 'py python python3'],
  ['JSON', json, 'json jsonc json5'],
  ['HTML', markup, 'html htm xhtml vue svelte'],
  ['XML', markup, 'xml svg xsl plist'],
  ['CSS', css, 'css'],
  ['SCSS', css, 'scss sass less'],
  ['SQL', sql, 'sql postgres postgresql psql mysql sqlite plsql tsql'],
  ['Shell', shell, 'sh shell bash zsh fish ksh', 'terminal'],
  ['PowerShell', shell, 'powershell pwsh ps1', 'terminal'],
  ['Terminal', shell, 'console terminal shell-session shellsession sh-session session cmd bat', 'terminal'],
  ['C', braces(c, directive, char), 'c h'],
  [
    'C++',
    braces(
      c +
        ' class namespace template typename public private protected virtual override final new delete this throw try catch using operator friend constexpr nullptr explicit mutable noexcept',
      directive,
      char
    ),
    'cpp c++ cc cxx hpp',
  ],
  [
    'Java',
    braces(
      'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws transient try void volatile while var record sealed permits yield null true false',
      long,
      char,
      tag
    ),
    'java',
  ],
  [
    'C#',
    braces(
      'abstract as base bool break byte case catch char class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sealed short sizeof static string struct switch this throw true try typeof uint ulong using var virtual void volatile while async await record get set init yield when where',
      directive,
      long,
      char
    ),
    'cs csharp c#',
  ],
  [
    'Go',
    braces(
      'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false iota string int int64 int32 float64 bool byte rune error any',
      template,
      char
    ),
    'go golang',
  ],
  [
    'Rust',
    braces(
      'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while',
      char
    ),
    'rust rs',
  ],
  [
    'Swift',
    braces(
      'associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch false is nil super self Self throw throws true try async await actor some any',
      long,
      tag
    ),
    'swift',
  ],
  [
    'Kotlin',
    braces(
      'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias val var when while by catch constructor finally import init override private protected public internal open abstract data sealed companion suspend lateinit inline enum annotation',
      long,
      char,
      tag
    ),
    'kotlin kt kts',
  ],
  [
    'PHP',
    braces(
      'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty extends final finally fn for foreach function global if implements include include_once instanceof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield true false null',
      hash,
      single
    ),
    'php',
  ],
  ['Ruby', ruby, 'ruby rb'],
  ['YAML', yaml, 'yaml yml'],
  ['TOML', settings, 'toml'],
  ['INI', settings, 'ini conf cfg properties env dotenv'],
  ['Dockerfile', docker, 'dockerfile docker'],
  ['Diff', patch, 'diff patch', 'diff'],
  // No language at all, and no name to show for it.
  ['', undefined, 'text txt plain plaintext none'],
] as const)
  for (const key of called.split(' ')) known.set(key, [name, rules, look]);

/** How a listing is named and drawn, from what the answer calls its language. */
export function languageOf(written = '') {
  const [name, rules, look] = known.get(written.trim().toLowerCase()) ?? [written.trim()];
  return { name, rules, look };
}

/** Find the pieces of one line. */
function scan(line: string, { rules, words, fold }: Grammar, state: State): Token[] {
  const found: Token[] = [];
  let plain = '';
  const add = (kind: TokenKind | '', text: string) => {
    if (!kind) plain += text;
    else {
      if (plain) found.push(['', plain]);
      plain = '';
      found.push([kind, text]);
    }
  };
  let i = 0;
  if (state.open) {
    const [kind, close] = state.open;
    const end = line.indexOf(close);
    i = end < 0 ? line.length : end + close.length;
    if (end >= 0) state.open = undefined;
    add(kind, line.slice(0, i));
  }
  next: while (i < line.length) {
    for (const [kind, at, close, to] of rules[state.mode] ?? []) {
      at.lastIndex = i;
      let text = at.exec(line)?.[0];
      if (!text) continue;
      if (close !== undefined) {
        const end = line.indexOf(close, i + text.length);
        text = line.slice(i, end < 0 ? undefined : end + close.length);
        if (end < 0) state.open = [kind, close];
      }
      const key = !kind && words?.has(fold ? text.toLowerCase() : text);
      add(key ? 'keyword' : kind, text);
      i += text.length;
      if (to !== undefined) state.mode = to;
      continue next;
    }
    plain += line[i++];
  }
  if (plain) found.push(['', plain]);
  return found;
}

// `$`, the mark of zsh and of newer shells, a name and a folder before one of
// those, a number sign after such a name, or a drive of Windows. A lone `>`
// is no prompt: package scripts print lines that begin with one.
const prompt =
  /^(?:\([\w.-]+\) ?)?(?:[^\s$#%❯]{0,60}[$❯]|%|[^\s#@:~]*[@:~][^\s#]*#|(?:PS )?[A-Za-z]:\\[^>]{0,80}>)(?= |$)/;

/** Command lines. Where some begin with a prompt, the others were printed. */
function session(lines: readonly string[]): Token[][] {
  const prompted = lines.some((line) => prompt.test(line));
  const state: State = { mode: '' };
  // The line before ended in a backslash, so the command goes on.
  let more = false;
  return lines.map((line) => {
    const mark = prompted ? prompt.exec(line)?.[0] ?? '' : '';
    if (prompted && !mark && !more) return line ? [['output', line]] : [];
    if (!more) state.mode = '';
    more = line.endsWith('\\');
    const typed = scan(line.slice(mark.length), shell, state);
    return mark ? [['prompt', mark], ...typed] : typed;
  });
}

/**
 * The pieces of every line of a listing, in its language. A language this
 * does not know gets one plain piece for each line.
 */
export function highlight(lines: readonly string[], language?: string): Token[][] {
  const { rules, look } = languageOf(language);
  if (!rules) return lines.map((line) => (line ? [['', line]] : []));
  if (look === 'terminal') return session(lines);
  const state: State = { mode: '' };
  return lines.map((line) => {
    if (rules.each) state.mode = '';
    return scan(line, rules, state);
  });
}
