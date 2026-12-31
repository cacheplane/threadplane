import apiEntrypoints from '../../content/api/entrypoints.json';
import galleries from './docs-galleries.json';
import { apiSymbolHref } from './api-reference-model';
import { getFrameworkDocuments } from './docs-catalog';
import type { DocsFramework } from '@threadplane/cockpit-registry/docs-routes';

export type LibraryId =
  | 'langgraph'
  | 'render'
  | 'chat'
  | 'ag-ui'
  | 'a2ui'
  | 'answer-ui'
  | 'middleware'
  | 'runtimes'
  | 'deep-agents';

export interface DocsPage {
  title: string;
  slug: string;
  section: string;
  /** Navigation destination for generated reference pages; no authored MDX. */
  href?: string;
}

export interface DocsSection {
  title: string;
  id: string;
  color: 'blue' | 'red';
  pages: DocsPage[];
}

/**
 * Adapters connect a backend agent runtime; libraries are the companion
 * packages around them. The picker groups on this.
 */
export type LibraryGroup = 'adapter' | 'library';

export interface DocsLibrary {
  id: LibraryId;
  title: string;
  /**
   * Long form. Fallback for the page `<meta name="description">` via
   * {@link resolveDocDescription} — not shown in the picker.
   */
  description: string;
  group: LibraryGroup;
  /**
   * Shown under the name in the library picker. Adapters only — the companion
   * libraries are self-describing, and a tagline there is just noise. Keep to
   * three or four words so picker rows cannot wrap.
   */
  tagline?: string;
  /** Optional external live-demo URL, surfaced contextually in docs nav. */
  demoUrl?: string;
  /** Optional label override for the demo link. Defaults to 'Live demo'. */
  demoLabel?: string;
  sections: DocsSection[];
}

export interface SpecialDocsPage {
  path: string;
  contentPath: string;
  title: string;
  description: string;
}

export const galleryDirectory = {
  href: '/docs/galleries',
  title: 'Component galleries',
  description: 'Choose Angular or React in the docs menu to explore live components and copy examples for your framework.',
};

export const specialDocsPages: SpecialDocsPage[] = [
  {
    path: '/docs/choosing-an-adapter',
    contentPath: 'choosing-an-adapter/index.mdx',
    title: 'Choosing an adapter',
    description:
      'Compare the AG-UI and LangGraph adapters for streaming, tools, approvals and thread history. Check AG-UI provider support and get started with Angular or React.',
  },
];

