// @vitest-environment node
import { codeToHtml } from 'shiki';
import { describe, expect, it } from 'vitest';
import {
  escapeLikeReact,
  packCodeLines,
  packShikiHtml,
  unpackCode,
  unpackCodeLines,
  unpackShikiHtml,
} from './packed-code';

const highlight = (source: string, lang = 'tsx') =>
  codeToHtml(source, {
    lang,
    themes: { light: 'github-light', dark: 'tokyo-night' },
  });

const SOURCE = [
  "import { a, b } from './x';",
  '',
  'const html = `<p class="q">${a < b && b > 1 ? \'&amp;\' : "é 🙂"}</p>`;',
  '// a comment with trailing spaces   ',
  'export function f<T>(x: T): T { return x; }',
].join('\n');

describe('packed highlighted code', () => {
  it('decodes long tokens, all style letters and leading and trailing blank lines', () => {
    const lines = [
      [],
      Array.from({ length: 51 }, (_, i) => ({
        style: `color:var(--token-${i})`,
        text: 'x'.repeat(i + 1),
      })),
      [],
    ];
    const packed = packCodeLines(lines);
    if (!packed) throw new Error('lines were not packed');
    expect(unpackCodeLines(packed)).toEqual(lines);
    const html = unpackCode(
      { ...packed, open: '', close: '', line: '<span>' },
      escapeLikeReact
    );
    const expected = lines[1]
      .map(({ style, text }) => `<span style="${style}">${text}</span>`)
      .join('');
    expect(html).toBe(`<span></span>\n<span>${expected}</span>\n<span></span>`);
  });

  it('rebuilds the highlighter markup exactly, from a fraction of its size', async () => {
    const source = Array(20).fill(SOURCE).join('\n');
    const html = await highlight(source);
    const packed = packShikiHtml(html);
    if (typeof packed === 'string') throw new Error('markup was not packed');
    expect(unpackShikiHtml(packed)).toBe(html);
    expect(packed.text).toBe(source);
    expect(packed.runs.split(' ')).toHaveLength(source.split('\n').length);
    expect(JSON.stringify(packed).length).toBeLessThan(html.length / 5);
  });

  it.each(['python', 'json', 'css', 'html', 'markdown', 'text'])(
    'round-trips %s',
    async (lang) => {
      const html = await highlight(SOURCE, lang);
      expect(unpackShikiHtml(packShikiHtml(html))).toBe(html);
    }
  );

  it('returns markup it does not recognise untouched', () => {
    for (const html of [
      'File not found: a/b.ts',
      '<pre><code>plain &amp; escaped</code></pre>',
      '<pre class="shiki"><code><span class="line"><b>x</b></span></code></pre>',
      // An entity the unpacker would write differently cannot round-trip.
      '<pre class="shiki"><code><span class="line"><span style="color:#000">a &amp; b</span></span></code></pre>',
    ]) {
      expect(packShikiHtml(html)).toBe(html);
      expect(unpackShikiHtml(html)).toBe(html);
    }
  });

  it('declines more styles than a run can name', () => {
    const tokens = Array.from({ length: 60 }, (_, index) => ({
      style: `color:#${index.toString(16).padStart(6, '0')}`,
      text: 'x',
    }));
    expect(packCodeLines([tokens])).toBeNull();
    expect(packCodeLines([tokens.slice(0, 51)])).not.toBeNull();
    expect(packCodeLines([[{ style: null, text: '' }]])).toBeNull();
  });

  it('counts lengths in UTF-16 units and keeps unstyled text bare', () => {
    const lines = [
      [
        { style: 'color:#111', text: '🙂é' },
        { style: null, text: ' ' },
        { style: 'color:#222', text: '<&>"\'' },
      ],
      [],
      [{ style: 'color:#111', text: 'x' }],
    ];
    const packed = packCodeLines(lines);
    if (!packed) throw new Error('lines were not packed');
    expect(packed).toEqual({
      styles: ['color:#111', 'color:#222'],
      text: '🙂é <&>"\'\n\nx',
      runs: 'b3ac5  b',
    });
    // Before highlighting, keep the same escaped text, blank line and padding.
    expect(
      unpackCode(
        { open: '[', close: ']', line: '<span data-line="">', ...packed },
        escapeLikeReact,
        false
      )
    ).toBe(
      '[<span data-line="">🙂é &lt;&amp;&gt;&quot;&#x27;\n\nx</span>]'
    );
    expect(
      unpackCode(
        { open: '[', close: ']', line: '<span data-line="">', ...packed },
        escapeLikeReact
      )
    ).toBe(
      '[<span data-line=""><span style="color:#111">🙂é</span> <span style="color:#222">&lt;&amp;&gt;&quot;&#x27;</span></span>\n' +
        '<span data-line=""></span>\n' +
        '<span data-line=""><span style="color:#111">x</span></span>]'
    );
  });
});
