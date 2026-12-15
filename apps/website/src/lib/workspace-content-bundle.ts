import type { ContentBundle } from '@threadplane/cockpit-shell';
import { packShikiHtml, unpackShikiHtml, type PackedCode } from './packed-code';

/** A capability's content as the page sends it to the browser. */
export interface WebsiteContentBundle extends Omit<ContentBundle, 'codeFiles'> {
  readonly codeFiles: Readonly<Record<string, string | PackedCode>>;
}

/**
 * What the docs workspace in the browser reads, and no more.
 *
 * - `codeFiles` is the Code tab's highlighted markup, packed (see
 *   `packed-code.ts`); the surface rebuilds it when the tab renders a file.
 * - `codeSources` is the raw text `<ExampleCode>` slices on the server.
 * - `docSections` feeds the shell's built-in API panel, which the website
 *   replaces with its own `apiSlot` on every route.
 *
 * Nothing in the browser reads the last two, so they stay behind.
 */
export function browserContentBundle(
  bundle: ContentBundle
): WebsiteContentBundle {
  return {
    ...bundle,
    codeFiles: Object.fromEntries(
      Object.entries(bundle.codeFiles).map(([path, html]) => [
        path,
        packShikiHtml(html),
      ])
    ),
    codeSources: {},
    docSections: [],
  };
}

/**
 * The bundle the workspace shell expects. Each file's markup is rebuilt the
 * first time it is read, which is when the Code tab shows it.
 */
export function expandContentBundle(
  bundle: WebsiteContentBundle
): ContentBundle {
  const packed = Object.entries(bundle.codeFiles);
  if (packed.every(([, file]) => typeof file === 'string'))
    return bundle as ContentBundle;
  const codeFiles: Record<string, string> = {};
  for (const [path, file] of packed) {
    let html: string | undefined;
    Object.defineProperty(codeFiles, path, {
      enumerable: true,
      get: () => (html ??= unpackShikiHtml(file)),
    });
  }
  return { ...bundle, codeFiles };
}
