import type ApiLegacyRedirects from './api-legacy-redirects.json';
import type LegacyPaths from './docs-legacy-paths.json';
import type WhitepaperDownloads from './src/lib/whitepaper-downloads.json';
import { composePlugins, withNx } from '@nx/next';
import type { WithNxOptions } from '@nx/next/plugins/with-nx';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import type * as BuildRevision from './build-revision.cjs';
import type * as TraceContent from './trace-content.cjs';

const websiteAppDir = dirname(fileURLToPath(import.meta.url));
// Next's transpiled config module may lack module.filename. Anchor relative
// resolution here; the typed import also lets Nx copy the helper into dist.
const { resolveDocsBuildRevision }: typeof BuildRevision = createRequire(
  import.meta.url
)('./build-revision.cjs');
const apiLegacyRedirects: typeof ApiLegacyRedirects = createRequire(
  import.meta.url
)('./api-legacy-redirects.json');
const legacyPaths: typeof LegacyPaths = createRequire(import.meta.url)(
  './docs-legacy-paths.json'
);
const whitepaperDownloads: typeof WhitepaperDownloads = createRequire(
  import.meta.url
)('./src/lib/whitepaper-downloads.json');
const { finalizeWebsiteContentTraces }: typeof TraceContent = createRequire(
  import.meta.url
)('./trace-content.cjs');

function moveDocs(source: string, destination: string) {
  return ['/docs', '/api/markdown'].map((prefix) => ({
    source: `${prefix}/${source}`,
    destination: `${prefix}/${destination}`,
    permanent: true,
  }));
}

// The framework split moved existing guides intact. Freeze the old inventory
// so a later rename cannot silently drop the original URLs.
const narrativeMoves = legacyPaths.narrative.flatMap((path) =>
  moveDocs(
    path,
    path.startsWith('middleware/') ? `shared/${path}` : `angular/${path}`
  )
);

// The session migration replaced the two Angular adapters with one provider.
// Use its type for the injected agent and each backend's own session options.
const apiMoves = {
  'ag-ui/AgUiAgent': 'angular/Agent',
  'ag-ui/AgUiInterruptPersistence': 'ag-ui/SessionPersistence',
  'ag-ui/AgUiThreadRecord': 'ag-ui/ThreadRecord',
  'ag-ui/ToAgentOptions': 'ag-ui/SessionOptions',
  'ag-ui/toAgent': 'ag-ui/createSession',
  'chat/AgentRef': 'angular/AgentRef',
  'chat/createAgentRef': 'angular/createAgentRef',
  'chat/AgentCustomEvent': 'core/AgentSessionCustomEvent',
  'chat/Subagent': 'angular/chat/AgentSubagent',
  'chat/SubagentStatus': 'angular/chat/AgentSubagentStatus',
  'langgraph/AgentOptions': 'langgraph/SessionOptions',
  'langgraph/Interrupt': 'langgraph/LangGraphWireInterrupt',
  'langgraph/LangGraphAgent': 'angular/Agent',
  'langgraph/SubmitOptions': 'langgraph/LangGraphRunOptions',
  'langgraph/LangGraphThreadsAdapter':
    'langgraph/createLangGraphThreadDirectory',
  'angular/chat/ChatIntelligentUiInputs': 'angular/chat/ChatAnswerUiInputs',
  'angular/chat/ChatIntelligentUiRenderer': 'angular/chat/ChatAnswerUiRenderer',
  'content/message-parts/InteractiveAnswerPart':
    'content/message-parts/AnswerUiBlockPart',
  'content/message-parts/InteractivePart': 'content/message-parts/AnswerUiPart',
  'content/message-parts/interactiveAnswerBlocks':
    'content/message-parts/answerUiBlocks',
  'content/messages/InteractiveAnswerPart': 'content/messages/AnswerUiBlockPart',
  'content/messages/InteractivePart': 'content/messages/AnswerUiPart',
  'content/messages/interactiveEligible': 'content/messages/answerUiEligible',
  'content/messages/interactiveLimits': 'content/messages/answerUiLimits',
  'react/chat/InteractivePartLabels': 'react/chat/AnswerUiPartLabels',
  'react/chat/InteractivePartProps': 'react/chat/AnswerUiPartProps',
  'react/chat/MessageIntelligentUi': 'react/chat/MessageAnswerUi',
};

