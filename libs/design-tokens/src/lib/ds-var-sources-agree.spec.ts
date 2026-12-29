import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { cssVars } from './css-vars';

function parseDsVars(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/^\s*(--ds-[a-z0-9-]+):\s*(.+?);\s*$/gm)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

describe.each(['light', 'dark'] as const)('--ds-* emitters agree for %s', (theme) => {
  const path = resolve(__dirname, theme === 'light' ? 'tokens.css' : 'tokens-dark.css');
  const fromCss = parseDsVars(readFileSync(path, 'utf-8'));
  const fromFn = cssVars(theme);

  it('exposes identical names and values through CSS and the runtime installer', () => {
    expect(Object.keys(fromCss).length).toBeGreaterThan(60);
    expect(fromCss).toEqual(fromFn);
  });

  // Guard the shared brand names even if a role is removed from both emitters.
  const BRAND_NAMES = [
    '--ds-signal',
    '--ds-signal-strong',
    '--ds-scope',
    '--ds-alert',
    '--ds-ink',
  ] as const;

  it('emits every brand color name', () => {
    const missing = BRAND_NAMES.filter((n) => !(n in fromFn));
    expect(missing).toEqual([]);
  });
});