export const docsConfig: DocsLibrary[] = [
  {
    id: 'langgraph',
    title: 'LangGraph',
    description: 'Connect applications to LangGraph and LangChain agents',
    group: 'adapter',
    tagline: 'LangGraph and LangChain',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quick Start',
            slug: 'quickstart',
            section: 'getting-started',
          },
          {
            title: 'Installation',
            slug: 'installation',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          { title: 'Streaming', slug: 'streaming', section: 'guides' },
          { title: 'Persistence', slug: 'persistence', section: 'guides' },
          {
            title: 'Durable Execution',
            slug: 'durable-execution',
            section: 'guides',
          },
          { title: 'Interrupts', slug: 'interrupts', section: 'guides' },
          { title: 'Memory', slug: 'memory', section: 'guides' },
          { title: 'Time Travel', slug: 'time-travel', section: 'guides' },
          { title: 'Subgraphs', slug: 'subgraphs', section: 'guides' },
          { title: 'Testing', slug: 'testing', section: 'guides' },
          {
            title: 'Live Evaluation',
            slug: 'live-evaluation',
            section: 'guides',
          },
          {
            title: 'Trajectory Judge',
            slug: 'trajectory-judge',
            section: 'guides',
          },
          { title: 'Deployment', slug: 'deployment', section: 'guides' },
          { title: 'Lifecycle Signals', slug: 'lifecycle', section: 'guides' },
        ],
      },
      {
        title: 'Concepts',
        id: 'concepts',
        color: 'red',
        pages: [
          {
            title: 'Conversation Turns',
            slug: 'conversation-turns',
            section: 'concepts',
          },
          {
            title: 'Agent Contract',
            slug: 'agent-contract',
            section: 'concepts',
          },
          {
            title: 'Angular Signals',
            slug: 'angular-signals',
            section: 'concepts',
          },
          {
            title: 'LangGraph Basics',
            slug: 'langgraph-basics',
            section: 'concepts',
          },
          {
            title: 'Agent Architecture',
            slug: 'agent-architecture',
            section: 'concepts',
          },
          {
            title: 'State Management',
            slug: 'state-management',
            section: 'concepts',
          },
          {
            title: 'Model Decisions',
            slug: 'model-decisions',
            section: 'concepts',
          },
        ],
      },
    ],
  },
  {
    id: 'render',
    // Display label only. The package is @threadplane/angular/render and the docs URL
    // stays /docs/render/ — but every page of prose calls it json-render.
    title: 'json-render',
    description: 'Declarative UI rendering from JSON specifications',
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quick Start',
            slug: 'quickstart',
            section: 'getting-started',
          },
          {
            title: 'Installation',
            slug: 'installation',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Concepts',
        id: 'concepts',
        color: 'red',
        pages: [
          {
            title: 'How json-render works',
            slug: 'how-it-works',
            section: 'concepts',
          },
          {
            title: 'json-render vs A2UI',
            slug: 'json-render-vs-a2ui',
            section: 'concepts',
          },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          { title: 'Component Registry', slug: 'registry', section: 'guides' },
          {
            title: 'Element Rendering',
            slug: 'element-rendering',
            section: 'guides',
          },
          {
            title: 'Computed Functions',
            slug: 'computed-functions',
            section: 'guides',
          },
          { title: 'State Store', slug: 'state-store', section: 'guides' },
          { title: 'Specs & Elements', slug: 'specs', section: 'guides' },
          { title: 'Repeat Loops', slug: 'repeat-loops', section: 'guides' },
          { title: 'Events & Handlers', slug: 'events', section: 'guides' },
          { title: 'Lifecycle Signals', slug: 'lifecycle', section: 'guides' },
          { title: 'Answer UI', slug: 'answer-ui', section: 'guides' },
        ],
      },
    ],
  },
  {
    id: 'chat',
    title: 'Chat',
    description: 'Pre-built chat UI components for agent interfaces',
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Overview',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quickstart',
            slug: 'quickstart',
            section: 'getting-started',
          },
          {
            title: 'Try without a backend',
            slug: 'try-without-a-backend',
            section: 'getting-started',
          },
          {
            title: 'Coding agents',
            slug: 'coding-agents',
            section: 'getting-started',
          },
          {
            title: 'Installation',
            slug: 'installation',
            section: 'getting-started',
          },
          { title: 'Changelog', slug: 'changelog', section: 'getting-started' },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          { title: 'Layout modes', slug: 'layout-modes', section: 'guides' },
          { title: 'Theming', slug: 'theming', section: 'guides' },
          { title: 'Markdown rendering', slug: 'markdown', section: 'guides' },
          { title: 'Generative UI', slug: 'generative-ui', section: 'guides' },
          { title: 'Client tools', slug: 'client-tools', section: 'guides' },
          {
            title: 'Custom A2UI catalogs',
            slug: 'custom-catalogs',
            section: 'guides',
          },
          { title: 'Streaming', slug: 'streaming', section: 'guides' },
          {
            title: 'Error handling',
            slug: 'error-handling',
            section: 'guides',
          },
          {
            title: 'Writing an adapter',
            slug: 'writing-an-adapter',
            section: 'guides',
          },
          {
            title: 'Thread routing',
            slug: 'thread-routing',
            section: 'guides',
          },
          {
            title: 'Edit and versions',
            slug: 'edit-and-versions',
            section: 'guides',
          },
          { title: 'Chat lifecycle', slug: 'lifecycle', section: 'guides' },
        ],
      },
      {
        title: 'Concepts',
        id: 'concepts',
        color: 'red',
        pages: [
          {
            title: 'Primitives vs. compositions',
            slug: 'primitives-vs-compositions',
            section: 'concepts',
          },
          {
            title: 'Message model',
            slug: 'message-model',
            section: 'concepts',
          },
        ],
      },
      {
        title: 'Components',
        id: 'components',
        color: 'red',
        pages: [
          { title: 'ChatComponent', slug: 'chat', section: 'components' },
          { title: 'ChatPopup', slug: 'chat-popup', section: 'components' },
          { title: 'ChatSidebar', slug: 'chat-sidebar', section: 'components' },
          { title: 'ChatSidenav', slug: 'chat-sidenav', section: 'components' },
          {
            title: 'ChatMessageList',
            slug: 'chat-message-list',
            section: 'components',
          },
          { title: 'ChatTrace', slug: 'chat-trace', section: 'components' },
          { title: 'ChatInput', slug: 'chat-input', section: 'components' },
          {
            title: 'ChatReasoning',
            slug: 'chat-reasoning',
            section: 'components',
          },
          {
            title: 'ChatInterruptPanel',
            slug: 'chat-interrupt-panel',
            section: 'components',
          },
          {
            title: 'ChatToolCalls',
            slug: 'chat-tool-calls',
            section: 'components',
          },
          {
            title: 'chatToolCallTemplate',
            slug: 'chat-tool-call-template',
            section: 'components',
          },
          {
            title: 'chatActivityTemplate',
            slug: 'chat-activity-template',
            section: 'components',
          },
          {
            title: 'chatRunActivityTemplate',
            slug: 'chat-run-activity-template',
            section: 'components',
          },
          {
            title: 'chatInterruptTemplate',
            slug: 'chat-interrupt-template',
            section: 'components',
          },
          {
            title: 'ChatToolCallCard',
            slug: 'chat-tool-call-card',
            section: 'components',
          },
          {
            title: 'ChatSubagentCard',
            slug: 'chat-subagent-card',
            section: 'components',
          },
          { title: 'ChatDebug', slug: 'chat-debug', section: 'components' },
          { title: 'ChatSelect', slug: 'chat-select', section: 'components' },
        ],
      },
      {
        title: 'A2UI',
        id: 'a2ui',
        color: 'red',
        pages: [
          { title: 'Overview', slug: 'overview', section: 'a2ui' },
          {
            title: 'A2uiSurfaceComponent',
            slug: 'surface-component',
            section: 'a2ui',
          },
          {
            title: 'createA2uiSurfaceStore()',
            slug: 'surface-store',
            section: 'a2ui',
          },
          { title: 'Component Catalog', slug: 'catalog', section: 'a2ui' },
        ],
      },
      {
        title: 'Migrations',
        id: 'migrations',
        color: 'blue',
        pages: [
          {
            title: 'Upgrade an existing application',
            slug: 'upgrading',
            section: 'migrations',
          },
        ],
      },
    ],
  },
  {
    id: 'ag-ui',
    title: 'AG-UI',
    description:
      'Adapter for AG-UI-compatible backends including CrewAI, Mastra, Microsoft AF, AG2, Pydantic AI, and AWS Strands',
    group: 'adapter',
    tagline: 'Any AG-UI backend',
    demoUrl: 'https://ag-ui.threadplane.ai',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quick Start',
            slug: 'quickstart',
            section: 'getting-started',
          },
          {
            title: 'Installation',
            slug: 'installation',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Concepts',
        id: 'concepts',
        color: 'red',
        pages: [
          { title: 'Architecture', slug: 'architecture', section: 'concepts' },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          { title: 'Fake Agent', slug: 'fake-agent', section: 'guides' },
          { title: 'Citations', slug: 'citations', section: 'guides' },
          { title: 'Custom Events', slug: 'custom-events', section: 'guides' },
          { title: 'Interrupts', slug: 'interrupts', section: 'guides' },
          { title: 'Client Tools', slug: 'client-tools', section: 'guides' },
          { title: 'Tool Views', slug: 'tool-views', section: 'guides' },
          { title: 'Generative UI', slug: 'json-render', section: 'guides' },
          { title: 'Subagents', slug: 'subagents', section: 'guides' },
          { title: 'Testing', slug: 'testing', section: 'guides' },
          { title: 'Deployment', slug: 'deployment', section: 'guides' },
          {
            title: 'Troubleshooting',
            slug: 'troubleshooting',
            section: 'guides',
          },
        ],
      },
      {
        title: 'Reference',
        id: 'reference',
        color: 'blue',
        pages: [
          {
            title: 'Event Mapping',
            slug: 'event-mapping',
            section: 'reference',
          },
        ],
      },
    ],
  },
  {
    id: 'a2ui',
    title: 'A2UI',
    description: 'Protocol types and helpers for agent-driven UI surfaces',
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quick Start',
            slug: 'quickstart',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          {
            title: 'Message Protocol',
            slug: 'message-protocol',
            section: 'guides',
          },
          { title: 'Data Model', slug: 'data-model', section: 'guides' },
          {
            title: 'Adapters and validation',
            slug: 'adapters-and-validation',
            section: 'guides',
          },
        ],
      },
      {
        title: 'Reference',
        id: 'reference',
        color: 'blue',
        pages: [
          { title: 'Schema', slug: 'schema', section: 'reference' },
          {
            title: 'Parsing and inspecting frames',
            slug: 'parser-resolver-guards',
            section: 'reference',
          },
        ],
      },
    ],
  },
  {
    id: 'middleware',
    title: 'Middleware',
    description: 'Backend helpers for browser-executed client tools',
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
          {
            title: 'Quick Start',
            slug: 'quickstart',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Guides',
        id: 'guides',
        color: 'blue',
        pages: [
          {
            title: 'LangGraph.js Client Tools',
            slug: 'langgraph-client-tools',
            section: 'guides',
          },
          {
            title: 'Python LangGraph Middleware',
            slug: 'python-langgraph',
            section: 'guides',
          },
          {
            title: 'Model Decisions',
            slug: 'model-decisions',
            section: 'guides',
          },
        ],
      },
    ],
  },
  {
    id: 'runtimes',
    title: 'Runtimes',
    description:
      'Measured AG-UI runtime integrations behind @threadplane/ag-ui',
    // Reference material *behind* the AG-UI adapter, not an adapter you pick.
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'AWS Strands',
        id: 'aws-strands',
        color: 'blue',
        pages: [
          { title: 'Overview', slug: 'overview', section: 'aws-strands' },
          { title: 'Quickstart', slug: 'quickstart', section: 'aws-strands' },
          {
            title: 'How It Connects',
            slug: 'how-it-connects',
            section: 'aws-strands',
          },
          {
            title: 'Bedrock and AgentCore',
            slug: 'agentcore',
            section: 'aws-strands',
          },
        ],
      },
      {
        title: 'Microsoft Agent Framework',
        id: 'microsoft-agent-framework',
        color: 'red',
        pages: [
          {
            title: 'Overview',
            slug: 'overview',
            section: 'microsoft-agent-framework',
          },
          {
            title: 'Quickstart',
            slug: 'quickstart',
            section: 'microsoft-agent-framework',
          },
          {
            title: 'How It Connects',
            slug: 'how-it-connects',
            section: 'microsoft-agent-framework',
          },
        ],
      },
      {
        title: 'Mastra',
        id: 'mastra',
        color: 'blue',
        pages: [
          { title: 'Overview', slug: 'overview', section: 'mastra' },
          { title: 'Quickstart', slug: 'quickstart', section: 'mastra' },
          {
            title: 'How It Connects',
            slug: 'how-it-connects',
            section: 'mastra',
          },
        ],
      },
    ],
  },
  {
    id: 'deep-agents',
    title: 'Deep Agents',
    description:
      'Rendering the Deep Agents middleware capabilities — planning, filesystem, subagents, memory, and skills — in an Angular UI',
    // The framework is a LangGraph agent harness, so these pages sit behind the
    // LangGraph adapter rather than beside it. Reference material, not a pick.
    group: 'library',
    sections: [
      {
        title: 'Getting Started',
        id: 'getting-started',
        color: 'blue',
        pages: [
          {
            title: 'Introduction',
            slug: 'introduction',
            section: 'getting-started',
          },
        ],
      },
      {
        title: 'Capabilities',
        id: 'capabilities',
        color: 'blue',
        pages: [
          { title: 'Planning', slug: 'planning', section: 'capabilities' },
          { title: 'Filesystem', slug: 'filesystem', section: 'capabilities' },
          { title: 'Subagents', slug: 'subagents', section: 'capabilities' },
          { title: 'Memory', slug: 'memory', section: 'capabilities' },
          { title: 'Skills', slug: 'skills', section: 'capabilities' },
        ],
      },
    ],
  },
  {
    id: 'answer-ui',
    title: 'Intelligent Answer UI',
    description: 'Interactive controls and charts in Markdown replies',
    group: 'library',
    sections: [
      {
        id: 'getting-started',
        title: 'Getting Started',
        color: 'blue',
        pages: [
          { title: 'Introduction', slug: 'introduction', section: 'getting-started' },
          { title: 'Quickstart', slug: 'quickstart', section: 'getting-started' },
          { title: 'Installation', slug: 'installation', section: 'getting-started' },
        ],
      },
      {
        id: 'guides',
        title: 'Guides',
        color: 'blue',
        pages: [
          { title: 'Markdown and blocks', slug: 'message-format', section: 'guides' },
          { title: 'Controls and state', slug: 'controls-and-state', section: 'guides' },
          { title: 'Charts and diagrams', slug: 'charts-and-diagrams', section: 'guides' },
          { title: 'Streaming', slug: 'streaming', section: 'guides' },
          { title: 'Chat and history', slug: 'chat-history', section: 'guides' },
          { title: 'Custom renderers', slug: 'custom-renderers', section: 'guides' },
          { title: 'Prompting and validation', slug: 'prompting-and-validation', section: 'guides' },
        ],
      },
      {
        id: 'reference',
        title: 'Reference',
        color: 'blue',
        pages: [
          { title: 'Primitive reference', slug: 'primitives', section: 'reference' },
          { title: 'Runtime and limits', slug: 'runtime-and-limits', section: 'reference' },
        ],
      },
    ],
  },
];

