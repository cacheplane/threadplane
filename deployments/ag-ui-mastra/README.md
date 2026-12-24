# ag-ui-mastra

Hand-written Node hosting service for the **Mastra** AG-UI runtime — Lane B of
the runtime-portability matrix (`docs/superpowers/plans/2026-08-31-runtime-portability-matrix.md`).

Upstream `@ag-ui/mastra` ships **no** plain AG-UI HTTP endpoint (only the
in-process `MastraAgent` bridge and a mount for its own chat frontend
runtime). This service is that missing endpoint: `POST /agent/<topic>` →
`MastraAgent.run(input)` → one SSE `data:` frame per AG-UI event. It is
deliberately hand-written, not generated: the Python generator
(`scripts/generate-ag-ui-deployment-config.ts`)
targets one aggregated FastAPI process, and Mastra is a different language and
hosting lane.

Unlike the Python lane (where each topic's backend lives in
`cockpit/<product>/<topic>/python` and is staged into `deployments/ag-ui-dev`),
the `mastra` topic's backend lives HERE (`agents.mjs`) — the registry entry
`rt-mastra` has no `pythonDir` on purpose.

## Contract (mirrors deployments/ag-ui-dev/server.py)

- `GET /ok` — unauthenticated health check.
- Every other route requires `X-Internal-Token: $AG_UI_INTERNAL_TOKEN`,
  else `401 {"detail":"unauthorized"}`. The service refuses to boot without
  the env var.
- `POST /agent/mastra` — AG-UI run endpoint (RunAgentInput JSON in, SSE out).
- An Observable error is mapped to a `RUN_ERROR` frame, never a dropped socket.

## Edits and regenerate

The client's `edit` sends the history kept before the edited message plus the
edited text under a new id. Its `regenerate` sends the history up to the user
message whose answer is regenerated, ending in that message under its own,
already stored id. Mastra memory only adds what a run sends, so the service
first deletes from the thread what the request replaced
(`edit-truncation.mjs`):

- an edit: every stored message from the first user message the request
  leaves out;
- a regenerate: every stored message after the user message the request ends
  in. That user message stays and is stored once.

Working memory is rewound with it. Mastra keeps one current value and no
history, so before every new turn the service records the current working
memory under the id of the user message that starts the turn, in the metadata
of the thread's Mastra resource row (same LibSQL file, so it survives a
restart). An edit restores the value recorded for the first turn it dropped, a
regenerate the value recorded for the turn it runs again, and the records of
dropped turns are discarded. The bridge copies the request's `state` into
working memory before a run, and the client still holds the state the replaced
turns wrote, so in both cases the service runs with the restored state instead
and sends it to the client as a `STATE_SNAPSHOT` right after `RUN_STARTED`.

Not treated as either: an ordinary send (a new id after the stored history), a
retry of a turn that stored no answer (nothing is stored after its user
message), a client-tool follow-up (the request ends in a tool message), a
resume, a request that is not runnable, and an agent without memory. These
delete nothing and restore nothing.

Limits:

- A turn stored before this was added has no record. Replacing it still
  deletes the dropped messages, but leaves working memory as it is.
- The record is taken before the bridge copies the request's `state` in, so a
  change the client made to shared state between turns belongs to the turn
  that carried it and is undone when that turn is edited or regenerated.
- A retry of a turn that stored no answer keeps whatever the failed run wrote
  to working memory.
- Working memory is resource-scoped and this service uses the thread id as the
  resource id, so each thread has its own. A host that shares one resource
  across threads would rewind the other threads' working memory too.

## Interrupts and resume (`@ag-ui/mastra` 2.x)

The 2.x bridge speaks the protocol's interrupt dialect only. A tool suspend
ends the run with `RUN_FINISHED.outcome = { type: 'interrupt', interrupts }`.
There is at most one interrupt per run; its `id` is `${runId}::${toolCallId}`,
its `reason` is `mastra:tool_suspend` (`mastra:tool_approval`, id prefixed
`mastra-approval::`, for a `requireApproval` gate, which this agent does not
use), and the round-trip data is under `metadata.mastra`. A resume is one
top-level `RunAgentInput.resume` entry for that id: `resolved` with a `payload`
(here `{ approved: boolean }`), or `cancelled`.

The 1.x bridge also sent a `CUSTOM on_interrupt` notice ahead of that
`RUN_FINISHED`, and accepted a resume as `forwardedProps.command`
`{ resume, interruptEvent: { toolCallId, runId } }`. 2.x dropped both: it sends
no notice and ignores the command, so a command resume would run the turn
again and suspend a second call. This service keeps both on its own wire
(`interrupt-compat.mjs`), so clients built against the 1.x shape keep working
whatever order the service and the clients deploy in:

- the notice is rebuilt from the interrupt outcome, field for field, and
  written just ahead of `RUN_FINISHED`;
