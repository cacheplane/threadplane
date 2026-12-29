import { lightOverrides } from '@threadplane/design-tokens';

// Satori needs resolved colors, so read the same literals as the CSS generator.
export const CARD = {
  ground: lightOverrides.surfaceTinted,
  canvas: lightOverrides.canvas,
  dim: lightOverrides.surfaceDim,
  ink: lightOverrides.textPrimary,
  inkSecondary: lightOverrides.textSecondary,
  inkMuted: lightOverrides.textMuted,
  border: lightOverrides.border,
  borderStrong: lightOverrides.borderStrong,
  accent: lightOverrides.accent,
  accentSurface: lightOverrides.accentSurface,
  accentBorder: lightOverrides.accentBorder,
  /** BrowserFrame traffic lights (ui.css). */
  trafficRed: '#FF5F57',
  trafficAmber: '#FEBC2E',
  trafficGreen: '#28C840',
} as const;

/**
 * The floor for readable type on a share card.
 *
 * Timelines render 1200x630 at roughly 500px, about 0.42x, and Slack unfurls
 * it narrower still. Below this a glyph stops being read and becomes texture.
 * Everything the card needs a human to actually read stays at or above it.
 */
export const MIN_READABLE_PX = 18;
