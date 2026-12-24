/** Prepare Angular output for subpath hosting under script-src 'self'. */
export function prepareExampleHtml(
  html: string,
  product: string,
  topic: string
): string {
  return html
    .replace('<base href="/">', `<base href="/${product}/${topic}/">`)
    .replace(/<link\b[^>]*>/g, (tag) => {
      // Angular's critical-CSS optimization defers the full stylesheet with an
      // inline handler. Load it normally because the runtime CSP forbids handlers.
      if (
        !tag.includes('rel="stylesheet"') ||
        !tag.includes('onload="this.media=\'all\'"')
      )
        return tag;
      return tag
        .replace('media="print"', 'media="all"')
        .replace(' onload="this.media=\'all\'"', '');
    });
}

/**
 * Workspace iframes open a runtime path without a trailing slash, so a relative
 * script resolves against the parent folder. There it is missing, or it belongs
 * to the Angular build beside a React one and the wrong framework runs unnoticed.
 */
export function assertOwnScripts(html: string, runtimePath: string): void {
  const page = new URL(`https://examples.invalid/${runtimePath}`);
  const base = new URL(html.match(/<base\b[^>]*\bhref="([^"]*)"/)?.[1] ?? '', page);
  for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]*)"/g)) {
    const url = new URL(src, base);
    if (url.origin === page.origin && !url.pathname.startsWith(`${page.pathname}/`))
      throw new Error(`${runtimePath} would load ${url.pathname}, outside its own folder`);
  }
}
