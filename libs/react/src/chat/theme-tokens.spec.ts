/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/*
 * A theme written for Angular chat sets --tplane-chat-* custom properties.
 * React chat reads those names first, so the same theme restyles it. These
 * checks keep the React stylesheets on that contract:
 *   - every --tplane-chat-* name React reads is one Angular declares;
 *   - every React chat token reads an Angular name before its own default;
 *   - colors, shadows and transition timings are token defaults (a var()
 *     fallback), never bare literals in a component rule.
 */

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const read = (path: string) => readFileSync(file(path), 'utf8');

const STYLESHEETS = {
  'chat/styles.css': read('./styles.css'),
  'debug/styles.css': read('../debug/styles.css'),
  'a2ui/styles.css': read('../a2ui/styles.css'),
};

/* The stylesheet Angular chat puts on the page. Its source leaves out the
   prefix its tokens share, so the module is loaded rather than read. */
const { ROOT_TOKEN_STYLES }: { ROOT_TOKEN_STYLES: string } = await import(
  /* @vite-ignore */ file('../../../angular/chat/shared/src/chat-tokens.ts')
);

const ANGULAR_TOKENS = new Set(
  [...ROOT_TOKEN_STYLES.matchAll(/(--tplane-chat-[a-z0-9-]+)\s*:/g)].map(
    (match) => match[1],
  ),
);

/* Angular tokens that are set at runtime or are consumer knobs, so they have
   no default declaration (see docs/design/chat-ui-guide.md, section 8). */
const ANGULAR_RUNTIME_TOKENS = new Set<string>([
  '--tplane-chat-sidebar-width-drawer',
]);

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

interface Declaration {
  file: string;
  line: number;
  property: string;
  value: string;
}

function declarations(file: string, css: string): Declaration[] {
  const source = stripComments(css);
  const found: Declaration[] = [];
  // A declaration is "property: value" after "{" or ";", ending at ";" or "}".
  const pattern = /(?<=[{;])\s*([-a-z]+)\s*:\s*([^;{}]+)(?=[;}])/g;
  for (const match of source.matchAll(pattern)) {
    const start = (match.index ?? 0) + match[0].indexOf(match[1]);
    found.push({
      file,
      line: source.slice(0, start).split('\n').length,
      property: match[1],
      value: match[2].replace(/\s+/g, ' ').trim(),
    });
  }
  return found;
}

const ALL = Object.entries(STYLESHEETS).flatMap(([file, css]) =>
  declarations(file, css),
);

/** Removes every var(...) so only the literal part of a value remains. */
function withoutVars(value: string): string {
  let out = value;
  for (;;) {
    const next = out.replace(/var\([^()]*(\([^()]*\)[^()]*)*\)/g, 'VAR');
    if (next === out) return out;
    out = next;
  }
}

const COLOR_LITERAL =
  /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\blight-dark\(|\b(white|black)\b/i;

function selectorBefore(file: string, line: number): string {
  const lines = stripComments(STYLESHEETS[file as keyof typeof STYLESHEETS])
    .split('\n')
    .slice(0, line);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].includes('{')) return lines[i].slice(0, lines[i].indexOf('{')).trim();
  }
  return '';
}