// These 0.4.0 exports describe the older wire format. Keep links to their
// contracts without presenting the names as exports of the 1.0 runtime.
const a2uiArchive = 'shared/a2ui/reference/sdk-0-4-0';
const archivedA2uiMoves = [
  ...moveDocs(
    'api/a2ui/:name(A2uiClientCapabilities|A2uiClientDataModel|A2uiTheme)',
    a2uiArchive + '#client-metadata'
  ),
  ...moveDocs(
    'api/a2ui/:name(resolveDynamic|A2uiScope|isFunctionCall|isPathRef)',
    a2uiArchive + '#dynamic-values'
  ),
  ...moveDocs(
    'api/a2ui/:name(A2uiFunctionContext|A2uiFunctionImpl|A2uiFunctionRegistry|createA2uiFunctionRegistry)',
    a2uiArchive + '#client-functions'
  ),
  ...moveDocs(
    'api/content/a2ui/:name(A2uiCheckFailure|A2uiValidationErrorMessage|createA2uiActionMessage|evaluateA2uiChecks|resolveA2uiValue)',
    a2uiArchive + '#validation-and-actions'
  ),
  ...moveDocs('api/langgraph/A2uiClientCapabilities', a2uiArchive + '#langgraph-sessions'),
  ...moveDocs('api/react/a2ui/a2uiClientCapabilities', a2uiArchive + '#react-catalogs'),
];

const adapterMoves = ['ag-ui', 'langgraph'].flatMap((adapter) => [
  ...['injectAgent', 'provideAgent', 'AgentConfig'].flatMap((name) =>
    moveDocs(`api/${adapter}/${name}`, `api/angular/${name}`)
  ),
  ...moveDocs(
    `api/${adapter}/CustomStreamEvent`,
    'api/core/AgentSessionCustomEvent'
  ),
  ...moveDocs(
    `api/${adapter}/provideFakeAgent`,
    'api/angular/testing/provideFakeAgent'
  ),
]);

// A wildcard would forward removed symbols such as isAbortError to another
// missing URL. Capture published names in small groups to bound the regex
// size and preserve the case of e.g. CitationTypeMeta vs citationTypeMeta.
function moveExports(from: string, entry: string, names: string[]) {
  const rules = [];
  for (let i = 0; i < names.length; i += 50) {
    const pattern = names.slice(i, i + 50).join('|');
    rules.push(
      ...moveDocs(`api/${from}/:name(${pattern})`, `api/angular/${entry}/:name`)
    );
  }
  return rules;
}

// Some chat exports moved twice. Both historical spellings go straight to
// the new entry point, including the Angular URLs cached by earlier 308s.
const chatMoves = Object.entries(legacyPaths.chatMoves).flatMap(
  ([entry, names]) =>
    ['chat', 'angular/chat'].flatMap((old) => moveExports(old, entry, names))
);

const packageMoves = Object.entries({
  ...legacyPaths.packages,
  ...legacyPaths.chatMoves,
})
  .filter(([entry]) => entry !== 'a2ui')
  .flatMap(([entry, names]) => [
    ...moveDocs(`api/${entry}`, `api/angular/${entry}`),
    ...moveExports(entry, entry, names),
  ]);