// Keep guide bundles small: this manifest contains import paths, not symbol data.
for (const library of docsConfig) {
  const entrypoints = apiEntrypoints.filter(
    (entry) => entry.docLibrary === library.id
  );
  if (entrypoints.length === 0) continue;
  library.sections.push({
    title: 'API Reference',
    id: 'api',
    color: 'blue',
    pages: entrypoints.map((entry) => ({
      title: entry.importPath,
      section: 'api',
      slug: entry.id,
      href: apiSymbolHref(entry.id),
    })),
  });
}

export function getLibraryConfig(libraryId: string): DocsLibrary | undefined {
  return docsConfig.find((l) => l.id === libraryId);
}

/**
 * Where a library's breadcrumb rung points.
 *
 * There is no `/docs/<library>` index route, so the rung links the library's
 * introduction page instead. Both the shell header's `contextTrail` and the
 * BreadcrumbList structured data on the same page call this, because Google
 * expects the markup to match what the user sees — deriving both from one
 * function is what makes that true by construction rather than by comment.
 */
export function libraryIntroPath(
  library: string,
  framework: DocsFramework = 'angular'
): string {
  return (
    getFrameworkDocuments(framework).find(
      (document) => document.library === library
    )?.href ?? `/docs/${framework}/getting-started/quickstart`
  );
}

