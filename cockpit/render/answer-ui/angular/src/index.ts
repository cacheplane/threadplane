export interface CockpitCapabilityModule {
  id: string;
  manifestIdentity: {
    product: 'render';
    section: 'core-capabilities';
    topic: 'answer-ui';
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

export const renderAnswerUiAngularModule: CockpitCapabilityModule = {
  id: 'render-answer-ui-angular',
  manifestIdentity: {
    product: 'render',
    section: 'core-capabilities',
    topic: 'answer-ui',
    page: 'overview',
    language: 'angular',
  },
  title: 'Render Answer UI (Angular)',
  docsPath: '/docs/angular/render/guides/answer-ui',
  promptAssetPaths: [
    'cockpit/render/answer-ui/angular/prompts/answer-ui.md',
  ],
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
};