export const nextConfig: WithNxOptions = {
  env: {
    THREADPLANE_DOCS_BUILD_REVISION: resolveDocsBuildRevision(process.env),
  },
  // Use this to set Nx-specific options
  // See: https://nx.dev/recipes/next/next-config-setup
  nx: {},
  // Contributor agent guidance lives in the repository's own AGENTS.md;
  // keep `next dev` from writing a second, generated copy into this app.
  agentRules: false,
  experimental: {
    // The on-demand route cache uses literal filenames just like prerendering.
    // Keep it in memory on case-insensitive volumes so e.g. MockAgent and
    // mockAgent stay distinct after the first request (see apiStaticParams).
    isrFlushToDisk: !existsSync(join(websiteAppDir, 'NEXT.CONFIG.TS')),
    // Next 16.4 made `next build` shell out to the `tsc` CLI by default. That
    // applies project-reference file-list rules and checks spec files, which
    // the in-process checker this app has always used does not. Keep the
    // existing build type check until that migration is done deliberately.
    useTypeScriptCli: false,
  },
  compiler: {
    runAfterProductionCompile: async (metadata) => {
      const result = finalizeWebsiteContentTraces(metadata);
      if (result.removed)
        console.log(
          `Finalized website traces: removed ${result.removed} duplicate content entries from ${result.traces} traces`
        );
    },
  },
  outputFileTracingRoot: join(websiteAppDir, '../..'),
  outputFileTracingExcludes: {
    // Dynamic content reads can discover duplicate Nx cache/build copies.
    // Serverless functions use the canonical source content included below;
    // the runnable Nx artifact keeps its own content copy independently.
    '/*': ['../../.nx/**/*', '../../dist/apps/website/content/**/*'],
  },
  outputFileTracingIncludes: {
    '/*': [
      '../../cockpit/**/*.md',
      '../../cockpit/**/*.py',
      '../../cockpit/**/*.ts',
      '../../cockpit/**/*.tsx',
      '../../cockpit/render/answer-ui/*.mts',
      '../../libs/answer-ui/demo/answer-ui-view.ts',
      '../../libs/answer-ui/demo/chart.ts',
      '../../libs/answer-ui/demo/react.tsx',
      '../../deployments/ag-ui-mastra/*.mjs',
      '../../nx.json',
      // The docs search route reads these at request time. Unlike
      // api/markdown it cannot be statically generated, so without this the
      // route deploys with no corpus and returns empty for every query —
      // silently, and only in production.
      'content/docs/**/*.mdx',
      'content/api/**/*.json',
      // Growth validates blog observations against the catalog at request time.
      'content/blog/**/*.mdx',
      // The homepage stage proof lines are derived from the demo recording at
      // build time; traced as a safety net so a runtime read cannot 500.
      '../../examples/chat/angular/public/stage-replay.json',
    ],
  },
  skipTrailingSlashRedirect: true,
  redirects: async () => [
    ...['angular', 'react'].flatMap((framework) =>
      ['a2ui', 'chat', 'render'].flatMap((library) =>
        ['/docs', '/api/markdown'].map((prefix) => ({
          source: `${prefix}/${framework}/${library}/guides/component-gallery`,
          destination: `${prefix}/galleries/${library === 'render' ? 'json-render' : library}`,
          permanent: true,
        }))
      )
    ),
    ...apiLegacyRedirects,
    ...narrativeMoves,
    ...['catalog', 'overview', 'surface-component', 'surface-store'].flatMap(
      (slug) => moveDocs(`render/a2ui/${slug}`, `angular/chat/a2ui/${slug}`)
    ),
    ...Object.entries(apiMoves).flatMap(([from, to]) =>
      moveDocs(`api/${from}`, `api/${to}`)
    ),
    ...adapterMoves,
    ...archivedA2uiMoves,
    ...['chat', 'angular/chat', 'angular/a2ui'].flatMap((entry) =>
      moveDocs(
        `api/${entry}/:name(${legacyPaths.retiredA2ui.join('|')})`,
        'angular/a2ui/guides/message-protocol'
      )
    ),
    ...chatMoves,
    ...packageMoves,
    // Framework entry guides now start with a working conversation.
    ...(['angular', 'react'] as const).flatMap((framework) =>
      ['/docs', '/api/markdown'].map((prefix) => ({
        source: `${prefix}/${framework}/getting-started/introduction`,
        destination: `${prefix}/${framework}/getting-started/quickstart`,
        permanent: true,
      }))
    ),
    // Intelligent UI was renamed before its first release.
    ...['angular', 'react'].flatMap((framework) =>
      moveDocs(
        `${framework}/render/guides/intelligent-ui`,
        `${framework}/render/guides/answer-ui`
      )
    ),
    // The dedicated telemetry docs library was replaced by one policy.
    { source: '/docs/telemetry', destination: '/privacy', permanent: true },
    {
      source: '/docs/telemetry/:path*',
      destination: '/privacy',
      permanent: true,
    },
    {
      source: '/api/markdown/telemetry',
      destination: '/privacy',
      permanent: true,
    },
    {
      source: '/api/markdown/telemetry/:path*',
      destination: '/privacy',
      permanent: true,
    },
    // Installation covers the replacement providers and explains why MIT
    // packages need no activation step, including for CI and offline builds.
    ...[
      'chat/api/provide-chat',
      'chat/api/chat-config',
      'chat/guides/configuration',
      'licensing',
      'licensing/getting-started/introduction',
      'licensing/getting-started/quickstart',
      'licensing/guides/ci-and-offline',
    ].flatMap((path) =>
      moveDocs(path, 'angular/chat/getting-started/installation')
    ),
    // Founder booking link for lifecycle mail. Recipient copy carries this
    // first-party URL so every link matches the sending domain; the temporary
    // redirect lets the calendar page change without touching sent mail.
    {
      source: '/call',
      destination: 'https://calendar.app.google/nK961tWHZd21izKR6',
      permanent: false,
    },
  ],
  rewrites: async () => [
    {
      source: '/ingest/static/:path*',
      destination: 'https://us-assets.i.posthog.com/static/:path*',
    },
    {
      source: '/ingest/:path*',
      destination: 'https://us.i.posthog.com/:path*',
    },
  ],
  headers: async () => [
    // Browsers prefer the response filename over the link's download attribute.
    // Keep direct links viewable inline and use the same name when saving.
    ...Object.values(whitepaperDownloads).map(({ pdf, download }) => ({
      source: `/${pdf}`,
      headers: [
        { key: 'Content-Disposition', value: `inline; filename="${download}"` },
      ],
    })),
    {
      source: '/ingest/:path*',
      headers: [
        { key: 'Access-Control-Allow-Origin', value: '*' },
        { key: 'Access-Control-Allow-Methods', value: 'POST, OPTIONS' },
        {
          key: 'Access-Control-Allow-Headers',
          value: 'Content-Type, Authorization',
        },
        { key: 'Access-Control-Max-Age', value: '86400' },
      ],
    },
  ],
};

const plugins = [withNx];

export default composePlugins(...plugins)(nextConfig);
