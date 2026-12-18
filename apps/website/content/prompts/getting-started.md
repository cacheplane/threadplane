Add Threadplane chat to my Angular 20–22 application. Use the same version of the Angular package and the LangGraph adapter.

npm install --save-exact @threadplane/angular@0.4.0 @threadplane/langgraph@0.4.0

1. In app.config.ts, add provideAgent({ createSession: (context) => import('@threadplane/langgraph').then(({ createSession }) => createSession({ apiUrl: 'http://localhost:2024', assistantId: 'chat', ...context })) }) to the providers array. Import provideAgent from '@threadplane/angular'.

2. Import ChatComponent from '@threadplane/angular/chat' and add it to the component's imports. Import injectAgent from '@threadplane/angular'. Declare protected readonly chat = injectAgent() as a field so the call runs in an Angular injection context.

3. Start with <chat [agent]="chat" /> in the template. If I need a custom layout, show me how to loop over chat.messages() with @for and call chat.submit(inputValue) from the form.

4. Use http://localhost:2024 for local development. Read the production LangGraph URL from the application's configuration. Keep credentials on the server.

Build the app and send two messages. Verify that both replies appear in order in the same conversation.
