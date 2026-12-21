# AG-UI itinerary

Run `npm ci` at the workspace root. Install uv and export `OPENAI_API_KEY` in the terminal that starts the Python agent. Leave `AG_UI_INTERNAL_TOKEN` unset locally, including in the root `.env`. The development proxy sends no internal token. Choose one command from the root.

| Client | Command | Open |
| --- | --- | --- |
| React chat | `npx nx run examples-ag-ui:serve-react` | http://localhost:4303 |
| Angular itinerary | `npx nx run examples-ag-ui:serve` | http://localhost:4201 |

Both commands start the same [Python agent](python/src/server.py) on port 8000. Ask “What should I see in Paris in one afternoon?” Then ask for a shorter route. Inspect the two POST requests to `/agent` to compare the thread IDs and message history.

The [React client](react/src/main.tsx) shows the minimal session factory and chat. The [Angular app](angular) adds browser tools, a live itinerary and optional Google Maps. For focused implementations of client tools, compare [React](../../cockpit/ag-ui/client-tools/react) and [Angular](../../cockpit/ag-ui/client-tools/angular).

If Python is already running, start the second frontend with `npx vite --config examples/ag-ui/react/vite.config.mts` or `npx nx serve examples-ag-ui-angular`. Run `npx nx run examples-ag-ui:build-react` to type-check and bundle React without credentials. You can also [run the browser check without a model key](../README.md#verify-react-locally).
