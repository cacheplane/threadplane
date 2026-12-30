import {
  cockpitManifest,
  deriveAvailableModes,
  getFrontendCapabilityDescriptor,
  type CockpitManifestIdentity,
  resolveDocsWorkspace,
  parseDocsNarrativePath,
  docsNarrativeHref,
  type WorkspaceResolution,
  type DocsFramework,
} from '@threadplane/cockpit-registry';
import {
  buildNavigationTree,
  getContentBundle,
  getWorkspacePresentation,
  type ContentBundle,
  type NavigationProduct,
  type WorkspacePresentation,
} from '@threadplane/cockpit-shell';
import { resolveNarrativeDocument } from './docs-catalog';
import type { ExampleCodeContext } from './example-code';
import { createElement, type ReactNode } from 'react';
import { DocsExamples } from '../components/workspace/DocsExamples';
import { LocalChatRun } from '../components/docs/chat/ChatOverview';
import { ChatLayoutDemo } from '../components/docs/chat/ChatLayoutDemo';
import { ChatGuideDemo } from '../components/docs/chat/ChatGuideDemo';
import { getChatGuide } from './chat-guides';
import { GeneratedApiMode } from '../components/docs/api/GeneratedApiMode';
import { getDocsExamples } from './docs-examples';
import { packDocsExamples } from './docs-examples-wire';

export interface WebsiteWorkspaceVariant {
  readonly resolution: WorkspaceResolution;
  readonly presentation: WorkspacePresentation;
  readonly contentBundle: ContentBundle;
}

export interface WebsiteWorkspacePageModel extends WebsiteWorkspaceVariant {
  readonly navigationTree: NavigationProduct[];
  readonly runFallbackSlot: ReactNode;
  readonly apiSlot: ReactNode;
}

// These articles share a guide's Run example while keeping their own URLs,
// titles and framework switcher. The source files belong to the guide.
function borrowedRuntimeSlug(document: ReturnType<typeof parseDocsNarrativePath>) {
  if (document?.scope !== 'framework') return undefined;
  switch (document.slug.join('/')) {
    case 'getting-started/quickstart':
      return ['ag-ui', 'reference', 'event-mapping'];
    case 'chat/getting-started/introduction':
      return ['chat', 'concepts', 'message-model'];
    case 'chat/getting-started/quickstart':
      return ['langgraph', 'guides', 'streaming'];
    default:
      return undefined;
  }
}

export function getWebsiteDocumentResolution(options: {
  docsPath: string;
  title: string;
}): WorkspaceResolution {
  const document = parseDocsNarrativePath(options.docsPath);
  const frontend =
    document?.scope === 'framework' ? document.framework : 'angular';
  const borrowedSlug = borrowedRuntimeSlug(document);
  const examplePath = borrowedSlug
    ? docsNarrativeHref({ scope: 'framework', framework: frontend, slug: borrowedSlug })
    : options.docsPath;
  let resolution = resolveDocsWorkspace(examplePath, options.title);
  if (resolution.kind === 'mapped') {
    const descriptor = getFrontendCapabilityDescriptor(
      resolution.identity as CockpitManifestIdentity,
      frontend
    );
    if (descriptor) {
      const modes = deriveAvailableModes({ docsPath: options.docsPath, descriptor });
      resolution = {
        ...resolution,
        identity: {
          ...resolution.identity,
          docsPath: options.docsPath,
          id:
            frontend === 'react'
              ? `${resolution.identity.id}:react`
              : resolution.identity.id,
          title: borrowedSlug
            ? options.title
            : frontend === 'react' ? descriptor.title : resolution.identity.title,
          availableModes: modes.filter((mode) => !borrowedSlug || mode !== 'Code'),
        },
      };
    } else if (frontend === 'react') {
      resolution = {
        kind: 'docs-only',
        docsPath: options.docsPath,
        title: options.title,
        unavailableReason: 'no-workspace-capability',
      };
    }
  }
  return resolution;
}

const localRepliesByGuide = new Map<string, 'slow' | 'instant' | 'answers'>([
  ['chat/getting-started/try-without-a-backend', 'slow'],
  ['chat/getting-started/coding-agents', 'instant'],
  ['chat/getting-started/installation', 'instant'],
  ['chat/getting-started/changelog', 'answers'],
]);

