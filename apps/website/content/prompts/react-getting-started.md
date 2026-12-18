Build a trip planner in my React TypeScript app.
Check the installed packages against https://threadplane.ai/docs/react/chat/getting-started/installation before changing dependencies.

Start with https://threadplane.ai/docs/react/getting-started/quickstart.
Import AgentProvider from @threadplane/react, Chat from @threadplane/react/chat and the chat stylesheet from @threadplane/react/chat/styles.css.
Return createFakeAgentSession({ onSubmit }).session from an async factory.
Use @threadplane/core/testing and complete a reply in onSubmit.
Render Chat inside AgentProvider and keep Strict Mode enabled.
Send two messages and verify that both replies appear in order.

Then show me how to swap the factory for the adapter that matches my server.
Forward the provider context and keep credentials on the server.
Explain which component owns cleanup and how to test Stop during a reply.
Run the app's type check and tests.
