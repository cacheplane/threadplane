import type {
  CockpitFrontend,
  CockpitManifestIdentity,
  RuntimeAdapter,
  WorkspaceMode,
} from './manifest.types';
import { getCockpitFrontends } from './capability-registry';
import { docsNarrativeHref, parseDocsNarrativePath } from './docs-routes';

/** Serializable capability content owned by the Cockpit registry. */
export interface RegisteredCapabilityModule {
  readonly id: string;
  /** Legacy descriptors omit this field and resolve as Angular. */
  readonly frontend?: CockpitFrontend;
  readonly runtimeAdapter: RuntimeAdapter;
  readonly manifestIdentity: {
    readonly product: string;
    readonly section: string;
    readonly topic: string;
    readonly page: string;
    readonly language: string;
  };
  readonly title: string;
  readonly docsPath: string;
  readonly promptAssetPaths: readonly string[];
  readonly codeAssetPaths: readonly string[];
  readonly backendAssetPaths?: readonly string[];
  readonly runtimeUrl?: string;
  readonly devPort?: number;
}

const strandsRecipes = [
  'cockpit/runtimes/aws-strands/shared/approval-policy.ts',
  'cockpit/runtimes/aws-strands/shared/recovery.ts',
  'cockpit/runtimes/aws-strands/shared/receipt.ts',
];

