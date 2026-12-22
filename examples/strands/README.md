# Strands approval in TypeScript, Angular and React

Run the folder on its own. You need Node 24.15+ (24.x), npm and uv. The three browser entry points use the same published AG-UI session and the same FastAPI endpoint. The Python model always proposes Tuesday at 10:00. No cloud credentials or real invitations are involved.

## First decision

Open a terminal in this directory.

```sh
uv run --no-project --python 3.12 --with-requirements requirements.txt uvicorn server:app --port 5491
```

In another terminal in the same directory, run

```sh
npm ci
npm run dev
```

Open the printed URL. Choose [plain TypeScript](src/main.ts) at `/`, [React](src/react.tsx) at `/react.html` or [Angular](src/angular.ts) at `/angular.html`. Angular uses the runtime compiler here to keep all three clients on one development server.

1. Select **Request meeting**. Confirm the proposed time and reload the page. The same proposal should reappear. You can also restart the Python command in the same directory while paused.
2. Choose **Decline**. Expect **Declined**. Reload to verify the stored receipt.
3. Select **New thread**, request another meeting and **Approve**. Expect **Booked**. A competing approval for that time returns **Slot unavailable**. For another fresh calendar, run the example in a fresh folder without the local `.sessions` directory.

## Follow a reply

[approval.ts](src/approval.ts) checks one unresolved reserve call against the native interrupt and passes the opaque pause ID back to `session.resume`. Watch the two POSTs to `/agent` in the Network panel. Both use the same thread ID. The second request has a new run ID and a single resume entry. The client checks the root finish and the matching tool receipt before displaying the result.

For a lost response, choose **Check receipt**. It performs a GET and never repeats the tool call. A missing receipt leaves the outcome unknown. [server.py](server.py) stores the fictional reservation and its receipt in the same SQLite transaction. A unique index prevents two threads from reserving the same time.

The browser stores a thread record per tab and client path. The server restores the Strands tool checkpoint from disk. This example supports one proposal per thread, one local user and one server process. Keep it on loopback. Before sharing a service, authenticate every request, verify ownership before any run or receipt read, use a durable shared store, serialize work per thread and set retention limits. A UUID alone grants no authority.

## Verify

The 1.2.0 bridge can log `Dropping unserializable Strands event` for a raw
`tool_interrupt_event`. The SDK interrupt object cannot be forwarded as raw
JSON. The client uses the typed interrupt in the run outcome. The restart
test checks that it survives a server restart and produces one tool result.

Playwright starts both servers automatically. Outside CI it reuses servers already running on ports 5491 and 5492. The Python tests use a temporary calendar.

```sh
uv run --no-project --python 3.12 --with-requirements requirements.txt python -m unittest
npm run build
npx playwright install chromium
npm test
```

This example pins `@threadplane/ag-ui` and `@threadplane/core` to 0.4.0. Upgrade both packages together and commit the lockfile. For an existing Strands agent, follow the [FastAPI guide](https://threadplane.ai/integrations/strands-agents#connect) and adapt the proposal and result validation to its tool contract.
