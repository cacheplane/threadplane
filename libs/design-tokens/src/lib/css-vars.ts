import { baseTokens } from './base.ts';
import { lightOverrides } from './light.ts';
import { darkOverrides } from './dark.ts';
import type { Theme } from './theme.ts';

const overridesByTheme = {
  light: lightOverrides,
  dark: darkOverrides,
} as const;

const { steps } = baseTokens.space;
const stepVars = Object.fromEntries(
  Object.entries(steps).map(([step, size]) => [`--ds-space-${step}`, size]),
) as { [K in keyof typeof steps as `--ds-space-${K}`]: (typeof steps)[K] };

/**
 * Resolve design tokens to a flat map of `--ds-*` CSS custom properties
 * for the given theme. Apply to `<html>` (or any container) via inline
 * style or by iterating the entries and calling
 * `element.style.setProperty(key, value)`.
 */
export function cssVars(theme: Theme) {
  const t = overridesByTheme[theme];
  const { brand, typography, space, radius, shadows } = baseTokens;

  return {
    // Surfaces (theme-variant)
    '--ds-canvas': t.canvas,
    '--ds-surface': t.surface,
    '--ds-surface-tinted': t.surfaceTinted,
    '--ds-surface-dim': t.surfaceDim,
    '--ds-border': t.border,
    '--ds-border-strong': t.borderStrong,

    // Text (theme-variant)
    '--ds-text-primary': t.textPrimary,
    '--ds-text-secondary': t.textSecondary,
    '--ds-text-muted': t.textMuted,
    '--ds-text-inverted': t.textInverted,

    // Legacy surface aliases
    '--ds-bg': t.bg,
    '--ds-sidebar-bg': t.sidebarBg,

    // Accent family (theme-variant — the interactive ink: scope navy in light, aviation yellow in dark)
    '--ds-accent': t.accent,
    '--ds-accent-contrast': t.accentContrast,
    '--ds-accent-hover': t.accentHover,
    '--ds-accent-glow': t.accentGlow,
    '--ds-accent-border': t.accentBorder,
    '--ds-accent-border-hover': t.accentBorderHover,
    '--ds-accent-surface': t.accentSurface,

    // Raw brand colors (invariant)
    '--ds-accent-light': brand.accentLight,
    '--ds-signal': brand.signal,
    '--ds-signal-strong': brand.signalStrong,
    '--ds-scope': brand.scope,
    '--ds-alert': brand.alert,
    '--ds-ink': brand.ink,
    '--ds-angular-red': brand.angularRed,
    '--ds-render-green': brand.renderGreen,
    '--ds-chat-purple': brand.chatPurple,

    // Typography (invariant)
    '--ds-font-display': typography.fontDisplay,
    '--ds-font-sans': typography.fontSans,
    '--ds-font-diagram': typography.fontDiagram,
    '--ds-font-mono': typography.fontMono,
    '--ds-h1-size': typography.h1.size,
    '--ds-h1-line': String(typography.h1.line),
    '--ds-h1-weight': String(typography.h1.weight),
    '--ds-h2-size': typography.h2.size,
    '--ds-h2-line': String(typography.h2.line),
    '--ds-h2-weight': String(typography.h2.weight),
    '--ds-h3-size': typography.h3.size,
    '--ds-h3-line': String(typography.h3.line),
    '--ds-h3-weight': String(typography.h3.weight),
    '--ds-eyebrow-size': typography.eyebrow.size,
    '--ds-eyebrow-line': String(typography.eyebrow.line),
    '--ds-eyebrow-weight': String(typography.eyebrow.weight),
    '--ds-eyebrow-spacing': typography.eyebrow.letterSpacing,
    '--ds-body-lg-size': typography.bodyLg.size,
    '--ds-body-lg-line': String(typography.bodyLg.line),
    '--ds-body-size': typography.body.size,
    '--ds-body-line': String(typography.body.line),
    '--ds-caption-size': typography.caption.size,
    '--ds-caption-line': String(typography.caption.line),

    // Shadows (invariant)
    '--ds-shadow-sm': shadows.sm,
    '--ds-shadow-md': shadows.md,
    '--ds-shadow-lg': shadows.lg,
    '--ds-shadow-focus': shadows.focus,

    // Radii (invariant)
    '--ds-radius-sm': radius.sm,
    '--ds-radius-md': radius.md,
    '--ds-radius-lg': radius.lg,
    '--ds-radius-xl': radius.xl,
    '--ds-radius-full': radius.full,

    // Spacing (invariant)
    ...stepVars,
    '--ds-page-top': space.pageTop,
    '--ds-card-padding': space.cardPadding,
    '--ds-control-sm': space.controlSm,
    '--ds-control-md': space.controlMd,
    '--ds-control-lg': space.controlLg,
    '--ds-section-y': space.sectionY,
    '--ds-section-y-tight': space.sectionYTight,
    '--ds-container-x': space.containerX,
    '--ds-container-max': space.containerMax,
  } as const;
}

export type CssVars = ReturnType<typeof cssVars>;