const capabilityModuleData: RegisteredCapabilityModule[] = [
  {
    id: 'langgraph-streaming-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'streaming',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Streaming (Python)',
    docsPath: '/docs/angular/langgraph/guides/streaming',
    promptAssetPaths: [
      'cockpit/langgraph/streaming/python/prompts/streaming.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/streaming/angular/src/app/streaming.component.ts',
      'cockpit/langgraph/streaming/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/streaming/python/src/graph.py'],
    runtimeUrl: 'langgraph/streaming',
    devPort: 4300,
  },
  {
    id: 'langgraph-persistence-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'persistence',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Persistence (Python)',
    docsPath: '/docs/angular/langgraph/guides/persistence',
    promptAssetPaths: [
      'cockpit/langgraph/persistence/python/prompts/persistence.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/persistence/angular/src/app/persistence.component.ts',
      'cockpit/langgraph/persistence/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/persistence/python/src/graph.py'],
    runtimeUrl: 'langgraph/persistence',
    devPort: 4301,
  },
  {
    id: 'langgraph-interrupts-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'interrupts',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Interrupts (Python)',
    docsPath: '/docs/angular/langgraph/guides/interrupts',
    promptAssetPaths: [
      'cockpit/langgraph/interrupts/python/prompts/interrupts.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/interrupts/angular/src/app/interrupts.component.ts',
      'cockpit/langgraph/interrupts/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/interrupts/python/src/graph.py'],
    runtimeUrl: 'langgraph/interrupts',
    devPort: 4302,
  },
  {
    id: 'langgraph-memory-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'memory',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Memory (Python)',
    docsPath: '/docs/angular/langgraph/guides/memory',
    promptAssetPaths: ['cockpit/langgraph/memory/python/prompts/memory.md'],
    codeAssetPaths: [
      'cockpit/langgraph/memory/angular/src/app/memory.component.ts',
      'cockpit/langgraph/memory/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/memory/python/src/graph.py'],
    runtimeUrl: 'langgraph/memory',
    devPort: 4303,
  },
  {
    id: 'langgraph-durable-execution-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'durable-execution',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Durable Execution (Python)',
    docsPath: '/docs/angular/langgraph/guides/durable-execution',
    promptAssetPaths: [
      'cockpit/langgraph/durable-execution/python/prompts/durable-execution.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/durable-execution/angular/src/app/durable-execution.component.ts',
      'cockpit/langgraph/durable-execution/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/langgraph/durable-execution/python/src/graph.py',
    ],
    runtimeUrl: 'langgraph/durable-execution',
    devPort: 4304,
  },
  {
    id: 'langgraph-subgraphs-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'subgraphs',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Subgraphs (Python)',
    docsPath: '/docs/angular/langgraph/guides/subgraphs',
    promptAssetPaths: [
      'cockpit/langgraph/subgraphs/python/prompts/subgraphs.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/subgraphs/angular/src/app/agent-ref.ts',
      'cockpit/langgraph/subgraphs/angular/src/app/subgraphs.component.ts',
    ],
    backendAssetPaths: [
      'cockpit/langgraph/subgraphs/python/src/graph.py',
      'cockpit/langgraph/subgraphs/python/src/delegation.py',
    ],
    runtimeUrl: 'langgraph/subgraphs',
    devPort: 4305,
  },
  {
    id: 'langgraph-time-travel-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'time-travel',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Time Travel (Python)',
    docsPath: '/docs/angular/langgraph/guides/time-travel',
    promptAssetPaths: [
      'cockpit/langgraph/time-travel/python/prompts/time-travel.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/time-travel/angular/src/app/time-travel.component.ts',
      'cockpit/langgraph/time-travel/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/time-travel/python/src/graph.py'],
    runtimeUrl: 'langgraph/time-travel',
    devPort: 4306,
  },
  {
    id: 'langgraph-deployment-runtime-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'deployment-runtime',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Deployment Runtime (Python)',
    docsPath: '/docs/angular/langgraph/guides/deployment',
    promptAssetPaths: [
      'cockpit/langgraph/deployment-runtime/python/prompts/deployment-runtime.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/deployment-runtime/angular/src/app/deployment-runtime.component.ts',
      'cockpit/langgraph/deployment-runtime/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/langgraph/deployment-runtime/python/src/graph.py',
    ],
    runtimeUrl: 'langgraph/deployment-runtime',
    devPort: 4307,
  },
  {
    id: 'langgraph-client-tools-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'client-tools',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Client Tools (Python)',
    docsPath: '/docs/angular/chat/guides/client-tools',
    promptAssetPaths: [
      'cockpit/langgraph/client-tools/python/prompts/client-tools.md',
    ],
    codeAssetPaths: [
      'cockpit/langgraph/client-tools/angular/src/app/client-tools.component.ts',
      'cockpit/langgraph/client-tools/angular/src/app/weather-card.component.ts',
      'cockpit/langgraph/client-tools/angular/src/app/confirm-booking.component.ts',
      'cockpit/langgraph/client-tools/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/client-tools/python/src/graph.py'],
    runtimeUrl: 'langgraph/client-tools',
    devPort: 4308,
  },
  {
    id: 'langgraph-decisions-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'langgraph',
      section: 'core-capabilities',
      topic: 'decisions',
      page: 'overview',
      language: 'python',
    },
    title: 'LangGraph Model Decisions (Python)',
    docsPath: '/docs/angular/langgraph/concepts/model-decisions',
    promptAssetPaths: ['cockpit/langgraph/decisions/python/prompts/decisions.md'],
    codeAssetPaths: [
      'cockpit/langgraph/decisions/angular/src/app/decisions.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/offered-panel.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/offered.ts',
      'cockpit/langgraph/decisions/angular/src/app/schemas.ts',
      'cockpit/langgraph/decisions/angular/src/app/components/weather-card.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/components/flight-status.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/components/departures-board.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/components/airport-info.component.ts',
      'cockpit/langgraph/decisions/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/langgraph/decisions/python/src/graph.py'],
    runtimeUrl: 'langgraph/decisions',
    devPort: 4309,
  },
  {
    id: 'ag-ui-interrupts-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'interrupts',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI Interrupts (Python)',
    docsPath: '/docs/angular/ag-ui/guides/interrupts',
    promptAssetPaths: ['cockpit/ag-ui/interrupts/python/prompts/interrupts.md'],
    codeAssetPaths: [
      'cockpit/ag-ui/interrupts/angular/src/app/interrupts.component.ts',
      'cockpit/ag-ui/interrupts/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/interrupts/python/src/graph.py',
      'cockpit/ag-ui/interrupts/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/interrupts',
    devPort: 4320,
  },
  {
    id: 'ag-ui-streaming-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'streaming',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI Streaming (Python)',
    docsPath: '/docs/angular/ag-ui/reference/event-mapping',
    promptAssetPaths: ['cockpit/ag-ui/streaming/python/prompts/streaming.md'],
    codeAssetPaths: [
      'cockpit/ag-ui/streaming/angular/src/app/streaming.component.ts',
      'cockpit/ag-ui/streaming/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/streaming/python/src/graph.py',
      'cockpit/ag-ui/streaming/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/streaming',
    devPort: 4321,
  },
  {
    id: 'ag-ui-tool-views-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'tool-views',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI Tool Views (Python)',
    docsPath: '/docs/angular/ag-ui/guides/tool-views',
    promptAssetPaths: ['cockpit/ag-ui/tool-views/python/prompts/tool-views.md'],
    codeAssetPaths: [
      'cockpit/ag-ui/tool-views/angular/src/app/tool-views.component.ts',
      'cockpit/ag-ui/tool-views/angular/src/app/weather-card.component.ts',
      'cockpit/ag-ui/tool-views/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/tool-views/python/src/graph.py',
      'cockpit/ag-ui/tool-views/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/tool-views',
    devPort: 4322,
  },
  {
    id: 'ag-ui-json-render-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'json-render',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI JSON Render (Python)',
    docsPath: '/docs/angular/ag-ui/guides/json-render',
    promptAssetPaths: [
      'cockpit/ag-ui/json-render/python/prompts/json-render.md',
    ],
    codeAssetPaths: [
      'cockpit/ag-ui/json-render/angular/src/app/json-render.component.ts',
      'cockpit/ag-ui/json-render/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/json-render/python/src/graph.py',
      'cockpit/ag-ui/json-render/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/json-render',
    devPort: 4323,
  },
  {
    id: 'ag-ui-client-tools-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'client-tools',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI Client Tools (Python)',
    docsPath: '/docs/angular/ag-ui/guides/client-tools',
    promptAssetPaths: [
      'cockpit/ag-ui/client-tools/python/prompts/client-tools.md',
    ],
    codeAssetPaths: [
      'cockpit/ag-ui/client-tools/angular/src/app/client-tools.component.ts',
      'cockpit/ag-ui/client-tools/angular/src/app/weather-card.component.ts',
      'cockpit/ag-ui/client-tools/angular/src/app/confirm-booking.component.ts',
      'cockpit/ag-ui/client-tools/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/client-tools/python/src/graph.py',
      'cockpit/ag-ui/client-tools/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/client-tools',
    devPort: 4325,
  },
  {
    id: 'ag-ui-a2ui-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'a2ui',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI A2UI (Python)',
    docsPath: '/docs/angular/a2ui/getting-started/introduction',
    promptAssetPaths: ['cockpit/ag-ui/a2ui/python/prompts/a2ui.md'],
    codeAssetPaths: [
      'cockpit/ag-ui/a2ui/angular/src/app/a2ui.component.ts',
      'cockpit/ag-ui/a2ui/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/a2ui/python/src/graph.py',
      'cockpit/ag-ui/a2ui/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/a2ui',
    devPort: 4324,
  },
  {
    id: 'ag-ui-subagents-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'ag-ui',
      section: 'core-capabilities',
      topic: 'subagents',
      page: 'overview',
      language: 'python',
    },
    title: 'AG-UI Subagents (Python)',
    docsPath: '/docs/angular/ag-ui/guides/subagents',
    promptAssetPaths: ['cockpit/ag-ui/subagents/python/prompts/subagents.md'],
    codeAssetPaths: [
      'cockpit/ag-ui/subagents/angular/src/app/subagents.component.ts',
      'cockpit/ag-ui/subagents/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/ag-ui/subagents/python/src/graph.py',
      'cockpit/ag-ui/subagents/python/src/server.py',
    ],
    runtimeUrl: 'ag-ui/subagents',
    devPort: 4326,
  },
  {
    id: 'deep-agents-memory-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'deep-agents',
      section: 'core-capabilities',
      topic: 'memory',
      page: 'overview',
      language: 'python',
    },
    title: 'Deep Agents Memory (Python)',
    docsPath: '/docs/angular/deep-agents/capabilities/memory',
    promptAssetPaths: ['cockpit/deep-agents/memory/python/prompts/memory.md'],
    codeAssetPaths: [
      'cockpit/deep-agents/memory/angular/src/app/memory.component.ts',
      'cockpit/deep-agents/memory/angular/src/app/app.config.ts',
      'cockpit/deep-agents/memory/angular/src/app/memory-scope.ts',
      'cockpit/deep-agents/memory/angular/src/app/memory-transport.ts',
      'cockpit/deep-agents/memory/angular/src/app/memory-agent-gate.ts',
    ],
    backendAssetPaths: ['cockpit/deep-agents/memory/python/src/graph.py', 'cockpit/deep-agents/memory/python/src/memory_observation.py'],
    runtimeUrl: 'deep-agents/memory',
    devPort: 4313,
  },
  {
    id: 'deep-agents-planning-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'deep-agents',
      section: 'core-capabilities',
      topic: 'planning',
      page: 'overview',
      language: 'python',
    },
    title: 'Deep Agents Planning (Python)',
    docsPath: '/docs/angular/deep-agents/capabilities/planning',
    promptAssetPaths: [
      'cockpit/deep-agents/planning/python/prompts/planning.md',
    ],
    codeAssetPaths: [
      'cockpit/deep-agents/planning/angular/src/app/planning.component.ts',
      'cockpit/deep-agents/planning/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/deep-agents/planning/python/src/graph.py'],
    runtimeUrl: 'deep-agents/planning',
    devPort: 4310,
  },
  {
    id: 'deep-agents-filesystem-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'deep-agents',
      section: 'core-capabilities',
      topic: 'filesystem',
      page: 'overview',
      language: 'python',
    },
    title: 'Deep Agents Filesystem (Python)',
    docsPath: '/docs/angular/deep-agents/capabilities/filesystem',
    promptAssetPaths: [
      'cockpit/deep-agents/filesystem/python/prompts/filesystem.md',
    ],
    codeAssetPaths: [
      'cockpit/deep-agents/filesystem/angular/src/app/filesystem.component.ts',
      'cockpit/deep-agents/filesystem/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/deep-agents/filesystem/python/src/graph.py'],
    runtimeUrl: 'deep-agents/filesystem',
    devPort: 4311,
  },
  {
    id: 'deep-agents-subagents-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'deep-agents',
      section: 'core-capabilities',
      topic: 'subagents',
      page: 'overview',
      language: 'python',
    },
    title: 'Deep Agents Subagents (Python)',
    docsPath: '/docs/angular/deep-agents/capabilities/subagents',
    promptAssetPaths: [
      'cockpit/deep-agents/subagents/python/prompts/subagents.md',
    ],
    codeAssetPaths: [
      'cockpit/deep-agents/subagents/angular/src/app/subagents.component.ts',
      'cockpit/deep-agents/subagents/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/deep-agents/subagents/python/src/graph.py'],
    runtimeUrl: 'deep-agents/subagents',
    devPort: 4312,
  },
  {
    id: 'deep-agents-skills-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'deep-agents',
      section: 'core-capabilities',
      topic: 'skills',
      page: 'overview',
      language: 'python',
    },
    title: 'Deep Agents Skills (Python)',
    docsPath: '/docs/angular/deep-agents/capabilities/skills',
    promptAssetPaths: ['cockpit/deep-agents/skills/python/prompts/skills.md'],
    codeAssetPaths: [
      'cockpit/deep-agents/skills/angular/src/app/skills.component.ts',
      'cockpit/deep-agents/skills/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/deep-agents/skills/python/src/graph.py',
      'cockpit/deep-agents/skills/python/src/skills_readonly.py',
      'cockpit/deep-agents/skills/python/skills/runway-analysis/SKILL.md',
      'cockpit/deep-agents/skills/python/skills/runway-analysis/reference/margins.md',
      'cockpit/deep-agents/skills/python/skills/weather-brief/SKILL.md',
    ],
    runtimeUrl: 'deep-agents/skills',
    devPort: 4314,
  },
  {
    id: 'render-spec-rendering-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'spec-rendering',
      page: 'overview',
      language: 'python',
    },
    title: 'Render Spec Rendering (Python)',
    docsPath: '/docs/angular/render/guides/specs',
    promptAssetPaths: [
      'cockpit/render/spec-rendering/python/prompts/spec-rendering.md',
    ],
    codeAssetPaths: [
      'cockpit/render/spec-rendering/angular/src/app/spec-rendering.component.ts',
      'cockpit/render/spec-rendering/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/render/spec-rendering/python/src/graph.py'],
    runtimeUrl: 'render/spec-rendering',
    devPort: 4401,
  },
  {
    id: 'render-element-rendering-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'element-rendering',
      page: 'overview',
      language: 'python',
    },
    title: 'Render Element Rendering (Python)',
    docsPath: '/docs/angular/render/guides/element-rendering',
    promptAssetPaths: [
      'cockpit/render/element-rendering/python/prompts/element-rendering.md',
    ],
    codeAssetPaths: [
      'cockpit/render/element-rendering/angular/src/app/element-rendering.component.ts',
      'cockpit/render/element-rendering/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/render/element-rendering/python/src/graph.py'],
    runtimeUrl: 'render/element-rendering',
    devPort: 4402,
  },
  {
    id: 'render-state-management-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'state-management',
      page: 'overview',
      language: 'python',
    },
    title: 'Render State Management (Python)',
    docsPath: '/docs/angular/render/guides/state-store',
    promptAssetPaths: [
      'cockpit/render/state-management/python/prompts/state-management.md',
    ],
    codeAssetPaths: [
      'cockpit/render/state-management/angular/src/app/state-management.component.ts',
      'cockpit/render/state-management/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/render/state-management/python/src/graph.py'],
    runtimeUrl: 'render/state-management',
    devPort: 4403,
  },
  {
    id: 'render-registry-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'registry',
      page: 'overview',
      language: 'python',
    },
    title: 'Render Registry (Python)',
    docsPath: '/docs/angular/render/guides/registry',
    promptAssetPaths: ['cockpit/render/registry/python/prompts/registry.md'],
    codeAssetPaths: [
      'cockpit/render/registry/angular/src/app/registry.component.ts',
      'cockpit/render/registry/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/render/registry/python/src/graph.py'],
    runtimeUrl: 'render/registry',
    devPort: 4404,
  },
  {
    id: 'render-repeat-loops-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'repeat-loops',
      page: 'overview',
      language: 'python',
    },
    title: 'Render Repeat Loops (Python)',
    docsPath: '/docs/angular/render/guides/repeat-loops',
    promptAssetPaths: [
      'cockpit/render/repeat-loops/python/prompts/repeat-loops.md',
    ],
    codeAssetPaths: [
      'cockpit/render/repeat-loops/angular/src/app/repeat-loops.component.ts',
      'cockpit/render/repeat-loops/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/render/repeat-loops/python/src/graph.py'],
    runtimeUrl: 'render/repeat-loops',
    devPort: 4405,
  },
  {
    id: 'render-computed-functions-python',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'computed-functions',
      page: 'overview',
      language: 'python',
    },
    title: 'Render Computed Functions (Python)',
    docsPath: '/docs/angular/render/guides/computed-functions',
    promptAssetPaths: [
      'cockpit/render/computed-functions/python/prompts/computed-functions.md',
    ],
    codeAssetPaths: [
      'cockpit/render/computed-functions/angular/src/app/computed-functions.component.ts',
      'cockpit/render/computed-functions/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/render/computed-functions/python/src/graph.py',
    ],
    runtimeUrl: 'render/computed-functions',
    devPort: 4406,
  },
  {
    id: 'render-answer-ui-angular',
    runtimeAdapter: 'none',
    manifestIdentity: {
      product: 'render',
      section: 'core-capabilities',
      topic: 'answer-ui',
      page: 'overview',
      language: 'angular',
    },
    title: 'Render Answer UI (Angular)',
    docsPath: '/docs/angular/render/guides/answer-ui',
    promptAssetPaths: ['cockpit/render/answer-ui/angular/prompts/answer-ui.md'],
    codeAssetPaths: [
      'cockpit/render/answer-ui/angular/src/main.ts',
      'cockpit/render/answer-ui/angular/src/app.ts',
      'cockpit/render/answer-ui/playback.ts',
      'libs/answer-ui/demo/room-service.ts',
      'libs/answer-ui/demo/answer-ui-view.ts',
      'libs/answer-ui/demo/chart.ts',
      'cockpit/render/answer-ui/prepare.mts',
    ],
    backendAssetPaths: [],
    runtimeUrl: 'render/answer-ui',
    devPort: 4407,
  },
  {
    id: 'chat-messages-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'messages',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Messages (Python)',
    docsPath: '/docs/angular/chat/concepts/message-model',
    promptAssetPaths: ['cockpit/chat/messages/python/prompts/messages.md'],
    codeAssetPaths: [
      'cockpit/chat/messages/angular/src/app/messages.component.ts',
      'cockpit/chat/messages/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/messages/python/src/graph.py'],
    runtimeUrl: 'chat/messages',
    devPort: 4501,
  },
  {
    id: 'chat-input-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'input',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Input (Python)',
    docsPath: '/docs/angular/chat/components/chat-input',
    promptAssetPaths: ['cockpit/chat/input/python/prompts/input.md'],
    codeAssetPaths: [
      'cockpit/chat/input/angular/src/app/input.component.ts',
      'cockpit/chat/input/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/input/python/src/graph.py'],
    runtimeUrl: 'chat/input',
    devPort: 4502,
  },
  {
    id: 'chat-interrupts-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'interrupts',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Interrupts (Python)',
    docsPath: '/docs/angular/chat/components/chat-interrupt-panel',
    promptAssetPaths: ['cockpit/chat/interrupts/python/prompts/interrupts.md'],
    codeAssetPaths: [
      'cockpit/chat/interrupts/angular/src/app/interrupts.component.ts',
      'cockpit/chat/interrupts/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/interrupts/python/src/graph.py'],
    runtimeUrl: 'chat/interrupts',
    devPort: 4503,
  },
  {
    id: 'chat-tool-calls-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'tool-calls',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Tool Calls (Python)',
    docsPath: '/docs/angular/chat/components/chat-tool-calls',
    promptAssetPaths: ['cockpit/chat/tool-calls/python/prompts/tool-calls.md'],
    codeAssetPaths: [
      'cockpit/chat/tool-calls/angular/src/app/tool-calls.component.ts',
      'cockpit/chat/tool-calls/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/tool-calls/python/src/graph.py'],
    runtimeUrl: 'chat/tool-calls',
    devPort: 4504,
  },
  {
    id: 'chat-subagents-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'subagents',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Subagents (Python)',
    docsPath: '/docs/angular/chat/components/chat-subagent-card',
    promptAssetPaths: ['cockpit/chat/subagents/python/prompts/subagents.md'],
    codeAssetPaths: [
      'cockpit/chat/subagents/angular/src/app/subagents.component.ts',
      'cockpit/chat/subagents/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/subagents/python/src/graph.py'],
    runtimeUrl: 'chat/subagents',
    devPort: 4505,
  },
  {
    id: 'chat-threads-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'threads',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Threads (Python)',
    docsPath: '/docs/angular/chat/guides/thread-routing',
    promptAssetPaths: ['cockpit/chat/threads/python/prompts/threads.md'],
    codeAssetPaths: [
      'cockpit/chat/threads/angular/src/app/threads.component.ts',
      'cockpit/chat/threads/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/threads/python/src/graph.py'],
    runtimeUrl: 'chat/threads',
    devPort: 4506,
  },
  {
    id: 'chat-timeline-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'timeline',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Timeline (Python)',
    docsPath: '/docs/angular/chat/components/chat-trace',
    promptAssetPaths: ['cockpit/chat/timeline/python/prompts/timeline.md'],
    codeAssetPaths: [
      'cockpit/chat/timeline/angular/src/app/timeline.component.ts',
      'cockpit/chat/timeline/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/timeline/python/src/graph.py'],
    runtimeUrl: 'chat/timeline',
    devPort: 4507,
  },
  {
    id: 'chat-generative-ui-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'generative-ui',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Generative UI (Python)',
    docsPath: '/docs/angular/chat/guides/generative-ui',
    promptAssetPaths: [
      'cockpit/chat/generative-ui/python/prompts/generative-ui.md',
    ],
    codeAssetPaths: [
      'cockpit/chat/generative-ui/angular/src/app/generative-ui.component.ts',
      'cockpit/chat/generative-ui/angular/src/app/dashboard.ts',
      'cockpit/chat/generative-ui/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/chat/generative-ui/python/src/graph.py',
      'cockpit/chat/generative-ui/python/src/dashboard_tools.py',
      'cockpit/chat/generative-ui/python/src/operations.py',
      'cockpit/chat/generative-ui/python/src/dashboard_contract.py',
    ],
    runtimeUrl: 'chat/generative-ui',
    devPort: 4508,
  },
  {
    id: 'chat-debug-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'debug',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Debug (Python)',
    docsPath: '/docs/angular/chat/components/chat-debug',
    promptAssetPaths: ['cockpit/chat/debug/python/prompts/debug.md'],
    codeAssetPaths: [
      'cockpit/chat/debug/angular/src/app/debug.component.ts',
      'cockpit/chat/debug/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/debug/python/src/graph.py'],
    runtimeUrl: 'chat/debug',
    devPort: 4509,
  },
  {
    id: 'chat-theming-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'theming',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat Theming (Python)',
    docsPath: '/docs/angular/chat/guides/theming',
    promptAssetPaths: ['cockpit/chat/theming/python/prompts/theming.md'],
    codeAssetPaths: [
      'cockpit/chat/theming/angular/src/app/theming.component.ts',
      'cockpit/chat/theming/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/theming/python/src/graph.py'],
    runtimeUrl: 'chat/theming',
    devPort: 4510,
  },
  {
    id: 'chat-a2ui-python',
    runtimeAdapter: 'langgraph',
    manifestIdentity: {
      product: 'chat',
      section: 'core-capabilities',
      topic: 'a2ui',
      page: 'overview',
      language: 'python',
    },
    title: 'Chat A2UI (Python)',
    docsPath: '/docs/angular/chat/a2ui/overview',
    promptAssetPaths: ['cockpit/chat/a2ui/python/prompts/a2ui.md'],
    codeAssetPaths: [
      'cockpit/chat/a2ui/angular/src/app/a2ui.component.ts',
      'cockpit/chat/a2ui/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: ['cockpit/chat/a2ui/python/src/graph.py'],
    runtimeUrl: 'chat/a2ui',
    devPort: 4511,
  },
  {
    id: 'runtimes-microsoft-agent-framework-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'runtimes',
      section: 'core-capabilities',
      topic: 'microsoft-agent-framework',
      page: 'overview',
      language: 'python',
    },
    title: 'Runtimes — Microsoft Agent Framework (Python)',
    docsPath: '/docs/angular/runtimes/microsoft-agent-framework/overview',
    promptAssetPaths: [
      'cockpit/runtimes/microsoft-agent-framework/python/prompts/microsoft-agent-framework.md',
    ],
    codeAssetPaths: [
      'cockpit/runtimes/microsoft-agent-framework/angular/src/app/microsoft-agent-framework.component.ts',
      'cockpit/runtimes/microsoft-agent-framework/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'cockpit/runtimes/microsoft-agent-framework/python/src/agent.py',
      'cockpit/runtimes/microsoft-agent-framework/python/src/server.py',
      'cockpit/runtimes/microsoft-agent-framework/python/src/snapshot_compat.py',
    ],
    runtimeUrl: 'runtimes/microsoft-agent-framework',
    devPort: 4330,
  },
  {
    id: 'runtimes-aws-strands-python',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'runtimes',
      section: 'core-capabilities',
      topic: 'aws-strands',
      page: 'overview',
      language: 'python',
    },
    title: 'Runtimes — AWS Strands (Python)',
    docsPath: '/docs/angular/runtimes/aws-strands/overview',
    promptAssetPaths: [
      'cockpit/runtimes/aws-strands/python/prompts/aws-strands.md',
    ],
    codeAssetPaths: [
      'cockpit/runtimes/aws-strands/angular/src/app/aws-strands.component.ts',
      'cockpit/runtimes/aws-strands/angular/src/app/app.config.ts',
      'cockpit/runtimes/aws-strands/angular/src/app/meeting-session.ts',
      ...strandsRecipes,
    ],
    backendAssetPaths: [
      'cockpit/runtimes/aws-strands/python/src/agent.py',
      'cockpit/runtimes/aws-strands/python/src/server.py',
      'cockpit/runtimes/aws-strands/python/src/subagent_emitter.py',
    ],
    runtimeUrl: 'runtimes/aws-strands',
    devPort: 4331,
  },
  {
    id: 'runtimes-mastra-angular',
    runtimeAdapter: 'ag-ui',
    manifestIdentity: {
      product: 'runtimes',
      section: 'core-capabilities',
      topic: 'mastra',
      page: 'overview',
      language: 'angular',
    },
    title: 'Runtimes — Mastra (Angular)',
    docsPath: '/docs/angular/runtimes/mastra/overview',
    promptAssetPaths: [
      'cockpit/runtimes/mastra/angular/prompts/mastra-backend.md',
      'cockpit/runtimes/mastra/angular/prompts/mastra.md',
    ],
    codeAssetPaths: [
      'cockpit/runtimes/mastra/angular/src/app/mastra.component.ts',
      'cockpit/runtimes/mastra/angular/src/app/app.config.ts',
    ],
    backendAssetPaths: [
      'deployments/ag-ui-mastra/agents.mjs',
      'deployments/ag-ui-mastra/server.mjs',
    ],
    runtimeUrl: 'runtimes/mastra',
    devPort: 4332,
  },
];

