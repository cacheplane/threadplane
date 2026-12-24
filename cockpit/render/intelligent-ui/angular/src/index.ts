export interface CockpitCapabilityModule {
  id: string;
  manifestIdentity: {
    product: 'render';
    section: 'core-capabilities';
    topic: 'intelligent-ui';
    page: 'overview';
    language: 'angular';
  };
  title: string;
  docsPath: string;
  promptAssetPaths: string[];
  codeAssetPaths: string[];
  backendAssetPaths: string[];
  runtimeUrl?: string;
  devPort?: number;
}

export const renderIntelligentUiAngularModule: CockpitCapabilityModule = {
  id: 'render-intelligent-ui-angular',
  manifestIdentity: {
    product: 'render',
    section: 'core-capabilities',
    topic: 'intelligent-ui',
    page: 'overview',
    language: 'angular',
  },
  title: 'Render Intelligent UI (Angular)',
  docsPath: '/docs/angular/render/guides/intelligent-ui',
  promptAssetPaths: [
    'cockpit/render/intelligent-ui/angular/prompts/intelligent-ui.md',
  ],
  codeAssetPaths: [
    'cockpit/render/intelligent-ui/angular/src/main.ts',
    'cockpit/render/intelligent-ui/angular/src/app.ts',
    'cockpit/render/intelligent-ui/playback.ts',
    'libs/intelligent-ui/demo/room-service.ts',
    'libs/intelligent-ui/demo/answer-view.ts',
    'libs/intelligent-ui/demo/chart.ts',
    'cockpit/render/intelligent-ui/prepare.mts',
  ],
  backendAssetPaths: [],
  runtimeUrl: 'render/intelligent-ui',
  devPort: 4407,
};
