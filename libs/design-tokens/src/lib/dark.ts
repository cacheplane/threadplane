import { baseTokens } from './base.ts';

const canvas = '#0b1622';

/** The website's dark section is also the dark theme for embedded frames. */
export const darkOverrides = Object.freeze({
  // Surfaces
  canvas,
  surface: baseTokens.brand.scope,
  surfaceTinted: '#1b2e4d',
  surfaceDim: '#08111b',
  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.2)',

  // Text
  textPrimary: '#f5f5f5',
  textSecondary: '#c8c8c8',
  textMuted: '#a0a0a0',
  textInverted: baseTokens.brand.ink,

  // Legacy surface aliases
  bg: canvas,
  sidebarBg: 'rgba(21, 37, 62, 0.65)',

  // Yellow carries links and focus on navy. Filled actions use near-black ink.
  accent: baseTokens.brand.accentLight,
  accentContrast: baseTokens.brand.ink,
  accentHover: '#FFC233',
  accentGlow: 'rgba(255, 175, 0, 0.25)',
  accentBorder: 'rgba(255, 175, 0, 0.22)',
  accentBorderHover: 'rgba(255, 175, 0, 0.4)',
  accentSurface: 'rgba(255, 175, 0, 0.1)',
} as const);

export type DarkOverrides = typeof darkOverrides;
