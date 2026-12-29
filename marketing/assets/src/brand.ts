/** Satori uses literal colours. The palette test checks them against the website's light theme. */
export const brand = {
  ground: '#f6f7f9',
  ink: '#0A0A0A',
  inkSecondary: '#464646',
  inkMuted: '#5b626d',
  borderStrong: '#c8ced8',
  accent: '#15253E',
  accentSurface: '#fff1d2',
  accentBorder: '#e7e9ed',
  angular: '#DD0031',
  wordmark: 'Threadplane',
  /**
   * `--font-display` / `--font-sans` / `--font-mono`, named as `chrome.tsx`
   * names them. Archivo Black is a single-weight family: never ask for a bold
   * of it, or satori goes hunting for a face that does not exist.
   */
  display: 'Archivo Black',
  sans: 'Archivo',
  mono: 'JetBrains Mono',
  /**
   * Deliberately still names Angular, where the website's own cards no longer
   * do. `apps/website/src/app/opengraph-image.tsx` and `github-card/route.tsx`
   * dropped it in 2026-09 because their H1 is the hero headline, which now
   * reads "…for Angular agents" — the eyebrow was repeating the line below it.
   * These cards carry a BLOG TITLE instead, with no tagline, so here the word
   * is the only thing naming the stack. Dropping it would remove information,
   * not de-duplicate it. Do not "fix" this to match the website in a brand
   * sweep.
   */
  defaultEyebrow: 'OPEN SOURCE · ANGULAR',
} as const;
