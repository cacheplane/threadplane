# LangGraph chat in React: three kinds of generative UI

A small app: the stock `<Chat>` from `@threadplane/react/chat` against the
same Python graph as the [Angular trip planner](../angular). One conversation
can hold an A2UI form, a JSON Render dashboard and an Answer UI
simulator. There is no `renderMessage`; every row is the library's own.

```tsx
<Chat
  session={session}
  generativeUi={{ registry, renderA2ui, answerUi }}
/>
```

| File                                             | What it shows                                                |
| ------------------------------------------------ | ------------------------------------------------------------ |
| [`src/generative-ui.tsx`](src/generative-ui.tsx) | The three renderers, created once outside render             |
| [`src/app.tsx`](src/app.tsx)                     | Stock `<Chat>` and the **Gen UI** preference in the composer |
| [`src/shell.ts`](src/shell.ts)                   | Sends the preference with each turn, regenerate and edit     |
| [`src/provenance.ts`](src/provenance.ts)         | Which answers may run interactive blocks                     |
| [`src/session.ts`](src/session.ts)               | The LangGraph session                                        |

## Run it

Use Node 22, npm 10 and uv. From the repository root, run `npm ci` and set
`OPENAI_API_KEY` in `examples/chat/python/.env` using the supplied
[template](../python/.env.example). Then start the graph and the app in two
terminals:

```sh
npx nx run examples-chat-python:serve
npx nx serve examples-chat-react
```

Open <http://127.0.0.1:4340/>. Pick a format beside **Send**, then ask:

1. **A2UI**: "Set up a flight alert form for UA 328 to Denver."
2. **JSON Render**: "Show an operations dashboard for today's departures, with a way to filter to delayed flights only."
3. **Answer UI**: "What happens to my Denver connection if UA 328 leaves late?"

The preference applies to the next turn, so all three end up in the same
conversation. The address bar keeps the conversation (`?thread=`); a reload
reads it back from the server and starts no run.

The dev server proxies `/api` to `http://127.0.0.1:2024`. Set
`CHAT_LANGGRAPH_URL` to use another LangGraph server.

## Which blocks run

Stock chat runs the blocks of new replies with no setup and shows a Run button
on those of a reopened conversation. This app passes its own `accepts` instead,
so that answers its server marked run with no click. It runs a block when the
answer comes from one of two places:

- a turn this page sent in Answer UI mode, to the agent it is configured
  with, in this session; or
- the server's own history, on a message the graph marked as produced in
  Answer UI mode.

Nothing a person or a model can type grants it: not the fence, not a message
id, not the thread id in the address bar. Any other block stays a code block.
Drawing, remounting, Strict Mode and a reload never send a model request;
changing a control runs in the browser and sends nothing.

## Verify without a key

```sh
npx nx test examples-chat-react
npx nx e2e examples-chat-react
```

The e2e run builds the app, starts the real graph on port 5341 with the model
replaced by recorded answers, and serves both on port 4341. It stops what it
starts. No request leaves the machine. The recorded answers are the Angular
example's ([`generative-ui.json`](../angular/e2e/fixtures/generative-ui.json)),
so both apps replay the same model output.
