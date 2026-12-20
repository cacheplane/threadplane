# Threadplane examples

Start with the [React quickstart](https://threadplane.ai/docs/react/getting-started/quickstart) or [Angular quickstart](https://threadplane.ai/docs/angular/getting-started/quickstart) to stream a simulated reply. For a local agent that needs no API key, run [Strands](strands). Approve a meeting, then try to reserve the same slot from the other framework.

## Run React locally

Use Node 22, npm 10 and uv. Run `npm ci` from the repository root. Each command starts both the React client and its Python agent. Follow the setup link for credentials.

| Example | Command | Open |
| --- | --- | --- |
| [LangGraph saved conversations](chat#react-quick-start) | `npx nx run examples-chat:serve-react` | http://127.0.0.1:4301 |
| [AG-UI itinerary chat](ag-ui) | `npx nx run examples-ag-ui:serve-react` | http://localhost:4303 |

## Verify React locally

Stop any running example servers first. From the repository root, run:

```sh
npx playwright install chromium
npx nx run examples-chat:e2e-react
npx nx run examples-ag-ui:e2e-react
```

These checks launch the same apps and replay recorded model responses through each Python agent. No model key is needed. They cover streaming, follow-ups on the same thread, narrow screens and recovery after a failed request. The LangGraph check also reloads a saved conversation.

## Follow the launch video

Each row links to the existing implementation. The two frameworks share the agent contract. The [cockpit](../cockpit) holds the focused examples that also power the guides.

| Interaction | React | Angular |
| --- | --- | --- |
| Stream from LangGraph | [React](../cockpit/langgraph/streaming/react) | [Angular](../cockpit/langgraph/streaming/angular) |
| Inspect a client tool | [React](../cockpit/langgraph/client-tools/react) | [Angular](../cockpit/langgraph/client-tools/angular) |
| Restore a conversation | [React](../cockpit/langgraph/persistence/react) | [Angular](../cockpit/langgraph/persistence/angular) |
| Render a JSON layout | [React](../cockpit/render/spec-rendering/react) | [Angular](../cockpit/render/spec-rendering/angular) |
| Approve a Strands tool call | [React](strands/src/react.tsx) | [Angular](strands/src/angular.ts) |

## Connect a backend

- **LangChain on LangGraph** — [Chat setup](chat). Compare [native conversations](chat/native) against one saved thread. The full Angular trip planner also includes a map and layout controls.
- **AG-UI** — [Itinerary setup](ag-ui). Both clients use the same Python server. To connect an existing agent, use its AG-UI POST URL, for example the encoded route in the [B4.run AG-UI guide](https://b4.run/docs/ag-ui).

Threadplane runs in your UI. Your own agent and model may require hosting or credentials. No Threadplane server or cloud account is required.
