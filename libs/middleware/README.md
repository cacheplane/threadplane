# @threadplane/middleware

The backend half of client tools in [Threadplane](https://github.com/cacheplane/threadplane),
the open-source thread-plane for agents. Client tools are declared in the browser: the model
calls them, and the browser executes them.

The `@threadplane/middleware/langgraph` entrypoint is the LangGraph.js twin of the Python
`threadplane-middleware` package: it binds client-declared tool stubs onto your model and
routes client-tool-only turns to `END` so the browser executes them.

## How it works

When a browser client sends a tool catalog (`{ name, description, parameters }` objects)
along with a run request, the graph exposes those tools to the model and routes their calls
back to the browser instead of executing them server-side. The browser executes the call and
re-runs the graph with a `ToolMessage` carrying the result.

The catalog is read from `state.tools`, falling back to `state.client_tools` if `tools` is
absent.

## Installation

```bash
npm install --save-exact @threadplane/middleware@0.2.0-rc.1
# peer deps:
npm install @langchain/core @langchain/langgraph
# for model decisions' questions and policy helpers (@threadplane/core/decisions, 0.5.0 or later):
npm install --save-exact @threadplane/core@0.5.0-rc.10
```

## Usage

```ts
import { Annotation, MessagesAnnotation, StateGraph, END } from '@langchain/langgraph';
import { ChatOpenAI } from '@langchain/openai';
import {
  bindClientTools,
  clientToolsChannel,
  clientToolsRouter,
} from '@threadplane/middleware/langgraph';

// Declare the client-tools state channels (tools + client_tools) in one line.
const State = Annotation.Root({ ...MessagesAnnotation.spec, ...clientToolsChannel() });

const SERVER_TOOLS: unknown[] = []; // your server-owned tools (if any)
const baseLlm = new ChatOpenAI({ model: 'gpt-6.1-terra', modelKwargs: { reasoning_effort: 'none' } });

async function agent(state: typeof State.State) {
  // Call bindClientTools per-run inside the node — the client catalog arrives
  // in state and may differ between runs.
  const llm = bindClientTools(baseLlm, SERVER_TOOLS, state);
  const response = await llm.invoke(state.messages);
  return { messages: [response] };
}

const graph = new StateGraph(State)
  .addNode('agent', agent)
  .addEdge('__start__', 'agent')
  // clientToolsRouter binds the server tool names once; pass [] when there are none.
  // With no server tools there is no tool node, so END is the only destination.
  .addConditionalEdges('agent', clientToolsRouter([]), [END])
  .compile();
```

The router's server destination defaults to `'server_tools'`. It cannot default to
`'tools'`: `clientToolsChannel()` declares a `tools` state channel, and LangGraph.js
shares one namespace between channel names and node names, so `addNode('tools', …)`
throws *"tools is already being used as a state attribute"*. Name the server tool node
`server_tools` (or pass `{ toolsNode }` to use another name).

### What happens with a client tool call

1. The model emits a tool call whose name matches a client-declared tool.
2. `clientToolsRouter` (via `routeAfterAgent`) returns `"__end__"` — the run ends.
3. The browser receives the partial output, executes the tool locally, and re-runs the graph
   with a `ToolMessage` containing the result.
4. The model continues from there as if it had called a server tool.

A turn that mixes a server tool call and a client tool call routes to the **server**
destination first (the server tool runs; the client call surfaces on a later turn).

### Lower-level helpers

```ts
import {
  clientToolSpecs,    // → OpenAI function-tool objects for model.bindTools
  clientToolNames,    // → Set<string> of client tool names
  hasClientToolCall,  // → boolean
  hasServerToolCall,  // → boolean (takes serverToolNames)
  lastMessage,        // → the last message from state.messages
  routeAfterAgent,    // → routing string (takes serverToolNames)
} from '@threadplane/middleware/langgraph';
```

## Model decisions

A model decision asks a small classifier model closed questions inside a run, applies your
policy to the answers, and stores a plain record in graph state under `decisions`. Clients
read the records as `agent.decisions()` (Angular) or `useAgent().decisions` (React).

- **`decisionsChannel()`** declares the `decisions` state channel. Records append, a record
  with an existing id replaces it, and only the newest 50 are kept (`{ keep }` changes that).
- **`conversationState(messages, { last = 8, maxChars = 16000 })`** turns LangChain messages
  into plain `{ role, content, toolCalls? }` objects. System messages are dropped, and the
  compact JSON never exceeds `maxChars`.
- **`decide(definition, options)`** asks the questions, runs the definition's `resolve`, and
  returns `{ record, answers, outcome }`. It writes nothing itself.

Ask in a node of its own, so the record reaches the client in that step's state update
before any generation starts:

```ts
import {
  Annotation,
  MessagesAnnotation,
  StateGraph,
  type LangGraphRunnableConfig,
} from '@langchain/langgraph';
import { TypeSafeClassifier } from '@langchain/typesafe';
import { choice, defineDecision, pickOne } from '@threadplane/core/decisions';
import { conversationState, decide, decisionsChannel } from '@threadplane/middleware/langgraph';

const State = Annotation.Root({ ...MessagesAnnotation.spec, ...decisionsChannel() });

// Built on first use and then reused, so its HTTP clients are shared across
// decisions. Built inside a function, so a constructor that throws (no API key)
// fails open in `decide` rather than at import.
let classifier: TypeSafeClassifier | undefined;
function decisionModel(): TypeSafeClassifier {
  classifier ??= new TypeSafeClassifier({ model: 'jev-1.16.0' });
  return classifier;
}

const route = defineDecision({
  name: 'route',
  version: '1',
  questions: {
    topic: choice('What is the user asking about?', {
      billing: 'Charges, invoices or refunds',
      bug: 'Something in the product is not working',
    }),
  },
  resolve: ({ topic }) => {
    const picked = pickOne(topic);
    return picked ? { status: 'acted', selected: [picked] } : { status: 'abstained' };
  },
});

async function classify(state: typeof State.State, config: LangGraphRunnableConfig) {
  const { record } = await decide(route, {
    input: conversationState(state.messages),
    model: decisionModel,
    config,
  });
  return { decisions: [record] };
}

const graph = new StateGraph(State).addNode('classify', classify); // then your agent node
```

Pass the node's `config` whole: it keeps the decision model's run nested under the node in
traces, and its `signal` cancels the decision with the run.

`definition` can be a plain object of the same shape if you do not use
`@threadplane/core/decisions`; `decide` only needs `name`, `version?`, `questions` and
`resolve?`. Without `resolve`, the outcome is `{ status: 'acted' }`.

**Failures are open by default.** A model error, a timeout (`timeoutMs`, default 2000), a
missing answer, an option the definition does not declare, or a `resolve` that throws or
returns something that is not an outcome does not throw. `decide` resolves with
`outcome: { status: 'failed', reason: 'error' | 'timeout' }`, `answers: undefined`, and a
record whose `answers` is `{}`, so the run carries on and the client still sees what
happened. The result's `error` holds what went wrong and is the place to log from; it is
never written to the record. While developing, `onError: 'throw'` is the alternative.
On a failed record, `model` and `requestId` are best-effort: they can be absent
when the model library rejects the answer before returning it. Pass `onError: 'throw'` for
a decision that must fail closed; a timeout then throws an `Error` named `TimeoutError`.
Aborting `config.signal` always rejects with the signal's reason and produces no record. A `timeoutMs` that is not finite, or above
2^31-1, sets no timer; zero or a negative value rejects with a `RangeError` before the model
is called.

**Pin the model version.** `jev-1.16.0` has a 24-month support guarantee. `jev-latest` (the
classifier's default) moves, and the same conversation can be answered differently after
it does. The record's `model` is the version that actually answered.

**Records are plain data.** A record holds the answers, the outcome, the model, the request
id, the latency, the input tokens when reported, and the correlation ids you pass as
`correlate: { messageId, toolCallId }`. It never holds the input. The questions are added
only with `includeQuestions: true`. Do not store LangChain answer objects in state. Note
that LangChain traces a decision model's full input on its own run in LangSmith.

**Policy defaults are starting points.** The thresholds in `pickOne`, `pickMany` and `band`
are uncalibrated. Check them against labelled examples from your own traffic before you rely
on them.

## Execution stores and receipt helper removal

The receipt helpers `extractClientToolResultMessages`,
`filterDuplicateClientToolResultMessages`, `lookupClientToolExecutions`, and
`recordClientToolResults` have been deliberately removed. Their helper-only types
`ClientToolResultMessage`, `RecordClientToolResultsInput`, and
`RecordClientToolResultsResult` are also removed. This is a breaking API change:
remove those imports and any receipt-ingestion or message-filtering integration.
There is no replacement receipt helper or compatibility alias.

### Invocation ownership protocol

Version 0.1.0 is the first npm release with the execution stores. Upgrade the runtime,
provider integration, and database together when adopting them; no compatibility adapter
is provided.

The existing factory names now implement `acquire(key, invocation)` and
`settle(key, { invocation, token, result })`. `claim`, `record`, `lookup`,
`ClientToolResult`, `ClientToolExecutionRecord`, and `ClientToolExecutionStatus` are
removed. The key remains a thread ID and tool-call ID, plus the configured PostgreSQL
tenant. The invocation is opaque metadata bound to that stable key, never another key.

Acquisition returns one of:

- `{ status: 'acquired', token }`: the only owner allowed to execute and settle.
- `{ status: 'complete', result }`: an exact encoded completion for reuse, with no owner token.
- `{ status: 'conflict' }`: the stable identity is already bound to a different invocation.
- `{ status: 'unavailable' }`: executing, unknown, legacy, or completed without a reusable result.

Settlement returns `accepted` or `rejected`. It never inserts an unknown execution.
Only the original token and invocation can complete it. An identical reusable string
retry is acknowledged without changing the logical result; a different result is
rejected. After a `null` non-reusable completion, every retry is rejected. SQL UPDATE
triggers may still run for an identical acknowledgment retry. There is no lease,
expiration, ownership takeover, or automatic runtime retry after an uncertain response.
Memory records last only as long as their store instance.

The private LangGraph session owns the representation: it compares tool name and exact
plain arguments (including missing values, array holes, and special numbers), and
reuses a result only if its entire success/error envelope survives JSON serialization
without changing that value. Literal JSON-looking and `Error:` strings stay strings.
Undefined values/properties, sparse arrays, NaN, infinities, and negative zero complete
exactly for the original owner but store `null`; later sessions cannot reuse or rerun
them. A mismatch blocks further execution and graph writes in that session, including
after a history load. Tools marked `idempotent: true` bypass durable storage while
retaining same-session invocation identity checks.

These guarantees apply to the private shared runtime and this new provider protocol.
The legacy `@threadplane/angular/chat` execution guard still uses its separate old contract and
is outside this guarantee. Do not adapt it by merely renaming its methods.

### PostgreSQL setup and cutover

For a **fresh** installation, explicitly apply
`THREADPLANE_CLIENT_TOOL_EXECUTIONS_SCHEMA`. For an **existing** table, explicitly apply
`THREADPLANE_CLIENT_TOOL_EXECUTIONS_MIGRATION`. Factory construction never runs DDL.

```ts
import postgres from 'postgres';
import {
  THREADPLANE_CLIENT_TOOL_EXECUTIONS_MIGRATION,
  createPostgresClientToolExecutionStore,
} from '@threadplane/middleware/langgraph';

const sql = postgres(process.env.DATABASE_URL!);
// Run once as an operational cutover step after draining and auditing writers.
await sql.unsafe(THREADPLANE_CLIENT_TOOL_EXECUTIONS_MIGRATION);
const clientToolExecutions = createPostgresClientToolExecutionStore(sql, {
  tenantId: 'tenant-a',
});
```

Cut over by draining tool executions and all writers, auditing custom SQL writers,
applying the migration, deploying the new runtime/provider integration, then resuming
traffic. The repeat-safe migration locks the existing table in a transaction. It keeps
the table and its primary key, historical status/result JSON, timestamps, and existing
new-protocol data. Only missing ownership tokens receive a legacy-unknown marker.
Historical rows remain unavailable; historical JSON results are never promoted into
certified completions, including partially upgraded rows with invocation metadata.

The required owner-token column has no default. This rejects the old factory's
INSERT/UPSERT statements for both existing and new identities, but **does not fence
custom direct UPDATE writers**. The drain and audit are therefore required. Resolve
unknown executions externally; the migration neither guesses their outcomes nor
reopens their identities.

A saved execution result is not a graph-delivery receipt or an exactly-once guarantee
for external effects. Do not filter graph history from these records. Two PostgreSQL
stores using the same database, table, and tenant share ownership. The removed receipt
helpers have no replacement and no new receipt table is introduced.

## Replay recorded answers locally

Install the matching command in your test project with `npm install --save-dev --save-exact @threadplane/answer-ui@0.5.0-rc.10`. An npm script adds `node_modules/.bin` to PATH. Outside npm, pass the path to `node_modules/.bin/answer-ui` as `cli`.

Choose a control by its unique label. Use the visible option text for a menu or choice, a Boolean for a checkbox, a string for a text field and a number for a slider. The checks compare final displayed values, so reordering options preserves the selection when its text stays the same.

The runner sends only the answer and checks to the local compiler and QuickJS sandbox. It never asks a provider to generate a reply.

```ts
import { expectAnswerUi } from '@threadplane/middleware/answer-ui/testing';

// Each turn is a plain { question, answer } object from a reviewed fixture.
expectAnswerUi(turns)
  .ask('Each box holds 6 mugs. Give me a calculator starting at 4 boxes.')
  .toRender('input').expectMetric('Mugs', 24)
  .withControl('Boxes').changeTo(7)
  .expectOutputToChange().expectMetric('Mugs', 42)
  .followUp('Keep the calculator and add two spares per order.')
  .expectMetric('Mugs', 26)
  .run();
```

The second reply starts at four again because this connection keeps edits local. Use `expectControlStatePreserved()` before editing a subsequent block to check that all edited controls from the preceding reply open with their last values. This compares rendered values. It cannot prove a transport kept data private.

For a follow-up that keeps some controls and adds others, make these checks before the first edit on that turn.

- `expectControlStatePreserved(['Laps', 'Pace'])` checks those labels, including untouched controls. If the request specifies a new setting, omit that label and check it with `expectControlValue('Laps', 4)`. A value check also works after an edit.
- `expectControlRangePreserved('Laps')` checks the previous numeric range and step positions. For choices it checks that every previous option remains available. Both turns need directly bound controls with fixed bounds or literal options. A range widened by the renderer to fit an out-of-bounds seed fails this check.
- `expectNewControlDefault('Warmup', false)` requires a new, unchecked control. Pass `[false, true]` to allow either initial state while checking previous settings independently.

Use `expectDuration('Time', 255)` for elapsed seconds. It accepts `255 sec`, `4 min 15 sec`, or `4:15` when a visible metric detail identifies minutes and seconds. `expectMetric('Time', '4 min 15 sec')` checks the exact display.

`recordAnswerUi(questions, ask)` calls your supplied test adapter once per question in sequence. Use a fixture adapter for offline recording. Review both strings for sensitive data before saving the returned array. [Run the starter checks](https://github.com/cacheplane/threadplane/tree/main/examples/answer-ui-starters) to see the same cases in Python.

## Experimental generative UI format selection

This helper is experimental. Its signature may change in a later release.

`selectGenerativeUiFormat` picks the format of the next answer from three separate
inputs: what the user or app asked for, what the client says it can render, and what this
deployment may produce.

```ts
import { selectGenerativeUiFormat } from '@threadplane/middleware/langgraph';

const format = selectGenerativeUiFormat({
  preference: state.gen_ui_mode,       // untrusted, from submit state
  supported: state.gen_ui_formats,     // app-owned list from the client, or undefined
  allowed: ['a2ui', 'json-render'],    // server configuration
  fallback: 'a2ui',                    // default 'markdown'
});
```

The formats are `'a2ui'`, `'json-render'`, `'answer-ui'` and `'markdown'`
(`GenerativeUiFormat`).

- The result is `preference` when it is one of those names, is in `allowed`, and
  `supported` is undefined or contains it.
- A `'markdown'` preference is always honored, whatever `allowed` and `supported` say,
  because every client reads Markdown.
- Otherwise the result is `fallback`. A missing or unknown preference is the fallback. It
  is never silently another format.
- An undefined (or `null`) `supported` means the client did not advertise, and the
  preference and the fallback are trusted. A value that is not an array rules out every
  format but `'markdown'`.
- `fallback` must be `'markdown'` or in `allowed`. If it is neither, the result is
  `'markdown'`. When `supported` is given and leaves the fallback out, the result is
  `'markdown'` too. In the example above, a client that sends `['json-render']` and asks
  for nothing gets `'markdown'`, not `'a2ui'`.
- The result is never a format outside `allowed`, or one the client ruled out through
  `supported`, except `'markdown'`.

`'intelligent-ui'` is the former name of `'answer-ui'` and still works: either matches
the other, and the result is spelled as `allowed` spells it.

Apart from that former name, names are matched exactly. `state.gen_ui_mode` and `state.gen_ui_formats` are your own
state keys; the helper reads no state itself. Advertised support only stops the server
producing something the client cannot read. It has no say in which blocks run on the client.
The A2UI capability shape `{ '1.0': { supportedCatalogIds } }` is separate and unchanged.

`select_generative_ui_format` in the Python package behaves the same. Both are tested
against one shared case table.

## Experimental interactive answers

Use an unbound model in a dedicated terminal node. The bundled catalog v1
requires a compatible `answer-ui-v1` renderer. No extra model call is made.
An existing chat loop can keep its tool-bound model and call the message
helper for each ordinary model invocation.

```ts
import { answerUiMessages, answerUiNode, createAnswerUi } from '@threadplane/middleware/langgraph';

const answer = answerUiNode(model); // Core only
const ui = createAnswerUi({ allowedCapabilities: ['geometry', 'records'], defaultCapabilities: ['geometry'] });
const prepared = ui.prepare();
const input = answerUiMessages({ messages: state.messages, system, prepared });
const reply = await boundModel.invoke(input, config);
```

For an existing Zod 4 planner, extend its provider JSON Schema and parse its raw
result once. Preserve the provider configuration. Disable planner streaming
where private deltas would be visible. Only the business result belongs in graph state.

```ts
const extension = ui.extendPlan(Plan, z);
const raw = await existingPlanner(state.messages, extension.providerSchema, config);
const { plan, selection } = extension.parse(raw);
const prepared = ui.prepare({ selection });
```

The same factory is available at `@threadplane/middleware/answer-ui` without
LangGraph imports. `strict: true` requires nullable extension fields.
`intent: true` enables independent enum observations. `ui.selectionSchema`
exposes the extension alone. The planner sees the allowed registry and the
writer receives only selected guidance. Use `answerUiNode(model, { ui,
selection: (_state, config) => privateTurn(config).selection })` for a
terminal writer. The application owns this private execution scope.

The optional `answerUi` object may contain `capabilities` and, when enabled,
`intent`. Missing or null capabilities use configured defaults. An explicit
empty list selects core only. Unknown and denied groups are filtered.
Observations never choose components. The answer model chooses the format.
Check the value-free diagnostics for source, rejections, catalog digest and
UTF-8 instruction bytes. Specialist guidance adds input tokens.

Keep decisions in the current server execution. Never read them from
browser state, user content, tool arguments or history. A host may bind
a selection to a current `context` by adding a matching `binding` with
`threadId`, `branchId`, `turnId` and a fresh `invocationId`. Discard the
scope on cancellation, completion, branch change or expiry. Keep raw
control values out of graph inputs, prompts, callbacks and traces. The
message helper does not send controls. Keep only the model reply in state.

From the repository root, run `node scripts/react-parity/verify-answer-ui-preparation.mjs`
to compare both implementations against the same offline fixtures.

Static instructions and custom synchronous resolvers remain supported with
an optional `compile` callback. A resolver receives the last three user turns,
oldest first, limited to 8,192 Unicode code points each, and an optional
`{ previousBlock: true }` hint. The hint scans lines without parsing Markdown.
Fence marks inside HTML or display math can make it disagree with chat.
Use it only to suggest a format. It cannot establish whether a block ran.
Migrate per-question `messageInstructions`
usage to `createAnswerUi` or pass `messageInstructions()` for a static prompt.

The node returns the original assistant message, so the message keeps the ID
its tokens streamed under. The instructions are never checkpointed.
The node adds one callback handler to the config it
passes to the model, to learn the model's run ID. When the provider sent no message ID and
the run is not streaming messages (`graph.invoke()`, or `values` or `updates` streaming
only), `@langchain/core` returns the message with no ID, so the node sets it to
`run-<run id>`, the ID LangGraph streams such a message under. The node binds no client tools. Route that node to
END. Stock chat in `@threadplane/react` and `@threadplane/angular` runs its blocks with
no setup. The same graph can be served through
a bridge that streams AG-UI text messages.

The node rejects, and adds nothing to graph state, when the model result:

- has tool calls or invalid tool calls,
- has no text,
- was truncated or withheld, as far as its `response_metadata` says so. The node reads
  `finish_reason`, `stop_reason`, `done_reason`, `finishReason` and `stopReason`, and
  rejects the values `length`, `max_tokens`, `max_output_tokens`,
  `model_context_window_exceeded`, `content_filter`, `content_filtered`,
  `guardrail_intervened`, `safety`, `recitation` and `refusal` in any letter case. It also
  rejects `status: 'incomplete'` and a non-null `incomplete_details`. Every key is read, so
  a normal or empty value under one does not hide a truncating value under another. A
  provider that reports truncation under another key or value is not detected,
- has no message ID. An empty or blank ID counts as none, and so does an `lc_` ID that is
  not an `lc_run-` ID, which is one LangChain generated for a message built without an ID.
  This still rejects a model wrapper that returns a message without an ID and runs no
  chat model.

The optional `compile` callback is validation only and may be sync or async. It runs after those checks and before
the node returns, and a compilation failure rejects the node. The original Markdown
carries each UI block in a versioned fence. Without `compile`, a broken block is contained
on the client. With it, a rejected node ends the run with an error after its tokens
streamed.

### Use the existing planner for control follow-ups

When your agent already plans and writes, `createControlAgent` adapts those
two private provider requests. Keep `benefit` and `answerUi` free in your Zod
plan. The planner can identify a useful interaction independently of the
capability groups. With verified readings it can also choose a direct answer,
explain how to use the current controls, extend their range or options, or
replace inputs or results. Only fixed guidance for the selected action goes
to the writer. No separate model call is made.

```ts
import { createAnswerUi, createControlAgent } from '@threadplane/middleware/langgraph';
import { createControlReplay } from '@threadplane/answer-ui/control-replay';
import { z } from 'zod';

const ui = createAnswerUi({ strict: true, allowedCapabilities: ['quantities'] });
const Plan = z.strictObject({ task: z.string() });
const respond = createControlAgent({
  ui,
  planner: ui.extendPlan(Plan, z),
  replay: await createControlReplay(),
});

// Run inside the verified receiver callback, below model tracing.
const reply = await respond({
  messages,
  controls,
  plan: (input, schema) => provider.plan(input, schema),
  write: (input, business, diagnostics) => {
    onPrepare(diagnostics);
    return provider.write(input, business?.task);
  },
});
```

Use your own provider callbacks. The planner returns the raw structured
object. The writer receives a private message copy, the validated business
plan and value-free diagnostics. You can also pass the same `context` and
`toolSelections` used by `ui.prepare`. Keep requests, raw plans and readings
out of graph state, tracing, logs and model callbacks. Return only the reply.

Only the private writer callback receives `diagnostics.presentation`.
`suggestedAction` is an `AnswerUiPresentation` (`example`, `direct`, `reuse`,
`extend` or `replace`) or `null` when no suggestion applies. It describes
the guidance offered to the writer. The writer still decides what to render.
`controlContext` is `verified` when the writer received replayed readings,
`absent` when no handle was supplied, or `fallback` when a supplied handle
could not be used. An ordinary `example` suggestion can still apply if
replay was unavailable before planning.

The optional Node replay adapter uses a fresh isolated guest per turn.
Supply the live handle from the receiver below. Unsupported or incomplete
controls, a missing renderer or an expired handle leave ordinary interaction
planning available. If the live scope ends while the planner runs, the writer
gets the original history with default guidance and `business` is undefined.
An expired plan could itself contain a private reading.

### Optional control handoff

Leave `answerUiControls` unset for ordinary endpoints. Only declare a verified
client receiver after checking the actual ingress, worker, logging, traces,
callbacks, queue, graph storage, errors and public responses with synthetic
values. Disable request-body logging before parsing. Installing this package
leaves synchronization off.

The Node-only `@threadplane/middleware/answer-ui/receiver` entry point requires
`node:sqlite` (Node 22.13+). An authenticated host owns the thread, deployment,
worker, mode, exact parent checkpoint and admitted human message ID. Construct
a `VerifiedPrefix` from authorized history at that parent under a lock, before
merging input. Include only completed public root writer results and their
eligible controls. Never derive evidence from client history. The worker
must establish its own prefix and policy at dequeue.

```ts
import {
  SqliteControlStore, queueControls, dequeueControls,
} from '@threadplane/middleware/answer-ui/receiver';

// Construct separately in each process with the same private host configuration.
const store = new SqliteControlStore({
  path: privateDatabasePath, key: workerKey, worker: workerId, deployment: deploymentId,
});

// Ingress. Serialize inside the callback and reject failed submissions.
await queueControls(packet, {
  store, transport, prefix, mode, enabled: syncEnabled, deferred: true,
}, async () => enqueueAndWaitForAck(packet));

// Worker. Await the entire stream and keep the controls private to this execution.
await dequeueControls(queuedPacket, {
  store, transport, prefix: workerPrefix, mode: workerMode, enabled: workerSyncEnabled,
}, async controls => runBridge(queuedPacket, controls));
```

Choose `transport` on the server. Native LangGraph uses `'native'` with
`input.tp_ref` and a pinned checkpoint. AG-UI uses `'agui'` with
`forwardedProps.tp_ref`. Both helpers strip reserved fields in place, including
on disabled routes. Keep the reference out of public streams and responses.
For streaming dispatch omit `deferred` and keep the callback open until
redemption. Failed dispatches revoke unspent tickets. For a cancelled job
after successful enqueue use `await store.revoke(binding, reference)`.

For an in-process graph use `receiveControls(packet, options, run)`.
Use `workerControls(reference, options, run)` when only a private reference
reaches the writer. Inside the provider adapter, after callbacks and tracing,
send `controls?.providerMessages(messages) ?? messages` to the provider.
It copies only the latest matching human message and appends untrusted JSON.
Keep that copy out of LangChain, telemetry, config and graph state. Models can
repeat the value. Missing, expired, replayed or invalid controls leave the
ordinary answer path available.

Use a private local directory on **one host** with a dedicated 32-byte random
key per worker and deployment, kept outside SQLite. The database holds
authenticated encrypted snapshots of up to 8,192 bytes, expiring after 60
seconds. Default capacity is 128 entries per file. Schedule `await store.sweep()`
to remove expired rows when idle. The [receiver guide](https://github.com/cacheplane/threadplane/blob/main/packages/threadplane-middleware/RECEIVER.md)
covers trusted history, Python interoperability, storage and deployment limits.

## Peer dependencies

`@langchain/core` and `@langchain/langgraph`. The package has no runtime dependencies of its
own.

The `@langchain/core` peer range stays `^1.0.0`: `decide` types its model structurally and
imports nothing from `@langchain/core/decisions`. An app that uses a LangChain decision
model, such as `TypeSafeClassifier` from `@langchain/typesafe`, brings `@langchain/core`
1.4.0 or later itself.
