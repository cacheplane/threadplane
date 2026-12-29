# Threadplane Answer UI reference

Start with the [README](README.md). It installs the package and shows the three ways to use it. This page has the details.

- [Upgrading from 0.5.0-rc.6](#upgrading-from-050-rc6)
- [How chat treats a block](#how-chat-treats-a-block)
- [Generate model instructions](#generate-model-instructions)
- [Connect a server](#connect-a-server)
- [Tell the model where people left the controls](#tell-the-model-where-people-left-the-controls)
- [Local tools and source references](#local-tools-and-source-references)
- [When a change is undone](#when-a-change-is-undone)
- [Choose a worker policy](#choose-a-worker-policy)
- [Observe a binding](#observe-a-binding)
- [Roll back an integration](#roll-back-an-integration)
- [View items](#view-items)
- [Source and lifecycle](#source-and-lifecycle)
- [Model-authored JSX](#model-authored-jsx)
- [Standalone answers](#standalone-answers)
- [Hook answers](#hook-answers)
- [Reactive resources and commands](#reactive-resources-and-commands)

## Upgrading from 0.5.0-rc.6

1. Keep the Threadplane packages on the same candidate. Deploy the new renderer, worker and Wasm files together before enabling the new compiler output. Keep old assets available to open tabs. For [rollback](#roll-back-an-integration), retain the original Markdown so an earlier client can show the source of an unsupported block.
2. Update any exhaustive switches and `Record` maps. [WorkerPolicy](#choose-a-worker-policy) adds `'visible'`. [ViewItem](#view-items) adds `'solid'` and `'frames'` to `tag`. A custom renderer needs to handle both before the server offers them. The built-in Angular and React renderers already do.
3. Existing format and semantic proposals continue to work. Use [version 3](#describe-a-follow-up-about-an-existing-example) for follow-ups only when the host can identify the preceding reply on the active branch. Keep the reply ID independent of the model proposal. A stale proposal falls back to the host's instructions.
4. Opt in to [lifecycle events](#observe-a-binding) per binding. When choosing `'visible'` for a headless binding, give it a target with layout space before the first frame. Under every worker policy, automatic playback stops when the page hides or the browser observes the whole answer leaving view. Press Play to resume.

## How chat treats a block

- **Where it goes.** Chat needs no registration. To change something, `answerUi({ accepts?, components?, labels?, notices?, options?, parts?, settings?, sources? })` from `/react/chat` is the value of `generativeUi.answerUi` on React's `<Chat>`, beside `registry` and `renderA2ui`. `answerUi()` from `/angular/chat` takes the same but `parts`, and is the value of `[answerUi]` on `<chat>`, `<chat-popup>` and `<chat-sidebar>`, beside `[views]` and `[a2ui]`. `false` in either place turns blocks off. A JSON Render spec or an A2UI stream is a whole message; these blocks stand between the prose of a Markdown message.
- **Import the registration from `/react/chat` or `/angular/chat`.** Those entries hold only the registration. Bundlers that split by file can include the renderer in the initial download when an app imports from `/react` or `/angular`.
- **Which blocks run.** Without `accepts`, a block of a [new reply](README.md#which-blocks-run-by-themselves) runs at once and any other waits for its Run button. The labels `waiting` and `run` replace the text and the button. When a message has several blocks, the name of each button ends in the number of its block. A renderer of your own waits in the same way. With `accepts` nothing waits: a block runs, or it is code.
- **Loading.** By default the renderer, the compiler and the worker start together when the fence of the first block that runs opens. A block waiting for **Run** loads none of them, and neither does a transcript of plain Markdown. Import `/compiler` on a server, since it also holds the instructions for a model. [A build that is one script](README.md#turn-blocks-off) carries them all from the start.
- **Limits.** `answerUiLimits()` in `@threadplane/content/messages` holds them: 4 blocks and 65,536 UTF-16 code units for a whole message. A block over a limit and a block without its closing fence show a labelled fallback. The prose and the other blocks stay usable. When a run is stopped, fails or loses its connection, only the block that was cut off is replaced: finished blocks stay, with the values the reader set. A block over a limit has no Retry. If the message becomes valid again, the block starts again from its authored defaults. Outside chat, a ready-made block that is over a limit continues where it was.
- **Refused blocks.** A block that does not compile shows `unavailable`, and the console says why, once for each block. It has no Retry, because the compiler refuses the same source each time. A corrected version of the block replaces it.
- **Failed blocks.** A block that compiles and fails, or loses its worker, shows `unavailable` and a Retry button. Retry runs the same source again in the browser.
- **Files that do not load.** If the compiler, the runtime or the renderer fails to load, the block asks the reader to reload the page. Browsers remember a failed import until then, so Retry could not work. Set `options.onReload` when the page is not yours to reload or has something to save first. Without it the button calls `location.reload()`. The labels `unloaded` and `reload` replace the text and its button. A lost worker file gives way to another form of it before that. An import that has not settled after 30 seconds ends in Retry, which waits for the same download.
- **Copy** copies the prose without the blocks.
- **`accepts` in Angular** runs in a reactive context. Read a signal in it when trust can change without a new message.
- **Errors in your slider.** In Angular, an override that throws while it is created or rendered is removed, the block shows `unavailable`, and the error goes once to your `ErrorHandler`. `<tp-answer-ui-view>` on its own draws nothing from then on and emits `(renderError)`. In React the nearest error boundary gets it, which in chat is the block's own.

### Blocks in the first render

The first render of a message with a block, on a server and in a browser alike, is its prose with the fence withheld. The block appears when its tracker has loaded, which a server render never waits for. In React, pass the tracker when the first render has to hold the blocks, as for a static export or a restored conversation:

```tsx
import { createMessageParts } from '@threadplane/content/message-parts';
import { answerUi } from '@threadplane/answer-ui/react/chat';

export const answers = answerUi({ parts: createMessageParts });
```

A server render then shows each block's loading placeholder, never a running program. The cost is the tracker in the first download. `Chat`'s default projector reads `parts` once for each session. `MessageList` on its own and `Chat` with its own `content` projector ignore it, so give that projector the same: `createMessageContent({ answerUi: accepts, parts: createMessageParts })`, or project again when `content.subscribe` calls back. Angular places blocks after its first browser render and has no such option.

### Rows of your own

- **React `renderMessage`** draws every row, so blocks stay in the text it receives. Pass an `answerUi` object beside it, `{}` is enough, and the rows hold their blocks in `row.presentation.parts`. Your code then decides what runs: chat does not ask there.
- **React `MessageList` on its own, and `Chat` with a `content` projector**, run the blocks of each message that the projector authorizes with `createMessageContent({ answerUi })`, and never ask.
- **Angular `<chat>`** always draws the messages itself, so its templates for tools and activity change nothing about blocks. A layout of your own with `<chat-message-list>` and `chatMessageTemplate` receives the message as it is, and `<chat-streaming-md>` shows its blocks as code. To run them, project the messages with `createMessageContent({ answerUi })` and draw each block with `<tp-answer-ui-block>`.

## Generate model instructions

The default `intent: 'rules'` policy chooses format guidance before the answer streams. Two experimental options use the existing model call.

| Server option | Who selects the format | Available component instructions |
|---|---|---|
| `rules` | The selector applies question and follow-up patterns. | Matching topics |
| `model` | The selector handles some requests and delegates ambiguous ones to the model. | Matching topics |
| `agent` | The answering model decides as it writes unless an agent supplies a format preference. | Core plus groups selected by subject or configured by the host |

### Pass intent to the answering model

For ordinary chat, start with `messageInstructions(questions)`. To try model-selected presentation, pass `{ intent: 'agent' }` as the second argument. By default this path skips language patterns, even for requests such as “just the number.” Keep the original conversation and any applicable settings in the answer call.

When a server step already knows what the user is trying to do, pass those observations to `planMessageInstructions`. For example, a user debugging two loops may want to compare the iterations.

```ts
import { planMessageInstructions, type AnswerUiSemanticProposal } from '@threadplane/answer-ui/compiler';

function planComparison(turnId: string, invocationId: string) {
  const proposal: AnswerUiSemanticProposal = {
    version: 2, turnId, invocationId,
    goals: ['debug', 'compare'], subjects: ['code'],
    interaction: 'step', constraints: ['brief'],
  };
  return planMessageInstructions({ turnId, invocationId, proposal });
}
```

Pass `plan.instructions` as the system instructions for the existing answer call. In this example the catalog maps `code` to the `execution` group. The instructions describe the inferred user needs in catalog language. The answering model decides whether a short explanation, an interactive trace, or both will help.

An accepted version 2 proposal returns `reason: 'accepted'`, the observations in `plan.semantic`, and the selected groups in `plan.capabilities`. Presentation stays at `decision: 'defer'` with `source: 'model'`. Even a request to read without interacting is evidence the model should check against the latest user message.

Use one to three distinct `goals`. For `subjects` and `constraints`, use up to three distinct values each, or `[]` if unknown. Supply one `interaction`, using `unspecified` when there is no signal. The `AnswerUiSemanticIntent` type lists the allowed values. A version 2 proposal with extra fields, including `format`, `capabilities` or custom instructions, is invalid.

The host can limit component instructions by passing `capabilities` alongside `proposal`. Only subject groups on this list are included, in catalog order. An empty list permits only the core. If you omit the list, all groups mapped from the subjects are available. The application still decides which answers can execute.

Obtain the active turn ID from the host. Allocate a fresh invocation ID before resolving intent, including on retries and after tool results. Keep earlier proposals bound to their original IDs. With a missing, stale or invalid proposal the model receives the core and any host-configured groups without inferred observations.

### Describe a follow-up about an existing example

An existing planner or tool can also identify what the reader wants to do with the immediately preceding example. A version 3 proposal carries all four semantic fields from version 2 and adds `previousMessage` and `followUp`. Use `explain` for how or why, `inspect` for a reading, `modify` to change the example and `replace` for a different deliverable. The separate `interaction` field describes what the reader wants to do in the **next** answer. Reading a result from a slider need not involve another slider.

```ts
import {
  planMessageInstructions, type AnswerUiFollowUpProposal, type AnswerUiRendered,
} from '@threadplane/answer-ui/compiler';

function planFollowUp(
  turnId: string, invocationId: string, previousMessage: string,
  proposal: AnswerUiFollowUpProposal, rendered?: AnswerUiRendered,
) {
  // The host has verified a complete block in this branch's preceding reply.
  return planMessageInstructions({
    turnId, invocationId, previousBlock: true, previousMessage, proposal, rendered,
  });
}
```

Read the preceding ID from the active conversation, independently of the proposal and browser data. A missing block or mismatched ID makes the proposal stale. If the relationship is unclear, use version 2 or omit the proposal. A version 3 observation replaces the ordinary observation prefix and still defers presentation. The optional `plan.rendered` reports only enabled control kinds and whether a result or control changed. An absent or stale inventory gives no evidence of an edit. A change alone cannot establish who made it. Keep any submitted values in the user message.

### Guide the presentation of an agent answer

When an existing step supplies intent, you can let the host guide presentation while the agent selects components. Use the result as the instructions for the existing answer call.

```ts
import { messageInstructions, type AnswerUiSemanticProposal } from '@threadplane/answer-ui/compiler';

function guideAnswer(
  questions: readonly string[], turnId: string, invocationId: string,
  proposal: AnswerUiSemanticProposal | undefined
) {
  if (!proposal) return messageInstructions(questions);
  return messageInstructions(questions, {
    intent: 'agent', presentation: 'rules', turnId, invocationId, proposal,
  });
}
```

The optional `presentation` setting applies only to `intent: 'agent'`. With `'rules'`, a local conversation rule replaces the final format instruction when the model would otherwise choose freely. The component groups and core stay the same, including for a plain answer. An accepted version 1 format preference takes priority. Without a current question the agent keeps its normal instructions. You can supply `previousBlock`, `previousMessage` and `rendered` for follow-ups.

To compare prompt size before sending, inspect the returned string's `length` in UTF-16 units. Token counts depend on the model. Neither computing these instructions nor changing a control in the browser sends a model request.

### Use an existing agent decision

If a server step already chose a format for this invocation, pass a version 1 proposal. In this example the agent wants a trace alongside an explanation.

```ts
import { planMessageInstructions, type AnswerUiProposal } from '@threadplane/answer-ui/compiler';

function planTrace(turnId: string, invocationId: string) {
  const proposal: AnswerUiProposal = {
    version: 1, turnId, invocationId, format: 'prose+block', capabilities: ['execution'],
  };
  return planMessageInstructions({ turnId, invocationId, proposal });
}
```

An accepted version 1 preference sets `decision` to `prose`, `prose+block` or `block` and `source` to `agent`. Prose omits the component instructions. For other formats the host list supplies the groups when present, and the proposal can supply them when it is absent. A request for a group outside the host list yields `defer` with reason `unavailable-capability`.

### Use the hybrid policy

```ts
import { messageInstructions } from '@threadplane/answer-ui/compiler';
import { answerUiNode } from '@threadplane/middleware/langgraph';

const answer = answerUiNode(model, (questions, context) =>
  messageInstructions(questions, { ...context, intent: 'model' })
);
```

The rules and hybrid policies use the same topic catalog, recognize explicit output constraints, and can use evidence of previous controls. When exactly one of the Unicode and motion examples matches, the hybrid policy swaps it in for the generic slider example. To return to the default, omit `intent`.

### Select by question and control history

For chat, `messageInstructions(questions)` from `/compiler` selects a smaller set of instructions for the next response. Give it the human turns in chronological order. Explicit output requests on the latest question take priority. A short edit can keep the preceding request’s format. The last three questions supply hints about useful tools, so a follow-up can refer to a diagram without describing it again. An explicit change of topic starts a fresh window. Selection reads the final 8,192 Unicode code points of each question. Only predefined text enters the instructions. The selection does not limit which components the compiler accepts.

If the immediately preceding reply included an interactive block, pass `messageInstructions(questions, { previousBlock: true })`. This optional hint helps distinguish a request for a readout from a request to update a view. It says nothing about whether the block ran successfully. Keep the reply itself in the original message history.

When a [settings store](#tell-the-model-where-people-left-the-controls) is connected, you can also pass the current snapshot to the selector on the server.

```ts
const instructions = messageInstructions(questions, {
  previousBlock: hasClosedBlock,
  previousMessage: previousAssistant?.id,
  rendered: state.answer_ui_rendered,
});
```

Get the message id and block status from your conversation history. The selector ignores a snapshot for a different message. Treat the snapshot as an untrusted hint. It can narrow a follow-up to a readout or help select a worked example when a person wants to extend a view. It cannot authorize a block to run.

To inspect a selection, pipe a JSON array of strings to `answer-ui instructions --turns -`. Append `--previous-block` to supply the same hint and `--model-intent` to inspect the hybrid policy. Use `--agent-intent` instead to see the instructions for a deferred decision. Other runtimes can bundle the versioned output of `answer-ui instructions --catalog` and select locally, as in the Python chat example. Generate this trusted resource with your engine version. A mode’s optional `withoutControls` pattern is an additional match only when the prior reply has no valid control inventory. The optional `followUp` field contains a topic reset pattern and ordered rules. When the rendered hint is valid, check `followUp.renderedRules` first. A rule can require a particular control kind, any enabled control (`controls`), or a recent edit (`changed`). Then check `followUp.rules`. Match the first applicable rule for the base mode, current request and any preceding question or block condition. Its `to` field selects an existing mode. Apply at most one rule. Without `followUp`, the latest request alone selects the mode. After selection, use the mode’s `renderedText` in place of `text` if the mode supplies it and the preceding answer has a valid control inventory. This can help a measurement question use the existing controls. No selector needs a second model request.

The rules and hybrid policies use the full instructions when no questions are supplied or the latest turn is blank. The agent policy still uses its compact plan. Call `messageInstructions()` from `/compiler`, or run `npx @threadplane/answer-ui instructions --message > instructions.txt` at build time for a server that cannot import it, such as a Python graph. Both return the same text. `npx @threadplane/answer-ui --help` lists every command and the limits it enforces. Use `answer-ui check-message <file|->` or `compileMessage(text)` from `/compiler` to validate the full message. The return value is an array of program sequences in reading order. Plain Markdown returns an empty array. `createMessageCompiler((index, program) => ...)` accepts text deltas via `push`. Call `finish` on success and `dispose` on cancellation. Treat streamed revisions as provisional.

A model sometimes writes a block that does not compile, or one that compiles and fails when it first runs. Correct it on the server, inside the run the person started, with at most one model request:

- `checkMessage(text, engine?)` returns the number of blocks and, for each refused one, its `index`, the `line` of its program and a `message`. A block that works but has a control that does nothing is not refused: it is listed under `warnings`. That is a control with a fixed value and an empty handler, a chart with `onMark` and a fixed `mark`, a shape whose `onDrag` ignores the place it is given, or a control that only gives a state the value it starts with when nothing ever gives it another. A `disabled` control, or one that shows what others set, is never listed.
- `correctionRequest(text, engine?)` returns the `instructions` and `input` of one model request for the smallest correction of the first refused block or, when none is refused, of the first with controls that do nothing. The request names each of them. It returns undefined when there is nothing to ask.
- `applyCorrection(text, reply, engine?)` returns the message with that block's program replaced and every other character as it was. It returns undefined when the reply is refused too, when it still has a control that does nothing after a request about those, when it is more than a small correction (a control, a label, a state or something to drag is gone, or many lines changed) or when it would change anything else. A control that does nothing may become text or a picture, and a state that held an object may become several. Keep the original message then.

These three only compile, because `/compiler` runs in browsers too and holds no engine. The command runs each block up to its first frame as well, so prefer it on any server: `answer-ui check-message --json <file|->`, and `answer-ui correct-message <file|->`, which reads `{"message"}` or `{"message", "reply"}` as JSON. A block that is stopped for time is not reported. The package never calls a model.

Put the corrected message in place under the same message ID before the run ends. The other blocks keep their state, and the keyboard focus stays in the corrected block if it was there. React chat needs nothing else. Angular chat takes streamed text that is replaced for a mistake, and **a development build throws `content-divergence`** unless the application asks for the behavior a production build has. Provide it where the chat is:

```ts
import { STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY } from '@threadplane/angular/chat';

providers: [
  { provide: STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY, useValue: 'rebuild' },
]
```

A host with message rows but no projector imports `fromAgentMessage` from `@threadplane/answer-ui/messages` and passes the session and `{ id, index }` for the block; keep the returned source stable when text changes. The browser downloads the compiler when the first block opens, without the instructions for a model. To avoid that, use a trusted sequence of programs that your server compiled as the source. Do not treat serialized model output as a compiled program. Keep the instructions, the compiler and the runtime at the same version.

## Connect a server

Any server whose assistant text reaches chat can send blocks. For LangGraph the middleware packages hold a ready node. It adds the instructions, refuses an answer that was cut short, runs your check, and keeps the instructions out of the saved conversation. Give it a model without tools.

- **LangGraph.js:** `answerUiNode(model, messageInstructions, { compile: compileMessage })` from `@threadplane/middleware/langgraph`. `@threadplane/middleware` 0.1.0 has it as `intelligentUIAnswer`; the new name comes in the next version, which keeps the old one.
- **Python:** `answer_ui_node(model, instructions, compile_message=validate)` from `threadplane.middleware.langgraph`. `threadplane-middleware` 0.3.0 has it as `intelligent_ui_answer`; the new name comes in the next version, which keeps the old one. `instructions` accepts the generated text or a synchronous function of the recent user turns. `validate` raises when it refuses an answer.

Both are experimental, so their signatures may change. The [server guide](https://github.com/cacheplane/threadplane/blob/main/libs/answer-ui/design/agents.md) has complete examples for LangGraph.js, for [FastAPI](https://github.com/cacheplane/threadplane/blob/main/libs/answer-ui/demo/agent_server.py) and for [B4.run](https://github.com/cacheplane/threadplane/blob/main/libs/answer-ui/examples/b4). Whatever server you use, check these four:

- **Raw events.** The Python bridge from LangGraph to AG-UI, `ag-ui-langgraph`, sends the model's input to the browser unless you pass `emit_raw_events=False` to `LangGraphAgent`. That input holds your instructions.
- **Origins.** A page on another port or host needs CORS headers from the server, or a proxy that puts the server under the page's own origin. Without either the browser blocks the first message, and chat says that it cannot reach the server. `localhost` and `127.0.0.1` are different origins. FastAPI has `CORSMiddleware`, and B4.run has `server.cors`.
- **Errors.** Chat shows the message of a failed run to the reader, and that bridge sends the text of any exception. Send one fixed sentence and log the reason, as the FastAPI example does.
- **Refused answers.** A check that runs after the text has streamed marks the run as failed. It does not take the text back, and every finished block that runs stays usable, even if the check refused it. A check that must stop a block has to run before the text is sent. Over AG-UI the client sends the whole conversation with the next message, so the refused text can return to the thread and to the model. Do not use the check as a filter.

## Tell the model where people left the controls

A person moves a slider, then writes "do that with what I set there". Give the registration an `AnswerUiSettings` and read it when a message is sent:

```tsx
import {
  createAnswerUiSettings,
  answerUi,
} from '@threadplane/answer-ui/react/chat';

const settings = createAnswerUiSettings();
export const answers = answerUi({ settings });

export function send(message: string) {
  const { messages } = session.getSnapshot();
  return session.submit({
    message,
    state: {
      answer_ui_rendered: settings.rendered?.({ messages }),
      answer_ui_settings: settings.read({ messages }),
    },
  });
}
```

Read `rendered()` before `read()` counts the send. Give both calls the same `{ messages, target }` when editing or regenerating. The snapshot describes enabled controls in completed, mounted blocks of the preceding reply, including untouched blocks. It contains the message id, distinct control kinds and a change flag. Labels, values and display text stay out of the snapshot. The existing settings carry values separately. For `balance`, `slice` and `counterexample`, the snapshot describes the built-in controls at startup. Edits inside these three tools stay local.

Angular uses `createAnswerUiSettings` from `@threadplane/answer-ui/angular/chat`, passed to `answerUi({ settings })`. Outside chat, `<AnswerUiBlock>` and `<tp-answer-ui-block>` take `settings` beside `rowId`.

`read()` returns plain data: the message id, the block's index, each control's label and value, and the text the block shows now. What a person typed is included up to 500 characters. A dragged shape without `display` has no amount to give, so its value says what it is: "60% of the way along its range (a position, not an amount)". It lists only blocks a person used and that are still on the page, the last one used at the end, at most eight. Edits and regenerations take that list from the replies preceding the question being rerun. A block that starts over, fails or leaves the page is forgotten, so after a reload the list is empty, as the controls are back at their defaults.

A person can also leave a slider at one value and then ask about another in words. Whichever came last counts, so give `read()` the conversation, as above. Each control that changed when or after the person used the block then says in `saidSince` how many messages they sent after that: at 0 it is newer than everything said before, and at 1 a value stated in the previous message is newer. It gives the order and not who made the change. The block itself can change a control, from a handler, a clock or a linked control, so the value is not proof that the person chose or said it. Call it once for each message sent, just before sending. For a regenerate or an edit add the id you pass to that command, `settings.read({ messages, target: id })`, and the count is from the message before it.

On the server, treat the list as untrusted. Its labels are model text that came back through the browser, and a text field holds whatever the person typed. Drop invisible characters, bound it, replace line breaks, which JSON does not all escape, keep only messages the conversation holds, and add it to the end of the person's message as JSON data, never to the system prompt. Send an empty list too: it tells the model that the controls are as they started. `messageInstructions()` already tells the model how to use such a note, to let a value stated since replace a control that has not moved after it, and to go on from the values last stated when there is no note. Say in the note what your field for `saidSince` means. `with_control_settings` in [`generative_ui.py`](https://github.com/cacheplane/threadplane/blob/main/examples/chat/python/src/generative_ui.py) of the canonical example does all of this. Use input state that is not saved, because the settings are true only for that turn. A LangGraph regenerate or edit takes no input state, so the example sends them as run metadata there, which the server keeps with the run.

## Local tools and source references

These JSX elements have their own controls. They take an optional `label`. Return one in `Answer` when it fits the task. The renderer updates it locally. No callback or `useState` is needed. An ordinary definition, a single rewritten paragraph or a one-line calculation usually works well as text.

| Element | What the reader can change |
| --- | --- |
| `<unicode original="café" limit={5} />` | Edit text, switch between original, NFC and NFD, and inspect code points and UTF-8 bytes. The optional byte budget runs from 0 through 4,096. The original and each edit must contain complete Unicode characters within 256 UTF-16 units. Without `Intl.Segmenter`, inspection uses code points and the grapheme count is unavailable. Edited text stays local. |
| `<motion mode="velocity" points={[[0,4],[8,-4]]} />` | Scrub two linked graphs to compare displacement with distance. Use 2–12 linearly connected samples of position in meters or velocity in m/s. Times must increase by at least 0.001 seconds and stay within 0–10,000 seconds. Absolute readings cannot exceed 10,000. Arrow keys stop at reversals and corners. |
| `<lineage records={[["A",12],["B",8]]} matches={[["A","red"],["A","blue"],["B","red"]]} />` | Trace the inner join by exact key. Count each match or each matched record once. Replace the inputs by pasting two tab-separated grids with headers. Duplicate labels count separately. Records require unique keys and integer amounts up to one billion in magnitude. Each input takes up to 128 rows. Omit both inputs for the example. |
| `<equation original="2(x+3)=10" attempt="2x+3=10" />` | Enter a step and compare its exact solution set with the original. An optional example shows where the equations disagree. Use at most 256 characters per line, one variable `x`, parentheses and rational constants. Only divide by nonzero constants. |
| `<traces before="old@2" after="new@1" />` | Select changed, matching, missing or added fields. Match by operation, attempt and field path. Use two approved recordings or two literal arrays of `[operation, attempt, path, value]`. Keep attempts from 1 through 9999 and at most 128 fields per run. Values can be strings, finite numbers, booleans or null. A difference alone cannot establish a cause. |
| `<edits original="Ship Fri" changes={[["Ship","Send"],["Fri","Friday"]]} />` | Select independent replacements and copy the complete revision. Use `source="draft@3"` instead of `original` for an approved exact original. For repeated text use `[find, replacement, occurrence]` counting from 1. A change can also be an object with `find`, `replacement` and optional `occurrence` fields. The renderer checks all selected changes against the same original. Ambiguous, stale and overlapping edits prevent copying. |
| `<regions before="page@1" after="page@2" boxes={[["Save",65,15,20,10]]} />` | Inspect named areas of the first image. Give left, top, width and height in percentages. Supply one image or compare two. A wipe requires matching dimensions, viewport, crop origin, scale and scroll. Otherwise the captures appear separately. |
| `<slice offset={1.25} />` | Move the plane x + y + z = offset through a unit cube. The offset runs from 0 through 3 and defaults to 1.5. Drag the solid or use the arrow keys to turn it. Home resets the view. The face beside it keeps its true shape. Moving the plane shows its perpendicular distance from the initial cut. |
| `<solid vertices={[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]} plane={[0,0,1,0.5]} />` | Rotate a convex polyhedron by dragging or using the arrow keys. Home resets the camera. Supply 4–12 points. The renderer takes their convex hull, so interior points and duplicates add no edges. An optional affine `matrix` has three rows of four numbers each. Multiply by the column [x,y,z,1] to get the transformed point. The optional `plane` [a,b,c,d] cuts the transformed hull at ax + by + cz = d. Bind d or matrix entries to a range to move them. The true section and its approximate area stay fixed during rotation. All entries must be within ±10,000 and the normal must have length at least 10⁻⁸. Very close points may merge due to numerical tolerance. |
| `<counterexample operation="take" limit={2} length={3} />` | Compare filtering visible records before and after taking or dropping a prefix. Use the built-in controls to change the operation, prefix size and maximum list length (both numbers range from 0 to 8). Set `sample="AVV"` to start with archived, visible, visible. The sample must fit the initial search length. A supplied or edited list stays selected while in range and returns when the search expands again. Browsing another result replaces it. Agreement applies only to the displayed search. |
| `<balance total={90} unit="min" terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,15]]} />` | Choose which term or total may move, or keep all inputs fixed to see the shortfall. Supply 2–8 distinct `[name, count, amount]` terms with positive integer counts up to 10,000 and nonnegative integer amounts and total up to one billion. The menu starts on the first term. Set `solveFor={selectedTerm}` to replace the menu with a binding to an exact term name. Switching terms preserves edits. The result uses a decimal when exact within four places and a reduced fraction otherwise. |

### Supply evidence to one answer

Chat accepts a `sources(messageId, block)` function. Return a stable `AnswerUiSources` map containing only the evidence this particular block may display. Use a fresh map on change or revocation. Never resolve an arbitrary URL or file path from generated text. Keys use `name@revision` with letters, digits, underscores, dots and hyphens. A missing key leaves the evidence unavailable.

```ts
import { answerUi, type AnswerUiSources } from '@threadplane/answer-ui/react/chat';

const evidence: AnswerUiSources = new Map([
  ['draft@3', { kind: 'text', text: 'Ship Fri\n' }],
]);

const slot = answerUi({
  sources: (id, index) => id === 'review' && index === 0 ? evidence : undefined,
});
```

For Angular import from `@threadplane/answer-ui/angular/chat`. On a standalone block or view, pass the map in `components.sources`. For recordings use `{ kind: 'trace', fields }` with the tuple format above. An image grant supplies `{ kind: 'image', blob, alt, width, height, scale, viewport, crop, scrollX, scrollY }`. Provide a decoded-size checked PNG, JPEG or WebP Blob, its pixel dimensions, pixels per CSS pixel, viewport size and crop origin as pairs in CSS pixels, and scroll offsets in CSS pixels. The browser must allow `blob:` for images. Object URLs are released on replacement or removal.

Only the renderer reads these grants. Local edits stay in the mounted view. A block containing `lineage`, `equation`, `edits`, `regions` or `traces` is excluded from optional follow-up settings, even if a later frame hides the tool. Text and data written in the assistant message itself remain part of the conversation.

### Streaming rows

The stock renderers use `@pretable/core` for data tables and cell boards. Markdown starts with accessible HTML and connects to Pretable on mount. A `grid` that arranges arbitrary child controls is a layout container. To retain identity while reordering table rows, pass one distinct string in `rowKeys` for each row. A string `mark` then refers to the key and a numeric mark still refers to a position. `onMark` receives the current zero-based row position.

## When a change is undone

An answer can refuse a change that leads to something it cannot draw. The control then goes back, and the ready-made blocks say so beside it, in chat and outside it: "That doesn't work here, so it went back to 40." The text floats beside the control, so nothing on the page moves. It goes away after the next change that works or after about six seconds. A screen reader hears it once, when the person stops.

| Label | Said when | Placeholder |
| --- | --- | --- |
| `wentBack` | A slider or number field went back to a number | `{value}` |
| `undone` | Any other control's change was undone, or the control shows its value in the answer's own words | |
| `conflict` | Another control has to change first | `{other}`, its label |
| `stopped` | A clock reached a step that cannot be drawn. Said by the last button or checkbox used, or below the answer, once until the clock steps again or its button is pressed again | |

Replace them with `labels`, like the other strings. An empty string says nothing in that case. Nothing is said of a change that no longer applied because the answer had moved on: the control already shows what is true now.

An application that tells people itself passes `notices: false` to `answerUi()`, or `notices` on `<AnswerUiBlock>` and `<tp-answer-ui-block>`. `<AnswerUiView>` and `<tp-answer-ui-view>` say nothing unless you pass them `rejection`.

## Choose a worker policy

### In stock chat and the ready-made block

`options.workers` on `answerUi()`, `<AnswerUiBlock>`, `<tp-answer-ui-block>` and the headless bindings selects the policy. The type is `WorkerPolicy`.

| `workers` | Workers | Behavior |
| --- | --- | --- |
| `'managed'` | One per block that is on screen or drawing | The default of the two chat registrations. A block draws wherever it mounts. About 400 ms after it left the screen, or drew off screen, its guest state is saved in memory and its worker is released. Scrolling back, an edit or more streamed source restores the same state in a new worker. |
| `'visible'` | One per block in view, with a grace period | For long transcripts. A new block waits for its first intersection before starting a worker. After about 400 ms off screen it releases the worker and saves its state. A suspended block can receive revisions without waking up to draw them. |
| `'always'` | One per block until it unmounts | The default of `<AnswerUiBlock>`, `<tp-answer-ui-block>` and the bindings. Scrolling never releases the worker, so the cost grows with every block in the transcript. A page in a background tab releases it after about 400 ms and restores the same state on return. |
| `'pooled'` | Two shared by every block of the page | The least memory. Blocks on one worker share a failure boundary: a guest that stalls delays its neighbors, and a lost worker fails the block it was running. While blocks share a worker the page waits 1.5 seconds for a reply instead of 5, so a failed edit has less time to be undone and may end its block. Opt in. |

```ts
const answers = answerUi({ options: { workers: 'always' } });
```

Under `'managed'`, `'visible'` and `'pooled'` each ready-made block watches its own element. Headless bindings need a `target` (an element, or a function that returns one). Give it space in the layout even while loading. Without a target or `IntersectionObserver` the runtime assumes the block is visible. An explicit `pool` supplies your own workers. Suspended state lives in memory for the mounted block. A reload, or a row that chat unmounts, starts the block again from its authored defaults under every policy.

The stream, compiler, programs and last frame can still consume resources while a worker sleeps. For a long thread, page older messages and limit concurrent streams. Avoid waiting for every block to be ready before showing the transcript. Under `'visible'` a hidden block could wait indefinitely.

Measured on the example chats in Chromium 145 on one machine, with 20 answers and 21 blocks on the page: `'always'` kept 21 workers and took about 150 MiB more than the same transcript in plain Markdown. `'managed'` kept 2 workers and took 13 to 40 MiB more. A reload draws every block again, so memory peaks for some seconds under `'managed'` too.

### With `createAnswerUi`

Start with dedicated workers. They share the compiled engine when supported and instantiate separate memory. Offscreen answers release their guest after a 400 ms grace period and replay from numeric state when visible. Keep the returned handle until the card is removed, then call `dispose()`. State stays in memory for that session.

For answers that can share an event loop and Wasm memory, use `createWorkerPool({size: 2, idleMs: 10000})` and pass `pool` to each `createAnswerUi` call. Each answer still has its own QuickJS runtime, globals, state and limits. A stall delays neighbors on the same worker. On worker loss the in-flight answer fails. Healthy neighbors can replay once from validated state and queued edits. A failed replay terminates that session. Dispose all answers before disposing their pool. Set `compact: true` on a dedicated answer or on its pool to try the experimental 8 MiB variant. Where a browser cannot share a compiled module, each worker compiles its own.

### Observe a binding

In this checkout, `'visible'` and `onEvent` are additions since 0.5.0-rc.6. Check the installed declarations before opting in. Create the registration once. Import `answerUi` from the Angular or React chat entry point.

```ts
const counts = new Map<string, number>();
const answers = answerUi({
  options: {
    workers: 'visible',
    onEvent(event) {
      const key = event.type === 'error' ? event.code : event.type;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    },
  },
});
```

Each attempt sends `start`, then reports `first-frame` when it receives its first frame and `ready` once it has drawn the final revision. A block can suspend and restore more than once (`suspended`, `restoring`). Failure sends `error` with a bounded `code`. Failure, retry and removal end the attempt with `disposed`. An interrupted attempt may never produce a frame. Events are delivered in microtasks and listener failures are ignored.

`elapsedMs` counts from the start of this attempt, including any wait for visibility. Use it for a first-frame histogram. Measure browser paint and worker counts separately. The callback receives no content or identifiers. Aggregate by release and worker policy. Exclude message IDs, URLs, labels, values, raw errors and console output from telemetry.

## Roll back an integration

1. Disable execution in every mounted chat, including popups and sidebars. Set `generativeUi={{ answerUi: false }}` on React's `<Chat>` or `[answerUi]="false"` on Angular's `<chat>`. This removes active blocks, including those a reader ran from history. Late chunks and saved fences remain readable as code. Already downloaded scripts stay in the browser.
2. Stop including Answer UI instructions on the server. Cancel pending runs, tool work and timers separately. Pass `null` as the source to a headless binding or call `dispose()` on a low-level handle. Dispose a host-owned pool after its last consumer. Confirm active controls disappear, late chunks stay inert and plain Markdown still streams.
3. Restore the last tested application build and lockfile together. Keep versioned assets for open tabs. Match the generated instructions, compiler, runtime, worker and Wasm files from one release. Smoke-test Markdown and any A2UI or JSON Render integrations with Answer UI disabled. Check the network panel in a fresh session for unexpected engine downloads.
4. Re-enable for a small group in fresh chat sessions. By default previously saved assistant blocks wait for **Run**. A session can remember replies it saw arrive or ran earlier. A custom `accepts` replaces that rule, so authorize by trusted provenance. Check one new streamed block and reopen its thread before expanding access.

Keep Markdown as the durable record. Current chat accepts up to four blocks in an assistant message of at most 65,536 UTF-16 code units. Both `answer-ui-v1` and its old name `threadplane-ui-v1` follow the same policy. Unknown versions such as `answer-ui-v2` stay code. Recompile trusted saved source with the matching compiler. Avoid carrying bytecode, in-memory snapshots or edited values across releases. Only install programs from your own compiler over an authenticated channel.

## View items

A `view` node holds `items`, a flat list in reading order. `depth` gives the nesting: an item's children are the items after it with a greater depth. The place of an item in the list, from zero, is `i` below, and `n` is the place of the node in the frame. `ViewItem` is the exported type.

| `tag` | What it holds | What to send with `input(n, …)` |
| --- | --- | --- |
| `input`, `type` `range` or `number` | `label`, `min`, `max`, `step`, `value`, for a range sometimes `display`, the value in words, and for a number sometimes `enter` | `viewChange(i, value)`, and `viewEnter(i)` on Enter if `enter` is set |
| `input`, `type` `checkbox` | `label`, `checked` | `viewChange(i, checked)` |
| `input`, `type` `text` | `label`, its words in `text`, `maxLength`, `enter` | `viewText(i, text)`, and `viewEnter(i)` on Enter if `enter` is set |
| `input`, `type` `time` | `label`, and a time of day in `value`, `min` and `max` as whole minutes after midnight, 0 to 1439. Sometimes `step`, in minutes | `viewChange(i, minutes)` |
| `select`, `choice` | `label`, `options`, and in `value` the place of the choice in `options`, or -1 for none | `viewChange(i, place)` |
| `button` | `text`, `label`, `pressed` | `i + 1` |
| `metric` | `label`, and the formatted result in `text`. Sometimes a `tone` of `good`, `warn`, `bad` or `info` for the result, and a `detail` of up to 240 characters | |
| `text` | `text`, `size`, `tone`. Sometimes `weight` as `bold`, and `code` for the face of code with every space kept | |
| `note` | `text`, a `tone` of `info`, `good`, `warn` or `bad`, and sometimes a `label` | |
| `badge` | Up to 80 characters of `text`, and a `tone` as for a note | |
| `facts` | `label`, and up to 32 `rows` of a name and a value | |
| `stack`, `row`, `grid` | Their children, and for a grid `columns` | |
| `details` | `label`, its children, and `open` if it starts open | |
| `box` | Its children, `fill` and `label`. With `press` also `pressed` | `i + 1` if `press` is set |
| `table` | `label`, `head`, `rows` and optional `rowKeys`. Sometimes `strong`, the places of the columns that stand out, `marks`, the places of the rows to point out, and `tones`, the cells that say what they mean, as `[row, column, tone]` | `viewChart(i, 0, row)` if `scrub` is set |
| `chart` | `kind`, `label`, `unit`, `labels`, `series` as `[name, values]` pairs, `mark`, `total` | `viewChart(i, position, value)` if `change` is set, `viewChart(i, 0, place)` if `scrub` is set |
| `solid` | `vertices`, optional `matrix`, `plane` and `label`. See [local tools](#local-tools-and-source-references) for the coordinate system. | Orbit the camera locally. |
| `frames` | `calls` in caller order, optional `label`, and `mark` for the selected frame when the stack has calls | `viewChart(i, 0, place)` if `scrub` is set |
| `code` | `lines`, one text each, and sometimes `label` and `language`. One line can be very long: say what you leave out of it, and copy all of it. `mark`, `add`, `remove` and `skip` are places in `lines` from 1, in rising order, whatever number is shown, and no line is in both `add` and `remove`. A run of lines in `skip` is one gap that says how many there are, and a line in it that changed or is marked is shown. Optional `notes` pairs a line position with its explanation, in order and at most once per line. Keep these lines visible and exclude the explanations from Copy. `numbers` says whether lines are numbered, and `start` the number of the first. A line that stays or goes has its number in the old version, and one in `add` has none | |
| `numberline` | `label`, `min`, `max`, optional `unit`, `ticks` as `[at, name]`, `mark` and `interval` as `[low, high, ends]`. A bracket includes the endpoint and a parenthesis excludes it. Keep the axis increasing left to right. | With `scrub`, send `viewChart(i, 0, stepIndex)` as for a timeline. |
| `strip` | Optional `label` and `fractions` as `[name, numerator, denominator]`. Keep the same whole width across rows. | |
| `distribution` | `label`, `kind`, raw `samples`, optional `binStart` and `binWidth` for histograms. See [the JSX tags](#model-authored-jsx) for the bin and quartile conventions. | |
| `tokens` | `label`, and `parts` as `[text, meaning, paint?]`. A part without a meaning is a separator. `mark` is the place of the part pointed out | `viewChart(i, 0, place)` of a part that has a meaning, if `scrub` is set |
| `plot` | `label`, `xTitle`, `yTitle`, and the ends of both axes in `xMin`, `xMax`, `yMin`, `yMax`, each a log axis with `logX` or `logY`. `lines` and `areas` as `[name, points, paint?]`, where a point of a line as `[x, null]` is a gap between two that have a value, `dots` as `[name, x, y, paint?]`, `rules` as `[name, axis, value, paint?]`. `mark` is a place on the x axis and `handle` a point. `gap` is `[from, to, name]`, a bracket at the mark from one line to another: each is a place in `lines` or, counted on after the last of them, in `rules`. `xTicks` and `yTicks` are amounts or `[amount, text]`, in order. With `scrub` there is `slide`, the range of the mark as `[from, to, steps, step?]`, and with `drag` there is `grid`, the same for the handle across and then up, as `[from, to, steps, from, to, steps]` and then, where one of the two has a step, both of them with 0 for none | `viewChart(i, 0, step)` if `scrub` is set, `viewChart(i, 1, stepAcross + 10000 * stepUp)` if `drag` is set. Steps count from 0 at `from` |
| `graph` | `label`, `nodes` as `[text, paint]` with an empty paint for none, `edges` as `[from, to, text]` by the places of their nodes, a `layout` of `tree`, `flow`, `ring`, `line` or `stack`, `directed` when it is `false`, and `marked`, the places of the nodes pointed out, in the order of a path | `viewChart(i, 0, node)` if `press` is set |
| `sequence` | `label`, `actors`, and `messages` as `[from, to, text, kind]` by the places of their actors, with a kind of `reply`, `note` or none. `mark` is the place of the message it has come to | `viewChart(i, 0, message)` if `scrub` is set |
| `meter` | `label`, a `kind` of `bar`, `dial` or `stack`, `min`, `max`, `value`, and sometimes `unit` and `display`, the value in words. `zones` as `[from, to, paint]`, `marks` as `[at, text, paint?]`, and for a stack `parts` as `[name, amount, paint?]` | |
| `timeline` | `label`, `min`, `max`, and `spans` as `[name, from, to, paint, detail?]`. A span that ends where it begins is a moment, and spans of one name share a row. Sometimes `unit`, `ticks` as `[at, text?]`, and a `format` of `clock`, for minutes after midnight, `duration`, for seconds, or `date`, for days from 1970-01-01, where a time of day is a part of a day. `mark` is a place on the axis, and with `scrub` it moves by `step` | `viewChart(i, 0, n)` if `scrub` is set, with `n` the number of the step: 0 at `min`, one more for every `step`, and the last one at `max` |
| `formula` | `lines`, one formula each as plain typing or LaTeX, sometimes a `label`, and `mark`, the place of the line pointed out | |
| `steps` | `label`, `items` as `[text, detail]`, `mark`, the place of the current step, and `done`, true or false for each step | `viewChart(i, step, 1)` to tick a step and `viewChart(i, step, 0)` to clear it if `change` is set, `viewChart(i, 0, step)` if `scrub` is set |
| `map` | `label`, and what is on it, seen from above with north up. A place is `x` east and `y` north of the origin, in the `unit` if it has one, and a bearing is in degrees clockwise from north. `places` as `[name, x, y, kind, heading?]` with a kind of `airport`, `vor`, `fix`, `aircraft`, `point` or `tower`. `tracks` as `[label, points, style, paint?]` with a style of `solid`, `dash` or `ghost`, each point `[x, y]`, or `[x, y, sweep]` for the end of an arc that turns `sweep` degrees, to the right above zero. `rings` as `[x, y, radius, label, paint?]`, `arcs` and `sectors` as `[x, y, radius, from, to, label, paint?]`, `rays` as `[x, y, bearing, length, label, paint?]`, `runways` as `[x, y, heading, length, number]` with a length of 0 where it is not known, and `wind` as `[from, speed, unit]`. `windNote` is the words for a wind that those three do not say in full, and draws in place of them. A wind with no direction, such as a variable one, has only a `windNote`. `span` and `center` say how much of it to show. With `drag`, `move` is the place in `places` of the one the reader moves, and `step` how far one step of its range is | `viewChart(i, 1, bearing + 10000 * n)` if `drag` is set, for a bearing from the origin in whole degrees, from 0 to 359, and a range of `n` steps |
| `cells` | `rows` as `[name, cells]`, the name `''` for none, and each cell as `[text, caption?, paint?]`. A cell with no text is empty. Sometimes `label`, `index`, the number over the first cell or a name for each, `reverse` when those numbers count down, `columns`, how many cells make a line, `group`, a gap after every so many, and `ring` when the last cell is followed by the first. `pointers` as `[row, at, name, paint?]`, where `at` can be one place before the row or past it, `spans` as `[row, from, to, name, paint?]` with both ends included, and `mark`, `dim` and `hatch`, each a list of cells in rising order, counted through all rows from 0 | `viewChart(i, 0, cell)` if `press` is set, the cell counted the same way |
| `compass` | `label`, `up`, the bearing at the top, and any of `needles` as `[bearing, text, paint, style]` with a style of `solid`, `dash` or `ghost`, `sectors` as `[from, to, text, paint]`, clockwise, with `to` above `from` and an empty paint for none, `winds` as `[from, text]`, `windNote`, the words for a wind that has no direction and so no arrow, and `strips`, runways as `[heading, number, numberOfTheOtherEnd]`. `parts`, with their `unit`, are the first wind at each end of the strips in order, as `[number, head, cross]`, or `[number, head, cross, gust]` where the wind has gusts: `head` is below 0 for a wind from behind, `cross` for one from the left, and `gust` is the crosswind of a gust, from the same side as `cross` and no less. `limit` is the most crosswind, which an end keeps to by its `gust` where it has one, and `mark` the end to point out, counted from 0 through the strips, two for each. `gap` when the angle between the first two needles is marked. With `change` the reader turns the first needle by `step` degrees | `viewChart(i, 0, n)` if `change` is set, with `n` the number of the step from north: the bearing is `n * step`, below 360 |
| `vectors` | `label`, sometimes `unit`, and `arrows` as `[name, bearing, length, paint, sense]`. A sense of `from` says where a thing comes from, as a wind does, and that arrow points the other way. `sum`, when they are tail to head: what they add up to, in words. `resolve`, a bearing, with `parts` as `[along, across]`: what the first arrow comes to along that bearing and across it, in words. `angle`, the whole degrees to mark between the first arrow and the sum, or else the second arrow. `north` when it is `false` and up is no bearing. With `drag` the reader moves the head of the first arrow by `step` degrees and by `lengthStep` | `viewChart(i, 1, nx + 10000 * ny)` if `drag` is set: the bearing is `nx * step`, below 360, and the length `ny * lengthStep`, with `ny` from 1 to 9999 |
| `runway` | `label`, `length` and `unit`. Every distance is from the near end of the pavement. Sometimes `ends`, the number at each end, `spans` as `[from, to, name, paint]`, `marks` as `[at, text, paint?]`, `displaced`, how far the landing threshold is along it, `stopway` and `clearway` beyond the far end, `holdShort`, and `thirds`, a condition code from 0 to 6 for each third. `remaining` when what is left after the last span is said, and `margin` for how much of it is enough: a share of the distance used up to 1, and a distance above that. `from` is `threshold` when the reader counts from the displaced threshold. `mark` is where the aircraft is, and with `scrub` it moves by `step` | `viewChart(i, 0, n)` if `scrub` is set, with `n` the number of the step: 0 at the near end, one more for every `step`, counted from the threshold when `from` is set, and the last one at the end of the runway and its stopway |
| `player` | `label`, `step`, the step it is at from 0, `count`, how many there are, and sometimes `captions`, a text for each step, `play`, the milliseconds a step shows while it plays, and `loop` when the first step follows the last. `change` is always set | `viewChart(i, 0, step)` |
| `svg` and its shapes | Their numbers, `fill` and `stroke` as [paint tokens](#model-authored-jsx) | See [Direct manipulation](#direct-manipulation) |
| `g` | Its children, and where it puts them: `x`, `y`, `rotate` in degrees about `cx` and `cy`, `scale` and `opacity` | |
| `path` | `d`, checked and in one form: each step with its letter and one space between its numbers. `fill`, `stroke` | |
| `arc` | `cx`, `cy`, `r`, and `from` and `to` in degrees, clockwise from the top. `to` is below `from` when it runs back | |
| Any shape, and `text` in a drawing | `opacity`, and on a shape `dash`, the length of a dash, above zero and as small as numbers get. A browser draws every dash, so make those of a long line longer where they would be thousands. A `line`, `polyline`, `path` or `arc` can have `arrow` (`start`, `end` or `both`) and `cap` (`round`). Text can have `anchor`, `rotate` and `weight` | |

Any control can be `disabled`. A `choice` is a select with few options: draw it as radio buttons side by side, and as a select where they are more than five or do not fit on one line. Draw `details` as a disclosure, closed unless `open` is set, and leave it as the reader left it afterwards: `open` changes only when the answer opens or closes it. A `note` is a callout and no alert, so announce nothing when one arrives. The `marks` of a table are in rising order and its `tones` row by row, at most 64 of each, and every place is inside the table. Show a marked row with more than a color and say it to assistive technology, as with `aria-current`. With `scrub` every row takes a press, which sends the place of the row whether it is marked or not: put a button in the first cell and say there whether the row is marked. Give a cell or a metric with a `tone` a sign as well as the color, with the name of the tone for those who cannot see it. Show a `time` in a native time field as `HH:MM`, send nothing while the field is empty, and send only whole minutes from `min` to `max`. A shape or a box with `press` is a button. Draw such a box as one `<button>` around its children, which are never controls, charts or tables. Name it by its `label` and the text inside it. Import the `view…` functions and `ViewItem` from `/react` or `/angular`. They bring nothing else into the first download there.

The following tags each draw one thing and have no children. They include `solid`, `frames`, `code`, `numberline`, `strip`, `distribution`, `tokens`, `plot`, `graph`, `sequence`, `meter`, `timeline`, `formula`, `steps`, `map`, `cells`, `compass`, `vectors`, `runway` and `player`. Some of their fields share a name with a field of another tag and hold something else. `mark` is a list of lines in `code`, a point on a `numberline`, a list of cells in `cells`, one end of a runway in a `compass`, and where the aircraft is on a `runway`. `marks` are named places in a `meter` and on a `runway`. `lines` are texts in `code` and `formula` and series in a `plot`. `parts` are those of a string in `tokens`, of a total in a `meter`, of the wind at each runway end in a `compass`, and the two words of `vectors`. `rows` are rows of cells in `cells`. `spans` are `[name, from, to, …]` in a `timeline`, `[row, from, to, name]` in `cells` and `[from, to, name, paint]` on a `runway`. `sectors` are wedges around a point in a `map` and parts of the rose in a `compass`. `step` is how far a control goes at a time, and in a `player` the step it is at. `from` is `threshold` on a `runway`. Read them by the tag.

A mark that a person moves travels as the number of a step, never as an amount, so it is exact on any axis. On a timeline or number line the step of a place is `Math.round((place - min) / step)`, and `max` is the last one however far it is from the one before. The `slide` and `grid` of a plot hold how many steps there are between their ends, evenly spaced, and on a log axis evenly spaced in the logarithm. Where they have a step as well, step 0 is the first end, the last step is the other, and step `n` between them is at `(Math.floor(from / step) + n) * step`. The needle of a `compass` is at step `Math.round(bearing / step)`, and at 0 where that would be a full turn. The aircraft on a `runway` is at step 0 at the near end, at the last step at the far end of the pavement and its stopway, and between them at `Math.round((place - start) / step)`, where `start` is the near end, or with `from` the last place at or before it that is a whole number of steps from the threshold. The head of the first arrow of `vectors` and the aircraft of a `map` move two ways and travel as two numbers in one, as the handle of a plot does. Everything in these tags is from 0: places, rows, cells, steps and messages. Only the lines of `code` count from 1, as a listing does.

A `player` uses a timer in the renderer. Play sends one step at a time and waits for the frame showing that step. Playback stops at the last step unless looping, when the reader uses another player control, or when the view is disabled or removed. Hiding the page also stops playback. In browsers with `IntersectionObserver`, scrolling the entire answer out of view stops it so the timer cannot keep waking a suspended worker. Press Play to resume from the current step. Readers who prefer reduced motion advance one step per press. Give each tag an accessible description of the information it displays, as the supplied renderer does.

### Implement a host renderer

Numbers in a frame are finite and go up to 1e100 on either side of zero, and two limits can be a rounding error apart. Nothing stops a loop on the page's own thread, so cut a line to the axes before you go along it, and end every loop by a count.

Treat frames as immutable. Use the place of a node as its key. Unchanged nodes keep their identity across ordinary edits, which suits React memoization and Angular OnPush. Bind labels, cells and values as text, never as HTML.

The index is stable within an answer even when the label changes. If a queued value is no longer available or the selected option changed meaning, the client drops that edit. If changing one control leaves a dependent slider or select outside its valid range, the runtime restores the prior state. It sends a fresh reference for the affected control so your renderer can reset the native draft even when its committed value stayed the same.

In a JSX answer, a limit that passes a dependent value moves that value through its own handler, so every formula follows. An edit that leads to something that cannot be drawn is undone and reported as `constraint` without a `conflictIndex`.

Use `onInputRejected` after `onFrame` to show guidance. For `constraint`, `index` names the node and, in a view, `item` the place of the control in the frame just delivered. Use `conflictIndex`, when it is present, to name the control to adjust first. For `stale-input`, the answer changed first and the control already shows its new state. `clock-stopped` has no `index`: a clock reached a step that cannot be drawn and stands still until the next accepted edit. It is reported once, until that clock steps again or its button is pressed again. The answer remains usable. A terminal `onError` receives a code and the last committed revision. Disable stale controls and start a new answer to retry. Invalid component shapes, malformed worker replies and failed replay remain terminal.

| Node     | Data and behavior                                                                         |
| -------- | ----------------------------------------------------------------------------------------- |
| slider   | Integer value between min and max, inclusive                                              |
| button   | Hook answer only. Render the label, honor disabled and send input(index, 1) on press     |
| select   | Integer index into 2–12 distinct options                                                  |
| toggle   | Integer 0 or 1                                                                            |
| metric   | Label and formatted string                                                                |
| chart    | Bar or line, title, unit and 2–24 label/number pairs                                      |
| table    | 1–64 pairs of strings                                                                     |
| text     | Plain string                                                                              |
| view     | Model-authored JSX. Render the bounded list of primitives and dispatch item presses         |
| resource | Named query, 0–8 integer arguments, optional dependencies, debounce and refresh intervals |
| command  | Named action bound to a resource                                                          |
| timer    | Countdown attached to a command receipt                                                   |

The `:::logic` language uses up to four finite numbers for state. It permits constants, computation over earlier bindings, arrays, arithmetic, comparisons, conditionals and selected Math and formatting operations. Each region has one stack of 1–32 components and at most 65,536 UTF-16 code units. Start a new answer to replace or reorder components.

## Source and lifecycle

Both bindings accept an endpoint URL, a trusted array of compiler programs, or a function that returns a fresh `Response` for every attempt. For a POST, pass a stable function such as `signal => fetch('/quote', {method: 'POST', signal})`. Forward the abort signal so retry and teardown can stop the request. In React, keep arrays, request functions and custom runtime loaders stable across renders. A new identity starts a new answer. Pass `null` for an idle answer.

Use `status` for loading, streaming, ready and error states. Ready means the guest acknowledged the final frame. `phase` tracks the worker separately, including suspension. `frame`, `status`, `phase`, `error` and `rejection` are readonly signals in Angular. In React they are snapshot values. `retry()` restarts with the original source and fresh state. On a terminal error, disable any retained controls or show a fallback. `error.code` says what can help:

- `runtime-unavailable`: a file of the package did not load. Offer to reload the page.
- `source-refused`: the program of a message part does not compile. `retry()` fails the same way, so show a sentence. A new version of the part starts by itself.
- `source-failed`: the request or the stream failed, or the block did not finish. Offer `retry()`, but not for a part whose `phase` is `incomplete`. A block from `fromAgentMessage` that does not compile has this code too, because `retry()` reads the message again and may find a corrected one.
- `timeout`, `worker-failed`, `guest-failed` and any other: the answer stopped. Offer `retry()`.

A rejection is recoverable and leaves the answer active. It stays until the answer draws the next edit. The ticks of a clock do not clear it.

For dependent controls, reset the native draft on a new node reference even if the primitive value is unchanged. For a long thread pass a visible `target` element. `options.workers` selects the worker policy without either; see [Choose a worker policy](#choose-a-worker-policy). If you supply a pool, create it from the same runtime module used by the binding. A custom `loadRuntime` can be called more than once, first to prepare the engine when a block opens, so return the same module each time. The owner disposes the pool after all consumers unmount.

## Model-authored JSX

This is the language of a block in a message, without the `:::` lines, and of a standalone answer, with them. The model assembles components from smaller pieces.

```jsx
function Counter({ value, increment }) {
  return (
    <row>
      <text>{value} points</text>
      <button onPress={increment}>Score</button>
    </row>
  )
}
function Answer() {
  const [points, setPoints] = useState(0)
  const remaining = 10 - points
  return (
    <stack>
      <Counter value={points} increment={() => setPoints(n => Math.min(10, n + 1))} />
      <text>{remaining} to go</text>
    </stack>
  )
}
```

Define named components in dependency order using destructured props. Components can receive callbacks and nested `children`. Keep hooks in the final parameterless `Answer` function. Its return value is a plain `stack` containing 1–32 direct elements, or a single element of another kind, which counts as the one element of a stack. Each element is an independent revision and update boundary. Use one complete child per line for early interaction. Multiline children can stream as soon as their closing tag ends a line. The compiler validates the whole program at its end. A first frame can be interactive even if the final source later fails validation. Always require successful stream completion.

The compiler accepts a subset of ECMAScript 2020 plus JSX. Pure file-level functions may take ordinary arguments and call earlier functions. Put them before their callers. Components start with a capital letter. File helpers cannot own state or effects. A constant can take a list or a record apart, inside `Answer` and inside functions: `const [name, size] = states[step]`, `const {label, price = 0} = plan`, with places left out, defaults and lists in lists. Only a constant takes the rest of a list, as in `const [first, ...rest] = list`. A record is taken apart field by field. A function given to a constant may call itself, as in `const height = (n) => n ? 1 + height(n - 1) : 0`. A name of the program comes before the same name of the language, so a constant can be called `clock`, `Math` or `addDays`. Only `useState` and `useEffect` cannot be used as names. Use numeric indexing, permitted array methods and expressions instead of mutation, loops, dynamic property lookup or browser globals.

The compiler accepts two slips of a model and repairs them: missing parentheses around the function given to a list method between braces or brackets, as in `{items.map x => <text>{x}</text>}`, if it is on one line and has one parameter without parentheses of its own, and a missing `)` that closes `return (` at the end of `Answer`. The repaired program passes the same checks as any other. Other JSX tools refuse both, so do not expect them to read every source that runs here.

JSX calculations support ES2020 `Math` constants and methods except `Math.random`. Angles are in radians. `Math.ceil` overlooks rounding noise: `Math.ceil(2.4 * 1.8 / (0.3 * 0.6))` is 24, where JavaScript gives 25. Numeric `.toString(radix)` runs in the guest. `.toLocaleString("en-US", {style, currency, minimumFractionDigits, maximumFractionDigits, maximumSignificantDigits, minimumIntegerDigits, notation, signDisplay, useGrouping})` writes English numbers, whatever locale is named. Any other option is refused. For a new sequence use `Array(n).fill(value)` or `Array.from({length: n}, (_, i) => i)`. The guest checks that the length is an integer from 0 through 512 before allocating. Existing arrays cannot be mutated with `.fill`. A list made in the same function, such as `const next = list.slice()`, takes `next[i] = value` and `next.push(value)` as statements; state, props and lists from another function do not. `Boolean`, `String` and `Number` also work as the function of a list method, as in `.filter(Boolean)`. `.replace` and `.replaceAll` take texts, not regular expressions. `addDays("2026-08-23", 90)` gives `"2026-11-21"`, and `daysBetween("2026-08-23", "2026-11-21")` gives 90. Both also take a time, as in `"2026-08-23T09:30"`, and count part of a day as a fraction. There are no time zones. A day past the end of its month, such as `"2026-02-31"`, is the last day of it. A date that cannot be read is refused with a message that quotes it. The separate limits on saved state, drawing points and view items still apply. A read-only binding may omit the setter, as in `const [value] = useState(0)`.

| Primitive | Contract |
| --- | --- |
| `row`, `stack` | Horizontal layout and vertical layout. No attributes. |
| `solid` | A rotatable 3D convex hull and optional plane section. See [local tools](#local-tools-and-source-references). |
| `frames` | An authored call stack snapshot. Give `calls` as up to 16 [name, line, locals] entries, outermost first. Line numbers run from 1 to 1,000,000. Use up to 12 [name, value] pairs per call with distinct variable names. Names hold 1–80 characters, values are strings up to 256 characters, finite numbers, booleans or null. The last call is active. An empty array ends the trace. Optional `label`, `mark` (zero-based, defaults to the active call) and `onMark` to inspect a caller. Use a `player` step to choose the snapshot, then bind the selected line to `code`. The listing stays inert. |
| `box` | A padded vertical card with an optional `fill` and `label`. An empty card without `fill` or `onPress` shows its label. For a visible caption beside other content use a `text` child. With a zero-argument `onPress` all of it is one button, and it can take boolean `pressed` and `disabled`. A box that holds a control, a chart or a table stays a plain card and its `onPress` is dropped. So does one that holds a `code`, which has a button of its own, or a `plot`, `graph`, `sequence` or `formula`, which can scroll in a box of their own, or any standalone tag with a handler. |
| `text` | String or numeric children. Use `<text>{count}</text>` to keep zero visible. A bare numeric zero in a layout is omitted, including the result of `count && …`. Optional `tone`, `size` (small or large), `weight="bold"` and `code`, which sets the words in the face of code and keeps every space. Inside SVG supply `x` and `y`: `y` is the line the letters stand on, so about 4 more than the middle of a shape centers them in it. A `tone` of `#rrggbb` in a `box` whose `fill` is `#rrggbb` too, or on a shape with such a fill, is drawn exactly as written, to show the pair. Anywhere else the page picks a color that reads well. In a drawing, words inside one filled shape take the color that reads on it, and have an outline only where a line or an edge crosses them. A `tone` keeps its color there on a pale fill or a `#rrggbb` one, and a `#rrggbb` tone that cannot be read on the page turns black or white. |
| `grid` | Integer `columns` from 1 to 8, or up to 12 for plain text and noninteractive tiles. Place children in row order. |
| `button` | Nonempty caption and a zero-argument `onPress` callback. Optional `label`, boolean `disabled` and boolean `pressed` for toggle buttons. |
| `input` | A self-closing element with a stable `label`, `onChange`, optional boolean `disabled` and `type="range"`, `type="number"`, `type="checkbox"`, `type="text"` or `type="time"`. |
| `select` | A `label`, `options` as a list of strings, the chosen `value` and an `onChange` that receives the new one. A number among text options is a position. A value that is not an option shows as no choice. |
| `choice` | The same as a `select`, for two to five short options. They are buttons side by side, and a select where they do not fit. |
| `note` | A callout. Text children as for `text`, an optional `label` in bold and a `tone`: `info`, `good`, `warn` or `bad`. Without a tone, or with any other, it is `info`. A note without words is not drawn. |
| `badge` | A pill: text children of up to 80 characters and a `tone` as for `note`. Put it in a `row` beside what it is about. |
| `facts` | Names and their values: `rows` as up to 32 `[name, value]` pairs of text or numbers, with an optional `label`. |
| `details` | A disclosure with a `label`. Its children are those of a `stack`. It is closed at first unless it has `open`, and the page keeps what the reader does with it. |
| `metric` | A `label` and a `value`. The first one in an answer is the headline. An optional `unit` of up to 64 characters formats a bare number or numeric string. For example, `value={12} unit="ms"` displays `12 ms`. Formatted text such as `12 ms` is left alone. An optional `tone`, `good`, `warn`, `bad` or `info`, colors the value and puts the sign of the tone before it. Any other tone is none. An optional `detail` is one short line under the value: text or a number, up to 240 characters. A longer value is set smaller to stay beside its label, on a line of the same height. One with no room there goes under the label and stays there while it changes. |
| `table` | `columns` and `rows` of text or numbers, with an optional `label`, which is drawn as its title unless a text or the line of a `details` before it in the block says the same. Up to 8 columns and 64 rows. See [streaming rows](#streaming-rows) for keyed updates. `strong` makes a column stand out without giving it a meaning: a place from 0, the name of the column, or a list of them. `mark` points out rows: a place from 0, a list of places, or the text of the first cell of a row. A place outside the table is none. With `onMark` the reader presses a row and the handler receives its place. A cell written as `[value, tone]` or `{value, tone}` has the color and the sign of that tone, in up to 64 cells of a table. Any other tone is none. |
| `chart` | `kind` `"line"` or `"bar"`, a `label`, an optional `unit`, `labels`, and `values` or up to four named `series`. A `unit` that is a currency, such as `"$"`, `"US$"` or `"€ per month"`, is written as money is: `$26,557`, `-$9.50`. The sign is before the number, there are no cents from 1,000 up, and below that two decimals unless the amount is whole. A price that two decimals would change keeps three figures, and an amount the reader sets keeps its cents. A meter, the axes of a plot and the mark of a timeline do the same. `mark` points out one label: the nearest to the place it gives, or none when that is outside the chart. With `onChange` the reader can move the values of the first series, and with `onMark` the mark, see [direct manipulation](#direct-manipulation). |
| `code` | A listing with line numbers and a Copy button. The code is the text between the tags, written as a template `{\`…\`}` so that braces and line breaks stay, or `lines`, or `value`. Optional `label`, such as a file name, and `language` for the colors. `mark`, `add`, `remove` and `skip` name lines: a number, a list, or a text such as `"3-5, 8"`. They count every line as written, new ones and skipped ones too, from 1, or from `start` where it is given, so with `start={22}` line 24 is the third. All numbers of one listing count the same way. They count from 1 beside a `start` only where more of them are lines that way. The numbers on the page are those of the code the person has: a line that stays or goes keeps its number, so what is said about line 5 of someone's code points at their line 5, and an added line has a plus sign and no number. A listing in the language `diff` takes its numbers from the `@@` line above each piece. `skip` leaves out lines that did not change, with a gap that says how many there are; Copy still copies all lines. Use `notes={[[24,"The loop stops here."]]}` for a short explanation below a line, up to 180 characters. A note keeps its line visible and stays out of copied code. For a trace, bind `mark` and `notes` to the current `player` step. `numbers={false}` leaves the numbers out and `start` gives the first one. Up to 80 lines, and 48,000 characters in all, of which one text holds up to 16,384. A line too long for the page goes on below, further in than it starts, beside its number. Of a line much longer than 600 characters the page draws those and says how many more there are. Copy gives all of it. |
| `numberline` | Compare positions on one axis. Give a `label`, `min`, `max`, optional `unit` and up to 12 `ticks` such as `[[0,"Origin"],[1/3,"One third"]]`. Use `interval={[-3,2,"(]"]}` to exclude −3 and include 2. The default includes both. The axis expands to show supplied points, endpoints and the mark. All positions must stay between −10¹² and 10¹², inclusive, after every edit. For larger distances, convert all positions to a larger unit and name it in `unit`. With `mark`, `step` and `onMark` the reader moves the point by pointer or keyboard and the handler receives its value. Use a positive step for at most 100,000 divisions. The last stop is always the maximum. |
| `strip` | Compare equal wholes with `fractions={[["Half",1,2],["Two quarters",2,4],["Sum",4,4]]}`. Each of up to 24 rows keeps its original denominator from 1 to 10,000. Above 100 parts per whole, the strip shows a continuous fill and labels the exact fraction. A numerator counts whole pieces from zero through four wholes. The whole width stays the same in every row even when a sum passes one whole. |
| `distribution` | Give a `label` and up to 128 raw observations in `values`, each within ±100,000,000 with up to six decimal places. With `kind="histogram"`, set a positive `width` and a `start` at or below the minimum, or let the renderer choose. Each of up to 24 bins includes its lower edge and excludes its upper edge. Empty bins stay visible. With `kind="box"`, quartiles are medians of the two halves excluding an odd middle observation. Whiskers end at the outermost observations within 1.5 interquartile ranges of the box. Other observations appear as outliers. |
| `tokens` | A compact string taken apart: `parts` as up to 40 `[text, meaning]` or `[text, meaning, paint]`, in the order of the string, with an optional `label`. A part with an empty meaning is a separator. Without `onMark` every meaning is listed under the string. With `mark` and `onMark` the reader picks a part, the handler receives its place and only that meaning shows. A part holds up to 600 characters, so that the filler of a line of a log can stay whole, all parts together up to 2,400, and a meaning up to 480. What is longer ends in an ellipsis there, the longest parts first. `mark` can also be the text of a part, which counts before a place where the two are written alike. The string wraps as text does. |
| `plot` | Two numeric axes. A `label`, the names of the axes in `x` and `y`, and any of `lines` and `areas` as `[name, points, paint?]` with points as `[x, y]` pairs, `dots` as `[name, x, y, paint?]` and `rules` as `[name, "x" or "y", value, paint?]`. Up to 12 lines, 6 areas, 12 dots and 8 rules. Lines share 1,536 points, with at most 256 points per line. An axis named `Name (unit)` has its unit after every amount in the row of values, and one named `Cost ($)` has the sign before it. Text in brackets that is not a unit, such as `(typical)`, stays in the name. An axis of years has them as 2005 and not 2,005: one named for a year, or one without a unit whose ticks are all whole numbers from 1500 to 2200. The axes fit what is drawn unless `xMin`, `xMax`, `yMin` or `yMax` say otherwise, and an end that is given has its figure where there is room. A line or an area may go past those ends by any amount, as e^x does, and is cut off there. A number beyond 10¹⁰⁰ either side of zero counts as 10¹⁰⁰, and is written as `over 10¹⁰⁰`. No bracket goes to it. An axis whose ends are a rounding error apart has one figure. `xTicks` and `yTicks` are the only ticks of their axis, up to 24, each a number or `[number, text]`. `logX` or `logY` make an axis logarithmic. With `mark` and `onMark` the reader slides a mark along x and the handler receives its x. A mark that is null or missing then starts at the first place, because the reader needs something to take hold of. Without `onMark` it is not there. A row below the plot has the value of every line there, but for a line whose points all share one x. `gap` as `[from, to, name?]` draws a bracket at the mark between two lines, or a line and a rule across, by their names, with `to` less `from` as the page works it out. Without a mark there is no bracket, and in a gap of one of the lines there is none either. An entry of `lines`, `areas`, `dots`, `rules` or the ticks that is null or false is left out, and so is a dot or a rule whose place is null. Keep a recorded zero as `[x, 0]`. Use `[x, null]` for a missing reading. The line stops at the previous point and resumes at the next. A point between two gaps is a dot. A gap placed at a named x tick between two observations appears in the key unless another part of the same line crosses that coordinate. The readout and keyboard feedback include the tick name at a marked coordinate. At a mark in a gap the row has a dash, and the words for a screen reader say `no value`. In a list of heights alone a null is a gap too. So is a y that is `NaN` or infinite, as `1 / 0` is, an empty text or `"n/a"`, and a record with an x and no y, as long as the line has a value somewhere. A point whose x is null is left out, and so are a corner of an area without its x or its y and a line without any value. Gaps do not split a line into separate series. Where the name has no room on either side of the mark, the difference stands alone. The name of a dot is beside it, or further off with a line to the dot, where it covers no line, edge of an area, dot or other name if there is such a place. Where there is none, a dot at the mark on one of the lines has no name in the picture, as the row gives its value, and neither have the dots at the mark on the other lines. The words for a screen reader have every name. With `handle` as `[x, y]` and `onDrag` the reader moves a point and the handler receives `(x, y)`. `step`, or `stepX` and `stepY`, set how far one step is, and without them it is a round hundredth of the way or less. The mark and the handle stop at whole numbers of the step and at both ends, also where an end is none: from 3 to 57 with a step of 10 the places are 3, 10, 20 and so on to 50, and 57. A mark has up to 100,000 steps and a handle up to 9,999 each way. With more, one step goes over as many as it takes. On a log axis there are always a hundred, each the same ratio. |
| `graph` | Things and the links between them. `nodes` as up to 40 texts or `[text, paint]`, and `edges` as up to 80 `[from, to]` or `[from, to, text]`, each end a place from 0 or the exact text of a node. Optional `label`, a `layout` of `"flow"`, `"tree"`, `"ring"`, `"line"` or `"stack"`, and `directed={false}` for links without heads. In a `"tree"` an edge whose text is `"L"`, `"R"`, `"left"` or `"right"` puts that child on that side of its parent, keeps the place of a missing sibling empty and is not written on the line, so a binary tree looks like one. Such a tree always hangs down. The text of an edge goes along its line or beside it, clear of nodes and other texts, on more lines where it is long. `mark` points out one node or a path of them. With `onPress` each node is a button and the handler receives its place, which `mark` takes as it is. |
| `sequence` | Who says what to whom, in order. `actors` as up to 6 names and `messages` as up to 32 `[from, to, text]` or `[from, to, text, kind]`, each end a place from 0 or the name of an actor, with a kind of `"reply"` or `"note"`. An actor can also be `{id, name}`, and is then found by either. Numbers are ids only where each of them is one, and places otherwise. A message from an actor to itself is a call to itself. With `mark` and `onMark` the reader steps through the messages with Previous and Next, and the handler receives the place of the message. |
| `meter` | One number against its range: a `label`, a `value`, optional `min` and `max`, a `unit`, `display` for the value in words, and a `kind` of `"bar"` or `"dial"`. `zones` as up to 8 `[upTo, paint]` color the range and `marks` as up to 8 `[at, text, paint?]` name places on it. Names too close to stand at their places are a list under the scale. With `parts` as up to 10 `[name, amount, paint?]` in place of a value it is a stack of parts against `max`. Its head says their sum of `max`, as in `42.3 of 48 gal`, and the sum alone where the parts fill it. A part too narrow for its name is named below beside its color, and has a number there and over the bar where another part has the same color. It is only read. |
| `timeline` | What lasts or happens along one axis. A `label` and `spans` as up to 24 `[name, from, to, paint?, detail?]`, with places as numbers, as times such as `"14:30"` or as dates such as `"2022-09-17"` or `"2022-09-17T09:30"`. A date has no time zone, and one timeline has either dates or numbers. The axis has ticks at round days, weeks, months or years. A span without `to` is a moment, and spans of one name share a row. A name with no room on its span goes after it, or before it where words after it would reach past the mark or run along the span that begins there. Optional `unit`, `ticks` as up to 12 `[at, text?]`, `min` and `max`, and a `format` of `"clock"` or `"duration"`. The `unit` is beside the label where the drawing has a number in it. Where every tick has a name and no other number is there, only a screen reader has it. Under a `mark` are the names of the spans it is in. Where one span ends and another begins, that is the one that begins. With `mark` and `onMark` the reader slides a mark along the axis by `step` and the handler receives its place, a number where the answer writes numbers. On a clock whose `mark` is a time such as `"09:30"`, or whose spans are where there is no mark yet, it receives a time in that form, such as `"09:10"`. With a `mark` in minutes after midnight it receives minutes. On an axis that has a time of day twice, the hours of the later one count on, as in `"25:30"`. On dates `step` counts days, and a part of one is a time of day: 0.25 is six hours. Left out, it is 1 where every place is a whole day. Where a place has a time of day, it is a day or a round number of hours or minutes: at most a hundredth of the axis, and a minute at least. The handler receives the date as text in the same form, with a time of day where the step or a place has one, so two of them compare in order with `<`. |
| `formula` | Mathematics set as mathematics. The formula is the text between the tags or `value`, in plain typing such as `Vs_turn = Vs * sqrt(n)`, `x^2`, `<=` and `sum_(i=1)^n`, or in LaTeX. `lines` holds a derivation, one formula each, up to 12 lines of 1,000 characters. A longer line ends in an ellipsis after one of its signs. Half of a fraction would say something else, so a line with no sign outside its brackets and bars is refused. Optional `label`, and `mark` for the place of the line to point out. An `x` with a space on each side between two things is a multiplication sign, as in `12 x 7`, unless the line uses it as a letter. A line too long for the page goes on below before a sign. It is only read. |
| `steps` | An ordered list: `items` as up to 24 texts or `[text, detail]`, with an optional `label`. `mark` is the place of the current step, and those before it show as done. With `onMark` each step is a button and the handler receives its place. With `checked`, true or false for each step, and `onChange` it is a checklist and the handler receives `(place, on, list)`, the last being the whole list as it is now. With `const [done, setDone] = useState([false, false])`, the shorthand `checked={done} onChange={setDone}` sends the updated list directly to its own setter. Use `onMark` or `onChange`, not both. A step and its detail each hold a paragraph of up to 600 characters. |
| `map` | Anything seen from above, north up and to scale: a pattern, a hold, an arc, radials, a route, range rings. A `label`, an optional `unit` such as `"NM"`, and any of `places`, `tracks`, `rings`, `arcs`, `rays`, `sectors` and `runways`, up to 16 places and 8 of each other. A position is `[bearing, range]` from the center, the name of a place, or `[name, bearing, range]` from that place, never latitude and longitude. A name that no place has is refused. `places` as `[name, position…, kind?, heading?]`, such as `["KXYZ", 0, 0]`, `["You", 225, 8, "aircraft", 45]` or `["Hold", "KXYZ", "fix"]`, and without a position it is the center, with a kind of `"airport"`, `"vor"`, `"fix"`, `"aircraft"`, `"point"` or `"tower"`. `tracks` as `[label, positions, style?, paint?]` with a style of `"solid"`, `"dash"` or `"ghost"`. Between two positions `["turn", "left" or "right", radius]` is a turn: it begins at the first of them, as an arc of that radius, and runs straight on to the second. Where the second is too near for that, or both are that far from the center or from a place, the turn is the arc through both. At the very beginning of a track, where nothing says the way it was going, it is that arc too, or a quarter turn if they are farther apart. A circuit is that shape with its corners round, each as wide as fits. That is a track that comes back to a position it was at, with a turn at every corner. One corner may have none, such as the one it begins at. A track of more than 128 points keeps those that make its shape. In place of the positions `["hold", fix, inboundCourse, "left" or "right", legLength]` is a holding pattern. `rings` as `[position, radius, label?, paint?]`, `arcs` and `sectors` as `[position, radius, fromBearing, toBearing, label?, paint?]`, `rays` as `[position, bearing, length?, label?, paint?]`, `runways` as `[position, heading, length?, number?]` and `wind` as `[from, speed, unit?]`, or as a report or a person writes one, `"24015KT 210V270"`, `"30008MPS"` or `"from the northwest at 10 kt"`. A wind with no direction, such as `"VRB03KT"`, is said in words and has no arrow. So is a text that cannot be read as a wind. A place is found by its whole name, and a name or a label too long to draw ends in an ellipsis. The host adds the north arrow, the scale and the names. `span` and `center` choose the view. With `onMove` the reader moves the first aircraft, or the place `move` names, by whole degrees and by `step`, and the handler receives `(bearing, range)` from the center. |
| `cells` | Equal slots in a row or a grid: an array, a string, bits, bytes, a queue, buckets, a board. `items` as a text, which is split into characters, or as up to 128 values or `[value, paint, caption]`, where `null` is an empty slot and the paint can also be `"mark"`, `"dim"` or `"hatch"`. `rows` as up to 12 `[name, items]` in place of `items`. Optional `label`. `index` numbers the cells: `true` from 0, a number to start at, `"reverse"` to count down to 0 as bits do, or a name for each. `columns` sets a line width of 1 to 16 cells. A single longer row with `columns` equal to its length wraps to fit. `group` leaves a gap after every so many, and `ring` says the last is followed by the first. `pointers` as up to 8 `[place, name, paint?, row?]` and `spans` as up to 8 `[from, to, name, paint?, row?]`, both ends included. Those places count from 0 in their row, the first row where none is named. `mark`, `dim` and `hatch` each take a list of places, `[from, to]` or `[from, to, row]`, or `[place, name]` with the name of a row, which may come first as it does in `rows`. With a row the places count from 0 in it, so `[[1, 1, 1]]` is the second cell of the second row. The name of a row alone is all of it. Without one they count on through all rows, so that on a board of 3 by 3 the middle is 4. A place that no cell has marks nothing, and a name that no row has is refused. With `onPress` each cell is a button and the handler receives `(place, row, value)`. |
| `compass` | True bearings on a rose. An optional `label`, and any of `needles` as up to 6 `[bearing, label, paint?, style?]` with a style of `"solid"`, `"dash"` or `"ghost"`, `sectors` as up to 6 `[from, to, label, paint?]`, clockwise and through north as well, `winds` as up to 4 `[from, speed?, gust?, label?]`, or as a report or a person writes one, `"30015G25KT"` or `"from the northwest at 10 kt"`, and `strips`, runways as up to 3 `[heading, number?]`, with the number of one end, `"27"`, or of both, `"09L/27R"`. A wind can say its own unit, so `"30008MPS"` and `[300, 8, "m/s"]` are in m/s, and in the `unit` where that names another one. A wind that varies, `"24015KT 210V270"`, says so. A variable one, `"VRB03KT"`, and a calm one are said under the rose and have no arrow. A needle in `"tint"` or `"paper"` is drawn in `"muted"`, as it could not be seen. `parts` writes the headwind and the crosswind of the first wind at each end of the strips, and `limit`, the most crosswind in the unit of the wind, does that and signs each end as within it or over it. With a gust, each end has the crosswind of both, as "7.5, gusts 12.5 kt", and is signed by the gust. An end with a tailwind is never signed as within. A variable wind has no parts: its words say how much of it can be across a runway. A `limit` written with a unit, as `"12 kt"`, is turned into the unit of the wind. `mark` points out one end by its number, or without a value the one that lands most into the wind. `unit` is `"kt"` if left out and no wind says another. `gap` marks the angle between the first two needles. `up` puts a bearing at the top, north if left out. A label without a number gets its bearing. With `onChange` the reader turns the first needle by `step` degrees, 1 if left out, and the handler receives the bearing, from 0 up to 360. |
| `vectors` | Up to 6 arrows to one scale. `arrows` as `[label, bearing, length, paint?, sense?]`, bearings clockwise from the top, with a sense of `"from"` for what is named by where it comes from, as a wind is, or as `[label, dx, dy, "xy"]`. Optional `label` and `unit`. `chain`, or `sum` with a name for it, puts them tail to head and draws what they add up to. `resolve` with a bearing splits the first arrow along and across it, and `names` as `[along, across]` names the two parts. `angle` marks the angle between the first arrow and the sum, or else the second arrow. The host works out and writes every amount: a label gets its bearing and its length, as in `Heading 041°, 110 kt` and `Wind from 020°, 30 kt`. One that says either itself, as `Wind 330° at 30` or `Wind 30 kt` does, stays as it is. Another number, as in `2,000 ft` or `Leg 1`, is part of the name. An arrow written with `"xy"` gets its length alone, and so does a force, unless there is a sum, a `resolve` or `north`. Arrows are forces in a unit such as `lb`, `N`, `g` or `m/s²`, in the prop `forces` in place of `arrows`, and without a unit where one is named for a force, such as lift, weight or drag. The colors `tint` and `paper` could not be seen on an arrow and are drawn as `muted`. A sum of whole lengths is whole from 10 up. `north={false}` is for forces, where up is no bearing. With `onChange` the reader moves the head of the first arrow by `step` degrees and by `lengthStep`, and the handler receives `(bearing, length)`. That arrow always says where it points, also where its name has the length: its bearing, as in `Ship 10 kt, 041°`, or without a north words such as `Pull 50 N, 30° right of up`. |
| `runway` | Distances along a runway, to scale. `length`, an optional `unit`, feet if left out, a `label`, and `name` such as `"26"` or `"08/26"`. `spans` as up to 8 `[from, to, label, paint?]` are bars and `marks` as up to 8 `[at, label, paint?]` are named places, every number a distance from the start. `remaining` says what is left after the last span, and with `margin` whether that is enough: a share of the distance used up to 1, a distance above that. `displaced`, `stopway`, `clearway` and `holdShort` are distances, `thirds` three condition codes from 0 to 6, and `from="threshold"` counts every distance from the displaced threshold. The host writes the lengths. `mark` shows an aircraft, and with `onMark` the reader moves it by `step` and the handler receives its place. |
| `player` | Buttons to walk through something one step at a time: First, Previous, Next, a track, and Play where `play` is set. `step` is the current step from 0, and `count` how many there are, up to 200, or `captions` with one text for each step. Optional `label`, `play` for the milliseconds a step shows, from 300 to 10,000, and `loop`. `onChange` is required and receives the step: keep it in state and draw that step beside the player. Play is the page's own and never starts by itself. |
| `svg` | Positive numeric `width` and `height`, and a `label` for assistive technology, which is not drawn. Accepts shapes, lines and positioned text. A drawing fills its column. One higher than 1.6 times its width is made narrower instead, and so is one that would be over 330 pixels high on a column wider than 480. |
| `polyline`, `polygon` | Supply `points` as an array of up to 128 numeric [x, y] pairs. A polyline needs at least two points and `stroke`. A polygon needs three and either a fill or a stroke. For an outline, give it a stroke and `fill="none"` or omit the fill. Its last point connects to the first. For denser polygons of up to 512 pairs the guest keeps every vertex in a closed `path`, subject to the usual path and frame limits. Both accept `strokeWidth`. A polyline has nothing inside, and a color to fill it with is refused. |
| `rect`, `circle` | Rectangles use `x`, `y`, `width`, `height` and optional `rx`. Circles use `cx`, `cy`, `r`. Both accept `fill`. An `ellipse` with `cx`, `cy`, `rx`, `ry` is drawn the same way and cannot be pressed or dragged. Supply a unique, stable `label` for interactive shapes. Choose `onPress` for activation or the direct input handlers below. |
| `sector` | A piece of a disc: center `cx` and `cy`, radius `r`, and the angles `from` and `to` in degrees, clockwise from the top. `inner` leaves a hole of that radius, for a ring or a dial. Takes `fill`, `stroke` and `strokeWidth`, and `label` with `onPress`. |
| `line` | `x1`, `y1`, `x2`, `y2`, optional `stroke` and `strokeWidth`. |
| `path` | `d` as SVG writes it, a text or a template with numbers worked out: the commands `M L H V C S Q T A Z` in either case, up to 1,000 steps and 12,000 characters, and numbers no further than 4,096 from zero. Filled with ink or its `fill`. With a `stroke` and no `fill` it is a line. |
| `arc` | An open curve on a circle: `cx`, `cy`, `r`, and `from` and `to` in degrees, clockwise from the top as for a `sector`. With `to` below `from` it runs the other way round. One turn at most. Takes `stroke`, ink without one, and `strokeWidth`. |
| `g` | A group of shapes, text and other groups. `x` and `y` put it, `rotate` turns it by degrees about its own origin, `scale` sizes it and `opacity` fades it. |

A `line`, `polyline`, `path` or `arc` takes `arrow` for a head at its end, or `arrow="start"` or `arrow="both"`, and `cap="round"` for round ends. Any shape takes `dash`, alone or with the length of a dash, of which a shape has two thousand at most, and `opacity` from 0 to 1, which a `g` and text in a drawing take too. Text in a drawing has its middle at `x`. `anchor="start"` or `anchor="end"` puts its beginning or its end there, `rotate` turns it by degrees about that place, and `weight="bold"` and `size` work as elsewhere. An `svg` with `viewBox="0 0 320 200"` is that large, whatever its `width` and `height` say, as the numbers in the drawing are those of the box. The box may also be a list of the four numbers, and may begin elsewhere, as in `viewBox="-50 -50 100 100"` for a drawing around 0, 0, and what a person drags gives its places counted the same way.

```jsx
<svg width={320} height={160} label="Wind and heading">
  <g x={160} y={80} rotate={heading}>
    <line x1={0} y1={40} x2={0} y2={-40} stroke="ink" strokeWidth={2} arrow />
    <text x={0} y={-48} weight="bold">{heading + "°"}</text>
  </g>
  <arc cx={160} cy={80} r={56} from={0} to={heading} stroke="signal" arrow dash />
  <path d={`M 20 140 Q 160 ${100 + drift} 300 140`} stroke="muted" cap="round" />
</svg>
```

The names SVG itself has for these are read as the same thing, so an answer written from habit still draws: `transform` on a `g` with `translate`, `rotate` and `scale` (one number, or the same one twice), `markerEnd` and `markerStart`, `strokeDasharray` (its first number is the length of a dash), `fillOpacity` and `strokeOpacity` (the least of them counts), `strokeLinecap`, and on text `textAnchor`, `fontWeight`, `fontSize` (11 or less is small, 16 or more is large) and `fontFamily` (a monospace one is `code`). A value that says nothing here, such as `cap="square"`, is left out. What cannot be drawn is refused with a message that names the tag and the prop: a `path` whose `d` has a number that came out as `NaN`, a `g` with `skewX` or two different scales, an `arc` without `to`. There is no `use`, `defs` or `marker`, and no `style`.
Map the paint tokens `ink`, `muted`, `signal`, `tint`, `paper`, `good`, `warn`, `bad` and `info` to your own colors. The last four say what a thing means: fine, take care, wrong, and for your information. A model's other names for them reach you as one of the four: `success`, `ok`, `positive` and `green` as `good`, `warning`, `caution`, `amber`, `yellow` and `orange` as `warn`, `danger`, `error`, `negative`, `red` and `critical` as `bad`, and `note`, `blue` and `neutral` as `info`. On a shape, a `box` or a `text` any other color word is refused, as a picture in the wrong color can say something else. `false`, `null`, `0` or an empty text there is no color, so the thing is as it is without one, and a tag that needs its color says so. `"none"` and `"transparent"` are read as SVG means them: no line around a shape, nothing inside a `path`, which is then a line, and a `line`, `polyline`, `arc` or such a `path` that is not seen, with an `opacity` of 0. A `box` is a plain card then, and a `polygon` with a stroke can have `fill="none"`. Give the other closed shapes a fill such as `paper`. The standalone tags that take paint leave a word they do not know out and draw the thing as they do without a paint. Two of them keep what it says: `cells` writes it under the cell, and a `timeline` takes more than one word as the detail of the span. A `note` and a `badge` are `info` then, and a `metric` has no tone.

The compiler also takes the names a model gives some props out of habit: `type`, `kind`, `variant` and `level` for the `tone` of a note or a badge, `title` for the `label` of a note, `summary` and `title` for the `label` of details, and `items`, `data` and `pairs` for the `rows` of facts. For a metric it takes `status`, `state` and `color` for the `tone`, and `caption`, `note`, `hint`, `sub`, `subtitle`, `description` and `delta` for the `detail`. For a table it takes `highlight`, `highlights`, `selected` and `active` for `mark`, and `onSelect` for `onMark`, and `bold` and `emphasis` for `strong`. A row of facts can be a record: `{label, value}`, `{name, value}`, `{key, value}` or `{term, definition}`. Where the prop itself is written too, it counts.

Words too many for their place never cost the reader the block. They are cut there and end in an ellipsis, and an emoji is never cut in two: a `label`, an option of a `select` or a `choice` and a label of a `chart` at 120 characters, the `detail` of a `metric` at 240, a `badge` at 80, a cell of a `table` or of `facts` and a step or its detail at 600, and the words of a `text`, a `note`, a `button` or the displayed value of a `metric` at 1,024. A text item never holds more than these. In the standalone tags a node of a `graph`, a span of a `timeline`, a part of a `meter` and a name in a `plot` have room for 120 characters, a place on a `map` for 60, an arrow of `vectors` for 80 beside its amounts, a message of a `sequence` and a caption of a `player` for 240, and an actor or the row of `cells` for 40. A name is always found by the whole of what was written, and cut only where it is drawn. Two long names that begin alike keep their ends, or what is different between them, so that they still look like two. On a `compass` and a `runway` they are only cut. A handler receives the whole of a value that is cut. What would become false is not cut without a word: see `code` and `formula`.

A control can take an amount to nothing, and that never stops the control. A track of a `map` whose ends come together, a ring, an arc or a sector with no radius or no width, a hold with no leg, a sector of a `compass` that closes, and a line or an area of a `plot` with too few points yet are not drawn at that setting, and the rest is. A standalone tag whose list is empty, as in `arrows={calm ? [] : [wind]}`, or that has nothing left in it is not there at all, and comes back with its data. So is a `chart` without a label, a `select` or a `choice` without an option and an `svg` without a width or a height. `cells`, `code`, `tokens`, a `table` and `facts` are drawn empty. A list that a condition leaves out, as in `{windy && [...]}`, `{rows.length && [...]}` or `{windy ? [...] : null}`, is an empty one, and an entry that is left out so is not in it. One that was never given what it is made of is refused, and so is one whose data has other names than it reads, such as `points` that are all `undefined`.

Some amounts are a mistake where the answer begins and only a place on the way once the reader has moved something, so the message for the first is kept and the control goes on: a shape with a radius, a width or a height below zero, a `path` without a step, a `polygon` or an area of a `plot` with fewer than three points, a part of a `meter` below zero and a `runway` without a length are not drawn there, a place on a `map` with a range below zero lies on the other side, a line of a `graph` goes with the node at its end, and a value that is `null` in a `metric`, a cell of a `table` or a row of `facts` is empty. The answer begins where every state has its first value.

A `view` holds at most 512 items with depth 0 to 8, and every shape, text, group and control is one. A control that sends a value, such as a range, a `choice` or a chart with `onMark`, is among the first 128 of them. Shapes to press or drag and text fields can be anywhere. Where an answer passes a limit, the message names it. Give each tag a fixed element of yours, set words as text, and never forward an attribute or install HTML.

Ranges and number fields take `min`, `max` and `value` between −30,000,000,000,000 and 30,000,000,000,000, which leaves room for a time in milliseconds, and an optional `step` (default 1), as fine as 0.001. Past 1,000,000,000 either way a value is a whole number. A limit past the largest value is that value. A range can carry a `display`, the text to show and read out in place of the number. A value outside its limits widens them. Checkboxes take a boolean `checked`. A handler receives the new number or boolean directly.

```jsx
<input type="range" label="Level" min={0} max={100} value={level} onChange={setLevel} />
<input type="checkbox" label="Target" checked={target} onChange={setTarget} />
<input type="text" label="New task" value={task} onChange={setTask} onEnter={add} />
```

A time field holds a time of day. `value` is a whole number of minutes after midnight, from 0 to 1439, so 14:30 is 870, and `onChange` receives the new one. `value`, `min` and `max` can also be written as text: `"14:30"` or `"2:30 pm"`. A value past the end of the day goes round, so 1500 is 01:00. `min` and `max` are optional, and limits that cross each other are none. A value outside its limits widens them. `step` is in minutes, 1 unless it says more. The supplied renderers draw the browser's own time field, which shows the time the way the reader writes times. A field the reader emptied keeps the last time.

```jsx
<input type="time" label="Departure" value={minutes} min="06:00" max="22:00" step={15} onChange={setMinutes} />
```

A text field holds one line of words. `value` is a string, `onChange` receives all of the new text, and `maxLength` is optional, up to the 1,024 characters a state slot holds. `onEnter`, also on a number field, runs when the person presses Enter and receives what the field holds. Offer a button that does the same. After Enter the supplied renderers select what a number field holds, so the next digit begins a new number. Line breaks and control characters become spaces, and `placeholder` and similar attributes are ignored. Say in the label what to type.

In your own renderer keep labels distinct within a view, respect `disabled`, and write the accepted value again on each new view reference, because the answer can ignore or change an edit. Consecutive edits of one slider can be merged. Checkbox changes and presses keep their order.

Skip an Enter with `isComposing` in a text field: it ends a composition. A person can type faster than the worker answers, so the supplied renderers number each edit with `n` and say in `from` what the field held before. A frame repeats the last number it answers in `heard`. Leave the field alone while `heard` is behind, and never write to it during a composition. An edit waiting behind another one follows its control when the label changes: a text field that is being typed in, a control that shows what the person just set or goes back to an earlier label, and one whose label keeps its first or last word and still holds the same value. A button has to keep its first word, so a second press on "Next page" never reaches "Previous page". Anything else counts as another control and the edit is dropped.

### Direct manipulation

Give a labelled `circle` or `rect` an `onDrag` and the reader can move it with a mouse, a finger or the arrow keys. Draw it outside any `g`: the pointer is in the coordinates of the drawing, so a shape with `onDrag` or `onPointer` inside a group is refused. One with `onPress` can be in a group. The handler receives the shape's own new place in the coordinates of the drawing: `cx` and `cy` of a circle, or `x` and `y` of a rectangle. `dragX` and `dragY` are the limits, `[min, max]`. With only one of them the shape moves along that axis alone. `display` says the amount in words, for a screen reader and for the [settings a message carries](#tell-the-model-where-people-left-the-controls). Without it both get only how far along its range the shape is. A key moves the shape by the smallest step your rounding allows. The handler can run more than once to find it, but only the state of the last run is kept.

```jsx
<circle cx={20 + metres * 40} cy={60} r={10} label="Foot" fill="signal"
  dragX={[20, 220]} onDrag={(x) => setMetres(Math.round((x - 20) / 4) / 10)} display={metres + " metres"} />
```

A chart with `onChange={(position, value, all) => …}` lets the reader move the values of its first series. `all` is the whole new list, ready to store. `min`, `max` and `step` are optional; without them the chart picks round limits that fit its first values, and widens them only when your own code goes past them. A chart with neither `onChange` nor `onMark` is a picture. An empty handler that a tag can do without, `() => {}` in `onChange` or `onMark` of a chart, `onDrag`, or `onPress` of anything but a button, counts as none. A box with `pressed` or `disabled` keeps it.

```jsx
<chart kind="bar" label="Hours" labels={days} values={hours} min={0} max={12} step={0.5}
  onChange={(i, v, all) => setHours(all)} />
```

Give the chart a `total` when the values are the parts of a fixed amount, such as a day or a sum of money. The value the reader moves is then exactly the value they get, and the others make room in proportion, so that `all` always adds up to the total. Parts the reader set earlier give way last. Going back to an earlier value also brings the others back. The host remembers this for up to 16 charts, each known by its title. Keep the real amounts in state, not weights that a formula turns into amounts. The limits shrink where the others could not make room.

```jsx
<chart kind="bar" label="Where the day goes" unit="h" labels={parts} values={hours} total={24} step={0.5}
  onChange={(i, v, all) => setHours(all)} />
```

With `onMark={(place) => …}` the reader slides along the chart to move its `mark`. The handler receives the new place in `labels`, from zero. A chart that also has `onChange` keeps only that one.

```jsx
<chart kind="line" label="Balance" labels={years} values={balance} mark={year} onMark={setYear} />
```

The supplied renderers handle capture, touch, keys, limits and names. In your own renderer, a shape has `drag: true`: send its new place as `viewPointer(i, 'move', x, y)` and a key as `viewKey(i, key)`, which also takes Page Up and Page Down here. A chart with `change: true` takes `viewChart(i, position, value)`. With a `total`, say so beside it. A chart with `scrub: true` always has a `mark`: when the reader slides to another label, send `viewChart(i, 0, place)` with the place of that label. Offer it to the keyboard too, for example as a range from 0 to the last label.

Charts go from left to right on every page, also on one that reads from right to left: bars, points, the names of the axis, grips and arrow keys agree. Titles, keys to the colors and tables follow the page.

Shapes, text in a drawing and the lines of a chart move to their next place in 180 milliseconds, or in the time between two steps of a clock. A `g` moves, turns the short way round and grows, with all that is in it. An `arc` moves like a `sector`. A `path` moves when its next `d` has the same steps with other numbers, and is drawn at once when it has not. If you wrap `input` for `<AnswerUiView>` or `<tp-answer-ui-view>`, return what it returns: the view needs it to follow a drag. Nothing moves for a reader who prefers reduced motion. Values and names for assistive technology are the new ones from the start.

A large part of a block that a clock changes flashes at most three times in any second, the limit of WCAG 2.3.1, in your own renderer too. A frame past that waits up to a second while the clocks go on, and then the newest one is drawn; what a person does shows at once, and if that lets a waiting step through, the clocks rest until they may flash again. The client judges each block by itself and by an estimate of its layout at any page width, in which two different theme colors always count as light and dark, so two blocks that flash together, and changes the person makes themselves, are not limited.

For anything else, such as drawing or a press that acts on the way down, use `onPointer` and `onKey` on an `svg` surface or on individual `circle` and `rect` handles. Keep target order and labels stable. A target cannot combine these handlers with `onPress` or `onDrag`. Supply both pointer and keyboard behavior so a user can operate the drawing without a mouse.

```jsx
function Answer() {
  const [x, setX] = useState(80)
  function move(next) { setX(Math.max(12, Math.min(308, next))) }
  function key(k) {
    if (k === "ArrowLeft") move(x - 10)
    if (k === "ArrowRight") move(x + 10)
  }
  return <stack>
    <svg width={320} height={80} label="Position">
      <line x1={12} y1={40} x2={308} y2={40} stroke="muted" />
      <circle cx={x} cy={40} r={12} label="Marker" fill="signal" onPointer={(px, py, phase) => move(px)} onKey={key} />
    </svg>
    <text>Position {x}</text>
  </stack>
}
```

The handler receives integers `(x, y)` in the coordinates of the enclosing SVG, measured from the top left, and a `phase`: `down`, `move`, `up` or `cancel`. Moves in a row on the same target can be merged. Compute from the latest coordinates. Use the phase if the action should happen only once, or save the initial value on down to implement rollback on cancel.

Your renderer sees only `pointer: true` and `keyboard: true` for the handlers present. Send `viewPointer(i, phase, x, y)` or `viewKey(i, key)`. Convert coordinates with the inverse SVG screen transform, round, and clamp them to the view box. The worker checks bounds and target capabilities.

Forward keydown only from the focused item. Allowed key strings are the four arrow keys, Home, End, Enter, a single space and Escape. Leave Tab, text input, composition and modifier shortcuts to the browser. The guest receives no DOM event, global key stream or pointer identifier. Suspension checkpoints model state. Pointer capture belongs to the mounted host.

## Standalone answers

An answer can also be one program with no Markdown around it. Then it begins with a `:::` line that names its language: `:::jsx`, as in a block, or the smaller `:::logic`. For the model, `npx @threadplane/answer-ui instructions` prints the instructions of one plain JSX answer: put `:::jsx` before what it returns and `:::` after it. `useAnswerUi(source)` and `injectAnswerUi(source)` run a standalone answer. The controls of `:::logic` and `:::hooks` answers arrive as nodes of their own, such as `slider` and `metric`, and not as `view` items.

### Validate a recording

Save this as `quote.txt`. Use one component per line and declare state before the stack.

```txt
:::logic
const [copies, setCopies] = useState(30)
:::
<stack>
<slider label="Copies" min={10} max={100} value={copies} onChange={setCopies} />
:::logic
const cost = copies * 2
:::
<metric label="Printing" value={"$" + cost} />
</stack>
```

```sh
npx @threadplane/answer-ui check quote.txt
npx @threadplane/answer-ui compile quote.txt > quote.ndjson
```

Both commands accept `-` for stdin, compile the entire region and run the initial frames in QuickJS before writing output. They exit nonzero on error. This checks one initial state. Test edits and formula correctness separately.

### Stream from a server

Import `@threadplane/answer-ui/compiler` on Node. For a complete recording, `compileAnswerUi(source)` returns `Program[]`. For a stream, create a new compiler per answer. The callback receives a program and the consumed UTF-16 offset. Send each record followed by a newline.

```ts
import { createCompiler } from '@threadplane/answer-ui/compiler';

export async function compileStream(
  deltas: AsyncIterable<string>,
  write: (line: string) => void
) {
  let revision = 0;
  const compiler = createCompiler((program) => {
    revision = program.revision;
    write(JSON.stringify({ type: 'program', program }) + '\n');
  });
  try {
    for await (const text of deltas) compiler.push(text);
    compiler.finish();
    write(JSON.stringify({ type: 'done', revision }) + '\n');
  } catch {
    write(
      JSON.stringify({ type: 'error', message: 'Answer unavailable' }) + '\n'
    );
  }
}
```

Feed only a designated UI region. Confirm model completion before ending the iterator, propagate refusal or truncation as errors and cancel generation on disconnect. Keep credentials on the server. The compiler checks syntax, identifiers and expression forms. The guest checks actual component values. Early programs may already have reached a browser when a later line fails.

### Connect the browser to the stream directly

For a page with neither framework. `/quote.ndjson` is the file `answer-ui compile` made above.

```ts
import {
  createAnswerUi,
  readAnswerUiStream,
  type Frame,
} from '@threadplane/answer-ui';

export function showQuote(card: HTMLElement, render: (frame: Frame) => void) {
  const controller = new AbortController();
  function fallback() {
    controller.abort();
    card.textContent = 'Quote unavailable';
  }
  const answer = createAnswerUi({
    target: card,
    onFrame: render,
    onError: fallback,
  });
  async function load() {
    const response = await fetch('/quote.ndjson', {
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw Error('Missing stream');
    let finalRevision = 0;
    await readAnswerUiStream(response.body, (event) => {
      if (event.type === 'program') answer.install(event.program);
      if (event.type === 'done') finalRevision = event.revision;
      if (event.type === 'error') throw Error(event.message);
    });
    await answer.whenFrame(finalRevision);
  }
  void load().catch(() => {
    if (controller.signal.aborted) return;
    answer.dispose();
    fallback();
  });
  return {
    input: answer.input,
    dispose() {
      controller.abort();
      answer.dispose();
    },
  };
}
```

Give the target layout before the first frame. An offscreen target defers startup and can keep `whenFrame` pending until the card becomes visible. A terminal `done` ends transport. For an installed revision, `whenFrame` resolves after the synchronous `onFrame` callback returns. Framework rendering and browser paint may still be pending. Unknown revisions and disposal before delivery reject the promise.

## Hook answers

Write derived values as ordinary `const` declarations in the hook. For example, `const annual = monthly * 12` followed by `const total = annual * years` creates two formulas. Changing only `years` skips the annual calculation. The compiler also tracks conditional reads, so `const total = enabled ? annual * years : 0` skips changes to both inputs while disabled. Each component tracks its own reads and keeps its previous reference when its serialized output is unchanged.

The hook body still runs on each state change to construct current handlers and effects. The compiler can cache scalar expressions directly in the top-level preamble and in named `useX` functions, including block-bodied arrows. Fresh arrays, object literals, function values and calls to user functions retain normal evaluation. Existing `:::logic` blocks after controls still work if you need the first control to arrive before the model generates a formula.

Start with `:::hooks` to define local behavior in QuickJS. The same compiler, transport and bindings work with either language. The hook functions belong to the guest and work with any renderer.

```txt
:::hooks
function useCounter() {
  const [running, setRunning] = useState(false)
  const [count, setCount] = useState(0)
  const elapsed = (count / 5).toFixed(1)
  useEffect(() => {
    if (!running) return
    return clock.every(200, () => setCount(n => n + 1))
  }, [running])
  function toggle() { setRunning(r => !r) }
  return {running, elapsed, toggle}
}
const {running, elapsed, toggle} = useCounter()
:::
<stack>
<button label={running ? "Pause" : "Start"} onPress={toggle} />
<metric label="Elapsed seconds" value={elapsed} />
</stack>
```

- Keep hook calls in a stable order. An answer can use 20 hook calls including up to 16 state slots. A slot holds a finite number, boolean, string of up to 1,024 code units, `null` or a flat array of up to 256 such values. An object, or a list with objects or lists in it, is refused when the block compiles if the source shows it, and otherwise when it runs. Both name the state. Serialized size limits still apply.
- Use setters from event handlers and clock callbacks. Functional updates see the latest value. Fresh arrays and functions have new identities. A button resolves its current handler when pressed.
- Give every effect an explicit dependency array. The only external effect is `clock.every` with a literal integer period of 50–60,000 ms and an arrow callback. Return its cleanup. Up to four clocks can be active. Suspension releases timers and replay reconstructs effects from saved state. Missed ticks coalesce under load, so the count can drift from wall time.
- Use local functions, arrows, `const`, `if`, returns, destructuring, arithmetic and supported array and string methods. Imports, arbitrary properties, mutation, loops, browser access, network calls and workflow tags are unavailable.

### Controls before the hook finishes streaming

Declare the initial value and its allowed values with `useControl`. Each declaration creates one state slot and one immediately interactive component. The hook gets the value and an ordinary setter.

```txt
:::hooks
function usePrice() {
  const [copies, setCopies] = useControl({label: "Copies", value: 10, min: 1, max: 100})
  const [paper, setPaper] = useControl({label: "Paper", value: "Matte", options: ["Matte", "Gloss"]})
  const [rush, setRush] = useControl({label: "Rush", value: false})
  const total = copies * (paper === "Gloss" ? 4 : 3) + (rush ? 18 : 0)
  function reset() { setCopies(10); setPaper("Matte"); setRush(false) }
  return {total, reset}
}
const {total, reset} = usePrice()
:::
<stack>
<metric label="Quote" value={"$" + total} />
<button label="Reset" onPress={reset} />
</stack>
```

| Value in the hook | Required literal constraints | Default presentation | Numeric input sent by the renderer |
| --- | --- | --- | --- |
| Integer | `min` and `max` in −10,000 to 10,000 | Slider | Integer in range |
| Boolean | None | Toggle | 0 or 1 |
| String | `options` containing 2–12 unique labels including the value | Select | Zero-based index |

Keep each declaration on one line at the beginning of a parameterless named hook. Put the function header on its own line and call the hook once immediately after its definition. Every declaration needs a literal label. Each counts toward the 16 state slots and 32 components. Leave these controls out of the stack and include at least one result or action in it. For dynamic options or custom event handling, use `useState` and an explicit tag. Buttons and effects wait for the completed hook.

A custom renderer can use a segmented control for a small set of choices or a number field for a bounded integer. Preserve the node index and the numeric input contract. Hook code and checkpoints still see strings, booleans and numbers.

If you forward programs yourself, forward the whole objects, and require the end of the stream even when controls are already visible.

## Reactive resources and commands

Append these lines inside a stack with numeric `rooms` and `people` controls.

```txt
<resource name="availability" args={[rooms,people]} debounceMs={150} refreshMs={15000} />
<command name="hold" resource="availability" />
<timer command="hold" />
```

The model can compose these declarations. The application decides which names to bind and validates the arguments for its domain. The worker has no service handles. A declaration without a matching host workflow is inert.

```ts
import { createWorkflow } from '@threadplane/answer-ui/effects';

type Quote = { id: string; available: boolean };
type Receipt = { expiresAt: number };
declare function search(
  rooms: number,
  people: number,
  signal: AbortSignal
): Promise<Quote>;
declare function hold(id: string, signal: AbortSignal): Promise<Receipt>;
declare const button: HTMLButtonElement;
declare const countdown: HTMLElement;

const workflow = createWorkflow<Quote, Receipt>({
  resource: 'availability',
  command: 'hold',
  async load(args, signal) {
    const [rooms, people] = args;
    if (args.length !== 2 || rooms < 1 || rooms > people || people > 10)
      throw Error('Invalid search');
    return search(rooms, people, signal);
  },
  canRun: (quote) => quote.available,
  run: (quote, signal) => hold(quote.id, signal),
  expiresAt: (receipt) => receipt.expiresAt,
  onChange(state) {
    button.hidden = !state.hasCommand;
    button.disabled = !state.canExecute;
    countdown.textContent =
      state.secondsLeft === undefined ? '' : state.secondsLeft + 's';
  },
});
button.onclick = () => {
  void workflow.execute();
};
```

Create one workflow per answer and capability pair. Call `workflow.update(frame, phase)` from a React effect or Angular effect observing both fields. Dispose on source replacement, terminal error and unmount. A suspended answer drops its reads and clock. A submitted command may finish while suspended. Returning to the answer refreshes the resource and recomputes the countdown from the absolute host deadline. The guest checkpoint contains no receipt. A full remount needs application persistence to recover a hold.

Reads coalesce over 0–5,000 ms. The next poll starts 1–3,600 seconds after the previous successful read. A failed read waits for `workflow.refresh()` or a new query. Honor the supplied abort signal. The default I/O timeout is 10 seconds. Commands run only on explicit `execute()`, using the latest ready result. A pending command or unexpired receipt prevents another submission. A timeout can leave a remote write unconfirmed. Reconcile with your service and use server-side authorization and idempotency for real reservations.

The default interpreter uses promises and browser timers. For Effect 4.2.1 install the optional `effect` peer, import `effectInterpreter` from `@threadplane/answer-ui/effect` and supply it as `interpreter`. Dynamic import keeps it out of the default path. Both interpreters use the same host policy.

### Compose dependent requests

The Angular chat example uses a saved trip, a selected stop and a destination preview. The service and stop selection come from the host. The guest supplies the destination day.

```txt
<resource name="saved" args={[]} debounceMs={0} refreshMs={60000} />
<resource name="stop" dependsOn={["saved"]} args={[]} debounceMs={0} refreshMs={60000} />
<resource name="preview" dependsOn={["stop"]} args={[day]} debounceMs={60} refreshMs={30000} />
<command name="move" resource="preview" />
<timer command="move" />
```

Bind `preview` as the workflow resource. Register `saved` and `stop` in `dependencies`. Each handler lists the permitted upstream names in `allowedInputs`. Its third argument is a read-only map of the requested direct results. Treat these values as unknown and validate the shape and required inputs in the handler. A declaration can request up to eight distinct inputs. A cycle, missing binding or disallowed edge prevents the reachable graph from running. Unrelated declarations remain inert.

Independent requests start together. A shared parent runs once per workflow, and an edit invalidates only the changed resource and its descendants. Use `refresh('stop')` after a local selection change. After a read failure, `failedResource` identifies the blocked step and `refresh()` retries that branch. A failed command needs a new explicit user action. After a successful host undo, `clearReceipt()` releases the command lock and refreshes the resource. This method only updates workflow state. Your application performs the undo.

### Compensate local actions

Use `runCompensated` from `@threadplane/answer-ui/effects` inside a host
command for synchronous, reversible changes. Capture the current state before
starting. Each step supplies `apply` and `compensate`. If a step throws,
its inverse and all previous inverses run in reverse order. This includes
a partially applied last step, so guard each inverse against unrelated edits.
If any inverse throws, the remaining inverses still run and an `AggregateError`
reports the failure. On success the function returns a one-use undo callback.
Remote writes still require application-specific reconciliation.
