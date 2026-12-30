# Interactive answers in Threadplane chat

**Experimental.** The API below can change in any release. The agent sends a normal Markdown assistant message. The same message can hold prose, code samples and up to four independent interactive blocks. Stock chat in React and Angular runs the blocks of new replies with no setup. Both share the same compiler, block identity and guest runtime. The names here are the ones in the source today. [Migrating from the prototype](#migrating-from-the-prototype) lists what replaced the earlier ones.

## The contract

A top-level fenced code block with the exact language `answer-ui-v1` and no additional metadata carries one restricted JSX file. Here is a complete message.

````md
You have **$650** saved. Change the monthly deposit to see how long the rest will take.

```answer-ui-v1
function Answer() {
  const [monthly, setMonthly] = useState(90)
  const months = Math.ceil((2500 - 650) / monthly)
  return (
    <stack>
      <input label="Monthly deposit" type="range" min={10} max={300} step={10} value={monthly} onChange={setMonthly} />
      <text>{months + " months"}</text>
    </stack>
  )
}
```

This assumes no interest or withdrawals.
````

Chat decides which blocks run by whether the page saw the message arrive, and asks the reader for any other. An application that passes `accepts` decides from trusted session or server history instead. Never grant permission based on the fence, a client-provided ID or model text alone. The original Markdown remains the durable content. Keep user messages, tool results, reasoning, quoted examples, nested fences and ordinary JSX code samples inert. Clients without the integration see Markdown including a code block.

The [message projector](../../content/src/messages/create-message-content.ts) uses the existing partial Markdown parser. For a message that may have blocks, `row.presentation.parts` holds the Markdown slices and the interactive parts in order, and `row.markdown` stays the whole document. A block is identified by session, message ID, zero-based block index and epoch; `part.key` is `` `${index}:${epoch}` ``. `delivery.generation` is not part of the identity: it changes when history reloads and the answer did not. A closing fence during streaming is provisional (`closed`). A complete delivery with an explicit closing fence completes a block, whatever its outcome: a run that is stopped, fails or loses its connection leaves its finished blocks usable. Only a block without its closing fence, or over a limit, is `incomplete`, and chat removes its controls and shows a fallback. Reopening a saved message reconstructs its authored defaults. Local edits across reloads would need a separate snapshot.

The limits come from `answerUiLimits()` in `@threadplane/content/messages`: the tag `answer-ui-v1`, 4 blocks and 65,536 UTF-16 code units per message. In the browser a fifth block, or any block of an over-long message, is `incomplete` with reason `limit` and its neighbors stay usable. `compileMessage` on a server rejects such a message whole.

## Where the compiler runs

1. **Instructions.** Use the middleware below for per-call preparation. For a fixed prompt, run `answer-ui instructions --message > instructions.txt` at build time. Deploy that file with its matching compiler version. Omitting `--message` selects the playground's original plain JSX format.
2. **Server validation.** `compileMessage(text)` from `@threadplane/answer-ui/compiler` returns one ordered program array per block. Plain Markdown returns an empty array. Invalid JSX, unclosed regions or a message over 65,536 UTF-16 code units fail compilation. The examples validate the complete response and keep the Markdown for replay. Compilation does not run the block or check facts. `answer-ui check-message` also runs each block up to its first frame, so it finds a block that compiles and fails at once.
3. **Streaming.** A server that sees raw deltas can instead use `createMessageCompiler((index, program) => ...)`, call `push(delta)` per text delta and `finish()` only on successful completion. Call `dispose()` on failure or cancellation. The [playground endpoint](../server/stream.ts) already compiles single-region answers on the server. Its NDJSON response is optional for chat.
4. **Presentation.** The chat renderer holds each block's growing source in `part.source`. `createPartFeed()` from the [messages entry](../src/part-feed.ts) compiles it in the browser, whole lines only, and the guest executes inside QuickJS in a worker. `useAnswerUiPart(part)` and `injectAnswerUiPart(part)` own one feed and one guest per block. This duplicates compilation if the server also validates. To skip local compilation, store the trusted server results with the authorized message and compiler version and pass `programs[part.index]` directly to `useAnswerUi` or `injectAnswerUi`. Never accept serialized model text as a trusted program. The compiler loads when the first block that runs opens, so a Markdown-only transcript never downloads it. `fromAgentMessage(session, { id, index })` stays for a host that has a session and no message rows.

## Keep the existing tool loop

These examples require the preview [TypeScript](../../middleware/README.md#experimental-interactive-answers) or [Python](../../../packages/threadplane-middleware/README.md#experimental-interactive-answers) middleware. Check the exports of your installed package. Use the same writer for native LangGraph and AG-UI. When the server allows Answer UI, prepare instructions just before each ordinary model call, including after a tool result. Keep the existing tool bindings, router and invocation configuration.

```ts
import { answerUiMessages, createAnswerUi } from '@threadplane/middleware/langgraph';

const ui = createAnswerUi({ defaultCapabilities: ['records'] });

// Inside the graph's writer
const prepared = ui.prepare();
const input = answerUiMessages({ messages: state.messages, system, prepared });
const reply = await boundModel.invoke(input, config);
```

```python
from threadplane.middleware.langgraph import answer_ui_messages, create_answer_ui

ui = create_answer_ui(default_capabilities=["records"])

# Inside the graph's writer
prepared = ui.prepare()
inputs = answer_ui_messages(messages=state["messages"], system=system, prepared=prepared)
reply = await bound_model.ainvoke(inputs, config=config)
```

Return the original reply to the graph. The temporary input adds core instructions and, here, help with records. Omit the defaults for core alone. The writer still chooses prose, a block, or both. Preparation runs locally, adds input tokens and makes no model call. Python preparation needs no Node process.

If a planner already runs, extend its existing Zod 4 schema with `ui.extendPlan(Plan, z)` or Pydantic model with `ui.extend_plan(Plan)`. Give its provider schema to that planner. Parse the raw result with the extension's `parse` method. Pass the resulting selection to `ui.prepare({ selection })` or `ui.prepare(selection=parsed.selection)`. A missing or null capability list uses the defaults. An explicit empty list selects core alone. An allowlist limits the available groups.

Keep the plan extension private. Only validated business data belongs in state. A server tool can supply decisions for the next model call through `toolSelections` or `tool_selections`. Use only decisions from the current execution. Never reconstruct them from tool text, browser input or history. Inspect the preparation diagnostics for selection source, rejected choices, catalog digest and instruction bytes.

## LangGraph.js

For a dedicated final writer, use `answerUiNode(model)` with an unbound model. Keep the app's checkpointer, authentication and cancellation policy. The [node](../../middleware/src/langgraph/answer-ui.ts) forwards invocation configuration, rejects tool calls and incomplete responses, and preserves the streamed message ID. This example supplies fixed instructions and an optional server compiler.

```ts
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { answerUiNode } from '@threadplane/middleware/langgraph';
import {
  compileMessage,
  messageInstructions,
} from '@threadplane/answer-ui/compiler';

const answer = answerUiNode(model, messageInstructions(), {
  compile: compileMessage,
});
const graph = new StateGraph(MessagesAnnotation)
  .addNode('answer', answer)
  .addEdge(START, 'answer')
  .addEdge('answer', END)
  .compile({ checkpointer });
```

A graph that can answer in more than one format chooses with `selectGenerativeUiFormat` from the same entry. The result is the preference when the deployment allows it and the client did not rule it out, and the fallback (default `'markdown'`) otherwise. Advertised support never authorizes execution on the client.

```ts
import { selectGenerativeUiFormat } from '@threadplane/middleware/langgraph';

const format = selectGenerativeUiFormat({
  preference: state.gen_ui_mode, // what the next answer should use
  supported: state.gen_ui_formats, // what this client said it renders, if it said
  allowed: ['a2ui', 'json-render', 'answer-ui'], // what this deployment produces
});
```

## Python and AG-UI

The [Python node](../../../packages/threadplane-middleware/src/threadplane/middleware/langgraph/answer_ui.py) accepts an async `compile_message` callback that raises when it refuses an answer. The [FastAPI example](../demo/agent_server.py) runs `answer-ui check-message -` there, with a timeout. To use the example, copy `agent_server.py` and `edit_forking_agent.py` from [`demo`](../demo) into your server.

Use `answer_ui_node(model)` for a dedicated final writer with an unbound model. The example below also uses Node to run the optional compiler. Pin it to the same version as your Angular or React chat. The original example used `0.5.0-rc.6`. Use the local middleware checkout for the preview APIs.

```sh
# In your server's directory, with Python 3.11 or later
npm install --save-exact @threadplane/answer-ui@0.5.0-rc.6
npx @threadplane/answer-ui instructions --message > instructions.txt
pip install ag-ui-langgraph==0.1.0 langchain-openai fastapi uvicorn /path/to/threadplane/packages/threadplane-middleware
```

```python
# server.py. Run it with: uvicorn server:app --port 8000
from pathlib import Path

from agent_server import mount_answers
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import MemorySaver

app = FastAPI()
# The pages that may call this server. localhost and 127.0.0.1 are different origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4200"],
    allow_methods=["POST"],
    allow_headers=["*"],
)
mount_answers(
    app,
    model=ChatOpenAI(
        model="gpt-6.1-terra", reasoning={"effort": "medium", "summary": "auto"}
    ),
    checkpointer=MemorySaver(),
    instructions=Path("instructions.txt").read_text(encoding="utf-8"),
    compiler="node_modules/.bin/answer-ui",
)
```

Live tests used this model and effort. Connect the page with `createSession({ url: 'http://localhost:8000/answers', threadId })`. Without CORS headers the browser blocks the first message, and chat can only say that it cannot reach the server. A proxy of your dev server for a path of the page's own origin works too. The example has no authentication: add yours, and check who owns a thread, before you expose the route.

What to know about the bridge, `ag-ui-langgraph` 0.1.0:

- **Edit, Regenerate and Stop.** The stock `LangGraphAgent` adds a turn where the reader replaced one, and both come back on the page. The example mounts [`EditForkingAgent`](../demo/edit_forking_agent.py), which replaces the turn. It also keeps the part of a stopped answer that the reader saw, and it leaves out reasoning under an id that the bridge made up, because OpenAI refuses every later message of a thread that holds one. Stop does not cancel the model call on this bridge. The call runs to its end and is paid for.
- **Validation marks a run as failed. It does not hold text back.** The answer has streamed by then, so the reader keeps the prose and every finished block that runs, even if the check refused it. A check that must stop a block has to run before the text is sent. The node adds nothing to the thread, but the client sends the refused text back with the next message, and the bridge stores it unchecked. The model then reads it as its own earlier answer. A client can add assistant text of its own in the same way, so validation is no filter for what a thread holds.
- **Errors.** The bridge sends the text of any exception to the reader as `RUN_ERROR`, also with raw events off. The example sends one fixed sentence instead, logs the compiler's reason on one line without the answer, and does not start when the compiler command is missing.
- **Raw events.** `LangGraphAgent` defaults to `emit_raw_events=True`, which copies the model input to the browser. Always pass `emit_raw_events=False`. In a local replay the default sent the format prompt and 2,537,940 bytes, against 138,573 without it. Filtering in the Threadplane client is too late to prevent transmission. State snapshots, message snapshots and the reasoning summaries you turn on in the model are still sent.

For native Python LangGraph, register `answer_ui_node(model, instructions, compile_message=validate)` from `threadplane.middleware.langgraph` in a `StateGraph(MessagesState)`. `select_generative_ui_format(preference, supported, allowed=[...], fallback="markdown")` from the same module makes the same choice as the TypeScript helper; both are tested against one case table. For a native AG-UI implementation, use the same instructions in the model call and standard [text and run events](https://docs.ag-ui.com/concepts/events). Keep one message ID in the text stream, the saved message and `MESSAGES_SNAPSHOT`. Under another ID the block starts again from its defaults and loses focus.

If your `accepts` trusts answers that the graph marks in message metadata, so that their blocks run after a reload with no click, mark the question as well, in a node that ends before the model starts. A run stopped while the model writes saves nothing of that step, and the client saves the text it showed without the mark. The [chat example](../../../examples/chat/python/src/graph.py) does this in `mark_question`.

Client tools remain independent. The [existing AG-UI cockpit](../../../cockpit/ag-ui/client-tools/python/src/graph.py) binds client tools in the graph behind the bridge. A local slider needs no tool registration or follow-up model call. Do not use transient custom events as the only copy of an answer.

## B4.run

The [example app](../examples/b4) includes the [agent](../examples/b4/src/app/answers/index.ts) and an optional [compiler hook](../examples/b4/src/middleware.ts), tested with B4.run 0.15.5. From the workspace root build `npx nx run answer-ui:build`. In `libs/answer-ui/examples/b4`, run `npm install` and `npm run dev` with `OPENAI_API_KEY` available to the local server. Every message sent to it is a paid model request.

**The example is anonymous and local.** It has no authentication, no ownership check and no quota. It is unsuitable for public deployment as it stands. Keep it on loopback, as `b4 dev` does. `b4 start` listens on every interface unless you pass `--host 127.0.0.1`. Add authentication, per-user authorization and rate limits before exposing any route built from it.

```ts
import { createSession, httpReplay } from '@threadplane/ag-ui';

const server = 'http://127.0.0.1:49278';
const session = createSession({
  url: server + '/agui/%2Fanswers%23agent',
  threadId, // Keep it in your app, so that a reload opens the same thread.
  replay: httpReplay({ url: (id) => `${server}/threads/${id}/events` }),
});
```

`httpReplay` brings the conversation back after a reload. Its endpoint needs the same access control as the run route. [`b4.config.ts`](../examples/b4/b4.config.ts) lists the origins that may call the server, the dev ports of Vite and the Angular CLI. Change `server.cors` for another port, or use a proxy of your dev server.

- **Answers stream by default.** Text and controls arrive as the model writes them. The browser refuses only the block that does not work and keeps the prose.
- **The check is optional.** `CHECK_ANSWERS=1 npm run dev` adds an [`after` hook](https://b4.run/docs/middleware), and then no refused text reaches the page in that response. The hook gets the final message, calls `compileMessage` and rejects the whole answer, its prose included, when one block does not compile. The reader waits for the full answer: 15 to 50 seconds for the example's model, where the first text otherwise comes after about 4. The hook only compiles, so a block that fails when it first runs still passes. Use `answer-ui check-message` to run the first frame as well. Defining this global hook also buffers other AG-UI routes in the same app.
- **A refusal** arrives with HTTP 200 as one `RUN_ERROR` event with the code `middleware_rejected` and the sentence `That answer could not be shown. Please try again.` The reason goes to the server log as one `console.info` line from [`compilerDiagnostic`](../examples/b4/src/diagnostic.ts), for example `Rejected an answer of 127 characters: Unknown JSX primitive nope`. It holds the answer's length and the compiler's message, never the answer. A syntax error can quote a single token of it, so treat the log as you treat other server logs. `b4 dev` does not print stderr, which is why the line is no warning.
- **The hook is not a filter.** It checks the delivery of one response. The refused answer stays in the thread, goes back to the model, and can be read from the thread endpoints and the next `RUN_FINISHED`.
- **B4.run reads only the newest user message** and keeps its own history. Regenerate and Edit replace the turn on the page and add one on the server, so the model still reads the old turn and a reload shows it again. Start a new thread for an edited question. After Stop, the partial answer stays on the page and is not in that history.
- **The model.** The example uses `gpt-6.3-astra`. In a sample of eight everyday questions all of its 9 blocks compiled, and every main figure in the text matched its block. The first text came after about 4 seconds and the answers took 15 to 50. `gpt-5.4-mini` starts after about 1 second and finishes in 3 to 5, but about one in five of its answers gave a number in the text that its own block contradicts. No check finds that, so choose it only where the numbers matter less than the wait. `gpt-6.1-terra` took 9 to 18 seconds and wrote its first text after 5 to 14.

**Native Agent Protocol.** The after hook does not run on the [native POST stream](https://b4.run/docs/dev-server/agent-protocol). The host owns auth, SSE parsing, identity, cancellation and any server-side stream validation. Feed the parsed frames from one POST into the same content projection.

```ts
import { createB4MessageFeed } from '@threadplane/answer-ui/messages';

// Supply parsed { event, data } with JSON decoded.
const feed = createB4MessageFeed({ id: messageId, generation: runId });
const run = feed.consume(frames, signal);
// Observe feed.getSnapshot() and feed.subscribe() while the run is active.
await run;
```

The feed covers a single assistant message because native SSE text chunks have no message IDs. It ignores reasoning and usage, waits for a successful `done.output.messages`, and rejects unknown events, tool traffic and premature EOF. When the run failed, the error it throws has the server's own text, and so does `error` in the snapshot. Decide in your app what of it a reader may see. It exposes aborted and interrupted outcomes. The feed is a read-only source for projection and rendering. It does not implement agent commands, tool loops or GET reattachment. A reconnect must reconcile the turn, truncation and anchor before applying new text.

Aborting the fetch only leaves the run. It goes on, is paid for, and the thread answers 409 until it ends. A Stop button calls `POST /threads/:thread_id/cancel`. The AG-UI route is different: it stops when the client disconnects.

## React and Angular

`<Chat session={session} />` and `<chat [agent]="agent" />` need nothing else. Chat projects the rows, tracks block identity, removes an `incomplete` block and contains a renderer failure. It runs the blocks of a new reply and shows a Run button on any other. A registration changes that. `accepts` replaces the rule: return true only for a message the application trusts by provenance, such as an ID its own session produced on an authorized route. An accepted message runs at once and any other shows code. Import the registration from the `/react/chat` or `/angular/chat` entry, which holds nothing else. It loads nothing until the first block that runs opens.

```tsx
import { Chat } from '@threadplane/react/chat';
import { answerUi } from '@threadplane/answer-ui/react/chat';

// Create once, outside render.
const answers = answerUi({ accepts: (message) => isAuthorized(message.id) });

<Chat
  session={session}
  generativeUi={{ registry, renderA2ui, answerUi: answers }}
/>;
```

```ts
import { answerUi } from '@threadplane/answer-ui/angular/chat';

// In the chat host. Read a signal inside `accepts` when trust can change
// without a new message.
readonly answers = answerUi({
  accepts: (message) => this.trusted().has(message.id),
});
```

```html
<chat [agent]="agent" [views]="registry" [a2ui]="a2ui" [answerUi]="answers" />
```

The bundler of the app carries the engine and its worker in both frameworks. `agent` comes from `injectAgent()` and needs `provideAgent({ createSession })` from `@threadplane/angular`. In React pass a `session`, or put the chat inside `<AgentProvider createSession={...}>` from `@threadplane/react`.

`<chat-popup>` and `<chat-sidebar>` forward `[answerUi]` and `[answerUiLabels]`. Both registrations take `components: { range }` to replace every range control, `labels` to replace the English strings and `options` for the runtime loader and the worker policy: `workers: 'managed'` (the default in chat: a block releases its worker off screen and restores its state on return), `'always'` or `'pooled'`. The [package guide](../REFERENCE.md#choose-a-worker-policy) has the measurements.

A host that renders its own rows uses the same parts without stock chat. Pass the row ID, because `part.key` is unique only within one message.

```tsx
import { createMessageContent } from '@threadplane/content/messages';
import { useAnswerUiPart } from '@threadplane/answer-ui/react';

// Keep this projector for the session and dispose it when the session ends.
const content = createMessageContent({ answerUi: (message) => isAuthorized(message.id) });

function Block({ rowId, part }) {
  const answer = useAnswerUiPart(part, { rowId });
  return <MyAnswerView answer={answer} />;
}

// For each row: row.presentation.parts, in order.
row.presentation.parts.map((part) =>
  part.type === 'answer-ui' ? (
    <Block key={part.key} rowId={row.id} part={part} />
  ) : part.type === 'markdown' ? (
    <MyMarkdown key={part.key} markdown={part.markdown} />
  ) : null
);
```

In Angular the equivalent is `injectAnswerUiPart(this.part, { rowId: this.rowId })` with signal inputs, or `<tp-answer-ui-block [rowId]="rowId()" [part]="part()" />` for the ready-made block. A projector made without `parts` loads the block tracker on first use, so its first projection of an authorized message has the fence withheld and no block. Project again when `content.subscribe` calls back, or pass `parts: createMessageParts` from `@threadplane/content/message-parts` to have blocks in the first projection.

Nothing in the browser starts a model request. Retry runs the same source again. A server can correct a refused block with one more model request, inside the run the person started and under the same message ID. The [reference](../REFERENCE.md#generate-model-instructions) has the functions and the command. The example servers here do not do it.

## Migrate instruction selection

The preview compiler raises a migration error for `messageInstructions(questions)`. The package no longer exports `planMessageInstructions` or accepts the legacy CLI selection flags. Replace `answerUiNode(model, messageInstructions, { compile })` with `answerUiNode(model, { compile })` for core guidance, or pass `messageInstructions()` as the second argument for fixed chat instructions. Custom synchronous resolvers remain supported. `instructions()` still targets standalone JSX. Keep the [historical selectors](../DEVELOPMENT.md#evaluate-natural-questions) in benchmark code.

Rendering and control sharing are separate. Leave `answerUiControls` unset on ordinary sessions. Only declare a receiver after checking [ingress, storage and worker isolation](../../../packages/threadplane-middleware/RECEIVER.md) on that deployment. Use `syncControls: false` to keep a renderer local. Never copy control values into graph state, metadata, tool arguments or the message helpers above.

## Migrating from the prototype

The prototype names were never released. They are removed, not deprecated.

| Prototype | Now |
| --- | --- |
| `createMessageContent({ interactiveAnswers })` | `createMessageContent({ answerUi })`, or let stock chat project |
| `MessageRow.parts` (`row.parts`) | `row.presentation.parts`, with `row.presentation.copyText` for Copy |
| `interactiveMessageParts` | `presentMessage(message, markdown, parts)` with a tracker from `createMessageParts()` (`@threadplane/content/message-parts`) or `loadMessageParts()` |
| `InteractiveAnswerPart` as the row part | `AnswerUiPart`: adds `key`, `position`, `epoch`, `phase` and `reason`. The old type remains as `AnswerUiBlockPart`, only as the result type of the low-level `answerUiBlocks` locator |
| `interactiveAnswerLanguage`, literals `4` and `65536` | `answerUiLimits()`: `{ language, blocks, messageUnits }` |
| React `<Chat renderInteractiveAnswer>` with a `content` projector | Nothing, or `generativeUi.answerUi` with `answerUi(options)` from `@threadplane/answer-ui/react/chat` |
| Angular `[interactiveAnswer]` returning a `TemplateRef`, `InteractiveAnswerContext` | Nothing, or `[answerUi]` with `answerUi(options)` from `@threadplane/answer-ui/angular/chat`; the slot type is `ChatAnswerUiRenderer` |
| `fromAgentMessage(session, { id, generation, index })` per block | `useAnswerUiPart(part, { rowId })` or `injectAnswerUiPart(part, { rowId })`. `fromAgentMessage(session, { id, index })` stays for hosts with no rows and ignores `generation` |
| Block identity `(message ID, generation, index)` | `(session, message ID, index, epoch)`; key rows by `row.id` plus `part.key` |
| Assistant messages with tool calls refused | Eligible: `answerUiEligible(message)` is true for every assistant message. Blocks are read from `content` only |
| Raw `message.content` on Copy | `row.presentation.copyText`: prose with each block removed for a completed mixed answer |

Two behaviors of stock chat changed with the shared classifier: a completed JSON message that is not a renderable spec renders as Markdown with its actions in both frameworks, and a completed strict prefix of the A2UI marker (such as `---`) renders as Markdown in Angular instead of staying pending.

## Try a live request

Paid evaluation is paused. Use the [offline replay](../DEVELOPMENT.md#evaluate-natural-questions) for preview checks. The following command is for a separately authorized live test against a local AG-UI example. It makes one model request. The runner observes the transcript, opens a separate QuickJS guest per interactive part, and reports timings and revisions. Markdown alone is a valid response.

```sh
THREADPLANE_ANSWER_URL='http://127.0.0.1:49278/agui/%2Fanswers%23agent' \
THREADPLANE_ANSWER_PROMPT='I have $650 saved for a $2,500 trip. How long will it take if I save $90 per month or a little more?' \
npx nx run answer-ui:verify-messages
```
