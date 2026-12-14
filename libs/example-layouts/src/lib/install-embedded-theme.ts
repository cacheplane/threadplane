import { cssVars, type Theme } from '@threadplane/design-tokens';

function parseTheme(value: unknown): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

/**
 * Bootstraps an embedded example app's theme. Call once before the
 * framework (Angular, Vue, etc.) bootstraps.
 *
 * The first theme comes from, in order:
 *   1. A `?theme=light` or `?theme=dark` URL parameter.
 *   2. `defaultTheme`, when the caller passes one.
 *   3. Standalone (not in an iframe): the browser's `prefers-color-scheme`,
 *      followed live until something picks a theme explicitly. This matches
 *      the React cockpit examples, which follow the system setting.
 *   4. In an iframe: `'dark'` until the host replies.
 *
 * A theme is applied by setting `data-theme` on `<html>` (which both
 * `@threadplane/design-tokens`-aware code and `@threadplane/angular/chat`
 * honor) plus every `--ds-*` CSS variable on the same element.
 *
 * It then posts `{ type: 'tplane:theme-request' }` to `window.parent` so the
 * host (cockpit's `<ThemedFrame>`) replies with the current theme even if its
 * broadcast ran before this iframe mounted, and applies every `tplane:theme`
 * message it receives. A message always wins over the starting theme.
 *
 * Idempotent: subsequent identical messages are no-ops visually.
 */
export function installEmbeddedTheme(defaultTheme?: Theme): void {
  const apply = (theme: Theme) => {
    document.documentElement.dataset['theme'] = theme;
    const vars = cssVars(theme) as Record<string, string>;
    for (const [key, value] of Object.entries(vars)) {
      document.documentElement.style.setProperty(key, value);
    }
  };

  const embedded = window.parent !== window;
  const fromUrl = parseTheme(new URLSearchParams(window.location.search).get('theme'));
  const system =
    !embedded && !fromUrl && !defaultTheme && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  let chosen = false;

  apply(fromUrl ?? defaultTheme ?? (system ? (system.matches ? 'dark' : 'light') : 'dark'));

  system?.addEventListener('change', (event) => {
    if (!chosen) apply(event.matches ? 'dark' : 'light');
  });

  window.addEventListener('message', (event: MessageEvent) => {
    const data = event.data;
    const theme = data && typeof data === 'object' && data.type === 'tplane:theme'
      ? parseTheme(data.theme)
      : null;
    if (theme) {
      chosen = true;
      apply(theme);
    }
  });

  window.parent?.postMessage({ type: 'tplane:theme-request' }, '*');
}
