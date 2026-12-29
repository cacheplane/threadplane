#!/usr/bin/env tsx
/**
 * Generate Tailwind utilities, plain CSS and the isolated example palette.
 * The plain CSS files use the same map as the runtime theme installer.
 */
import { writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseTokens } from '../src/lib/base';
import { lightOverrides } from '../src/lib/light';
import { darkOverrides } from '../src/lib/dark';
import { cssVars, type CssVars } from '../src/lib/css-vars';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_PATH = resolve(HERE, '..', 'src', 'lib', 'theme.css');
const TOKENS_OUTPUT_PATH = resolve(HERE, '..', 'src', 'lib', 'tokens.css');
const TOKENS_DARK_OUTPUT_PATH = resolve(HERE, '..', 'src', 'lib', 'tokens-dark.css');
const FRAME_PATH = resolve(HERE, '../../example-layouts/src/lib/adaptive.css');

const HEADER = `/*
 * @threadplane/design-tokens/theme.css
 *
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Regenerate with:
 *   npx nx run design-tokens:generate-theme-css
 *
 * Source of truth:
 *   - libs/design-tokens/src/lib/light.ts
 *   - libs/design-tokens/src/lib/dark.ts
 *   - libs/design-tokens/src/lib/base.ts
 *
 * Drift between this file and the TS sources is caught by
 * generate-theme-css.spec.ts at test time.
 */
`;

function buildThemeBlock(): string {
  const { typography, space, radius, shadows, brand } = baseTokens;

  const lines: string[] = ['@theme {'];

  // Keep the default theme light. Dark sections opt into the second set of roles.
  for (const [prefix, palette] of [['', lightOverrides], ['dark-', darkOverrides]] as const) {
    lines.push(`  /* ${prefix ? 'Dark' : 'Light'} palette */`);
    for (const [role, value] of Object.entries(palette)) {
      const name = role.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
      lines.push(`  --color-${prefix}${name}: ${value};`);
    }
    lines.push('');
  }

  // Colors — brand
  lines.push('  /* Brand */');
  lines.push(`  --color-accent-light: ${brand.accentLight};`);
  lines.push('  /* signal aliases accent-light, scope aliases accent — deliberate: dark.ts derives its accent from accentLight, so both names must exist. Prefer signal/scope in new work. */');
  lines.push(`  --color-signal: ${brand.signal};`);
  lines.push(`  --color-signal-strong: ${brand.signalStrong};`);
  lines.push(`  --color-scope: ${brand.scope};`);
  lines.push(`  --color-alert: ${brand.alert};`);
  lines.push(`  --color-ink: ${brand.ink};`);
  lines.push(`  --color-angular-red: ${brand.angularRed};`);
  lines.push(`  --color-render-green: ${brand.renderGreen};`);
  lines.push(`  --color-chat-purple: ${brand.chatPurple};`);

  // Fonts
  lines.push('');
  lines.push('  /* Fonts */');
  lines.push(`  --font-display: ${typography.fontDisplay};`);
  lines.push(`  --font-sans: ${typography.fontSans};`);
  lines.push(`  --font-diagram: ${typography.fontDiagram};`);
  lines.push(`  --font-mono: ${typography.fontMono};`);

  // Type scale — Tailwind v4 composite text tokens.
  //
  // `--text-{name}` plus the optional `--line-height` / `--font-weight` /
  // `--letter-spacing` sub-keys collapse a whole type step into a single
  // `text-{name}` utility, which is an exact structural match for the
  // composite objects in typography.ts.
  //
  // `family` is deliberately not emitted: those values are already
  // `var(--font-display)` and friends, and Tailwind's --text-* bundle has no
  // font-family sub-key. `eyebrow.transform` is likewise a plain
  // `text-transform` keyword, not a token. Both are excluded in
  // token-css-parity.spec.ts with that reasoning.
  lines.push('');
  lines.push('  /* Type scale */');
  const typeSteps = [
    ['h1', typography.h1],
    ['h2', typography.h2],
    ['h3', typography.h3],
    ['eyebrow', typography.eyebrow],
    ['body-lg', typography.bodyLg],
    ['body', typography.body],
    ['caption', typography.caption],
  ] as const;
  for (const [name, step] of typeSteps) {
    lines.push(`  --text-${name}: ${step.size};`);
    lines.push(`  --text-${name}--line-height: ${step.line};`);
    if ('weight' in step) {
      lines.push(`  --text-${name}--font-weight: ${step.weight};`);
    }
    if ('letterSpacing' in step) {
      lines.push(`  --text-${name}--letter-spacing: ${step.letterSpacing};`);
    }
  }

  // Radii
  lines.push('');
  lines.push('  /* Radii */');
  lines.push(`  --radius-sm: ${radius.sm};`);
  lines.push(`  --radius-md: ${radius.md};`);
  lines.push(`  --radius-lg: ${radius.lg};`);
  lines.push(`  --radius-xl: ${radius.xl};`);
  lines.push(`  --radius-full: ${radius.full};`);

  // Shadows
  lines.push('');
  lines.push('  /* Shadows */');
  lines.push(`  --shadow-sm: ${shadows.sm};`);
  lines.push(`  --shadow-md: ${shadows.md};`);
  lines.push(`  --shadow-lg: ${shadows.lg};`);
  lines.push(`  --shadow-focus: ${shadows.focus};`);

  // --container-page creates max-w-page. The other roles are spacing utilities.
  lines.push('');
  lines.push('  /* Space scale */');
  for (const [step, size] of Object.entries(space.steps)) {
    lines.push(`  --spacing-${step}: ${size};`);
  }
  lines.push(`  --spacing-control-sm: ${space.controlSm};`);
  lines.push(`  --spacing-control-md: ${space.controlMd};`);
  lines.push(`  --spacing-control-lg: ${space.controlLg};`);
  lines.push(`  --spacing-page-top: ${space.pageTop};`);
  lines.push(`  --spacing-card-padding: ${space.cardPadding};`);
  lines.push(`  --spacing-section-y: ${space.sectionY};`);
  lines.push(`  --spacing-section-y-tight: ${space.sectionYTight};`);
  lines.push(`  --spacing-container-x: ${space.containerX};`);
  lines.push(`  --container-page: ${space.containerMax};`);

  lines.push('}');
  return lines.join('\n') + '\n';
}

