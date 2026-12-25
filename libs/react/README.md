# @threadplane/react

Let's build a chat in React.
We'll send a message, display a reply, and keep our UI when we're ready to connect an agent.

## Install the packages

Use React and React DOM `^19.2.4`.
Let's [install the three packages](https://threadplane.ai/docs/react/chat/getting-started/installation) together so they use the same version.

```sh
npm install --save-exact @threadplane/react@0.5.0-rc.5 @threadplane/core@0.5.0-rc.5 @threadplane/content@0.5.0-rc.5
```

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

Ready to send that question to your agent? Keep `Chat` and replace the fake session factory.
Run the command for your server.

```sh
# LangGraph
npm install --save-exact @threadplane/langgraph@0.5.0-rc.5

# AG-UI
npm install --save-exact @threadplane/ag-ui@0.5.0-rc.5
```

If your agent returns A2UI surfaces, install the protocol package as well.

```sh
npm install --save-exact @threadplane/a2ui@0.5.0-rc.5
```

Copy the matching factory and pass it to `AgentProvider` as `createSession`.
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
- Pass `generativeUi` to `Chat` to render generated UI in the transcript. Use `registry` for JSON specs and `renderA2ui` for A2UI. The experimental `intelligentUi` renders `threadplane-ui-v1` blocks inside Markdown answers: `accepts` authorizes a message by where it came from, never by its text, and `render` renders one block. A message with no matching renderer stays Markdown. Copy on an answer with rendered blocks copies the prose without the blocks' source, and `messageActions.onCopy` receives that text; without `intelligentUi` the blocks show as code and Copy copies the content as it is. The code that finds and tracks blocks loads the first time an authorized message names the language, so a Markdown-only transcript never downloads it. Until it arrives the answer shows its prose with the designated fences withheld, then the blocks appear in place. That first render is the same on a server and in a browser, so a server-rendered transcript hydrates cleanly and gains its blocks afterwards. To have the blocks in the first render, server render included, pass `intelligentUi.parts` as `createMessageParts` from `@threadplane/content/message-parts`; that puts the tracker in the first download. `MessageList` on its own renders the rows it is given and never projects again: build those rows with `createMessageContent({ interactive, parts: createMessageParts })`, or project again when `content.subscribe` calls back, otherwise the blocks of rows projected once never appear.
- `a2uiBasicCatalog()` from `@threadplane/react/a2ui` also works as a `registry`. Its inputs are read-only until the spec trees are interactive: set `handlers` (an empty object is enough), `store` or `onRenderEvent`. A bound input then writes to the spec's state and the same tree updates, with no request to the agent.
- The three formats can share one conversation. A spec or an A2UI stream is the whole message and is placed as one surface. Intelligent UI blocks are placed inline in a Markdown answer, which keeps its actions. Chat classifies each assistant message from its own content with `classifyMessageContent` from `@threadplane/content/messages`; user and tool messages are always plain Markdown.
- The ready-made Intelligent UI renderer is `intelligentUi({ accepts, components?, labels?, options? })` from `@threadplane/intelligent-ui/react/chat`: pass its result as `generativeUi.intelligentUi`. That package is a private preview and is not on npm. `@threadplane/react` does not depend on it, and you can supply your own `{ accepts, render }` instead. A message holds at most 4 blocks and 65,536 UTF-16 code units (`interactiveLimits()`). A block over a limit, an unclosed block and every block of a failed run show the `incomplete` label, a renderer that throws shows `unavailable`, and in each case the prose and the other blocks stay usable.
- Two behaviors changed with the shared classifier. A completed JSON message that is not a renderable spec, such as `{"answer":42}`, renders as Markdown and keeps its message actions; it used to lose them. Copy on an answer with rendered blocks copies the prose, not the blocks' source.
- Keep [debug views](https://threadplane.ai/docs/react/chat/components/chat-debug) from `@threadplane/react/debug` behind appropriate access controls. State and tool results can include sensitive data.

## Entry points

| Import | What it holds |
| --- | --- |
| `@threadplane/react` | `useAgent`, `useAgentState`, `AgentProvider`, `useAgentSession`. No DOM imports. |
| `@threadplane/react/chat` | `Chat` and its message list, composer, tool calls, interrupts, subagent cards, thread list and panels. |
| `@threadplane/react/markdown` | Streaming Markdown rendering. |
| `@threadplane/react/render` | `RenderSpec` for generated UI from a JSON spec. |
| `@threadplane/react/a2ui` | A2UI surfaces and the default catalog. Needs `@threadplane/a2ui`. |
| `@threadplane/react/a2ui/v1` | `A2uiV1Surface` for A2UI Basic 1.0. Pass it a runtime from `@threadplane/a2ui/v1` and a `surfaceId`. |
| `@threadplane/react/debug` | `ChatDebug`, a development panel for session state. |

When using `A2uiMessageSurfaces`, return your submission promise from `onAction` and handle failures there. Returning `void` completes the callback immediately. Chat also blocks actions while the agent runs or refuses input.

For [A2UI Basic 1.0](https://github.com/cacheplane/threadplane/blob/main/libs/a2ui/README.md#a2ui-basic-10), create a separate runtime for each agent in a session.
Keep the runtime across renders and call `runtime.dispose()` when the session ends.

Chat validates RPC frames in assistant text without executing them. For renderer or agent functions, feed live frames directly to a host-owned `createA2uiRuntime()` session with a return channel. Keep replayed history separate. Chat forms still accept edits and user actions.

Import the stylesheets you use once in your app.

- `@threadplane/react/chat/styles.css`
- Optionally import `@threadplane/react/chat/themes/threadplane.css` for the gallery palette. Pin the scheme with `data-theme="light"` or `data-theme="dark"` on a container. Override `--tplane-chat-primary`, `--tplane-chat-on-primary` and `--tplane-chat-font-family` in an unlayered rule there. The preset uses Archivo when available and downloads no fonts.
- `@threadplane/react/render/styles.css` styles pending views in standalone json-render trees.
- `@threadplane/react/debug/styles.css`
- `@threadplane/react/a2ui/styles.css`
- For the experimental Foundation catalog only, import `@threadplane/react/a2ui/foundation/styles.css` and register `experimentalFoundation()` from `@threadplane/react/a2ui/foundation`.
- Threadplane follows the system color scheme by default. To override it, choose a theme under `@threadplane/react/a2ui/themes/`. The options are `default-light.css`, `default-dark.css`, `material-light.css` and `material-dark.css`.

Each entry point is an ES module marked `'use client'`. If you're rendering on the server, put `AgentProvider` and the components that use its hooks inside a client boundary.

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
