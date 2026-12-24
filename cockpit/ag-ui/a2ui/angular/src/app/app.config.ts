import { a2uiRendererCapabilities } from '@threadplane/angular/chat/a2ui';
import { injectCockpitRuntimeConnection } from '@threadplane/cockpit-telemetry';
import { ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent(() => {
      const connection = injectCockpitRuntimeConnection();
      if (connection.adapter !== 'ag-ui') {
        throw new Error('incompatible runtime');
      }
      return {
        createSession: async (context) =>
          (await import('@threadplane/ag-ui')).createSession({
            a2uiRendererCapabilities: a2uiRendererCapabilities(),
            url: connection.url,
            threadId: context.threadId,
            onThreadId: context.onThreadId,
            reportOperationFailure: context.reportOperationFailure,
            developmentRuntime: context.developmentRuntime,
            developmentTools: context.developmentTools,
          }),
      };
    }),
  ],
};