- a command resume is rewritten into the top-level `resume` entry before the
  bridge sees it (`resume: false` becomes a `cancelled` entry). Top-level
  `resume` entries win when a request carries both.

Both are compatibility only. A client that answers the interrupt outcome with
top-level `resume` (the default `protocol` transport of `@threadplane/ag-ui`)
needs neither.

## Storage (required for suspend/resume)

Mastra persists memory and **suspended-run snapshots** to LibSQL file storage
(`AG_UI_MASTRA_DB_PATH`, default `./data/mastra.db`). Resume loads the
suspended snapshot back, so this path must be persistent:

- **Railway: mount a volume** (e.g. at `/data`) and set
  `AG_UI_MASTRA_DB_PATH=/data/mastra.db`. Without the volume, every redeploy
  or restart orphans pending interrupts.

## Local development (serves cockpit/runtimes/mastra)

```bash
cd deployments/ag-ui-mastra
npm ci
AG_UI_INTERNAL_TOKEN=dev-local-token \
  OPENAI_API_KEY=sk-... \
  PORT=5332 node server.mjs
```

Then in another terminal: `npx nx run cockpit-runtimes-mastra-angular:serve:cockpit --port 4332`
(or `npx tsx scripts/examples/serve-example.ts --capability=rt-mastra`,
which starts the Angular side; this Node service must be started manually as
above — the serve script only auto-starts Python backends). The example's
`proxy.conf.mjs` forwards `/agent` → `http://localhost:5332/agent/mastra` and
injects `X-Internal-Token: dev-local-token` (override via the
`AG_UI_INTERNAL_TOKEN` env var when serving with a different token).

Do NOT `source` the repo root `.env` — export only what you need. (A stray
`AG_UI_INTERNAL_TOKEN` mismatch between service and proxy manifests as bogus
401s that look like an OpenAI auth problem.)

## Tests

`npm test` runs transcript-shape tests: every surface's SSE event grammar is
asserted against the measured 2026-08-31 spike captures, and the
interrupt→resume round trip is driven through the real `@ag-ui/client` 1.0.5
(`devDependencies`) — the same client the Angular adapter wraps. The model is
a scripted OpenAI responses-API mock over owned loopback HTTP; no hosted model
or real key is used.

The shared test-only setup is `test/scripted-service.mjs`. It starts the local
model, chooses a temporary LibSQL path and dummy credentials, then dynamically
imports the unchanged service. Run one real service setup per standalone process:
the production module captures configuration at import. Cleanup closes owned
servers, removes the temporary database and restores the selected environment.
Startup and HTTP waits are bounded. The helper cannot cancel arbitrary module
evaluation or resources a custom loader creates outside its returned factory;
its cleanup contract covers the resources it allocates.

From the repository root, the separate native-owner proof is:

```sh
npm ci --prefix deployments/ag-ui-mastra --no-audit --no-fund
npm test --prefix deployments/ag-ui-mastra
node node_modules/typescript/bin/tsc -p scripts/react-parity/tsconfig.native-mastra.json
node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/react-parity/verify-native-mastra.ts
```

It uses the actual private Threadplane owner and this service's pinned bridge;
there is no client provider profile or interrupt-ID parser. The eight provider
POSTs prove resolved approval, `{ approved: false }` rejection, native cancellation,
and an accepted resume whose terminal is deliberately lost downstream. Tool
results establish execution; the scripted model's fixed “Booked” prose does not.
Physical response closure is required before cleanup. Fresh-thread memory warnings
from the pinned bridge can appear on stderr; the final JSON records proof results.

The bridge handles only the first resolved/cancelled entry. Resolved null/undefined
does not enter its resume branch. Literal false/native cancellation differs from
`{ approved: false }`; cancellation success does not prove durable snapshot
deletion. This is local Mastra/LibSQL interoperability, not a live model, remote
deployment, multi-interrupt, arbitrary-payload or safe-recovery guarantee.

## Deployment

`.github/workflows/deploy-ag-ui-mastra.yml` deploys to the Railway service
`ag-ui-mastra` on pushes to main that touch this directory. It mirrors the
ag-ui-dev boot gate: `npm ci` + `node --check` + a real boot (dummy token,
`curl /ok`) + `npm test` BEFORE `railway up --detach`, because `--detach`
reports success at upload time and would otherwise hide build/boot failures.

Railway service requirements (one-time setup):
- service name `ag-ui-mastra` in the same project as `ag-ui-dev`
- env vars: `AG_UI_INTERNAL_TOKEN` (same value the Vercel examples project
  uses), `OPENAI_API_KEY`, `AG_UI_MASTRA_DB_PATH=/data/mastra.db`
- a volume mounted at `/data`
- a public domain (its URL becomes `AG_UI_MASTRA_URL` on the Vercel examples
  project, read by `scripts/ag-ui-proxy.ts`)
