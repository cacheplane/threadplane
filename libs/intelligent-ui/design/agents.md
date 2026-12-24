# Interactive answers in Threadplane chat

**Private preview.** `@threadplane/intelligent-ui` is not published to npm. The agent sends a normal Markdown assistant message. The same message can hold prose, code samples and up to four independent interactive blocks. The application selects trusted messages and registers a renderer with stock chat: `intelligentUi()` in React, `intelligentUiRenderer()` in Angular. Both share the same compiler, block identity and guest runtime. The names here are the ones in the source today. [Migrating from the prototype](#migrating-from-the-prototype) lists what replaced the earlier ones.

## The contract

A top-level fenced code block with the exact language `threadplane-ui-v1` and no additional metadata carries one restricted JSX file. Here is a complete message.

````md
You have **$650** saved. Change the monthly deposit to see how long the rest will take.

```threadplane-ui-v1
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

The host authorizes the route and message from trusted session or server history. Never grant permission based on the fence, a client-provided ID or model text alone. The original Markdown remains the durable content. Keep user messages, tool results, reasoning, quoted examples, nested fences and ordinary JSX code samples inert. Clients without the integration see Markdown including a code block.

The [message projector](../../content/src/messages/create-message-content.ts) uses the existing partial Markdown parser. For an authorized message, `row.presentation.parts` holds the Markdown slices and the interactive parts in order, and `row.markdown` stays the whole document. A block is identified by session, message ID, zero-based block index and epoch; `part.key` is `` `${index}:${epoch}` ``. `delivery.generation` is not part of the identity: it changes when history reloads and the answer did not. A closing fence during streaming is provisional (`closed`). Only a `success` or `paused` delivery with an explicit closing fence completes a block. An unclosed fence, an interruption or a failed run makes it `incomplete`, and chat removes its controls and shows a fallback. Reopening a saved message reconstructs its authored defaults. Local edits across reloads would need a separate snapshot.

The limits come from `interactiveLimits()` in `@threadplane/content/messages`: the tag `threadplane-ui-v1`, 4 blocks and 65,536 UTF-16 code units per message. In the browser a fifth block, or any block of an over-long message, is `incomplete` with reason `limit` and its neighbors stay usable. `compileMessage` on a server rejects such a message whole.

## Where the compiler runs

1. **Instructions.** At build time run `threadplane-ui instructions --message > instructions.txt`. Deploy that file with its matching compiler version. Omitting `--message` selects the playground's original plain JSX format.
2. **Server validation.** `compileMessage(text)` from `@threadplane/intelligent-ui/compiler` returns one ordered program array per block. Plain Markdown returns an empty array. Invalid JSX, unclosed regions or a message over 65,536 UTF-16 code units fail compilation. The examples validate the response before accepting it and retain the Markdown for replay. Compilation does not evaluate the guest or check factual accuracy.
3. **Streaming.** A server that sees raw deltas can instead use `createMessageCompiler((index, program) => ...)`, call `push(delta)` per text delta and `finish()` only on successful completion. Call `dispose()` on failure or cancellation. The [playground endpoint](../server/stream.ts) already compiles single-region answers on the server. Its NDJSON response is optional for chat.
4. **Presentation.** The chat renderer holds each block's growing source in `part.source`. `createPartFeed()` from the [messages entry](../src/part-feed.ts) compiles it in the browser, whole lines only, and the guest executes inside QuickJS in a worker. `usePartAnswer(part)` and `injectPartAnswer(part)` own one feed and one guest per block. This duplicates compilation if the server also validates. To skip local compilation, store the trusted server results with the authorized message and compiler version and pass `programs[part.index]` directly to `useAnswer` or `injectAnswer`. Never accept serialized model text as a trusted program. The compiler loads when the first authorized block opens, so a Markdown-only transcript never downloads it. `fromAgentMessage(session, { id, index })` stays for a host that has a session and no message rows.

## LangGraph.js

Supply an unbound chat model. Keep the app's checkpointer, authentication and cancellation policy. The [node](../../middleware/src/langgraph/intelligent-ui.ts) forwards invocation configuration, rejects tool calls, incomplete model responses and a result with no message ID, then calls the optional server compiler before returning the original message with its streamed ID. Format instructions stay out of graph history. `messageInstructions()` returns the same text as `threadplane-ui instructions --message`.

```ts
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { intelligentUIAnswer } from '@threadplane/middleware/langgraph';
import {
  compileMessage,
  messageInstructions,
} from '@threadplane/intelligent-ui/compiler';

const answer = intelligentUIAnswer(model, messageInstructions(), {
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
  allowed: ['a2ui', 'json-render', 'intelligent-ui'], // what this deployment produces
});
```

## Python and AG-UI

The [Python node](../../../packages/threadplane-middleware/src/threadplane/middleware/langgraph/intelligent_ui.py) accepts an async `compile_message` callback. The [FastAPI example](../demo/agent_server.py) runs the same compiler through `threadplane-ui check-message -` with a timeout and pipes the response through stdin. Install the CLI on the server for this example. Without the callback Python needs only the generated text file. A long-running compiler service could avoid starting Node per turn.

```python
from pathlib import Path
from agent_server import mount_answers

mount_answers(
    app, model=model, checkpointer=checkpointer,
    instructions=Path("instructions.txt").read_text(encoding="utf-8"),
    compiler="threadplane-ui",
)
```

For native Python LangGraph, register `intelligent_ui_answer(model, instructions, compile_message=validate)` from `threadplane.middleware.langgraph` in a `StateGraph(MessagesState)`. The callback raises on compilation failure. `select_generative_ui_format(preference, supported, allowed=[...], fallback="markdown")` from the same module makes the same choice as the TypeScript helper; both are tested against one case table. For a native AG-UI implementation, use the same instructions in the model call and standard [text and run events](https://docs.ag-ui.com/concepts/events). Retain one message ID across the text stream.

**Raw events.** The [upstream Python LangGraph bridge](https://github.com/ag-ui-protocol/ag-ui/blob/main/integrations/langgraph/python/ag_ui_langgraph/agent.py) defaults to `emit_raw_events=True` in the tested version 0.1.0. Raw LangGraph events and copies on ordinary events can include model input. Set `LangGraphAgent(..., emit_raw_events=False)` on the server. A local replay exposed the format prompt with defaults. Disabling raw events removed that text and reduced the uncompressed response from 2,537,940 to 138,573 bytes. The replay used one character per chunk. Review remaining state and message snapshots independently. Filtering in the Threadplane client is too late to prevent transmission.

Client tools remain independent. The [existing AG-UI cockpit](../../../cockpit/ag-ui/client-tools/python/src/graph.py) binds client tools in the graph behind the bridge. A local slider needs no tool registration or follow-up model call. Do not use transient custom events as the only copy of an answer.

## B4.run

The [example app](../examples/b4) includes the [agent](../examples/b4/src/app/answers/index.ts) and [compiler middleware](../examples/b4/src/middleware.ts). From the workspace root build `npx nx run intelligent-ui:package`. In `libs/intelligent-ui/examples/b4`, run `npm install` and `npm run dev` with `OPENAI_API_KEY` available to the local server. Every message sent to it is a paid model request.

**The example is anonymous and local.** It has no authentication, no ownership check and no quota, and it authorizes every assistant message it produces. It is unsuitable for public deployment as it stands. Keep it on loopback, and add authentication, per-user authorization and rate limits before exposing any route built from it.

- **AG-UI with server validation.** The [B4.run after hook](https://b4.run/docs/middleware) calls `compileMessage(finalMessage)` on the answers route and rejects invalid output. The hook calls `reject(422, { error: 'Unable to compile this answer' })`. On the AG-UI route the response has already started, so the client receives HTTP 200 and one server-sent `RUN_ERROR` event with the fixed message `Unable to compile this answer` and the code `middleware_rejected`, not a `422` response. The reason goes to the server log as one `console.warn` line from [`compilerDiagnostic`](../examples/b4/src/diagnostic.ts), for example `Rejected an answer of 127 characters: Unknown JSX primitive nope`: the answer's length and the compiler's message, on one line and cut to 200 characters. The answer's text is never logged and the compiler's message is never sent to the client. A parser syntax error can quote a single token of the answer, so treat the log as you treat other server logs. It buffers the final assistant text until validation. Defining this global hook also affects streaming on other AG-UI routes in the same app.
- **AG-UI with early interaction.** Omit the after hook when token-level delivery matters. Use the same [B4.run AG-UI route](https://b4.run/docs/ag-ui) and observe the streaming message. A streaming server-side check would need access to deltas before the hook.
- **Native Agent Protocol.** The after hook does not run on the [native POST stream](https://b4.run/docs/dev-server/agent-protocol). The host owns auth, SSE parsing, identity, cancellation and any server-side stream validation. Feed the parsed frames from one POST into the same content projection.

```ts
import { createSession } from '@threadplane/ag-ui';
import { createB4MessageFeed } from '@threadplane/intelligent-ui/messages';

const session = createSession({
  url: 'http://127.0.0.1:49278/agui/%2Fanswers%23agent',
  threadId,
});

// Alternative native transport. Supply parsed { event, data } with JSON decoded.
const feed = createB4MessageFeed({ id: messageId, generation: runId });
const run = feed.consume(frames, signal);
// Observe feed.getSnapshot() and feed.subscribe() while the run is active.
await run;
```

The feed covers a single assistant message because native SSE text chunks have no message IDs. It ignores reasoning and usage, waits for a successful `done.output.messages`, and rejects unknown events, tool traffic and premature EOF. It exposes aborted and interrupted outcomes. Give the fetch request the same signal. The feed is a read-only source for projection and rendering. It does not implement agent commands, tool loops or GET reattachment. A reconnect must reconcile the turn, truncation and anchor before applying new text.

## React and Angular

Register once. `accepts` is the authorization: return true only for a message the application trusts by provenance, such as an ID its own session produced on an authorized route. Chat projects the rows, tracks block identity, removes an `incomplete` block and contains a renderer failure. The registration loads nothing until the first authorized block opens. Import it from the `/react/chat` or `/angular/chat` entry, which holds nothing else.

```tsx
import { Chat } from '@threadplane/react/chat';
import { intelligentUi } from '@threadplane/intelligent-ui/react/chat';

// Create once, outside render.
const answers = intelligentUi({ accepts: (message) => isAuthorized(message.id) });

<Chat
  session={session}
  generativeUi={{ registry, renderA2ui, intelligentUi: answers }}
/>;
```

```ts
import { intelligentUiRenderer } from '@threadplane/intelligent-ui/angular/chat';

// In the chat host. Read a signal inside `accepts` when trust can change
// without a new message.
readonly answers = intelligentUiRenderer({
  accepts: (message) => this.trusted().has(message.id),
});
```

```html
<chat [agent]="agent" [views]="registry" [a2ui]="a2ui" [intelligentUi]="answers" />
```

`<chat-popup>` and `<chat-sidebar>` forward `[intelligentUi]` and `[intelligentUiLabels]`. Both registrations take `components: { range }` to replace every range control, `labels` to replace the English fallback strings and `options` for the runtime loader and the worker policy: `workers: 'managed'` (the default in chat: a block releases its worker off screen and restores its state on return), `'always'` or `'pooled'`. The [package guide](../package/README.md#choose-a-worker-policy) has the measurements.

A host that renders its own rows uses the same parts without stock chat. Pass the row ID, because `part.key` is unique only within one message.

```tsx
import { createMessageContent } from '@threadplane/content/messages';
import { usePartAnswer } from '@threadplane/intelligent-ui/react';

// Keep this projector for the session and dispose it when the session ends.
const content = createMessageContent({ interactive: (message) => isAuthorized(message.id) });

function Block({ rowId, part }) {
  const answer = usePartAnswer(part, { rowId });
  return <MyAnswerView answer={answer} />;
}

// For each row: row.presentation.parts, in order.
row.presentation.parts.map((part) =>
  part.type === 'interactive' ? (
    <Block key={part.key} rowId={row.id} part={part} />
  ) : part.type === 'markdown' ? (
    <MyMarkdown key={part.key} markdown={part.markdown} />
  ) : null
);
```

In Angular the equivalent is `injectPartAnswer(this.part, { rowId: this.rowId })` with signal inputs, or `<tp-intelligent-answer [rowId]="rowId()" [part]="part()" />` for the ready-made block. A projector made without `parts` loads the block tracker on first use, so its first projection of an authorized message has the fence withheld and no block. Project again when `content.subscribe` calls back, or pass `parts: createMessageParts` from `@threadplane/content/message-parts` to have blocks in the first projection.

Nothing here starts a model request. Retry compiles and runs the same source again in the browser. A repair is a new user turn that the application sends explicitly.

## Migrating from the prototype

The prototype names were never released. They are removed, not deprecated.

| Prototype | Now |
| --- | --- |
| `createMessageContent({ interactiveAnswers })` | `createMessageContent({ interactive })`, or let stock chat project with `accepts` |
| `MessageRow.parts` (`row.parts`) | `row.presentation.parts`, with `row.presentation.copyText` for Copy |
| `interactiveMessageParts` | `presentMessage(message, markdown, parts)` with a tracker from `createMessageParts()` (`@threadplane/content/message-parts`) or `loadMessageParts()` |
| `InteractiveAnswerPart` as the row part | `InteractivePart`: adds `key`, `position`, `epoch`, `phase` and `reason`. `InteractiveAnswerPart` remains only as the result type of the low-level `interactiveAnswerBlocks` locator |
| `interactiveAnswerLanguage`, literals `4` and `65536` | `interactiveLimits()`: `{ language, blocks, messageUnits }` |
| React `<Chat renderInteractiveAnswer>` with a `content` projector | `generativeUi.intelligentUi`: `intelligentUi({ accepts })` from `@threadplane/intelligent-ui/react/chat` |
| Angular `[interactiveAnswer]` returning a `TemplateRef`, `InteractiveAnswerContext` | `[intelligentUi]` with `intelligentUiRenderer({ accepts })` from `@threadplane/intelligent-ui/angular/chat`; the slot type is `ChatIntelligentUiRenderer` |
| `fromAgentMessage(session, { id, generation, index })` per block | `usePartAnswer(part, { rowId })` or `injectPartAnswer(part, { rowId })`. `fromAgentMessage(session, { id, index })` stays for hosts with no rows and ignores `generation` |
| Block identity `(message ID, generation, index)` | `(session, message ID, index, epoch)`; key rows by `row.id` plus `part.key` |
| Assistant messages with tool calls refused | Eligible: `interactiveEligible(message)` is true for every assistant message. Blocks are read from `content` only |
| Raw `message.content` on Copy | `row.presentation.copyText`: prose with each block removed for a completed mixed answer |

Two behaviors of stock chat changed with the shared classifier, whether or not an application opts in: a completed JSON message that is not a renderable spec renders as Markdown with its actions in both frameworks, and a completed strict prefix of the A2UI marker (such as `---`) renders as Markdown in Angular instead of staying pending.

## Try a live request

Run from the workspace root with an authorized local AG-UI example running. This makes one model request. The runner observes the transcript, opens a separate QuickJS guest per interactive part, and reports timings and revisions. Markdown alone is a valid response.

```sh
THREADPLANE_ANSWER_URL='http://127.0.0.1:49278/agui/%2Fanswers%23agent' \
THREADPLANE_ANSWER_PROMPT='I have $650 saved for a $2,500 trip. How long will it take if I save $90 per month or a little more?' \
npx nx run intelligent-ui:verify-messages
```
