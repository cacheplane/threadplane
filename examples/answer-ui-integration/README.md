# Answer UI control handoff probe

Run `npx nx run examples-answer-ui-integration:probe` from the workspace root with the root npm dependencies, Playwright Chromium and both example virtual environments already installed (`examples/chat/python/.venv` and `examples/ag-ui/python/.venv`). The uncached target first builds the SDK, Chat and Answer UI packages. It needs IPv4 loopback listeners and subprocesses. No account, API key, model service or fixture recording is required. Run `npx tsc -p examples/answer-ui-integration/tsconfig.json` for the standalone type check.

This is an experiment. All routes, credentials, tickets, values and store records are temporary. Keep the probe isolated from real traffic. The probe opts its loopback sessions into `answerUiControls: { version: 1, verified: true }`. The direct-connection case omits that declaration and checks that the hook is absent and the request contains no controls. The canonical Angular and React demos keep controls local.

The launcher builds a fresh Python middleware wheel offline and installs it in a temporary directory for both workers. It checks the module paths before starting. Run `uv sync --frozen` in both Python examples first to populate the local build cache. The launcher fails if a required build dependency is missing. Neither example's pinned environment is changed by the probe.

## Verify the planner and writer in separate workers

Run these commands from the repository root after installing the root npm dependencies. The first command primes the local Python cache. The check itself uses an isolated offline environment and needs no browser, API key or model service.

```sh
uv sync --project packages/threadplane-middleware --locked --extra test --no-editable
npx nx run examples-answer-ui-integration:control-workers
```

The [ingress](control-workers.ts) edits the [sample count, pack size and proof checkbox](control-worker.md) in the local renderer. It stores the settings in an encrypted SQLite database and sends native and AG-UI packets with one-use tickets to separate [TypeScript](node/control-worker.ts) and [Python](control_worker.py) processes. Both workers check the committed fixture, redeem the ticket and run a LangGraph node with the public control agent. Each authorized provider call must receive the three settings and recomputed total exactly once. The Python worker invokes the built Answer UI replay CLI.

The check covers sibling checkpoints, repeated tickets, cancelled dispatch, cancellation during planning, expiry in the queue and expiry after planning starts. It scans the queue, logs, local traces, streamed events and saved checkpoints for synthetic markers. The scripted writer never quotes a setting. This tests local packet handling and graph execution. Use the full probe above for browser and HTTP transport coverage. A deployed service still needs its own logging and privacy checks.

## Rehearse a rollback offline

Run these checks from the workspace root with the root npm dependencies and Playwright Chromium installed. The browser target builds the local packages and runs Angular and React in sequence. The tests intercept every browser request and use disposable sessions. They need no Python environment, credentials or model.

```sh
npx nx run examples-answer-ui-integration:rollback
npx nx run-many -t test --projects=langgraph,ag-ui --testFile=src/runtime/answer-ui-controls.spec.ts --maxWorkers=2 --parallel=1
npx nx test middleware --testFile=src/answer-ui/receiver/receiver.spec.ts --maxWorkers=2
```

