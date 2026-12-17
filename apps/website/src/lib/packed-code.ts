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

/** The lines `packCodeLines` was given. */
export function unpackCodeLines(
  packed: Pick<PackedCode, 'styles' | 'text' | 'runs'>
): CodeToken[][] {
  let at = 0;
  return packed.runs.split(' ').map((run, index) => {
    if (index) at += 1; // Skip the line break between runs.
    return Array.from(run.matchAll(/([a-zA-Z])(\d*)/g), ([, letter, digits]) => {
      const length = digits ? Number(digits) : 1;
      const style = LETTERS.indexOf(letter);
      const text = packed.text.slice(at, at + length);
      at += length;
      return { style: style === 0 ? null : packed.styles[style - 1], text };
    });
  });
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
  const lines = unpackCodeLines(packed).map(
    (line) =>
      packed.line +
      line
        .map(({ style, text }) =>
          style === null
            ? escape(text)
            : `<span style="${style}">${escape(text)}</span>`
        )
        .join('') +
      '</span>'
  );
  return packed.open + lines.join('\n') + packed.close;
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
