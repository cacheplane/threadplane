# @threadplane/react

React binding and chat UI for Threadplane agent sessions. It gives a React app
hooks that observe a session, a complete `Chat` component, and the pieces behind
it: streaming Markdown, generated UI, A2UI surfaces and a debug panel.

The package talks to a session, not to a backend. A session comes from
`@threadplane/langgraph`, `@threadplane/ag-ui`, or your own code that implements
the `AgentSession` contract from `@threadplane/core`.

## Install

`@threadplane/react` is published from `0.4.0-rc.5`. While the release is a
candidate, install it from the `next` tag. npm installs the required
`@threadplane/core` and `@threadplane/content` peers.

```bash
npm install @threadplane/react@next react react-dom
```

Add the backend package your agent uses:

```bash
npm install @threadplane/langgraph@next
```

```bash
npm install @threadplane/ag-ui@next
```

All `@threadplane` packages ship at one version. Keep them on the same version
in your app. React and React DOM `^19.2.4` are required peers.

## Render a conversation

Create the session outside rendering, pass it to `Chat`, and import the
stylesheet once.

```tsx
import { createSession } from '@threadplane/langgraph';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

const session = createSession({
  apiUrl: 'https://your-gateway.example.com',
  assistantId: 'agent',
});

export function App() {
  return <Chat session={session} placeholder="Ask anything" />;
}
```

`Chat` renders the transcript and the composer, observes the session, and calls
`submit` when the user sends a message. Your app owns the session and decides
when to dispose it.

## Let a component subtree own the session

`AgentProvider` creates the session when it mounts and disposes it when it
unmounts. Components below it read the session with `useAgentSession()` and its
state with `useAgent()`.

```tsx
import { createSession } from '@threadplane/langgraph';
import { AgentProvider, useAgent, useAgentSession } from '@threadplane/react';

function Status() {
  const snapshot = useAgent(useAgentSession());
  return <p>{snapshot.status}</p>;
}

export function App() {
  return (
    <AgentProvider
      createSession={async (context) =>
        createSession({ apiUrl: '/api/agent', assistantId: 'agent', ...context })
      }
    >
      <Status />
    </AgentProvider>
  );
}
```

`useAgent(session)` works with any object that has `getSnapshot()` and
`subscribe(notify)`. It returns the session's own snapshot type, so
backend-specific fields stay typed.

## Entry points

| Import | What it holds |
| --- | --- |
| `@threadplane/react` | `useAgent`, `useAgentState`, `AgentProvider`, `useAgentSession`. No DOM imports. |
| `@threadplane/react/chat` | `Chat` and the components it is built from: message list, composer, tool calls, interrupts, subagent cards, thread list, panels. |
| `@threadplane/react/markdown` | Streaming Markdown rendering. |
| `@threadplane/react/render` | `RenderSpec` for generated UI from a JSON spec. |
| `@threadplane/react/a2ui` | A2UI surfaces and the default catalog. Needs `@threadplane/a2ui`. |
| `@threadplane/react/debug` | `ChatDebug`, a development panel for session state. |

Stylesheets are separate imports, so an app pays only for what it shows:

- `@threadplane/react/chat/styles.css`
- `@threadplane/react/debug/styles.css`
- `@threadplane/react/a2ui/styles.css`
- `@threadplane/react/a2ui/themes/default-light.css`, `default-dark.css`,
  `material-light.css`, `material-dark.css`

Every entry point is an ES module marked `'use client'`. Creating a session
performs no network request, so the hooks can render on the server and
subscribe in the browser.

## Documentation

- [React quickstart](https://threadplane.ai/docs/react/getting-started/quickstart)
- [Chat components](https://threadplane.ai/docs/react/chat/getting-started/introduction)
- [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/introduction)
  and [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/introduction)
- [API reference](https://threadplane.ai/docs/api)

## License

MIT. See [LICENSE.md](./LICENSE.md).
