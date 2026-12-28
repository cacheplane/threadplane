import { baseTokens } from './base.ts';

const canvas = '#fff';
const border = '#e7e9ed';
const borderStrong = '#c8ced8';

/** Website light surfaces and interactive colors. */
export const lightOverrides = Object.freeze({
  // Surfaces
  canvas,
  surface: canvas,
  surfaceTinted: '#f6f7f9',
  surfaceDim: '#f1f3f6',
  border,
  borderStrong,

  // Text
  textPrimary: baseTokens.brand.ink,
  textSecondary: '#464646',
  textMuted: '#5b626d',
  textInverted: canvas,

  // Legacy surface aliases
  bg: canvas,
  sidebarBg: 'rgba(255, 255, 255, 0.45)',

  // On white, yellow is reserved for highlights. Navy carries text and focus.
  accent: baseTokens.brand.accent,
  accentContrast: canvas,
  accentHover: '#0E1B2E',
  accentGlow: 'rgba(255, 175, 0, 0.28)',
  accentBorder: border,
  accentBorderHover: borderStrong,
  accentSurface: '#fff1d2',
} as const);

export type LightOverrides = typeof lightOverrides;
