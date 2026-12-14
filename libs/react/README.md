# @threadplane/react

Let's build a chat in React.
We'll send a message, display a reply, and keep our UI when we're ready to connect an agent.

[Install the React packages](https://threadplane.ai/docs/react/chat/getting-started/installation) from one checkout while we prepare 0.4.0.
Use React and React DOM ^19.2.4.
Start with [a simulated conversation](https://threadplane.ai/docs/react/getting-started/quickstart).
Then connect [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart) or [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart) by changing the session factory.

## Send your first message

Replace `src/App.tsx` in a Vite React TypeScript app with the following.

```tsx
import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

async function createSession() {
  return createFakeAgentSession({
    onSubmit(_, fake) {
      const reply = fake.stream();
      reply.append('Let’s start at Powell’s Books.');
      reply.complete();
    },
  }).session;
}

export default function App() {
  return (
    <AgentProvider createSession={createSession}>
      <Chat placeholder="Where would you like to go?" />
    </AgentProvider>
  );
}
```

Ask where to start a day in Portland.
You should see **Let’s start at Powell’s Books.**
Send a second message and you'll get the same reply.
The fake lets us develop the UI without a model key or server.

## Connect your server

Install the adapter for your backend.
Choose one factory below and pass it to `AgentProvider` in place of the fake.
Set the URL and assistant ID to match your deployment.

```ts
import type { AgentSession } from '@threadplane/core';
import type { AgentSessionFactoryContext } from '@threadplane/react';

export async function createLangGraphSession(context: AgentSessionFactoryContext): Promise<AgentSession> {
  const { createSession } = await import('@threadplane/langgraph');
  return createSession({ ...context, apiUrl: '/api', assistantId: 'chat' });
}

export async function createAgUiSession(context: AgentSessionFactoryContext): Promise<AgentSession> {
  const { createSession } = await import('@threadplane/ag-ui');
  return createSession({ ...context, url: '/api/agent' });
}
```

## Who owns the conversation?

Use `AgentProvider` from `@threadplane/react` to create and dispose a session.
For a simulated reply, return `createFakeAgentSession({ onSubmit }).session` from an async factory using `@threadplane/core/testing`.
For a server, forward the factory context to the adapter's `createSession`.
Keep model credentials on the server.

- Render `Chat` from `@threadplane/react/chat`. Import `@threadplane/react/chat/styles.css` once.
- Read the snapshot with `useAgent()` and invoke commands with `useAgentSession()`. If you supply a session directly, the caller owns cleanup. See [React hooks](https://threadplane.ai/docs/react/langgraph/concepts/react-hooks).
- Use [render props](https://threadplane.ai/docs/react/chat/guides/render-props) for custom rows and pending approvals. Check that the server supports a command before exposing it.
- Use `@threadplane/react/markdown` for [Markdown](https://threadplane.ai/docs/react/chat/guides/markdown), `@threadplane/react/render` for [registered views](https://threadplane.ai/docs/react/render/getting-started/quickstart) and `@threadplane/react/a2ui` for [A2UI surfaces](https://threadplane.ai/docs/react/a2ui/getting-started/quickstart).
- Keep [debug views](https://threadplane.ai/docs/react/chat/components/chat-debug) from `@threadplane/react/debug` behind appropriate access controls. State and tool results can include sensitive data.

## Where should I start?

| I'd like to… | Guide |
| --- | --- |
| Render my own messages and composer | [Primitives and compositions](https://threadplane.ai/docs/react/chat/concepts/primitives-vs-compositions) |
| Switch conversations and keep a draft | [Thread routing](https://threadplane.ai/docs/react/chat/guides/thread-routing) |
| Let the user review a request | [Interrupts](https://threadplane.ai/docs/react/chat/components/chat-interrupt-panel) |
| Execute a tool in the browser | [Client tools](https://threadplane.ai/docs/react/chat/guides/client-tools) |
| Style the chat | [Theming](https://threadplane.ai/docs/react/chat/guides/theming) |
| Use React Strict Mode or server rendering | [Client boundaries](https://threadplane.ai/docs/react/chat/guides/client-boundaries) |
| Look up a component's props | [API reference](https://threadplane.ai/docs/api/react/chat) |

## License

MIT. See [LICENSE.md](./LICENSE.md).
