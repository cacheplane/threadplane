import type { ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      createSession: (context) =>
        import('@threadplane/ag-ui').then(({ createSession }) =>
          createSession({
            ...context,
            url: '/agent', // one POST, answered with an event stream
          })
        ),
    }),
  ],
};
