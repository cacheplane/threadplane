import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseTokens, lightOverrides } from '@threadplane/design-tokens';
import { describe, expect, it } from 'vitest';
import { brand } from './brand';

const REPO_ROOT = join(__dirname, '..', '..', '..');

describe('marketing card palette', () => {
  const palette = {
    ground: lightOverrides.surfaceTinted,
    ink: lightOverrides.textPrimary,
    inkSecondary: lightOverrides.textSecondary,
    inkMuted: lightOverrides.textMuted,
    borderStrong: lightOverrides.borderStrong,
    accent: lightOverrides.accent,
    accentSurface: lightOverrides.accentSurface,
    accentBorder: lightOverrides.accentBorder,
    angular: baseTokens.brand.angularRed,
  } satisfies Partial<typeof brand>;

  it.each(Object.entries(palette))('brand.%s matches the design token', (key, value) => {
    expect(brand[key as keyof typeof brand]).toBe(value);
  });

  it('accounts for every colour in brand.ts', () => {
    const colours = Object.entries(brand)
      .filter(([, value]) => /^(#|rgba?\(|hsla?\(|oklch\()/.test(value))
      .map(([key]) => key);
    expect(colours.sort()).toEqual(Object.keys(palette).sort());
  });
});

/**
 * The mark now exists in three places: `public/brand/mark.svg` (the file the
 * site serves), the kit's `Plane` in `chrome.tsx`, and our own `Plane` in
 * `templates/card-shell.tsx`. Each carries a comment claiming to be identical
 * to the others, which is precisely the mechanism that failed for the palette.
 */
describe('the inlined plane matches the served mark', () => {
  it('uses the same path data as public/brand/mark.svg', () => {
    const svg = readFileSync(
      join(REPO_ROOT, 'apps', 'website', 'public', 'brand', 'mark.svg'),
      'utf8',
    );
    const match = /\bd="([^"]+)"/.exec(svg);
    if (!match) {
      throw new Error(
        'apps/website/public/brand/mark.svg: no `d` attribute found. The mark guard ' +
          'cannot read its source — update this regex rather than deleting the test.',
      );
    }
    const shell = readFileSync(join(__dirname, 'templates', 'card-shell.tsx'), 'utf8');
    expect(
      shell,
      `the Plane in card-shell.tsx has drifted from public/brand/mark.svg (d="${match[1]}")`,
    ).toContain(match[1]);
  });
});
