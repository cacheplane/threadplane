export interface CockpitCapabilityModule {
  id: string;
  manifestIdentity: {
    product: 'langgraph';
    section: 'core-capabilities';
    topic: 'decisions';
    page: 'overview';
    language: 'python';
  };
  title: string;
  docsPath: string;
  promptAssetPaths: string[];
  codeAssetPaths: string[];
  backendAssetPaths: string[];
  runtimeUrl?: string;
  devPort?: number;
}

export const langgraphDecisionsPythonModule: CockpitCapabilityModule = {
  id: 'langgraph-decisions-python',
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
  backendAssetPaths: [
    'cockpit/langgraph/decisions/python/src/graph.py',
  ],
  runtimeUrl: 'langgraph/decisions',
  devPort: 4309,
};