The [browser rehearsal](rollback.ts) uses the [printing reply](printing-rc6.md) from the [rc.6 README](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/README.md#one-message-with-a-block), its legacy `threadplane-ui-v1` spelling, an unknown `answer-ui-v2` fence and the [slider](slider.md). It exercises the current compiler and renderer. The incompatible worker is a synthetic fixture that starts and returns an unknown frame. The recording tests old message compatibility. This check does not install a previous application build.

1. Run a saved block, edit it and start a second answer. Disable Answer UI in the mounted chat. Both workers must close. The original Markdown must remain intact through late text and a fresh session with execution disabled. Check that the new session requests no worker or Wasm payload.
2. Reopen the saved messages with the incompatible worker. Press **Run**. Expect a local failure, no active controls and intact prose. Restore matching assets in a fresh page. Saved v1 blocks require **Run** and start with authored values. Unknown versions remain code. A new streamed reply runs and asks for **Run** after another reopen.
3. Separately disable control sharing on existing clients and omit `answerUiControls` on new sessions. Keep stripping the envelope at ingress for cached clients. Disable redemption on workers, drain or revoke outstanding tickets and check that native and AG-UI text sends continue. The focused tests use fake HTTP and the local TypeScript receiver.

## Rehearse a deployed rollback

Run this separately from the local test. The [pilot operator](../../libs/answer-ui/ROADMAP.md#m4--decide-on-stable-support) needs the real origin, asset cache, worker policy, server configuration and previous tested deployment. Restrict the exercise to a small opt-in group. Use a synthetic thread and a scripted writer. Leave control sharing off on unverified routes.

1. **Prepare.** Save the previous build, lockfile, server settings, form producer and versioned worker and Wasm assets. Choose a recovery time limit. Disable request-body logging before traffic arrives. Open a preview tab, save a reply, edit a block and start another stream. Keep this tab open and its cache intact.
2. **Stop sharing.** Start the recovery timer at the first disable action. If sharing is enabled, stop ticket issuance and redemption, revoke outstanding tickets and cancel in-flight work. Continue stripping reserved fields at ingress before forwarding, even for cached clients after the rollback. Turn off sharing in existing sessions and omit `answerUiControls` on new ones. Confirm a stale ticket cannot restore a setting.
3. **Stop execution.** Stop issuing Answer UI instructions and cancel remaining runs, tools and timers. [Disable every mounted chat](../../libs/answer-ui/REFERENCE.md#roll-back-an-integration) and dispose headless views. Verify controls disappear, guest workers stop, late chunks stay inert and the saved Markdown is unchanged.
4. **Restore.** Redeploy the previous build, lockfile and matching server and form configuration. Keep old asset URLs available to existing tabs. Check the open tab, a normal reload with its warm cache, and a separate fresh browser session. Verify the expected build in each case. On `0.4.0` the saved calculator should appear as code.
5. **Check the service.** In each session reopen history, send ordinary text and exercise the app's prior A2UI and JSON Render views if present. Expect one reply per send, one submission per form action and no new engine requests in the disabled fresh session. Inspect logs, traces, streams and checkpoints for synthetic settings. Stop the timer when all checks pass.

Record the date, operator, route, old and new versions, elapsed time and results for each session in the release review. Keep credentials, messages and control values out of the record. If a check fails or recovery exceeds the agreed limit, keep the preview disabled, investigate and repeat the rehearsal. For a later rollout, verify matching compiler, worker and Wasm assets with one new streamed answer in a fresh session. Reopen it and check that saved v1 blocks wait for **Run** under the default policy. Treat [receiver verification](../../packages/threadplane-middleware/RECEIVER.md) as a separate decision.

## Replay one conversation

Run from the workspace root. Each browser run uses an isolated context for each conversation.

```sh
npx nx run examples-answer-ui-integration:test --case=cube-window
npx nx run examples-answer-ui-integration:test --case=panel-width
```

The cube example reuses a scripted plan inside the existing writer path. Both languages check the geometry instructions on turns one and three and their absence on turn two. The first reply combines an explanation with a model. The second is exactly `3`. The third contains only the model. The test turns the cube with the keyboard, counts the vertices and moves the plane. These actions stay local.

The panel example has no planner. Each stock Chat component moves a slider to 731 pixels before or after the user types 320 pixels. The middle turn sends no settings. On the last turn the worker inspects the private provider input, then computes three widths. A later typed value gives 960. A later slider change gives 2193. Two more cases verify that an intervening comment about units does not change the value.

The full probe runs both conversations plus the control handoff below. It fails on a missing combination or mismatched request count. Only the eight-digit synthetic marker tests can distinguish accidental storage from unrelated digits in IDs and timestamps.

Set `TP_PROBE_SCREENSHOTS` to a local directory to capture the cube at 390 and 1280 pixels wide in each framework. The probe takes the screenshots after a keyboard rotation and checks for horizontal overflow.

## Check other layers

- The [six-turn starters](../answer-ui-starters/README.md#verify-a-conversation) check native LangGraph and AG-UI. The recorded replay checks three edits in TypeScript and three in Python.
- `npx nx run answer-ui:verify-trajectories` exercises 36 scripted turns in 12 additional open conversations. It checks the prepared prompt, exact text, compiled blocks and 25 edits using the local runtime. Add `--case=crate-orders` to inspect just the two controls in that example.
- `npx nx run examples-chat-python:verify-providers` replays the Python calculator and search turns through the local provider clients.
- `npx nx run examples-answer-ui-integration:verify-providers` replays a valid plan, malformed optional data and a search tool round trip against local aimock. Each language uses six requests per provider.

These tests verify the integration for known inputs. Selection targets in `libs/answer-ui/eval/selection-labels.json` still need human review. Neither the open fixtures nor the held inventory check measure a live model's judgment.

## Follow one turn

1. The public Threadplane session submits “Show slider”. The worker returns [a fixed answer](slider.md). The receiver checks the completed assistant message. On Python it also checks the committed answer and checkpoint before issuing a ticket.
2. Chromium mounts the built Angular and React Chat packages for each worker and transport. Playwright moves the visible slider, verifies the derived metric and compares the real renderer's next request with [the expected control snapshot](slider.ts). SDK-only fault tests use that snapshot directly.
3. [The client](browser-client.ts) uses the registration owned by each Chat renderer. The browser never receives the harness snapshot. The SDK computes the completed message revision and attaches the envelope once on “Use my setting”. Native uses `threadplane_answer_ui` at the top level. AG-UI uses `forwardedProps.threadplane_answer_ui`. The browser fetch wrapper adds the test credential. Playwright independently checks all three requests and the absence of the marker outside the second request's envelope. A server logging the original body would see the value.
4. [The test ingress](receiver.ts) consumes the envelope before forwarding. It accepts only this exact scripted slider. A [broker backed by the middleware SQLite store](broker.ts) in the ingress process issues a random ticket for one synthetic principal, deployment, worker, thread, checkpoint and user turn. The broker derives the worker scope from a private bearer credential. The worker runs in a separate process. Redemption consumes the entry before replying. Expiry uses a 60-second deadline. The receiver revokes the ticket when dispatch ends. Each store transaction sweeps expired rows. This test keeps its database and random keys only for the life of the probe.
5. [Both Python workers](proof_controls.py) use the middleware's `worker_controls` helper to revalidate the redeemed snapshot against the committed parent. The provider adapter copies the last user message and appends untrusted JSON below model callbacks. The test compares a fingerprint of the value parsed from that private copy. The scripted writer replies “Applied.” without quoting the setting. The browser client disables synchronization while the control remains mounted and “Next turn” must return “Plain.” The harness retains synthetic inputs and fingerprints for assertions. Never use this diagnostic technique for real low-entropy values.
6. The probe scans serialized streams, session snapshots, local SDK telemetry, worker logs, checkpoint inputs, pending writes and local traces. Native checks the dequeued payload, run records, saved state and history. Deliberate leaks on separate throwaway graphs must be detected.

## What each result covers

| Route                       | Scope                                                                                                                                                                                                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python native               | Installed LangGraph API with an in-memory queue and saver. Explicit parent checkpoint at dequeue. Tests another fork, writer error and cancellation after redemption. Public stream channels exclude the internal ticket. The proxy preserves run confirmation through `Content-Location`.                      |
| Python AG-UI                | Installed FastAPI bridge and the example’s `EditForkingAgent`. A per-thread lock protects prefix validation through stream closure. Append tickets require the stored message history and checkpoint. The in-process self-test separately exercises `receive_controls`, both mode switches on edits and regenerations, a forged prior reply, writer failure and interleaved cancellation. Sync on forks remains unverified. |
| JavaScript native and AG-UI | Real LangGraph.js streams with test-only HTTP adapters. The fixture redeems a number on root text sends using a synthetic root binding. It does not verify a deployed JavaScript API, AG-UI bridge, production queue, remote stop, tools or forks. Leave sync undeclared on these hosts. |

The tests include direct SDK sends without a receiver, disabling an existing receiver, missing identity, malformed version, stale revision, mismatched scope, simultaneous redemption, expiry using a shifted clock, simulated store failure and pre-dispatch failure. The native worker uses version-specific LangGraph API instrumentation. Its saved input may retain the spent opaque ticket. The value must stay out of storage, and neither value nor ticket may reach the browser in a response.

The separate-process checks use the TypeScript broker and encrypted SQLite files in a private temporary directory. The workers authenticate back to the broker over loopback. The Python package tests cover its own `queue_controls` helper and `MemoryControlStore` implementation. A pass applies to the named local fixtures only, including results marked `transmission: true`. It cannot establish managed worker isolation, deployment authentication, proxy logging, external tracing, real provider retention, or what a model might echo in its reply. Keep synchronization undeclared on unverified hosts.
