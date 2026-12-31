import { getNarrativeDocuments, type DocumentVariant } from './docs-catalog';
import { getLibraryConfig } from './docs-config';

export interface DocsExample {
  href: string;
  title: string;
  description: string;
  framework: 'angular' | 'react';
  library: string;
  libraryLabel: string;
}

/**
 * The example directory as a page sends it. An example whose guide is in the
 * docs catalog travels as that guide's position in the catalog and the
 * example's own title; the browser, which already holds the catalog, fills in
 * the rest. An example that cannot be written that way travels whole.
 */
export type PackedDocsExamples = readonly (
  | readonly [document: number, title: string]
  | DocsExample
)[];

// The recording predates the Answer UI section. Keep its cockpit URL stable.
export function exampleLibrary(document: DocumentVariant) {
  return document.id === 'render/guides/answer-ui' ? 'answer-ui' : document.library;
}

function fromCatalog(
  document: DocumentVariant | undefined,
  title: string
): DocsExample | null {
  if (!document || document.scope === 'shared') return null;
  const library = exampleLibrary(document);
  const libraryLabel = library && getLibraryConfig(library)?.title;
  if (!library || !libraryLabel) return null;
  return {
    href: `${document.href}?mode=run`,
    title,
    description: document.description,
    framework: document.scope,
    library,
    libraryLabel,
  };
}

export function unpackDocsExamples(
  packed: PackedDocsExamples
): readonly DocsExample[] {
  const documents = getNarrativeDocuments();
  return packed.flatMap((item) => {
    if (!Array.isArray(item)) return [item as DocsExample];
    const example = fromCatalog(documents[item[0]], item[1]);
    return example ? [example] : [];
  });
}

/** Lossless: every example either rebuilds exactly or is sent as it is. */
export function packDocsExamples(
  examples: readonly DocsExample[]
): PackedDocsExamples {
  const documents = getNarrativeDocuments();
  const positions = new Map(
    documents.map((document, index) => [`${document.href}?mode=run`, index])
  );
  return examples.map((example) => {
    const index = positions.get(example.href);
    if (index === undefined) return example;
    const rebuilt = fromCatalog(documents[index], example.title);
    return rebuilt && JSON.stringify(rebuilt) === JSON.stringify(example)
      ? ([index, example.title] as const)
      : example;
  });
}