const freezeAssetPaths = (paths: readonly string[]): readonly string[] =>
  Object.freeze([...paths]);

const freezeCapabilityDescriptor = (
  descriptor: RegisteredCapabilityModule
): RegisteredCapabilityModule => {
  const document = parseDocsNarrativePath(descriptor.docsPath);
  return Object.freeze({
    ...descriptor,
    docsPath: document?.scope === 'framework'
      ? docsNarrativeHref({ ...document, framework: descriptor.frontend ?? 'angular' })
      : descriptor.docsPath,
    manifestIdentity: Object.freeze({ ...descriptor.manifestIdentity }),
    promptAssetPaths: freezeAssetPaths(descriptor.promptAssetPaths),
    codeAssetPaths: freezeAssetPaths(descriptor.codeAssetPaths),
    ...(descriptor.backendAssetPaths
      ? { backendAssetPaths: freezeAssetPaths(descriptor.backendAssetPaths) }
      : {}),
  });
};

export const capabilityModules: readonly RegisteredCapabilityModule[] =
  Object.freeze(capabilityModuleData.map(freezeCapabilityDescriptor));

/** Frontend variants are separate from the canonical Angular catalog. */
const reactExamples = [
  { topic: 'streaming', title: 'LangGraph Streaming (React)' },
  { topic: 'interrupts', title: 'LangGraph Interrupts (React)' },
  { topic: 'memory', title: 'LangGraph Memory (React)' },
  { topic: 'client-tools', title: 'LangGraph Client Tools (React)' },
  { topic: 'decisions', title: 'LangGraph Model Decisions (React)' },
  { topic: 'persistence', title: 'LangGraph Persistence (React)' },
  { topic: 'durable-execution', title: 'LangGraph Durable Execution (React)' },
  { topic: 'subgraphs', title: 'LangGraph Subgraphs (React)' },
  { topic: 'time-travel', title: 'LangGraph Time Travel (React)' },
  { topic: 'deployment-runtime', title: 'LangGraph Deployment Runtime (React)' },
] as const;

