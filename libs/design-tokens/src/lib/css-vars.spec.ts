import { describe, it, expect } from 'vitest';
import { cssVars } from './css-vars';
import { baseTokens } from './base';

describe('cssVars(theme)', () => {
  describe('light', () => {
    const vars = cssVars('light');

    it('uses the website palette for light surfaces and text', () => {
      expect(vars).toMatchObject({
        '--ds-canvas': '#fff',
        '--ds-surface': '#fff',
        '--ds-surface-tinted': '#f6f7f9',
        '--ds-surface-dim': '#f1f3f6',
        '--ds-border': '#e7e9ed',
        '--ds-border-strong': '#c8ced8',
        '--ds-text-secondary': '#464646',
        '--ds-text-muted': '#5b626d',
        '--ds-accent-contrast': '#fff',
        '--ds-accent-surface': '#fff1d2',
      });
    });

    it('uses scope-navy accent as the interactive ink', () => {
      expect(vars['--ds-accent']).toBe('#15253E');
    });

    it('uses near-black text on light surfaces', () => {
      expect(vars['--ds-text-primary']).toBe('#0A0A0A');
    });

    it('exposes aviation yellow as a fill-only signal, not as the ink', () => {
      expect(vars['--ds-accent-light']).toBe('#FFAF00');
      expect(vars['--ds-accent']).not.toBe(baseTokens.brand.accentLight);
    });
  });

  describe('dark', () => {
    const vars = cssVars('dark');

    it('uses the dark section palette for surfaces and text', () => {
      expect(vars).toMatchObject({
        '--ds-canvas': '#0b1622',
        '--ds-surface': '#15253E',
        '--ds-surface-tinted': '#1b2e4d',
        '--ds-surface-dim': '#08111b',
        '--ds-border': 'rgba(255, 255, 255, 0.12)',
        '--ds-border-strong': 'rgba(255, 255, 255, 0.2)',
        '--ds-text-secondary': '#c8c8c8',
        '--ds-text-muted': '#a0a0a0',
        '--ds-accent-contrast': '#0A0A0A',
      });
    });

    it('uses aviation yellow as the dark-theme accent', () => {
      expect(vars['--ds-accent']).toBe('#FFAF00');
    });

    it('uses near-white text on dark surfaces', () => {
      expect(vars['--ds-text-primary']).toBe('#f5f5f5');
    });

    it('derives every accent tint from the accent hue', () => {
      const hex = baseTokens.brand.accentLight.replace('#', '');
      const triple = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
      for (const key of [
        '--ds-accent-glow',
        '--ds-accent-border',
        '--ds-accent-border-hover',
        '--ds-accent-surface',
      ] as const) {
        expect(vars[key]).toContain(triple);
      }
    });
  });

  it('both themes expose the same custom-property keys', () => {
    const lightKeys = Object.keys(cssVars('light')).sort();
    const darkKeys = Object.keys(cssVars('dark')).sort();
    expect(lightKeys).toEqual(darkKeys);
  });

  it('brand colors are identical across themes', () => {
    expect(cssVars('light')['--ds-angular-red']).toBe(cssVars('dark')['--ds-angular-red']);
    expect(cssVars('light')['--ds-render-green']).toBe(cssVars('dark')['--ds-render-green']);
    expect(cssVars('light')['--ds-chat-purple']).toBe(cssVars('dark')['--ds-chat-purple']);
  });

  it('typography tokens are identical across themes', () => {
    expect(cssVars('light')['--ds-font-display']).toBe(cssVars('dark')['--ds-font-display']);
    expect(cssVars('light')['--ds-font-sans']).toBe(cssVars('dark')['--ds-font-sans']);
    expect(cssVars('light')['--ds-font-diagram']).toBe(cssVars('dark')['--ds-font-diagram']);
  });

  it('uses Hanken for headings and prose, JetBrains for code and Inter for diagrams', () => {
    const vars = cssVars('light');
    expect(vars['--ds-font-sans']).toMatch(/^"Hanken Grotesk", system-ui/);
    expect(vars['--ds-font-display']).toBe(vars['--ds-font-sans']);
    expect(vars['--ds-font-mono']).toContain('JetBrains Mono');
    expect(vars['--ds-font-diagram']).toContain('Inter');
    expect(vars['--ds-font-sans']).not.toContain('Inter');
  });

  it('exposes the website geometry and type scale at runtime', () => {
    for (const [step, size] of Object.entries(baseTokens.space.steps)) {
      expect(size).toBe(`${4 * Number(step)}px`);
    }
    expect(cssVars('light')).toMatchObject({
      '--ds-space-1': '4px', '--ds-space-24': '96px',
      '--ds-control-sm': '32px', '--ds-control-md': '36px', '--ds-control-lg': '44px',
      '--ds-radius-sm': '6px', '--ds-radius-md': '8px', '--ds-radius-lg': '12px',
      '--ds-radius-xl': '16px', '--ds-radius-full': '999px',
      '--ds-shadow-sm': 'none', '--ds-shadow-md': 'none', '--ds-shadow-lg': 'none',
      '--ds-h1-size': 'clamp(42px, 5vw, 64px)', '--ds-h1-weight': '600',
      '--ds-h2-size': 'clamp(30px, 3vw, 40px)', '--ds-h2-weight': '600',
      '--ds-body-lg-size': '19px', '--ds-body-size': '16px', '--ds-caption-size': '14px',
    });
  });
});
