# Native React Chat A2UI

The [React flight form](/apps/website/content/docs/react/chat/a2ui/overview.mdx) uses the shared `c-a2ui` Python graph and the v0.9 wire format. The local example builds the workspace packages from source.

Request a form → edit origin, destination, departure date, passenger count and fare → Search → Select a demonstration flight → Modify. There is no real booking or payment. Modify restores the search values supplied by the server, including the last submitted route and party. The supported airports are LAX, JFK, SFO, ORD, BOS, ATL, DFW, SEA, MIA and DEN; fares are Economy, Premium, Business and First.

This flight example supports Column, Row, List, Card, Text, Divider, ChoicePicker, DateTimeInput, TextField and Button. The [React catalog](/apps/website/content/docs/react/chat/a2ui/catalog.mdx) covers all 18 built-in v0.9 views. For a 1.0 session, see the [standalone guest form](/apps/website/content/docs/react/a2ui/getting-started/quickstart.mdx#basic-guest-form).

Only a successful owned submission confirmed against its exact saved root checkpoint and raw transcript activates the newest settled surface. Raw A2UI stays separate from editable form values. Historical cards retain their last lexical edits with disabled controls. Invalid visible drafts cannot silently fall back to old valid values; replaced callbacks are inert. Transient responses, titles and completion flags never authorize controls. Stop, run/connection errors and unconfirmed outcomes require New conversation; ordinary form-validation errors remain correctable. The app never automatically resubmits actions or resumes uncertain turns. The graph may internally retry structured model output.

From the repository with dependencies installed:

```sh
npx nx test cockpit-chat-a2ui-react
npx nx build cockpit-chat-a2ui-react
npx nx e2e cockpit-chat-a2ui-react
WEBSITE_E2E_REACT_TOPIC=chat-a2ui npx nx e2e website --grep 'native Chat A2UI' --skip-nx-cache
```

The app e2e target builds the local packages and runs its installed terminal admission suite first. Website e2e retains its full registered React build prerequisites even when the topic selector narrows the running servers. Local serving uses `node scripts/react-cockpit/serve.mjs chat-a2ui --no-parent` on port 4646 after preparation.

Local verification runs the canonical graph in a real `langgraph dev`, with aimock replaying the model's recorded outputs (`cockpit/chat/a2ui/angular/e2e/fixtures/c-a2ui.json`), the real SDK and saved checkpoints. These results establish local interoperability, not live-provider timing or durable deployment behavior. Production sources and public Code exclude the local proxy controls, testing helpers and the private probe. Runtime settings choose one configured shared backend; this example adds no service or public API.
