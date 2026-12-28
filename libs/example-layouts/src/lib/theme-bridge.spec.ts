import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const themeCss = readFileSync(
  resolve(__dirname, '../theme.css'),
  'utf8',
);

describe('example-layouts theme chat token bridge', () => {
  it('maps public chat surface and text tokens to design tokens', () => {
    expect(themeCss).toContain('--tplane-chat-bg: var(--ds-canvas);');
    expect(themeCss).toContain('--tplane-chat-surface: var(--ds-surface);');
    expect(themeCss).toContain('--tplane-chat-surface-alt: var(--ds-surface-tinted);');
    expect(themeCss).toContain('--tplane-chat-text: var(--ds-text-primary);');
    expect(themeCss).toContain('--tplane-chat-text-muted: var(--ds-text-muted);');
    expect(themeCss).toContain('--tplane-chat-separator: var(--ds-border);');
    expect(themeCss).toContain('--tplane-chat-primary: var(--ds-accent);');
    expect(themeCss).toContain('--tplane-chat-on-primary: var(--ds-accent-contrast);');
    expect(themeCss).toContain('--tplane-chat-radius-card: var(--ds-radius-lg);');
    expect(themeCss).toContain('--tplane-chat-radius-button: var(--ds-radius-md);');
    expect(themeCss).toContain('--tplane-chat-radius-bubble: var(--ds-radius-xl);');
    expect(themeCss).toContain('--tplane-chat-radius-input: var(--ds-radius-xl);');
  });

  it('defines the chat public control surface used by cockpit examples', () => {
    for (const token of [
      '--tplane-chat-input-bg',
      '--tplane-chat-muted',
      '--tplane-chat-primary',
      '--tplane-chat-accent',
      '--tplane-chat-on-primary',
      '--tplane-chat-font-family',
      '--tplane-chat-font-mono',
      '--tplane-chat-font-size',
      '--tplane-chat-font-size-sm',
      '--tplane-chat-font-size-xs',
      '--tplane-chat-line-height',
      '--tplane-chat-line-height-tight',
      '--tplane-chat-radius-card',
      '--tplane-chat-radius-button',
      '--tplane-chat-radius-bubble',
      '--tplane-chat-radius-input',
      '--tplane-chat-radius-launcher',
      '--tplane-chat-shadow-sm',
      '--tplane-chat-shadow-md',
      '--tplane-chat-shadow-lg',
      '--tplane-chat-success',
      '--tplane-chat-warning-bg',
      '--tplane-chat-warning-text',
      '--tplane-chat-error-bg',
      '--tplane-chat-error-border',
      '--tplane-chat-error-text',
      '--tplane-chat-destructive',
    ]) {
      expect(themeCss).toContain(`${token}:`);
    }
  });
});

describe('example website palette', () => {
  // The examples ship in isolated frames without the website's stylesheet.
  const styles = resolve(__dirname, '../../../../apps/website/src/styles');
  const theme = readFileSync(resolve(__dirname, '../../../design-tokens/src/lib/theme.css'), 'utf8');
  const brand = readFileSync(resolve(styles, 'brand.css'), 'utf8');
  const sections = readFileSync(resolve(styles, 'ui.css'), 'utf8');
  const docs = readFileSync(resolve(styles, 'docs.css'), 'utf8');
  const examples = readFileSync(resolve(__dirname, 'adaptive.css'), 'utf8');
  const dark = sections.split('[data-ui="section"][data-surface="dark"] {')[1].split('}')[0];

  function value(css: string, name: string): string {
    const declaration = css.split(name + ':')[1];
    expect(declaration, name).toBeDefined();
    return declaration.split(';')[0].trim().toLowerCase();
  }

  it('uses the same generated palette as the light and dark website sections', () => {
    expect(brand).not.toMatch(/--color-[\w-]+:/);
    for (const token of [
      'canvas', 'surface', 'surface-tinted', 'surface-dim', 'border', 'border-strong',
      'text-primary', 'text-secondary', 'text-muted', 'text-inverted',
      'accent', 'accent-hover', 'accent-contrast', 'accent-border', 'accent-surface',
    ]) {
      const lightColor = value(theme, '--color-' + token);
      const darkColor = value(theme, '--color-dark-' + token);
      expect(value(dark, '--color-' + token)).toBe(`var(--color-dark-${token})`);
      expect(value(examples, '--ds-' + token)).toBe(`light-dark(${lightColor}, ${darkColor})`);
    }
  });

  it('matches the docs code panels and avoids per-library accent colors', () => {
    expect(value(examples, '--ex-code-bg')).toBe(value(docs, '--docs-code-bg'));
    expect(value(examples, '--ex-code-title')).toBe(value(docs, '--docs-code-title-fg'));
    expect(value(brand, '--site-highlight')).toBe('var(--color-accent-surface)');
    expect(examples).not.toMatch(/--ds-(render-green|chat-purple|angular-red)/);
  });
});
