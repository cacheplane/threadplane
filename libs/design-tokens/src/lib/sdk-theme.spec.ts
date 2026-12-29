import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'postcss';
import { describe, expect, it } from 'vitest';

// Read the CSS the public packages actually emit. Only the tests cross package
// boundaries, so standalone consumers never have to install design-tokens.
const file = (path: string) => resolve(__dirname, '../../..', path);
const read = (path: string) => readFileSync(file(path), 'utf8');
const { ROOT_TOKEN_STYLES }: { ROOT_TOKEN_STYLES: string } = await import(
  /* @vite-ignore */ file('angular/chat/shared/src/chat-tokens.ts')
);
const { tokenStyles }: { tokenStyles: string } = await import(
  /* @vite-ignore */ file('answer-ui/src/view/token-styles.ts')
);

function properties(css: string) {
  const values = new Map<string, string[]>();
  parse(css).walkDecls(({ prop, value }) => {
    if (prop.startsWith('--')) values.set(prop, [...(values.get(prop) ?? []), value]);
  });
  return (name: string) => values.get(name) ?? [];
}

const themes = ['light', 'dark'] as const;
const generated = themes.map((theme) =>
  properties(read(`design-tokens/src/lib/tokens${theme === 'dark' ? '-dark' : ''}.css`))
);
const angular = properties(ROOT_TOKEN_STYLES);
const compact = properties(read('angular/chat/src/themes/threadplane.css'));
const react = properties(read('react/src/chat/styles.css'));
const pending = properties(read('design-tokens/src/lib/render.css'));
const answer = properties(tokenStyles);

// The generated sheets use short white and decimal alpha. The packages
// also use six- and eight-digit hex in light-dark() and var() fallbacks.
function normalized(value: string) {
  return value.toLowerCase()
    .replace(/#fff\b/g, '#ffffff')
    .replace(/rgba\(255, 255, 255, ([\d.]+)\)/g, (_, alpha) =>
      '#ffffff' + Math.round(Number(alpha) * 255).toString(16).padStart(2, '0')
    );
}
function pair(role: string) {
  return generated.map((get) => {
    const [value] = get(`--ds-${role}`);
    expect(value, role).toBeDefined();
    return normalized(value);
  });
}

describe('standalone SDK themes', () => {
  it.each([
    // Design token, Angular chat, React chat, Answer UI
    ['canvas', 'bg', 'bg', ''],
    ['surface', 'surface', 'surface', 'paper-used'],
    ['surface-tinted', 'surface-alt', 'surface-alt', 'tint-used'],
    ['text-primary', 'text', 'text', 'ink-used'],
    ['text-muted', 'text-muted', 'muted', 'muted-used'],
    ['border', 'separator', 'border', 'line-used'],
    ['accent', 'primary', 'accent', 'base-accent'],
    ['accent-contrast', 'on-primary', 'on-accent', 'words-used'],
  ])('uses the generated %s pair in chat and answers', (role, ng, tp, ui) => {
    const colors = pair(role);
    const auto = `light-dark(${colors.join(', ')})`;
    const token = (fallback: string) => role === 'accent-contrast'
      ? `var(--ds-accent-contrast, var(--ds-text-inverted, ${fallback}))`
      : `var(--ds-${role}, ${fallback})`;
    const sheets = ['primary', 'on-primary', 'text-muted', 'separator'].includes(ng)
      ? [angular, compact] : [angular];
    for (const sheet of sheets) {
      const values = sheet(`--tplane-chat-${ng}`).map(normalized);
      expect(values.filter((value) => value.startsWith('#'))).toEqual(colors);
      for (const color of colors) expect(values).toContain(token(color));
    }
    expect(react(`--tp-auto-${tp}`).map(normalized)).toContain(auto);
    expect(react(`--tp-chat-${tp}`)[0]).toContain(`var(--ds-${role},`);
    if (ui) {
      const styles = answer(`--tp-answer-ui-${ui}`).map(normalized).join('\n');
      for (const fallback of [colors[0], auto]) {
        expect(styles).toContain(token(fallback));
      }
    }
  });

  it.each([
    ['border', 'border'],
    ['surface-tinted', 'surface'],
    ['text-muted', 'text'],
  ])('keeps the pending renderer on the %s pair', (role, key) => {
    expect(pending(`--tp-auto-pending-${key}`).map(normalized)).toEqual([
      `light-dark(${pair(role).join(', ')})`,
    ]);
  });

  it.each(themes)('pins the same %s A2UI palette in both frameworks', (theme) => {
    const index = themes.indexOf(theme);
    for (const dir of ['angular/chat/src', 'react/src/a2ui']) {
      const preset = properties(read(`${dir}/themes/default-${theme}.css`));
      for (const [key, role] of Object.entries({
        surface: 'surface',
        'surface-variant': 'surface-tinted',
        'on-surface': 'text-primary',
        'on-surface-variant': 'text-secondary',
        outline: 'border',
        primary: 'accent',
        'on-primary': 'accent-contrast',
        'primary-hover': 'accent-hover',
        'elevation-1': 'shadow-sm',
      })) {
        expect(preset(`--a2ui-${key}`).map(normalized), `${dir} ${key}`).toEqual([pair(role)[index]]);
      }
    }
  });

  it.each([
    ['font-sans', 'font-family', 'font-family'],
    ['radius-sm', 'radius-sm', 'radius-sm'],
    ['radius-lg', 'radius-card', 'radius-card'],
    ['radius-xl', 'radius-bubble', 'radius-message'],
    ['radius-xl', 'radius-input', 'radius-input'],
  ])('keeps the %s fallback in chat', (role, ng, tp) => {
    const fallback = `var(--ds-${role}, ${generated[0](`--ds-${role}`)[0]})`;
    expect(angular(`--tplane-chat-${ng}`)).toContain(fallback);
    expect(react(`--tp-chat-${tp}`)[0]).toContain(fallback);
    if (ng === 'radius-card') expect(answer('--tp-answer-ui-radius-used')[0]).toContain(fallback);
  });
});