describe('React chat theme tokens', () => {
  it('reads Angular token names', () => {
    expect(ANGULAR_TOKENS.size).toBeGreaterThan(80);
    expect(ANGULAR_TOKENS.has('--tplane-chat-focus-ring')).toBe(true);
  });

  it('only reads --tplane-chat-* tokens that Angular declares', () => {
    const referenced = new Set(
      Object.values(STYLESHEETS).flatMap((css) =>
        [...css.matchAll(/var\(\s*(--tplane-chat-[a-z0-9-]+)/g)].map(
          (match) => match[1],
        ),
      ),
    );
    expect(referenced.size).toBeGreaterThan(30);
    const unknown = [...referenced].filter(
      (name) => !ANGULAR_TOKENS.has(name) && !ANGULAR_RUNTIME_TOKENS.has(name),
    );
    expect(unknown).toEqual([]);
  });

  it('maps each React chat token to its Angular name first', () => {
    const root = ALL.filter(
      ({ file, property }) =>
        file === 'chat/styles.css' && property.startsWith('--tp-chat-'),
    );
    // Tokens with no Angular counterpart keep their own default.
    const reactOnly = new Set(['--tp-chat-gap', '--tp-chat-theme-scheme']);
    const unmapped = root
      .filter(({ property }) => !reactOnly.has(property))
      // Local re-mappings (user bubble) read other --tp-chat-* tokens.
      .filter(({ value }) => !/^var\(--tp-chat-|^color-mix\(/.test(value))
      .filter(({ value }) => !/^var\(\s*--tplane-chat-[a-z0-9-]+\s*,/.test(value))
      .map(({ line, property, value }) => `${line} ${property}: ${value}`);
    expect(unmapped).toEqual([]);
  });

  it('keeps colors and shadows as token defaults, not bare literals', () => {
    const offenders = ALL.filter(
      ({ property }) =>
        // Token definitions (--a2ui-*, --tp-*) are where defaults live.
        !property.startsWith('--') &&
        /^(color|background(-color)?|border(-[a-z]+)*|outline(-color)?|box-shadow|fill|stroke)$/.test(
          property,
        ),
    )
      .filter(({ value }) => COLOR_LITERAL.test(withoutVars(value)))
      .map(
        ({ file, line, property, value }) =>
          `${file} ${selectorBefore(file, line)} ${property}: ${value}`,
      );
    expect(offenders).toEqual([]);
  });

  it('uses no literal shadows outside a token', () => {
    const offenders = ALL.filter(
      ({ property, value }) =>
        property === 'box-shadow' &&
        value !== 'none' &&
        withoutVars(value).trim() !== 'VAR',
    ).map(({ file, line, value }) => `${file}:${line} ${value}`);
    expect(offenders).toEqual([]);
  });

  it('times transitions with the motion tokens', () => {
    const offenders = ALL.filter(
      ({ property, value }) =>
        property === 'transition' && /\d(m?s)\b/.test(withoutVars(value)),
    ).map(({ file, line, value }) => `${file}:${line} ${value}`);
    expect(offenders).toEqual([]);
  });

  it('follows the Angular theme attributes, with an explicit scheme winning', () => {
    const css = stripComments(STYLESHEETS['chat/styles.css']);
    // Same selectors Angular chat uses, for both attributes and both schemes.
    for (const scheme of ['light', 'dark'])
      expect(css).toContain(
        `:where([data-theme="${scheme}"], [data-threadplane-chat-theme="${scheme}"]) {\n  --tp-chat-theme-scheme: ${scheme};`,
      );
    // Dark is declared after light, matching Angular's precedence on one element.
    expect(css.indexOf('--tp-chat-theme-scheme: dark')).toBeGreaterThan(
      css.indexOf('--tp-chat-theme-scheme: light'),
    );
    // Precedence: explicit app scheme, then the attribute, then the system.
    expect(css).toContain(
      'color-scheme: var(--tp-chat-color-scheme, var(--tp-chat-theme-scheme, light dark));',
    );
  });

  it.each(['text', 'muted', 'border', 'bg', 'surface', 'surface-alt', 'accent', 'on-accent'])(
    'takes %s from a shared chat override, a forced scheme or the page, in order',
    (role) => {
      const first = (name: string) => ALL.find(
        ({ file, property }) => file === 'chat/styles.css' && property === name
      )?.value;
      expect(first(`--tp-chat-${role}`)).toContain(`, var(--tp-forced-${role}, var(--ds-`);
      expect(first(`--tp-forced-${role}`)).toContain(`var(--tp-auto-${role},`);
    }
  );

  it('keeps A2UI text typography and color through Markdown wrappers', () => {
    const css = stripComments(STYLESHEETS['chat/styles.css']);
    const rule = css.match(/\.a2ui-surface \.tp-markdown,\s*\.a2ui-surface \.tp-markdown :is\(p,[^)]+\)\s*\{([^}]+)\}/);
    expect(rule?.[1]).toContain('font: inherit');
    expect(rule?.[1]).toContain('color: inherit');
    expect(rule?.[1]).toContain('color-scheme: inherit');
  });

  it('reserves the launcher offsets when positioning and sizing the popup', () => {
    const css = stripComments(STYLESHEETS['chat/styles.css']);
    const launcher = css.match(/\.tp-chat-popup \.tp-chat-popup__launcher\s*\{([^}]+)\}/)?.[1];
    const panel = css.match(/\.tp-chat-popup \.tp-chat-popup__panel\s*\{([^}]+)\}/)?.[1];
    expect(launcher).toContain('inset-inline-end: var(--tp-popup-inset)');
    expect(launcher).toContain('inset-block-end: var(--tp-popup-bottom)');
    expect(panel).toMatch(/inset-block-start:[^;]+- var\(--tp-popup-bottom\)/);
    expect(panel).toMatch(/height:[^;]+- var\(--tp-popup-bottom\)/);
    expect(panel).toContain('inset-inline-end: var(--tp-popup-inset)');
    expect(panel).toMatch(/width:[^;]+- var\(--tp-popup-inset\)/);
  });

  it.each([
    ['.tp-typing-indicator__dots', 'CanvasText'],
    ['.tp-scroll-bubble__dots', 'ButtonText'],
  ])('keeps %s visible in forced colors', (selector, color) => {
    const css = stripComments(STYLESHEETS['chat/styles.css']);
    const media = css.match(/@media \(forced-colors: active\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g);
    const rule = media?.find((block) => block.includes(`${selector} > span`));
    expect(rule).toContain('forced-color-adjust: none');
    expect(rule).toContain(`background: ${color}`);
  });

  it('forces the A2UI surface scheme from the same attributes', () => {
    const css = stripComments(STYLESHEETS['a2ui/styles.css']);
    for (const scheme of ['light', 'dark']) {
      const sel = `[data-theme="${scheme}"], [data-threadplane-chat-theme="${scheme}"]`;
      expect(css).toContain(`:where(${sel}) {\n  --tp-a2ui-scheme: ${scheme};`);
      expect(css).toContain(`color-scheme: var(--tp-a2ui-scheme, ${scheme});`);
    }
    // As with chat, dark wins when both attributes sit on the same node.
    expect(css.indexOf('--tp-a2ui-scheme: dark')).toBeGreaterThan(
      css.indexOf('--tp-a2ui-scheme: light'),
    );
  });

  it('draws every focus ring with the focus-ring token', () => {
    const offenders = ALL.filter(
      ({ property, value }) =>
        property === 'outline' &&
        /solid/.test(value) &&
        // Forced colors keep the system highlight.
        !/^\d+px solid Highlight$/.test(value) &&
        !/var\(--(a2ui-focus-ring-color, var\(--)?tplane-chat-focus-ring\b/.test(value),
    ).map(({ file, line, value }) => `${file}:${line} ${value}`);
    expect(offenders).toEqual([]);
  });
});