export async function getWebsiteWorkspacePage(options: {
  docsPath: string;
  title: string;
  framework?: DocsFramework;
}): Promise<WebsiteWorkspacePageModel> {
  const resolution = getWebsiteDocumentResolution(options);
  const document = parseDocsNarrativePath(options.docsPath);
  const frontend =
    document?.scope === 'framework'
      ? document.framework
      : options.framework ?? 'angular';
  const example = getWorkspacePresentation(resolution, frontend);
  const slug = document?.scope === 'framework' ? document.slug.join('/') : '';
  const localReply = localRepliesByGuide.get(slug);
  const guide = resolution.kind === 'docs-only' && getChatGuide(slug);
  const presentation = borrowedRuntimeSlug(document) && example.kind === 'capability'
    ? { ...example, codeAssetPaths: [], backendAssetPaths: [], promptAssetPaths: [] }
    : example;

  return {
    resolution,
    presentation,
    contentBundle: await getContentBundle(presentation),
    runFallbackSlot:
      slug === 'chat/guides/layout-modes'
        ? createElement(ChatLayoutDemo, {
            key: options.docsPath,
            framework: frontend,
          })
        : guide
        ? createElement(ChatGuideDemo, { key: options.docsPath, framework: frontend, guide })
        : localReply
        ? createElement(LocalChatRun, {
            key: options.docsPath,
            framework: frontend,
            initialReply: localReply,
          })
        : createElement(DocsExamples, {
            key: options.docsPath,
            // The browser already holds the catalog. Send positions and titles only.
            examples: packDocsExamples(getDocsExamples()),
            framework: document?.scope === 'framework' ? frontend : options.framework ?? 'all',
          }),
    apiSlot: createElement(GeneratedApiMode, { docsPath: options.docsPath }),
    // The shell reads the tree for one thing on a docs route: to find the
    // mapped capability's own entry. Its sibling list belongs to a navigation
    // pane that docs routes replace with their own, so the page sends the
    // entry inside its product and section and leaves the rest behind. A
    // docs-only page, which every API reference page is, has no entry at all.
    navigationTree:
      resolution.kind !== 'mapped'
        ? []
        : capabilityNavigationTree(frontend).flatMap((product) => {
            const sections = product.sections.flatMap((section) => {
              const entries = section.entries.filter(
                (entry) => entry.id === resolution.identity.id
              );
              return entries.length ? [{ ...section, entries }] : [];
            });
            return sections.length ? [{ ...product, sections }] : [];
          }),
  };
}

/** Every capability that has a guide in `frontend`, with that guide's route. */
function capabilityNavigationTree(frontend: DocsFramework): NavigationProduct[] {
  return buildNavigationTree(cockpitManifest).map((product) => ({
    ...product,
    sections: product.sections.map((section) => ({
      ...section,
      entries: section.entries.flatMap((entry) => {
        const target = parseDocsNarrativePath(entry.docsPath);
        const descriptor = getFrontendCapabilityDescriptor(entry, frontend);
        const href =
          target?.scope === 'framework'
            ? docsNarrativeHref({ ...target, framework: frontend })
            : entry.docsPath;
        if (!resolveNarrativeDocument(href)) return [];
        if (frontend === 'react' && !descriptor) return [];
        return [
          {
            ...entry,
            id: frontend === 'react' ? `${entry.id}:react` : entry.id,
            docsPath:
              target?.scope === 'framework'
                ? docsNarrativeHref({ ...target, framework: frontend })
                : entry.docsPath,
          },
        ];
      }),
    })),
  }));
}

/**
 * The example a docs page may include code from. Null for docs-only pages and
 * for capabilities that declare no code assets, so `<ExampleCode>` on such a
 * page throws at build time instead of rendering nothing.
 */
export function getExampleCodeContext(
  model: WebsiteWorkspaceVariant,
  codeFiles?: ExampleCodeContext['codeFiles']
): ExampleCodeContext | null {
  const { presentation, contentBundle } = model;
  if (presentation.kind !== 'capability') return null;
  const assetPaths = [
    ...presentation.codeAssetPaths,
    ...presentation.backendAssetPaths,
  ];
  if (assetPaths.length === 0) return null;
  return {
    docsPath: presentation.docsPath,
    assetPaths,
    sources: contentBundle.codeSources,
    codeFiles,
  };
}