const agUiStreamingReact = (() => {
  const canonical = capabilityModules.find((descriptor) => descriptor.id === 'ag-ui-streaming-python');
  const frontend = getCockpitFrontends().find((entry) => entry.project === 'cockpit-ag-ui-streaming-react');
  if (!canonical || !frontend) throw new Error('AG-UI Streaming frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-streaming-python-react', frontend: 'react',
    title: 'AG-UI Streaming (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'canonical-transcript.ts', 'connection.ts', 'main.tsx'].map(file => `cockpit/ag-ui/streaming/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();
const chatGenerativeUiReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-generative-ui-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-generative-ui-react');
  if (!canonical || !frontend) throw new Error('Chat Generative UI frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-generative-ui-python-react', frontend: 'react', title: 'Chat Generative UI (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'connection.ts', 'dashboard-views.tsx', 'dashboard-data.ts', 'dashboard-spec.ts', 'tool-evidence.ts', 'observation.ts', 'terminal.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/generative-ui/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatTimelineReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-timeline-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-timeline-react');
  if (!canonical || !frontend) throw new Error('Chat Timeline frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-timeline-python-react', frontend: 'react', title: 'Chat Timeline (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'checkpoints.ts', 'preview.ts', 'authority.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/timeline/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatThreadsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-threads-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-threads-react');
  if (!canonical || !frontend) throw new Error('Chat Threads frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-threads-python-react', frontend: 'react', title: 'Chat Threads (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'authority.ts', 'records.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/threads/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatSubagentsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-subagents-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-subagents-react');
  if (!canonical || !frontend) throw new Error('Chat Subagents frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-subagents-python-react', frontend: 'react', title: 'Chat Subagents (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'authority.ts', 'projection.ts', 'children.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/subagents/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatToolCallsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-tool-calls-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-tool-calls-react');
  if (!canonical || !frontend) throw new Error('Chat Tool Calls frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-tool-calls-python-react', frontend: 'react', title: 'Chat Tool Calls (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'authority.ts', 'projection.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/tool-calls/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatInterruptsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-interrupts-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-interrupts-react');
  if (!canonical || !frontend) throw new Error('Chat Interrupts frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-interrupts-python-react', frontend: 'react', title: 'Chat Interrupts (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'authority.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/interrupts/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatInputReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-input-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-input-react');
  if (!canonical || !frontend) throw new Error('Chat Input frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-input-python-react', frontend: 'react', title: 'Chat Input (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/input/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const agUiA2uiReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'ag-ui-a2ui-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-ag-ui-a2ui-react');
  if (!canonical || !frontend) throw new Error('AG-UI A2UI frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-a2ui-python-react', frontend: 'react', title: 'AG-UI A2UI (React)',
    codeAssetPaths: [...['app.tsx', 'application.ts', 'connection.ts', 'terminal.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/ag-ui/a2ui/react/src/${file}`), ...['index.ts', 'data.ts', 'protocol.ts', 'form.ts', 'actions.ts', 'views.tsx', 'surface.ts'].map(file => `libs/cockpit-a2ui-react/src/${file}`)],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatA2uiReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-a2ui-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-a2ui-react');
  if (!canonical || !frontend) throw new Error('Chat A2UI frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-a2ui-python-react', frontend: 'react', title: 'Chat A2UI (React)',
    codeAssetPaths: [...['app.tsx', 'application.ts', 'connection.ts', 'terminal.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/a2ui/react/src/${file}`), ...['index.ts', 'data.ts', 'protocol.ts', 'form.ts', 'actions.ts', 'views.tsx', 'surface.ts'].map(file => `libs/cockpit-a2ui-react/src/${file}`)],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatDebugReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-debug-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-debug-react');
  if (!canonical || !frontend) throw new Error('Chat Debug frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-debug-python-react', frontend: 'react', title: 'Chat Debug (React)',
    codeAssetPaths: [...['app.tsx', 'application.ts', 'authority.ts', 'checkpoint-page.ts', 'inspection-values.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/debug/react/src/${file}`), 'cockpit/chat/debug/react/project.json'],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatThemingReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-theming-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-theming-react');
  if (!canonical || !frontend) throw new Error('Chat Theming frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-theming-python-react', frontend: 'react', title: 'Chat Theming (React)',
    codeAssetPaths: [...['app.tsx', 'application.ts', 'connection.ts', 'themes.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/theming/react/src/${file}`), 'cockpit/chat/theming/react/project.json'],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const chatMessagesReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'chat-messages-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-messages-react');
  if (!canonical || !frontend) throw new Error('Chat Messages frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'chat-messages-python-react', frontend: 'react', title: 'Chat Messages (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/messages/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const agUiInterruptsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'ag-ui-interrupts-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-ag-ui-interrupts-react');
  if (!canonical || !frontend) throw new Error('AG-UI Interrupts frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-interrupts-python-react', frontend: 'react',
    title: 'AG-UI Interrupts (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'approval-policy.ts', 'connection.ts', 'main.tsx'].map(file => `cockpit/ag-ui/interrupts/react/src/${file}`),
    backendAssetPaths: ['graph.py', 'native_agent.py', 'server.py'].map(file => `cockpit/ag-ui/interrupts/python/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const agUiToolViewsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'ag-ui-tool-views-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-ag-ui-tool-views-react');
  if (!canonical || !frontend) throw new Error('AG-UI Tool Views frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-tool-views-python-react', frontend: 'react',
    title: 'AG-UI Tool Views (React)',
    codeAssetPaths: ['app.tsx','application.ts','tool-view-policy.ts','weather-card.tsx','connection.ts','main.tsx'].map(file => `cockpit/ag-ui/tool-views/react/src/${file}`),
    backendAssetPaths: ['graph.py','server.py'].map(file => `cockpit/ag-ui/tool-views/python/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const agUiClientToolsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'ag-ui-client-tools-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-ag-ui-client-tools-react');
  if (!canonical || !frontend) throw new Error('AG-UI Client Tools frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-client-tools-python-react', frontend: 'react',
    title: 'AG-UI Client Tools (React)',
    codeAssetPaths: [
      ...['app.tsx', 'tools.ts', 'booking.tsx', 'application.ts', 'projection.ts', 'weather-card.tsx', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/ag-ui/client-tools/react/src/${file}`),
      'cockpit/ag-ui/client-tools/react/project.json',
      ...canonical.promptAssetPaths,
    ],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const mafReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'runtimes-microsoft-agent-framework-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-runtimes-microsoft-agent-framework-react');
  if (!canonical || !frontend) throw new Error('MAF React frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'runtimes-microsoft-agent-framework-react', frontend: 'react',
    title: 'Microsoft Agent Framework expenses (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'approval-policy.ts', 'expense-projection.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/runtimes/microsoft-agent-framework/react/src/${file}`),
      'cockpit/runtimes/microsoft-agent-framework/react/project.json',
      ...canonical.promptAssetPaths,
    ],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const strandsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'runtimes-aws-strands-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-runtimes-aws-strands-react');
  if (!canonical || !frontend) throw new Error('Strands React frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'runtimes-aws-strands-react', frontend: 'react',
    title: 'AWS Strands meetings (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'schedule-projection.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/runtimes/aws-strands/react/src/${file}`),
      ...strandsRecipes,
      'cockpit/runtimes/aws-strands/react/project.json',
      ...canonical.promptAssetPaths,
    ],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const mastraReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'runtimes-mastra-angular');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-runtimes-mastra-react');
  if (!canonical || !frontend) throw new Error('Mastra React frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'runtimes-mastra-react', frontend: 'react',
    title: 'Mastra reservations (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'approval-policy.ts', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/runtimes/mastra/react/src/${file}`),
      'cockpit/runtimes/mastra/react/project.json',
      ...canonical.promptAssetPaths,
    ],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const agUiJsonRenderReact = (() => {
  const canonical=capabilityModules.find(descriptor=>descriptor.id==='ag-ui-json-render-python');
  const frontend=getCockpitFrontends().find(entry=>entry.project==='cockpit-ag-ui-json-render-react');
  if(!canonical||!frontend)throw new Error('AG-UI JSON Render frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,id:'ag-ui-json-render-python-react',frontend:'react',title:'AG-UI JSON Render (React)',
    codeAssetPaths:['app.tsx','application.ts','dashboard-policy.ts','dashboard-data.ts','dashboard-spec.ts','dashboard-views.tsx','connection.ts','main.tsx'].map(file=>`cockpit/ag-ui/json-render/react/src/${file}`),
    backendAssetPaths:['graph.py','dashboard_tools.py','server.py'].map(file=>`cockpit/ag-ui/json-render/python/src/${file}`),
    runtimeUrl:frontend.runtimePath,devPort:frontend.port,
  });
})();

const agUiSubagentsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'ag-ui-subagents-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-ag-ui-subagents-react');
  if (!canonical || !frontend) throw new Error('AG-UI Subagents frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'ag-ui-subagents-python-react', frontend: 'react', title: 'AG-UI Subagents (React)',
    codeAssetPaths: ['app.tsx','application.ts','children.ts','policy.ts','connection.ts','main.tsx'].map(file => `cockpit/ag-ui/subagents/react/src/${file}`),
    backendAssetPaths: ['graph.py','server.py','streaming/subagent_emitting_agent.py','streaming/subagent_stream_handler.py'].map(file => `cockpit/ag-ui/subagents/python/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const renderSpecReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-spec-rendering-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-spec-rendering-react');
  if (!canonical || !frontend) throw new Error('Render Spec frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-spec-rendering-python-react', frontend: 'react', title: 'Render Spec (React)',
    promptAssetPaths: [], backendAssetPaths: [],
    codeAssetPaths: ['app.tsx','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/spec-rendering/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const renderStateReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-state-management-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-state-management-react');
  if (!canonical || !frontend) throw new Error('State Management frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-state-management-python-react', frontend: 'react', title: 'State Management (React)',
    promptAssetPaths: [], backendAssetPaths: [],
    codeAssetPaths: ['app.tsx','state.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/state-management/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const renderRepeatReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-repeat-loops-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-repeat-loops-react');
  if (!canonical || !frontend) throw new Error('Repeat Loops frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-repeat-loops-python-react', frontend: 'react', title: 'Repeat Loops (React)',
    promptAssetPaths: [], backendAssetPaths: [],
    codeAssetPaths: ['app.tsx','items.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/repeat-loops/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const renderRegistryReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-registry-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-registry-react');
  if (!canonical || !frontend) throw new Error('Component Registry frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-registry-python-react', frontend: 'react', title: 'Component Registry (React)',
    promptAssetPaths: [], backendAssetPaths: [],
    codeAssetPaths: ['app.tsx','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/registry/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const renderElementReact = (() => {
  const canonical = capabilityModules.find(
    (descriptor) => descriptor.id === 'render-element-rendering-python'
  );
  const frontend = getCockpitFrontends().find(
    (entry) => entry.project === 'cockpit-render-element-rendering-react'
  );
  if (!canonical || !frontend)
    throw new Error('Element Rendering frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'render-element-rendering-python-react',
    frontend: 'react',
    title: 'Element Rendering (React)',
    promptAssetPaths: [],
    backendAssetPaths: [],
    codeAssetPaths: [
      'app.tsx',
      'playback.ts',
      'projection.ts',
      'specs.ts',
      'views.tsx',
      'main.tsx',
      'styles.css',
    ].map((file) => `cockpit/render/element-rendering/react/src/${file}`),
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

const answerUiReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-answer-ui-angular');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-answer-ui-react');
  if (!canonical || !frontend) throw new Error('Answer UI frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-answer-ui-react', frontend: 'react', title: 'Answer UI (React)',
    codeAssetPaths: [
      'cockpit/render/answer-ui/react/src/main.tsx',
      'cockpit/render/answer-ui/playback.ts',
      'libs/answer-ui/demo/room-service.ts',
      'libs/answer-ui/demo/react.tsx',
      'libs/answer-ui/demo/chart.ts',
      'cockpit/render/answer-ui/prepare.mts',
    ],
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const computedFunctionsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'render-computed-functions-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-render-computed-functions-react');
  if (!canonical || !frontend) throw new Error('Computed Functions frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical, id: 'render-computed-functions-python-react', frontend: 'react', title: 'Computed Functions (React)',
    promptAssetPaths: [], backendAssetPaths: [],
    codeAssetPaths: ['app.tsx','functions.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/computed-functions/react/src/${file}`),
    runtimeUrl: frontend.runtimePath, devPort: frontend.port,
  });
})();

const deepAgentsPlanningReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'deep-agents-planning-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-planning-react');
  if (!canonical || !frontend) throw new Error('Planning frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'deep-agents-planning-python-react',
    frontend: 'react',
    title: 'Planning (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'connection.ts', 'plan-state.ts', 'tool-evidence.ts', 'terminal.ts', 'plan-panel.tsx', 'main.tsx', 'styles.css'].map(file => `cockpit/deep-agents/planning/react/src/${file}`),
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

const deepAgentsFilesystemReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'deep-agents-filesystem-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-filesystem-react');
  if (!canonical || !frontend) throw new Error('Filesystem frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'deep-agents-filesystem-python-react',
    frontend: 'react',
    title: 'Filesystem (React)',
    codeAssetPaths: ['app.tsx', 'application.ts', 'connection.ts', 'workspace-state.ts', 'approval-state.ts', 'authority.ts', 'workspace-panel.tsx', 'approval-panel.tsx', 'main.tsx', 'styles.css'].map(file => `cockpit/deep-agents/filesystem/react/src/${file}`),
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

const deepAgentsSubagentsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'deep-agents-subagents-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-subagents-react');
  if (!canonical || !frontend) throw new Error('Subagents frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'deep-agents-subagents-python-react',
    frontend: 'react',
    title: 'Subagents (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'connection.ts', 'authority.ts', 'projection.ts', 'children.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/deep-agents/subagents/react/src/${file}`),
      'cockpit/deep-agents/subagents/react/project.json',
    ],
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

const deepAgentsMemoryReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'deep-agents-memory-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-memory-react');
  if (!canonical || !frontend) throw new Error('Memory frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'deep-agents-memory-python-react',
    frontend: 'react',
    title: 'Memory (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'connection.ts', 'authority.ts', 'browser-scope.ts', 'memory-projection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/deep-agents/memory/react/src/${file}`),
      'cockpit/deep-agents/memory/react/project.json',
    ],
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

const deepAgentsSkillsReact = (() => {
  const canonical = capabilityModules.find(descriptor => descriptor.id === 'deep-agents-skills-python');
  const frontend = getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-skills-react');
  if (!canonical || !frontend) throw new Error('Skills frontend registration is missing');
  return freezeCapabilityDescriptor({
    ...canonical,
    id: 'deep-agents-skills-python-react',
    frontend: 'react',
    title: 'Skills (React)',
    codeAssetPaths: [
      ...['app.tsx', 'application.ts', 'connection.ts', 'authority.ts', 'index-projection.ts', 'read-projection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/deep-agents/skills/react/src/${file}`),
      'cockpit/deep-agents/skills/react/project.json',
    ],
    runtimeUrl: frontend.runtimePath,
    devPort: frontend.port,
  });
})();

export const frontendCapabilityModules: readonly RegisteredCapabilityModule[] =
  Object.freeze([
    ...capabilityModules,
    deepAgentsPlanningReact,
    deepAgentsFilesystemReact,
    deepAgentsSubagentsReact,
    deepAgentsSkillsReact,
    deepAgentsMemoryReact,
    chatThreadsReact,
    chatTimelineReact,
    chatGenerativeUiReact,
    chatSubagentsReact,
    chatToolCallsReact,
    chatInterruptsReact,
    chatInputReact,
    chatMessagesReact,
    chatThemingReact,
    chatA2uiReact,
    agUiA2uiReact,
    chatDebugReact,
    agUiStreamingReact,
    agUiInterruptsReact,
    agUiToolViewsReact,
    agUiClientToolsReact,
    mastraReact,
    mafReact,
    strandsReact,
    agUiJsonRenderReact,
    agUiSubagentsReact,
    renderSpecReact,
    renderStateReact,
    renderRepeatReact,
    renderRegistryReact,
    renderElementReact,
    computedFunctionsReact,
    answerUiReact,
    ...reactExamples.map(({ topic, title }) => {
      const canonical = capabilityModules.find((descriptor) => descriptor.id === `langgraph-${topic}-python`);
      const frontend = getCockpitFrontends().find((entry) => entry.project === `cockpit-langgraph-${topic}-react`);
      if (!canonical || !frontend) throw new Error(`${topic} frontend registration is missing`);
      return freezeCapabilityDescriptor({
        ...canonical, id: `langgraph-${topic}-python-react`, frontend: 'react', title,
        codeAssetPaths: ['app.tsx', 'application.ts', ...(topic === 'client-tools' ? ['tools.ts', 'booking.tsx'] : []), ...(topic === 'decisions' ? ['tools.ts', 'components.tsx', 'offered.ts', 'offered-panel.tsx'] : []), ...(topic === 'time-travel' ? ['checkpoint-history.ts'] : []), ...(['time-travel', 'deployment-runtime'].includes(topic) ? ['canonical-history.ts'] : []), 'connection.ts', 'main.tsx'].map((file) => `cockpit/langgraph/${topic}/react/src/${file}`),
        runtimeUrl: frontend.runtimePath, devPort: frontend.port,
      });
    }),
  ]);

const matchesIdentity = (
  descriptor: RegisteredCapabilityModule,
  identity: CockpitManifestIdentity
): boolean =>
  descriptor.manifestIdentity.product === identity.product &&
  descriptor.manifestIdentity.section === identity.section &&
  descriptor.manifestIdentity.topic === identity.topic &&
  descriptor.manifestIdentity.page === identity.page;

/** Select code and runtime from one frontend before resolving backend language.
 * An unsupported frontend never borrows another frontend's descriptor. */
export const getFrontendCapabilityDescriptor = (
  identity: CockpitManifestIdentity,
  frontend: CockpitFrontend,
  descriptors: readonly RegisteredCapabilityModule[] = frontendCapabilityModules
): RegisteredCapabilityModule | undefined =>
  descriptors.find(
    (descriptor) =>
      matchesIdentity(descriptor, identity) &&
      (descriptor.frontend ?? 'angular') === frontend &&
      descriptor.manifestIdentity.language === identity.language
  ) ??
  descriptors.find(
    (descriptor) =>
      matchesIdentity(descriptor, identity) &&
      (descriptor.frontend ?? 'angular') === frontend
  );

/** Existing callers retain the canonical Angular frontend. */
export const getCapabilityDescriptor = (
  identity: CockpitManifestIdentity
): RegisteredCapabilityModule | undefined =>
  getFrontendCapabilityDescriptor(identity, 'angular');

const isApiExtractable = (path: string): boolean =>
  /\.(?:ts|tsx|js|jsx|mjs|py)$/.test(path);

export const deriveAvailableModes = (options: {
  docsPath: string;
  descriptor?: RegisteredCapabilityModule;
}): readonly WorkspaceMode[] => {
  const { descriptor, docsPath } = options;
  const codeAndBackendAssets = [
    ...(descriptor?.codeAssetPaths ?? []),
    ...(descriptor?.backendAssetPaths ?? []),
  ];
  const modes: WorkspaceMode[] = [];

  if (docsPath.length > 0) {
    modes.push('Docs');
  }
  if (descriptor?.runtimeUrl || descriptor?.devPort) {
    modes.push('Run');
  }
  if (codeAndBackendAssets.length > 0) {
    modes.push('Code');
  }
  if (codeAndBackendAssets.some(isApiExtractable)) {
    modes.push('API');
  }

  return modes;
};
