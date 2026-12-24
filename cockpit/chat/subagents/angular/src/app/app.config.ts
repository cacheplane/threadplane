import { injectCockpitRuntimeConnection } from '@threadplane/cockpit-telemetry';
import { ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';
import { createSession } from '@threadplane/langgraph';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent(() => {
      const connection = injectCockpitRuntimeConnection();
      if (connection.adapter !== 'langgraph') {
        throw new Error('incompatible runtime');
      }
      return {
        // One session per thread: the agent asks for a new one on each
        // thread switch and hands it the thread to open.
        createSession: async (context) =>
          createSession({
            apiUrl: connection.apiUrl,
            assistantId: connection.assistantId,
            clientOptions: connection.clientOptions,
            threadId: context.threadId,
            onThreadId: context.onThreadId,
            reportOperationFailure: context.reportOperationFailure,
            developmentRuntime: context.developmentRuntime,
            developmentTools: context.developmentTools,
            throttle: 16,
            // Treat `task` tool calls as subagent dispatches: each child graph is
            // related to the call that started it, so agent.subagents() populates
            // and the inline subagent card renders.
            subagentToolNames: ['task'],
          }),
      };
    }),
  ],
};
