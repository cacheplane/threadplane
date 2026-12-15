import {
  cockpitManifest,
  getFrontendCapabilityDescriptor,
  resolveDocsWorkspace,
} from '@threadplane/cockpit-registry';
import { getNarrativeDocuments } from './docs-catalog';
import { getLibraryConfig, type LibraryId } from './docs-config';
import type { DocsExample } from './docs-examples-wire';

export type { DocsExample } from './docs-examples-wire';

let cached: readonly DocsExample[] | undefined;

/**
 * Only publish destinations whose framework has an actual registered runtime.
 *
 * Server only: it reads the capability manifest, which no page outside the
 * workspace loads. A page sends the list through `packDocsExamples`.
 */
export function getDocsExamples(): readonly DocsExample[] {
  return (cached ??= buildDocsExamples());
}

function buildDocsExamples(): DocsExample[] {
  const seen = new Set<string>();
  return getNarrativeDocuments()
    .flatMap((document) => {
      if (document.scope === 'shared') return [];
      const resolution = resolveDocsWorkspace(document.href, document.title);
      if (resolution.kind !== 'mapped') return [];
      const entry = cockpitManifest.find(
        (candidate) => candidate.id === resolution.identity.id
      );
      if (!entry) return [];
      const descriptor = getFrontendCapabilityDescriptor(entry, document.scope);
      if (!descriptor?.runtimeUrl) return [];
      const key = `${document.scope}:${descriptor.runtimeUrl}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          href: `${document.href}?mode=run`,
          title: descriptor.title.replace(
            /\s*\((?:Python|React|Angular)\)$/u,
            ''
          ),
          description: document.description,
          framework: document.scope,
          library: document.library ?? resolution.identity.product,
          libraryLabel:
            getLibraryConfig(document.library as LibraryId)?.title ??
            resolution.identity.product,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.library.localeCompare(b.library) || a.title.localeCompare(b.title)
    );
}
