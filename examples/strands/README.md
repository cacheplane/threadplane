# Strands approvals and editable guest forms

Run the folder on its own. You need Node 24.15+ (24.x), npm and uv. The three approval clients use the same published AG-UI session and FastAPI endpoint. The separate guest flow adds an editable proposal before the decision. No cloud credentials or real invitations are involved.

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

## Try an A2UI 1.0 form

Keep both servers running. Open [Angular](src/guest-angular.ts) at `/guest-angular.html` or [React](src/guest-react.tsx) at `/guest-react.html`. Use fictional names. The server keeps snapshots and a local SQLite receipt, and the tab stores the submitted proposal for reconciliation.

1. Select **Request form**. Reload before editing. The server is waiting on the same tool call. A reload discards unsent edits.
2. Leave Guest empty to see the required check. Enter Ada, change Meeting title to Research and set Tuesday start to 14:30. Select **Request approval**.
3. Review **Research · Tuesday 14:30 · Ada** and reload. Confirm the details before selecting **Approve** or **Decline**. Requesting approval alone creates no decision receipt.
4. Reload to read the decision without writing it again. If the receipt is unavailable, **Check receipt** only reads it again. This separate flow records the review locally. It sends no invitations and leaves the first demo’s calendar alone.

[guest.py](guest.py) uses the tool call ID as the surface ID. The first interrupt carries a Basic 1.0 `createSurface` frame. [guest.ts](src/guest.ts) binds that frame to the pending call and passes the renderer’s complete `requestApproval` action to `session.resume`. The server validates the source, action, surface and edited fields before issuing the second interrupt. The client checks that the proposal matches the edits before showing decision buttons. Only a second resume can write the decision. The receipt must match the thread, surface, fields and decision. These payload conventions belong to this example. The full scheduler uses a separate capability and operations contract.

## Tested combinations

| Client | Approval | Guest form | Test |
| --- | --- | --- | --- |
| TypeScript | AG-UI 1.0 | — | `approval.spec.ts` |
| Angular 22 | AG-UI 1.0 | A2UI Basic 1.0 | `approval.spec.ts`, `guest.spec.ts` |
| React 19 | AG-UI 1.0 | A2UI Basic 1.0 | `approval.spec.ts`, `guest.spec.ts` |

The clients use the published Threadplane 0.4.0 packages, including the standalone `/v1` renderer imports. See [package.json](package.json) for exact client versions and [requirements.txt](requirements.txt) for the Python 3.12 environment. Run the following checks from this directory to reproduce the matrix in Chromium.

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

Upgrade all Threadplane packages together and commit the lockfile. For an existing Strands agent, follow the [FastAPI guide](https://threadplane.ai/integrations/strands-agents#connect) and adapt the proposal and result validation to its tool contract.