function declarations(vars: CssVars): string {
  return Object.entries(vars).map(([name, value]) => `  ${name}: ${value};`).join('\n');
}

function buildTokensCss(theme: 'light' | 'dark'): string {
  const file = theme === 'light' ? 'tokens.css' : 'tokens-dark.css';
  return `/*
 * @threadplane/design-tokens/${file}
 * GENERATED FILE — DO NOT EDIT BY HAND.
 * Regenerate from cssVars('${theme}') with npx nx run design-tokens:generate-theme-css
 */
:root {
${declarations(cssVars(theme))}
}
`;
}

export function generateTokensCss(): string {
  return buildTokensCss('light');
}

export function generateTokensDarkCss(): string {
  return buildTokensCss('dark');
}

// Isolated React builds copy adaptive.css without the workspace dependencies.
// Keep this block self-contained and scoped. color-scheme follows the frame host.
const START = '/* BEGIN generated frame tokens — npx nx run design-tokens:generate-theme-css */';
const END = '/* END generated frame tokens */';

export function generateFrameCss(source: string): string {
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start < 0 || end < start || source.lastIndexOf(START) !== start || source.lastIndexOf(END) !== end) {
    throw new Error('Expected exactly one generated frame token block in adaptive.css');
  }

  const light = cssVars('light');
  const dark = cssVars('dark');
  const lines = [START, '.ex-shell {'];
  for (const name of Object.keys(light) as Array<keyof CssVars>) {
    if (['--ds-angular-red', '--ds-render-green', '--ds-chat-purple'].includes(name)) continue;
    const value = light[name] === dark[name]
      ? light[name]
      : `light-dark(${light[name]}, ${dark[name]})`;
    lines.push(`  ${name}: ${value};`);
  }
  lines.push('}', END);
  return source.slice(0, start) + lines.join('\n') + source.slice(end + END.length);
}

export function generateThemeCss(): string {
  return HEADER + buildThemeBlock();
}

function main() {
  const frame = generateFrameCss(readFileSync(FRAME_PATH, 'utf-8'));
  writeFileSync(FRAME_PATH, frame);
  console.log(`wrote ${FRAME_PATH}`);
  writeFileSync(OUTPUT_PATH, generateThemeCss());
  writeFileSync(TOKENS_OUTPUT_PATH, generateTokensCss());
  writeFileSync(TOKENS_DARK_OUTPUT_PATH, generateTokensDarkCss());
  console.log(`wrote ${OUTPUT_PATH}`);
  console.log(`wrote ${TOKENS_OUTPUT_PATH}`);
  console.log(`wrote ${TOKENS_DARK_OUTPUT_PATH}`);
}

// Only run main when invoked directly (not when imported by tests)
const invokedDirectly =
  process.argv[1] !== undefined &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main();
}
