// Only the website loads faces via next/font. Other hosts may supply their own.
const sans = '"Hanken Grotesk", system-ui, -apple-system, sans-serif';

export const typography = {
  fontDisplay: sans,
  fontSans: sans,
  /** Only diagrams depend on Inter's glyph widths (home-architecture.spec.ts). */
  fontDiagram: 'Inter, system-ui, sans-serif',
  /** Monospace font for code and labels. ui-monospace before the generic
   * keyword: consumers that don't load JetBrains Mono (the cockpit example
   * apps) get the platform mono (SF Mono) instead of Courier. */
  fontMono: '"JetBrains Mono", ui-monospace, monospace',

  h1: {
    size: 'clamp(42px, 5vw, 64px)',
    line: 1.04,
    weight: 600,
    family: 'var(--font-display)',
  },
  h2: {
    size: 'clamp(30px, 3vw, 40px)',
    line: 1.15,
    weight: 600,
    family: 'var(--font-display)',
  },
  h3: {
    size: '28px',
    line: 1.25,
    family: 'var(--font-sans)',
    weight: 600,
  },
  eyebrow: {
    size: '12px',
    line: 1.4,
    family: 'var(--font-mono)',
    weight: 700,
    letterSpacing: '0.12em',
    transform: 'uppercase' as const,
  },
  bodyLg: {
    size: '19px',
    line: 1.55,
    family: 'var(--font-sans)',
  },
  body: {
    size: '16px',
    line: 1.6,
    family: 'var(--font-sans)',
  },
  caption: {
    size: '14px',
    line: 1.5,
    family: 'var(--font-sans)',
  },
} as const;

export type Typography = typeof typography;
