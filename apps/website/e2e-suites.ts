import {
  getCockpitFrontends,
  type CockpitFrontendDeployment,
} from '@threadplane/cockpit-registry';

export const websiteSuites = [
  'site',
  'control-plane',
  'agents',
  'ag-ui',
  'chat',
  'chat-tools',
  'render',
] as const;
export type WebsiteSuite = (typeof websiteSuites)[number];

// These generic integration specs drive runtimes across product boundaries.
// Keep this list explicit: adding a cross-product journey requires choosing its
// runtime dependencies rather than starting every registered runtime again.
const controlPlaneProjects = new Set([
  'cockpit-langgraph-streaming-react',
  'cockpit-langgraph-persistence-react',
  'cockpit-langgraph-durable-execution-react',
  'cockpit-langgraph-client-tools-react',
  'cockpit-langgraph-deployment-runtime-react',
  'cockpit-ag-ui-streaming-react',
  'cockpit-deep-agents-filesystem-react',
  'cockpit-render-state-management-react',
]);

// Chat has the most examples, and each one is built and started before its
// tests run, so these share a second runner. Other chat examples stay in 'chat'.
const chatToolsProjects = new Set([
  'cockpit-chat-a2ui-react',
  'cockpit-chat-generative-ui-react',
  'cockpit-chat-interrupts-react',
  'cockpit-chat-subagents-react',
  'cockpit-chat-tool-calls-react',
]);

// Specs that drive a live example inside the docs workspace. The other generic
// specs need only the Website server, so the site suite builds no example.
// A spec missing here fails there: its example never loads.
export const runtimeSpecs = [
  'custom-runtime-targets.spec.ts',
  'docs-run-api.spec.ts',
  'learning-guided-replay.spec.ts',
  'learning-workbench.spec.ts',
  'static-browser-runtime-label.spec.ts',
  'workspace-mode-history.spec.ts',
  'workspace-run-announcement.spec.ts',
  'workspace-search-modes.spec.ts',
  'workspace-shell.spec.ts',
] as const;

export function suiteFrontends(suite: WebsiteSuite) {
  if (suite === 'site') return [];
  return getCockpitFrontends().filter(
    (f) =>
      f.frontend === 'react' &&
      (suite === 'control-plane'
        ? controlPlaneProjects.has(f.project)
        : suite === 'agents'
        ? ['langgraph', 'deep-agents'].includes(f.product)
        : suite === 'render'
        ? ['render', 'runtimes'].includes(f.product)
        : suite === 'chat-tools'
        ? chatToolsProjects.has(f.project)
        : f.product === suite && !chatToolsProjects.has(f.project))
  );
}

/** Existing filenames predate the uniform registry naming convention. */
export function previewSpec(frontend: CockpitFrontendDeployment) {
  const aliases: Record<string, string> = {
    'render/spec-rendering': 'render-spec',
    'chat/theming': 'theming',
    'chat/debug': 'debug',
    'runtimes/mastra': 'mastra',
    'runtimes/microsoft-agent-framework': 'maf',
    'runtimes/aws-strands': 'strands',
  };
  const name =
    aliases[`${frontend.product}/${frontend.topic}`] ??
    (['langgraph', 'render'].includes(frontend.product)
      ? frontend.topic
      : `${frontend.product}-${frontend.topic}`);
  return `react-${name}-preview.spec.ts`;
}
