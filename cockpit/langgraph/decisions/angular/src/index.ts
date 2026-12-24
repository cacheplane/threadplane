export interface CockpitCapabilityModule {
  id: string;
  manifestIdentity: {
    product: 'langgraph';
    section: 'core-capabilities';
    topic: 'decisions';
    page: 'overview';
    language: 'angular';
  };
  title: string;
  docsPath: string;
  promptAssetPaths: string[];
  codeAssetPaths: string[];
}

export const langgraphDecisionsAngularModule: CockpitCapabilityModule = {
  id: 'langgraph-decisions-angular',
  manifestIdentity: {
    product: 'langgraph',
    section: 'core-capabilities',
    topic: 'decisions',
    page: 'overview',
    language: 'angular',
  },
  title: 'LangGraph Model Decisions (Angular)',
  docsPath: '/docs/angular/langgraph/concepts/model-decisions',
  promptAssetPaths: [
    'cockpit/langgraph/decisions/angular/prompts/decisions.md',
  ],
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
};
