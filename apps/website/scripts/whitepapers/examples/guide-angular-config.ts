import { signal, type ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';

const THREAD_KEY = 'trip-planner.thread';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      // The thread to open, and where to remember one the backend creates.
      threadId: signal(localStorage.getItem(THREAD_KEY)),
      onThreadId: (id) => localStorage.setItem(THREAD_KEY, id),
      // Runs once per thread. The dynamic import keeps the backend package
      // out of the initial bundle.
      createSession: (context) =>
        import('@threadplane/langgraph').then(({ createSession }) =>
          createSession({
            ...context,
            apiUrl: '/api', // a same-origin route you own
            assistantId: 'chat',
          })
        ),
    }),
  ],
};
