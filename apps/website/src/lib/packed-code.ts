/**
 * Highlighted code, in the form it crosses to the browser.
 *
 * A highlighter wraps every token in `<span style="…">`. Serialized into a
 * page that markup is about thirteen times the size of the source it colours,
 * and a docs page carries it for each file of its example. The same code is
 * exactly described by its text, the handful of distinct styles, and which
 * style each run of characters takes, so that is what is sent; the browser
 * rebuilds the markup, character for character, when it renders the block.
 *
 * Browser-safe and dependency-free: the client bundle imports this module.
 */
export interface PackedCode {
  /** Markup before the first line. */
  readonly open: string;
  /** Markup after the last line. */
  readonly close: string;
  /** Opening tag of every line; each line closes with `</span>`. */
  readonly line: string;
  /** The distinct `style` attribute values, in order of first use. */
  readonly styles: readonly string[];
  /** The original unescaped code, including line breaks for plain rendering. */
  readonly text: string;
  /**
   * One group per line, separated by spaces. A group is a sequence of tokens:
   * a letter naming the style and the token's length in UTF-16 units, the
   * length omitted when it is 1. `a` is text with no element around it.
   */
  readonly runs: string;
}

/** One token of a line: `style` is null for text with no element around it. */
export interface CodeToken {
  readonly style: string | null;
  readonly text: string;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Null when the lines use more styles than a run can name. */
export function packCodeLines(
  lines: readonly (readonly CodeToken[])[]
): Pick<PackedCode, 'styles' | 'text' | 'runs'> | null {
  const styles: string[] = [];
  const letters = new Map<string, string>();
  let text = '';
  const runs: string[] = [];
  for (const line of lines) {
    if (runs.length) text += '\n';
    let run = '';
    for (const token of line) {
      if (!token.text) return null;
      let letter = LETTERS[0];
      if (token.style !== null) {
        const known = letters.get(token.style);
        if (known) letter = known;
        else {
          if (styles.length + 1 >= LETTERS.length) return null;
          styles.push(token.style);
          letter = LETTERS[styles.length];
          letters.set(token.style, letter);
        }
      }
      run += token.text.length === 1 ? letter : letter + token.text.length;
      text += token.text;
    }
    runs.push(run);
  }
  return { styles, text, runs: runs.join(' ') };
}

/** How React writes text into server markup. */
export function escapeLikeReact(text: string): string {
  return text.replace(
    /["&'<>]/g,
    (character) =>
      ({
        '"': '&quot;',
        '&': '&amp;',
        "'": '&#x27;',
        '<': '&lt;',
        '>': '&gt;',
      }[character] as string)
  );
}

/** How Shiki's `codeToHtml` writes text. */
function escapeLikeShiki(text: string): string {
  return text.replace(/[&<]/g, (character) =>
    character === '&' ? '&#x26;' : '&#x3C;'
  );
}

// Read each style letter and its optional decimal length once. The Code tab
// can request many files in one tap, so let the HTML renderer skip creating
// a match array and an intermediate object for each token.
function readRuns(
  { runs, text }: Pick<PackedCode, 'runs' | 'text'>,
  newline: () => void,
  token: (style: number, value: string) => void
) {
  let at = 0;
  for (let i = 0; i < runs.length;) {
    const letter = runs[i++];
    if (letter === ' ') {
      newline();
      at++;
      continue;
    }
    let length = 0;
    while (i < runs.length) {
      const digit = runs.charCodeAt(i) - 48;
      if (digit < 0 || digit > 9) break;
      length = length * 10 + digit;
      i++;
    }
    const end = at + (length || 1);
    token(LETTERS.indexOf(letter), text.slice(at, end));
    at = end;
  }
}

/** The lines `packCodeLines` was given. */
export function unpackCodeLines(
  packed: Pick<PackedCode, 'styles' | 'text' | 'runs'>
): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  readRuns(
    packed,
    () => lines.push([]),
    (style, text) =>
      lines[lines.length - 1].push({
        style: style === 0 ? null : packed.styles[style - 1],
        text,
      })
  );
  return lines;
}

export function unpackCode(
  packed: PackedCode,
  escape: (text: string) => string,
  highlight = true
): string {
  // A single preformatted grid item preserves line breaks and padding
  // without decoding tokens or laying out a grid row for every line.
  if (!highlight)
    return packed.open + packed.line + escape(packed.text) + '</span>' + packed.close;
  const tags = packed.styles.map((style) => `<span style="${style}">`);
  let html = packed.open + packed.line;
  readRuns(
    packed,
    () => {
      html += '</span>\n' + packed.line;
    },
    (style, text) => {
      const value = escape(text);
      html += style === 0 ? value : tags[style - 1] + value + '</span>';
    }
  );
  return html + '</span>' + packed.close;
}

const SHIKI_BLOCK = /^(<pre [^>]*><code>)([\s\S]*)(<\/code><\/pre>)$/;
const SHIKI_LINE =
  /^<span class="line">((?:<span style="[^"]*">[^<]*<\/span>)*)<\/span>$/;
const SHIKI_TOKEN = /<span style="([^"]*)">([^<]*)<\/span>/g;

/**
 * Pack the markup `codeToHtml` returns. Anything else, and any markup that
 * would not come back identical, is returned as it was given.
 */
export function packShikiHtml(html: string): PackedCode | string {
  const block = SHIKI_BLOCK.exec(html);
  if (!block) return html;
  const lines: CodeToken[][] = [];
  for (const source of block[2].split('\n')) {
    const line = SHIKI_LINE.exec(source);
    if (!line) return html;
    lines.push(
      Array.from(line[1].matchAll(SHIKI_TOKEN), ([, style, text]) => ({
        style,
        text: text.replace(/&#x3C;/g, '<').replace(/&#x26;/g, '&'),
      }))
    );
  }
  const packedLines = packCodeLines(lines);
  if (!packedLines) return html;
  const packed: PackedCode = {
    open: block[1],
    close: block[3],
    line: '<span class="line">',
    ...packedLines,
  };
  return unpackShikiHtml(packed) === html ? packed : html;
}

export function unpackShikiHtml(packed: PackedCode | string): string {
  return typeof packed === 'string'
    ? packed
    : unpackCode(packed, escapeLikeShiki);
}