/** Narrative destinations come from the catalog; API entries retain their generated identity. */
export function getFrameworkDocsConfig(
  framework: DocsFramework
): DocsLibrary[] {
  const documents = getFrameworkDocuments(framework);
  return docsConfig.flatMap((library) => {
    const available = documents.filter(
      (document) => document.library === library.id
    );
    if (available.length === 0) return [];
    const sections = library.sections.flatMap((section) => {
      if (section.id === 'api') {
        const pages = section.pages.filter((page) =>
          apiEntrypoints.some(
            (entry) =>
              entry.id === page.slug &&
              [framework, 'shared', 'backend'].includes(entry.framework)
          )
        );
        return pages.length ? [{ ...section, pages }] : [];
      }
      const pages = available
        .filter((document) => document.section === section.id)
        .map((document) => ({
          title: document.title,
          section: document.section,
          slug: document.slug,
          href: document.href,
        }));
      return pages.length ? [{ ...section, pages }] : [];
    });
    return [{ ...library, sections }];
  });
}

/** Gallery shortcuts belong in navigation, outside the narrative chapter order. */
export function getDocsNavigation(framework: DocsFramework): DocsLibrary[] {
  const libraries = getFrameworkDocsConfig(framework);
  for (const library of libraries) {
    if (!Object.hasOwn(galleries, library.id)) continue;
    const gallery = galleries[library.id as keyof typeof galleries];
    const guides = library.sections.find(section => section.id === 'guides');
    guides?.pages.unshift({
      title: 'Component Gallery',
      section: 'guides',
      slug: 'gallery',
      href: gallery.path,
    });
  }
  return libraries;
}

export function getLibraryPages(libraryId: string): DocsPage[] {
  const lib = getLibraryConfig(libraryId);
  if (!lib) return [];
  return lib.sections.flatMap((s) => s.pages);
}

export function findDocsPage(
  library: string,
  section: string,
  slug: string
): DocsPage | undefined {
  return getLibraryPages(library).find(
    (p) => p.section === section && p.slug === slug
  );
}

export function getDocsSection(
  library: string,
  sectionId: string
): DocsSection | undefined {
  const lib = getLibraryConfig(library);
  return lib?.sections.find((s) => s.id === sectionId);
}
