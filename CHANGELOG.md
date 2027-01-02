## 0.5.0-rc.11 (2027-01-02)

Answer UI remains experimental. Use the same candidate for all nine SDK packages. The optional middleware previews are `@threadplane/middleware@0.2.0-rc.2` and `threadplane-middleware==0.4.0rc3`.

### What changed

- In Angular and React, Run applies to one saved stream. Replacing its program requires fresh approval. A completed program can run again in the same session when its source matches exactly.
- If the renderer takes over 30 seconds to arrive, Retry keeps the original download in flight. A failed import offers a page reload. If the chat host itself stalls, the source becomes readable.
- Follow-up checks preserve the previous slider stops even when a new upper bound falls between steps. A slider gains a setting only when it gains a selectable stop.
- The optional middleware binds follow-up intent to the current message pair and accepts a single plain text block. Copies of a receiver handle cannot attach settings. Errors from private planner and writer requests omit request details.

Control sharing stays off by default. Enable it only after verifying the receiver on each ingress and worker. Keep private requests out of logs and traces.

## 0.5.0-rc.10 (2027-01-01)

Answer UI remains experimental. Keep all nine SDK packages on the same candidate. The optional middleware previews for this candidate are `@threadplane/middleware@0.2.0-rc.1` and `threadplane-middleware==0.4.0rc2`.

### What changed

- An existing planner can suggest an example or a direct reply, or propose reusing, extending or replacing verified controls. The writer receives guidance from the application's allowed catalog. The integration adds no model call for selection. Private diagnostics report which suggestion reached the writer.
- Use `createControlContinuityCheck` from `@threadplane/answer-ui/control-replay` to compare a follow-up with the last edits. Check retained values and ranges, new defaults and selected outputs. Range checks require directly bound controls with fixed bounds or literal options.
- Replay recorded answers in TypeScript or Python with the matching Answer UI CLI. Check control edits by label, option sets and elapsed time even when the displayed duration changes format.
- Upgrading from rc.8 also includes the rc.9 fixes below for fenced examples, playback focus, animation cleanup and packaged installation guides.

### Before enabling control sharing

Controls stay local by default. Verify the receiver on every ingress and worker before sharing settings. Keep control data, private plans and writer requests out of traces and saved graph state. Without verified replay, the agent can still answer using ordinary planning.

## 0.5.0-rc.9 (2026-12-31)

Answer UI remains experimental. Keep the Threadplane SDK packages in your app on the same candidate. The optional TypeScript and Python middleware use their own release versions.

### What changed

- In Angular and React, wrap an Answer UI example in a longer Markdown fence to show its source. It stays inert during streaming, interruption and correction. Copy preserves it. If HTML or display math hides a delimiter, later ambiguous blocks remain ordinary Markdown.
- Removing drawings, charts and choices now cancels pending animation and layout work. The offline playback examples preserve focus after a worker failure, avoid repeating unchanged status text and provide larger touch targets.
- Packed Angular entry-point guides now use the same SDK version as the package. The release check inspects every shipped README.

### Before upgrading

- Follow the [Angular](https://threadplane.ai/docs/angular/chat/migrations/upgrading) or [React](https://threadplane.ai/docs/react/chat/migrations/upgrading) migration guide. When upgrading from 0.4.0, account for A2UI 1.0, JSON Render 0.24 and custom message rows. Keep your previous app, server configuration and lockfile available for rollback.
- Leave control sharing off until the receiver is verified. Test an old conversation with execution disabled and again with the matching worker assets.
- For long threads, review the [worker policy](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.9/libs/answer-ui/REFERENCE.md#choose-a-worker-policy). Managed mode draws every mounted block before suspending offscreen workers. Choose `visible` if offscreen blocks should wait until they enter view.

## 0.5.0-rc.8 (2026-12-31)

This candidate includes the changes prepared for rc.7. If you use the published rc.6 packages, read both sets of upgrade notes. Keep the nine SDK packages you use on the same candidate. Answer UI remains experimental.

### Use your existing agent

- An existing planner or tool can select capabilities for the answer. The TypeScript and Python middleware validate that selection and prepare only the relevant guidance for the writer. Semantic intent is optional. Missing selections use core instructions or developer-configured defaults. No extra inference request or provider router is needed.
- Replay a [six-turn agent](https://github.com/cacheplane/threadplane/tree/v0.5.0-rc.8/examples/answer-ui-starters) through native LangGraph or AG-UI in either language. The example compares a local control edit with an explicit follow-up. Test your own recorded answers with `expectAnswerUi` or `expect_answer_ui` and the packaged `answer-ui test-trajectory` command.
- Angular and React share the same control layout. Paired screenshots cover light and dark themes, narrow screens, tablets and desktop layouts. Caption wrapping no longer offsets adjacent inputs.

### Upgrade and rollout

1. Follow the [renderer migration](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.8/libs/answer-ui/REFERENCE.md#upgrading-from-050-rc6). Install the matching worker assets and retain the previous files for open tabs.
2. The optional middleware has its own release cycle. The corresponding previews are `@threadplane/middleware@0.2.0-rc.0` on npm and `threadplane-middleware==0.4.0rc1` on PyPI. Use these versions once published. When testing from source, run the starter and trajectory checks in this revision.
3. Keep `answerUiControls` unset on ordinary endpoints. Verify authentication, the committed branch, one-use delivery and trace isolation before declaring a supported receiver. With a verified receiver, eligible controls accompany the next explicit Answer UI turn by default. Use `syncControls: false` to keep edits local. A manual settings store stays under application control.
4. For separate processes on one host, follow the [receiver guide](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.8/packages/threadplane-middleware/RECEIVER.md). The encrypted SQLite store requires a private directory and a key shared by the authorized processes. A multi-host queue needs its own store. Disable receiver support to roll back control sharing while retaining interactive answers.

## 0.5.0-rc.7 (2026-12-29)

This candidate was prepared on main and remained unpublished. Its changes ship with rc.8.

### Interactive answers in Angular and React

- **Try a recorded reply.** The [package walkthrough](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/README.md#one-message-with-a-block) streams a local Markdown file into either chat. Change a price, inspect lifecycle events, then disable and restore interactive answers without an API key.
- **Follow up on the previous example.** An existing planner or tool can use a [version 3 proposal](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/REFERENCE.md#describe-a-follow-up-about-an-existing-example) to explain, inspect, modify or replace the preceding example. Once your host verifies a complete block in the preceding reply, set `previousBlock: true` and pass its ID as `previousMessage` independently of the proposal. Earlier proposal versions still work.
- **Explore a solid or a call stack.** Rotate a convex polyhedron and move a plane through it with `solid`. Use `frames` to inspect the line and local values of each call in a recorded stack.
- **Control worker lifetime.** Chat still uses `managed`. Choose `visible` to start a worker when the answer comes into view and release it after about 400 ms off screen. The optional `onEvent` callback reports timing and lifecycle events without message content.
- **Use the same controls in both chats.** Angular and React share control spacing, table alignment and keyboard focus styles.

### Streaming long conversations

LangGraph reuses unchanged history while a reply streams. Angular chat with measured history enabled can read the rows it displays without rebuilding the full transcript for every update. Public message snapshots still expose arrays.

### Upgrade notes

- [Review exhaustive switches and maps](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/REFERENCE.md#upgrading-from-050-rc6) over `WorkerPolicy` and `ViewItem['tag']` for the new cases. Update custom renderers and their worker assets before enabling the new components on the server. Regenerate saved instructions with the matching compiler. A headless binding using `visible` needs a target with layout space.
- Playback stops when the tab hides or the whole answer leaves view under any worker policy. Press Play to resume.
- If you subclass Angular’s `ChatComponent`, check three protected overrides. `reconcileOwnedMarkdownBodies(agent)` now takes one argument and returns a reader with `length` and `at()`. Use those members in `previousRole` and `editDropsLaterTurns` as well.
- Both chats use `WeakRef` and `Array.prototype.at` to track new replies. Check support in older embedded browsers and include ES2022 array types if you customize TypeScript’s `lib` setting.

### Development and testing

- Compare Angular and React side by side in the [gallery snapshots](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/e2e/gallery/README.md). Check [touch interactions](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/PHONE.md), inspect recorded replies and scores offline, and [measure worker use](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/BENCHMARK.md) over a long conversation.
- Collectors now require an [explicit stage, journal and spending limits](https://github.com/cacheplane/threadplane/blob/54dfb32cd97eb913eaa39de3a971c355d8b73067/libs/answer-ui/DEVELOPMENT.md#control-evaluation-costs) for live runs. Use the same journal to resume a run and share its budget across collectors.

## 0.5.0-rc.6 (2026-12-28)

Pin the Threadplane packages you use together at `0.5.0-rc.6` on npm’s `next` channel. Stable remains `0.4.0`.

### Interactive answers in Angular and React

- **Use your existing model call.** Add [`messageInstructions(questions)`](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/README.md#instructions-for-the-model) to the instructions your server sends with the conversation. The compiler selects relevant components locally. If your agent already identifies the reader’s goal during planning or a tool step, you can pass its proposal to the compiler. Neither path adds a classifier request.
- **Continue from the last answer.** Give the compiler the user’s questions in order. You can also opt in to sharing [control values](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/REFERENCE.md#tell-the-model-where-people-left-the-controls) on the next turn. Moving a slider or editing a value runs locally.
- **Explore the result.** Readers can inspect Unicode bytes, trace a join, check an equation, compare motion graphs or move a plane through a cube. Both chats use Pretable for data tables and cell boards. The [component reference](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/REFERENCE.md#local-tools-and-source-references) covers the new tools and how to supply sources for a single answer.
- **WebKit** resumes the Answer UI worker when it sleeps through the end of a WebAssembly call.

### Upgrade notes

- **Answer UI is on by default in both chats (experimental).** Interactive blocks in an answer run with nothing to install, copy or register. `@threadplane/answer-ui` is public from this release and comes with `@threadplane/react` and `@threadplane/angular`. The model writes blocks only when your server gives it [the instructions](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/README.md#instructions-for-the-model), and in a build that splits code a chat without a block downloads nothing extra. For an app that upgrades:
  - **Fences that were code.** A top-level code fence named `answer-ui-v1`, or `threadplane-ui-v1` as it was called before, in an assistant message now runs by itself in a new reply. In a message the page did not see arrive, such as one of a saved thread, it shows "This interactive block has not run yet." and a **Run** button.
  - **To keep them as code**, pass `generativeUi={{ answerUi: false }}` in React or `[answerUi]="false"` in Angular. `undefined` used to mean off and now means on, so `answerUi: flag ? registration : undefined` needs `false` in its place.
  - **Copy** leaves out the source of the blocks and copies the prose, also for a block that waits. With blocks off it copies the message as it is.
  - **A new dependency.** `@threadplane/react` and `@threadplane/angular` depend on `@threadplane/answer-ui`, about 2.36 MB packed, at the same version.
  - **Single-script builds**, such as embedded widgets, include the compiler and engine up front even with `answerUi` set to `false`. The [package README](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/README.md#turn-blocks-off) explains how to leave them out.
  - **Content Security Policy.** A page that sends one needs `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self' blob:`. Without them a block can say that it is unavailable, and the rest of the chat works.
  - **`accepts` is optional.** An app that passes it sees no change: its answer decides alone, and nothing waits for a press. In the types, `accepts` and React's `render` or Angular's `component` may now be missing and `answerUi` may be `false`, so code that reads them has to check first.
  - **Your own rows.** A React `renderMessage` or `content`, a `MessageList` on its own and an Angular `<chat-message-list>` keep blocks as code until you ask for them. In `renderMessage` that takes an `answerUi` object, which may be empty.
  - **`loadRuntime` and copied engine files** still work. Your bundler now carries the engine and its worker, so you can remove both.
- **Drawings in Answer UI blocks (experimental).** A block can now show code, compact strings, plots, graphs, message sequences, meters, timelines, formulas, steps, maps, lists and grids of cells, compasses, vectors, runways and players, each from one tag that draws itself to scale with its own labels. The reader can move many of them, such as the mark on a plot or an aircraft on a map. A server that sends [the instructions](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/README.md#instructions-for-the-model) from the package teaches them to the model as soon as it upgrades. A server with a saved copy has to replace that copy. The [reference](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.6/libs/answer-ui/REFERENCE.md) lists what each tag takes.
- **Visual change in React Chat.** Builds with Vite 8, Next.js with Turbopack and other tools that rewrite `light-dark()` now show the same colors as development. If your page sets only `color-scheme: dark`, the chat in such a build can turn light for readers with a light system. Add `--tp-chat-color-scheme: dark` next to it, or use `data-theme`.
- **React Chat** puts space between the paragraphs of a message, as Angular does. A tool value that JSON cannot write, such as a BigInt or a cycle, shows as its kind, for example `[object BigInt]`, instead of throwing. The error line lines up with the messages.
- **Angular Chat** gives every style element it adds the nonce from `ngCspNonce` so it stays styled under a strict Content Security Policy. Two parts still write a style attribute, which needs `style-src-attr 'unsafe-inline'`: math from `provideChatMath()`, and the space a popup keeps for its close button beside a header of your own. The protected methods `prevMessage` and `isGenuiTurn` of `ChatComponent`, which nothing used, are gone. The error box of a chat lines up with the messages, no longer with the wider message field.
- **Reasoning in both chats.** The panel closes when the answer starts or a tool is called, not when the reply ends, and its label no longer says "Thinking…" while the answer is written. It opens by itself for the first step only, and one you opened stays open through later steps. Reasoning that follows answer text gets its own panel below that text.
- **Reasoning components.** Angular `<chat-reasoning>` has two new inputs, `[answered]` and `[steps]`. React `Reasoning` no longer opens by itself when `steps` is more than one. In rows from `@threadplane/content/messages`, the phase of `reasoning` and `reasoningRun` is `complete` as soon as the step writes text or calls a tool, while the message can still stream. Read `message.delivery` to know whether the reply is still arriving.
- **Scrolling.** While a reply streams, neither chat scrolls away from a control you are using or text you selected in a message. The button to the latest message appears instead. React Chat now goes to the latest message when you send, retry or regenerate after scrolling up, as Angular does. Its button now lies over the transcript, inside the conversation region, and takes no height, so CSS that targets `.tp-chat > .tp-scroll-bubble` no longer matches. In both chats the button goes away when nothing worth a scroll is left below, and in Angular a longer draft or a resized window no longer moves a reader who scrolled up a little.
- **Keyboard focus.** After Regenerate, Retry or Check status from the keyboard, and after a run that removed the control in use, focus goes to the message field instead of being lost. In Angular, a message that follows the answer no longer ends a drag or drops focus in it.
- **AG-UI** keeps how a stopped or failed reply ended, in later turns and in saved threads. The saved record has a new optional field, `replyOutcomes`. A store or schema that lists the allowed fields must let it through, and a reconciler may leave it out. Older records still load, with every reply read as finished. The thinking time stays when a saved thread holds reasoning without text.
- **Long and deep messages.** JSON messages and tool arguments may nest 128 levels. `createJson` from `@threadplane/content/json` stops reading at the bracket that opens one more, reports `INVALID_SYNTAX` and keeps what it read before. Tool arguments that nest deeper are left out on their own, a client tool that would run a function with them does not run and ends with an error, and the conversation goes on. Streaming a large React JSON Render tree does less work.
- **Markdown with long runs of spaces.** Headings, rules and table edges with thousands of spaces no longer stop the page. A line of code is shortened too if it starts with `#` or three backticks, or holds only marks such as dashes before the spaces: after 128 repeated spaces it loses the further ones, also in Copy.
- **Answer UI is the new name of Intelligent UI (experimental).** One name replaces the four this feature had. Code written for a 0.5.0 release candidate needs these changes:

  | Before | Now |
  | --- | --- |
  | React `generativeUi.intelligentUi`, `MessageIntelligentUi`, `MessageSourceLabels.intelligentUi` | `generativeUi.answerUi`, `MessageAnswerUi`, `MessageSourceLabels.answerUi` |
  | React `InteractivePartProps`, `InteractivePartLabels` | `AnswerUiPartProps`, `AnswerUiPartLabels` |
  | Angular `[intelligentUi]`, `[intelligentUiLabels]`, `ChatIntelligentUiRenderer`, `ChatIntelligentUiInputs` | `[answerUi]`, `[answerUiLabels]`, `ChatAnswerUiRenderer`, `ChatAnswerUiInputs` |
  | `createMessageContent({ interactive })`, parts of type `'interactive'` | `createMessageContent({ answerUi })`, parts of type `'answer-ui'` |
  | `interactiveLimits`, `interactiveEligible`, `interactiveAnswerBlocks` | `answerUiLimits`, `answerUiEligible`, `answerUiBlocks` |
  | `InteractivePart`, `InteractiveAnswerPart` | `AnswerUiPart`, `AnswerUiBlockPart` |
  | `data-kind="intelligent-ui"`, `.chat-intelligent-ui__*` | `data-kind="answer-ui"`, `.chat-answer-ui__*` |
  | The `threadplane-ui-v1` block language | `answer-ui-v1` |

  Saved replies that use the old block language still have their blocks. `namesAnswerUi(text)` from `@threadplane/content/messages` recognizes both.
- **Interactive blocks (experimental).** A finished block keeps its state when an earlier block of the message changes, so a server can correct one block and leave the others alone. A block starts again when it finishes with other source than before. A fence in text that uses lone CR line endings no longer shows as an empty code block while it arrives. An Angular `ChatAnswerUiRenderer` can bring its own `labels`; `[answerUiLabels]` goes before them. When a reply is stopped, fails or loses its connection, every block whose closing fence arrived stays, with its values and its focus. Before, all of them were removed. Only the block that was cut off says that it did not finish, with the reason `unclosed`. A block no longer has the reason `delivery`: read `message.delivery` to know how the run ended. A server check that must keep a block from the reader has to run before the text is sent.
- **LangGraph message order.** When someone sends a message before a thread's history is on screen, or after it failed to load, the stored messages now appear above the new question instead of below it. They show as finished, and a tool call in them no longer counts as a call of the new run. Messages already on screen do not move. Your backend must keep the ID of the user message.
- **Content helpers (experimental).** `@threadplane/content/json` exports `createJsonDepthGuard` and `withinJsonDepth`, the 128-level limit for text and for values you parse yourself. `@threadplane/content/markdown` exports `createParserText`, which prepares text for the Markdown parser as both chats do.

### Chat and documentation

- Angular and React share theme colors, spacing and activity layouts. Mobile selects keep their height, and the galleries show framework-specific examples, including right-to-left layouts.
- The documentation site reuses gallery and SDK inputs when only tests change. Gallery controls remain clickable in WebKit.

## 0.5.0-rc.5 (2026-12-25)

Pin the Threadplane packages you use together at `0.5.0-rc.5` on npm’s `next` channel. Stable remains `0.4.0`.

### Angular and React

- **React client tools.** An answered or cancelled tool call can no longer claim the next request while its old transcript row still appears active. A new run can reuse the call ID.
- **Angular Render.** Mounted views follow replacement stores, handlers, registries, functions and loading state. Replacing a store removes its old subscription. A different component class must pass its own readiness checks, including in repeated rows.
- **Array writes.** Angular rejects invalid array indices before applying a batch. Use canonical indices such as `/items/1` instead of `/items/01`. React rejects custom array properties beyond the last valid index.
- **Angular Chat.** Repeated clicks while the debug panel loads open one panel for the current agent. Disabling or destroying the side navigation cancels a pending open.

See the [fixes and regression tests](https://github.com/cacheplane/threadplane/pull/1946) and [RC.4 Markdown upgrade guidance](https://github.com/cacheplane/threadplane/releases/tag/v0.5.0-rc.4).

### Examples

- The [model decisions example](https://github.com/cacheplane/threadplane/pull/1875) demonstrates model decisions in Angular and React, with [follow-up improvements](https://github.com/cacheplane/threadplane/pull/1949).

## 0.5.0-rc.4 (2026-12-24)

Install the Threadplane packages you use together at `0.5.0-rc.4` from npm’s `next` channel. The stable version remains `0.4.0`.

### Angular and React Chat

- **Markdown.** A Unicode line separator (`U+2028`) or paragraph separator (`U+2029`) in a code fence’s opening line no longer interrupts rendering. Both frameworks use `@cacheplane/partial-markdown` 0.6.2. If you added an npm override for RC.3, remove it when upgrading to RC.4 ([#1943](https://github.com/cacheplane/threadplane/pull/1943), [upstream fix](https://github.com/cacheplane/cacheplane/pull/53)).
- **A2UI diagnostics.** In development, the console and the debug panel’s A2UI tab explain why a message or surface did not render. Findings include the affected line, surface and component when available. Production builds and server rendering omit these diagnostics. Tests that deliberately render a rejected message in development may need to expect a `console.error` ([#1915](https://github.com/cacheplane/threadplane/pull/1915), [#1917](https://github.com/cacheplane/threadplane/pull/1917)).

For the earlier migration steps, including the required `MessageRow.presentation` field and A2UI 1.0, see the [RC.3 upgrade notes](https://github.com/cacheplane/threadplane/releases/tag/v0.5.0-rc.3).

### Examples

- The AG-UI Mastra example now uses `@ag-ui/mastra` 2.1.1 and covers the 1.x interrupt resume forms ([#1770](https://github.com/cacheplane/threadplane/pull/1770)).

## 0.5.0-rc.3 (2026-12-24)

Pin the libraries you use from the eight-package release group to `0.5.0-rc.3` together. This candidate targets npm’s `next` tag. Stable remains `0.4.0`.

### Upgrading

- **Breaking change for hand-built message rows.** Provide `presentation` when constructing a `MessageRow` from `@threadplane/content/messages`. The `createMessageContent` API already supplies it. Use `presentMessage` to compute the presentation for a custom row ([#1920](https://github.com/cacheplane/threadplane/pull/1920)).
- **From 0.4.x**, update producers and consumers to A2UI 1.0 together, negotiate with `a2uiRendererCapabilities` and align direct `@json-render/core` dependencies with 0.24.0. See the [A2UI migration guide](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.3/libs/a2ui/README.md).

### Chat and A2UI

- **Large JSON answers.** Angular and React spend less time parsing large answers with `@cacheplane/json-stream` 0.1.2 and `@cacheplane/partial-json` 0.3.2. Each update still reads the full answer. If your app installs `@cacheplane/partial-json` directly, use `^0.3.2` to avoid a second copy ([#1930](https://github.com/cacheplane/threadplane/pull/1930)).
- **Message inspection.** `inspectA2uiMessage(source)` checks a finished A2UI message for errors and warnings, with the affected surface and line when available ([#1908](https://github.com/cacheplane/threadplane/pull/1908)).
- **Streaming and replay.** Rejected A2UI messages no longer restart the reader on every appended chunk. Replaying a transcript keeps live RPC separate, and pending actions guard against duplicate submissions ([#1919](https://github.com/cacheplane/threadplane/pull/1919), [#1892](https://github.com/cacheplane/threadplane/pull/1892), [#1893](https://github.com/cacheplane/threadplane/pull/1893)).
- **Basic forms.** Angular and React reject malformed numbers, dates, times and checkboxes, out-of-range values, stale choices and hidden line breaks in single-line inputs. Clearing a time-only control preserves its type. Angular preserves signed number edits during model updates and links controls to validation errors. Both frameworks support keyboard navigation across Basic tabs. React restores focus when a selected tab disappears. Angular omits unavailable audio sources.
- **Angular Chat.** Restored conversations can render on the server without calling `requestAnimationFrame`. List action names in `localEvents` to route those A2UI events to Chat handlers. A custom `runtime.send` still takes precedence ([#1895](https://github.com/cacheplane/threadplane/pull/1895), [#1897](https://github.com/cacheplane/threadplane/pull/1897)).
- **Booking example.** The LangGraph and AG-UI examples keep the edits you make before submitting a booking ([#1894](https://github.com/cacheplane/threadplane/pull/1894)).
- **Markdown.** Angular and React handle CRLF and lone CR line endings in fenced code, including a CRLF split between chunks. Rendered interactive blocks use the same line endings when extracting prose for Copy ([#1925](https://github.com/cacheplane/threadplane/pull/1925), [#1940](https://github.com/cacheplane/threadplane/pull/1940)).
- **Chat layout.** Angular adjusts spacing around headings, paragraphs and consecutive tool views. Angular and React turn underscores and hyphens in A2UI action names into spaces ([#1932](https://github.com/cacheplane/threadplane/pull/1932)).

### Generative UI (experimental)

- React and Angular Chat can display A2UI 1.0 messages, JSON Render specs and Markdown answers with inline Intelligent UI blocks in the same conversation. User, system and tool messages stay Markdown. Completed JSON without a renderable spec and incomplete marker prefixes retain normal message actions.
- Register a trusted renderer with `generativeUi.intelligentUi` in React or `[intelligentUi]` in Angular. Authorize the message by provenance before rendering it. Copy extracts the prose around rendered blocks. Without a renderer, fenced code stays visible. The default engine and renderer in `@threadplane/intelligent-ui` remain private. The separate middleware packages are outside this release. The private preview can pass user-adjusted controls to the next turn when explicitly configured.
- Each message supports up to four `threadplane-ui-v1` blocks and 65,536 UTF-16 code units. Read the limits with `interactiveLimits()`. The new `@threadplane/content/message-parts` entry point lets apps load the tracker on demand.
- In JSON Render trees that use `a2uiBasicCatalog()`, bound controls now update spec state when `handlers`, `store` or `onRenderEvent` enables interaction.

### Development tools

- Angular and React sessions created with `createSession({ ...context, url })` connect to AG-UI DevTools in development. If you select fields from the context, forward `developmentTools: context.developmentTools`. The React `useAgentDevtools` hook is deprecated. Prefer creating sessions in `AgentProvider`. The hook still reports for sessions created outside a provider. Production builds omit this instrumentation.
- AG-UI DevTools 0.2.0 supports scripted runs with both adapters and version 1 signal reports from LangGraph. AG-UI sessions now send version 2 reports through `developmentTools`, so the Signals tab for those reports requires a newer DevTools version ([#1916](https://github.com/cacheplane/threadplane/pull/1916)).
- AG-UI sessions with client tools now report each request to `developmentRuntime`. LangGraph reports keep their cause and field names when a subscriber starts another run. `clientOptions` accepts an explicit `undefined` with `exactOptionalPropertyTypes` ([#1923](https://github.com/cacheplane/threadplane/pull/1923)).

## 0.5.0-rc.2 (2026-12-22)

Pin the Threadplane packages you use to `0.5.0-rc.2` together. The candidate uses npm’s `next` tag. Stable remains `0.4.0`.

- **Angular Chat hydration** works with an empty footer, missing welcome suggestions or both. Remove workarounds added for `NG0502` and keep client hydration enabled. Verify a first send from the welcome screen and another from the transcript ([#1891](https://github.com/cacheplane/threadplane/pull/1891)).
- **Angular Chat bundles** can load the json-render catalog on the first spec through `[loadRender]`. Keep tool components in `[views]`. Chat also defers binding normalization and the Devtools panel, and installed Chat now compiles with Angular TestBed ([#1890](https://github.com/cacheplane/threadplane/pull/1890)).

When upgrading from 0.4.0, align direct `@json-render/core` dependencies with 0.24.0. A2UI requires 1.0 messages. [Read the Angular upgrade guide](https://threadplane.ai/docs/angular/chat/migrations/upgrading).

## 0.5.0-rc.1 (2026-12-22)

Pin the Threadplane packages you use to `0.5.0-rc.1` together. This candidate targets npm’s `next` tag. Stable remains `0.4.0`.

- **Angular Chat** can load A2UI on the first interactive message. Import both `a2uiRenderer` and `a2uiRendererCapabilities` from `@threadplane/angular/chat/a2ui`. Keep `@threadplane/angular/a2ui` for eager rendering, standalone surfaces and SSR ([#1880](https://github.com/cacheplane/threadplane/pull/1880)).
- **React Chat** preserves named slots and nested `$item` repeats in json-render 0.24 specs. Progressive rendering waits for a complete slot ID before displaying its content ([#1881](https://github.com/cacheplane/threadplane/pull/1881)).
- **Angular agents** update reactive checks for optional commands such as `resume` when the first session resolves and when the thread changes ([#1884](https://github.com/cacheplane/threadplane/pull/1884)).
- **A2UI 1.0** uses `@a2ui/web_core` 0.19.0, preserves Basic media and icon value types, and counts cyclic fallback branches toward the render limit. Basic remains the default. Foundation is experimental and requires explicit registration ([#1883](https://github.com/cacheplane/threadplane/pull/1883)).

Upgrading from 0.4.x still requires updating producers and consumers together. Emit A2UI 1.0 frames and use `a2uiRendererCapabilities` for negotiation. [Read the migration guide](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.1/libs/a2ui/README.md).

## 0.5.0-rc.0 (2026-12-21)

Angular and React now render A2UI 1.0 in Chat and standalone surfaces. Both frameworks include the 18 Basic components. The experimental Foundation catalog requires explicit registration ([#1853](https://github.com/cacheplane/threadplane/pull/1853)).

### Breaking changes from 0.4.x

- **Upgrade producers and consumers together.** Pin the Threadplane npm packages you use to `0.5.0-rc.0`. Emit `version: "1.0"` on every A2UI frame. Chat shows an inactive notice for legacy or unversioned messages. Regenerate interactive surfaces from their source data to replace 0.9 and 0.9.1 bindings.
- **Update capability negotiation.** Replace `a2uiClientCapabilities` with `a2uiRendererCapabilities` in LangGraph and AG-UI sessions. The server state key is now `a2ui_renderer_capabilities`. Check the advertised catalog IDs before sending a surface and fall back to text when the catalog is unavailable.
- **Check your renderer imports.** The standard A2UI entry points now use 1.0. Existing `/v1` imports remain available. See the [migration guide and sample form](https://github.com/cacheplane/threadplane/blob/v0.5.0-rc.0/libs/a2ui/README.md).

## 0.4.1-rc.0 (2026-12-21)

Install the Threadplane packages you use together at exactly `0.4.1-rc.0` for smoke testing. The stable release remains `0.4.0`.

- **Angular and React renderers** support nested repeats, named slots, custom directives and ordered action follow-ups. Angular render users should update the `@json-render/core` peer to `^0.24.0`. React includes `0.24.0` ([#1839](https://github.com/cacheplane/threadplane/pull/1839)).
- **React Chat** loads the spec renderer when a browser first displays a spec. This reduces initial JavaScript by 23% in the packed chat example and preserves synchronous server rendering ([#1851](https://github.com/cacheplane/threadplane/pull/1851)).
- **Angular Chat** keeps messages clear of docked Devtools while resizing ([#1830](https://github.com/cacheplane/threadplane/pull/1830)).
- **LangGraph** reuses unchanged history and skips redundant indexing while streaming replies ([#1811](https://github.com/cacheplane/threadplane/pull/1811), [#1817](https://github.com/cacheplane/threadplane/pull/1817), [#1827](https://github.com/cacheplane/threadplane/pull/1827)).
- **Examples and guides** cover running React Chat with LangGraph and AG-UI and explain when to use A2UI v0.9 chat or Basic 1.0 surfaces ([#1849](https://github.com/cacheplane/threadplane/pull/1849), [#1844](https://github.com/cacheplane/threadplane/pull/1844)).

## 0.4.0 (2026-12-18)

Angular and React now share the same session contract. You can switch between LangGraph, AG-UI and a simulated agent by changing the session factory while keeping your chat UI.

### Breaking changes from 0.3.7

- **Replace the Angular packages together.** `@threadplane/chat` and `@threadplane/render` end at 0.3.7. Install `@threadplane/angular` and your adapter at 0.4.0. Import chat and render from `@threadplane/angular/chat` and `@threadplane/angular/render`. See the [Angular upgrade guide](https://threadplane.ai/docs/angular/chat/migrations/upgrading) for the moved imports and signal names.
- **Move providers to Angular.** Import `provideAgent` and `injectAgent` from `@threadplane/angular` and `provideFakeAgent` from `@threadplane/angular/testing`. Pass an async factory to `provideAgent` and forward its context to the adapter's `createSession`. The adapters no longer export Angular providers.
- **Load optional UI explicitly.** Angular threads, citations, select and overlay components have separate chat entry points. Import A2UI from `@threadplane/angular/a2ui` and pass it through the chat's `[a2ui]` input. For math, register `provideChatMath(() => import('katex'))` from `@threadplane/angular/chat/math`.
- **Check your peers.** AG-UI requires `@ag-ui/client ^1.0.4`. Angular client tools can use a Standard JSON Schema validator. If you use Zod for those tools, install `zod ^4.2.0`.

### Highlights

- **[React SDK](https://threadplane.ai/docs/react/getting-started/quickstart).** Install `@threadplane/react`, `@threadplane/core` and `@threadplane/content` together at 0.4.0 with React and React DOM `^19.2.4`. Start with `AgentProvider` and `Chat`, or build your own UI with hooks, streaming Markdown, render props and the debug panel. A2UI is an optional peer.
- **Edit and recover conversations.** Both chats support editing sent messages. LangGraph can restore versions with `historyState: true`, save interrupted answers and retry a failed send after checking the thread. AG-UI resends from the edit point. Stateful servers need to replace the superseded turns.
- **Render A2UI Basic 1.0.** Pair `@threadplane/a2ui/v1` with `@threadplane/react/a2ui/v1` or `@threadplane/angular/a2ui/v1` for validated forms and incremental updates. Negotiate the version before creating a session. Existing v0.9 and v0.9.1 integrations keep their imports.
- **Keep long threads responsive.** LangGraph batches snapshot updates and Angular chat skips unchanged history as a reply streams. Angular also offers experimental measured history and navigation by message ID.

## 0.4.0-rc.7 (2026-12-17)

### ✨ Highlights

- **Opt in to A2UI Basic 1.0** with `@threadplane/a2ui/v1` and the native `@threadplane/angular/a2ui/v1` or `@threadplane/react/a2ui/v1` renderer. Negotiate the version before creating a session. Existing v0.9 and v0.9.1 integrations keep their imports and avoid loading the new engine ([#1798](https://github.com/cacheplane/threadplane/pull/1798)).
- **Forms send edited values.** The 1.0 runtime supports inline and incremental surfaces, validates fields before submission, and returns versioned actions. Hosts choose which functions to expose and handle delivery.

### Examples and integrations

- The Strands example can run on Amazon Bedrock and AgentCore Runtime through a signing proxy ([#1771](https://github.com/cacheplane/threadplane/pull/1771)).
- The AG-UI examples use the updated LangGraph and Strands bridges ([#1768](https://github.com/cacheplane/threadplane/pull/1768)). The Strands guide includes runnable TypeScript, Angular and React approval examples ([#1796](https://github.com/cacheplane/threadplane/pull/1796)). The scheduler now shows the decided booking state after resume ([#1777](https://github.com/cacheplane/threadplane/pull/1777)).

## 0.4.0-rc.6 (2026-12-16)

### ✨ Highlights

- **A message that never reached the server can be sent again.** When a LangGraph request failed before the server answered, the chat offered only Check status. If the check now finds the message is not on the thread, the error changes to "Your message was not sent. Try again." and Retry sends it once with the same message ID. If the thread cannot be read when Retry runs, nothing is sent. React `Chat` offers Retry through the session by default, and `onRetry` still overrides it ([#1786](https://github.com/cacheplane/threadplane/pull/1786)).
- **Angular chat can measure long histories (experimental).** An opt-in measured history keeps the reading position while answers stream, and message navigation reveals a loaded message by ID ([#1766](https://github.com/cacheplane/threadplane/pull/1766), [#1785](https://github.com/cacheplane/threadplane/pull/1785), [#1790](https://github.com/cacheplane/threadplane/pull/1790)).
- **`@threadplane/react` declares `@threadplane/a2ui` as an optional peer** at the release version, so npm resolves a matching A2UI package when an app installs it ([#1787](https://github.com/cacheplane/threadplane/pull/1787)).

### 🚀 Features

- **angular:** add experimental measured history and message navigation ([#1766](https://github.com/cacheplane/threadplane/pull/1766))
- **cockpit:** add compact React approval examples for four runtimes ([#1789](https://github.com/cacheplane/threadplane/pull/1789))
- **website:** tighter, consistent docs page head and spacing ([#1767](https://github.com/cacheplane/threadplane/pull/1767))

### 🩹 Fixes

- **angular:** keep measured history inside one ResizeObserver delivery ([#1785](https://github.com/cacheplane/threadplane/pull/1785))
- **angular:** follow late answer growth only while pinned ([#1790](https://github.com/cacheplane/threadplane/pull/1790))
- **cockpit:** bound the React cockpit aimock backend teardown ([#1784](https://github.com/cacheplane/threadplane/pull/1784))
- **langgraph,react:** let a failed send be retried once Check status finds it never landed ([#1786](https://github.com/cacheplane/threadplane/pull/1786))
- **react:** let useAgentSession() fill an optional session target ([#1775](https://github.com/cacheplane/threadplane/pull/1775))
- **react:** declare @threadplane/a2ui as an optional peer ([#1787](https://github.com/cacheplane/threadplane/pull/1787))
- **website:** repair navigation, responsive layouts, docs links and API identity ([#1792](https://github.com/cacheplane/threadplane/pull/1792))

## 0.4.0-rc.5 (2026-12-15)

### ✨ Highlights

- **`@threadplane/react` is published.** The React binding and chat UI join the release group as the eighth package and publish at the shared version, starting with this candidate. Its `core` and `content` peers are pinned to the release like the other packages ([#1772](https://github.com/cacheplane/threadplane/pull/1772)).
- **A tool call that Stop interrupted gets an answer.** On LangGraph, Stop during a tool call left the thread on a tool call with no result, so the model rejected the next message on that thread. Once the backend reports the run stopped, the session writes a result for each unanswered call on the newest answer, saying the outcome is unknown. The Angular and React chats show such a call as Stopped, not Failed, and `@threadplane/core` exports `STOPPED_TOOL_RESULT` and `isStoppedToolCall` ([#1763](https://github.com/cacheplane/threadplane/pull/1763)).
- **Agent context, READMEs and the upgrade guide match the 0.4.0 layout.** The agent-context samples use the asynchronous session factory `provideAgent` requires, and the upgrade guide covers turning math rendering back on with `provideChatMath` ([#1761](https://github.com/cacheplane/threadplane/pull/1761)).

### 🚀 Features

- **react:** make @threadplane/react a published package ([#1772](https://github.com/cacheplane/threadplane/pull/1772))
- **website:** quieter, navigable API reference pages ([#1758](https://github.com/cacheplane/threadplane/pull/1758))
- **website:** show agent workflows across React and Angular ([#1762](https://github.com/cacheplane/threadplane/pull/1762))

### 🩹 Fixes

- **langgraph:** answer the tool call a stop interrupted ([#1763](https://github.com/cacheplane/threadplane/pull/1763))
- **whitepapers:** move the evidence ledger's package pins to 0.4.0-rc.4 ([#1778](https://github.com/cacheplane/threadplane/pull/1778))

### 🔥 Performance

- **website:** cut prerendered docs and API page weight by 62% ([#1765](https://github.com/cacheplane/threadplane/pull/1765))

## 0.4.0-rc.4 (2026-12-14)

### ✨ Highlights

- **A version the session refuses to show is announced.** The Angular and React chat swallowed a rejected `selectVersion`, so the version switcher looked enabled and did nothing. The version on screen still stays, and the polite status region now says "That version cannot be shown." ([#1746](https://github.com/cacheplane/threadplane/pull/1746)).
- **The standalone Angular markdown component shows a code block's title.** `<threadplane-markdown>` ignored the title in a fence's info string (` ```ts title="src/a.ts" `), which the chat markdown has shown since rc.3. It now renders the title above the block, and `<code>` carries the conventional `language-*` class. An untitled block is still a bare `<pre>` ([#1750](https://github.com/cacheplane/threadplane/pull/1750)).
- **Inline code stands out on light themes.** Inline code used a fill that barely showed on a white page. It now shares the code block's fill and has a 1px border; dark themes look as they did ([#1743](https://github.com/cacheplane/threadplane/pull/1743)).
- **Edit and regenerate keep a stopped answer on the AG-UI LangGraph example backends.** After Stop, the example's forking agent rebuilt history from a checkpoint that lacked the stopped answer, so the next regenerate or edit dropped it. The agent now keeps the request's records that the checkpoint lacks. Every React AG-UI example now offers message editing. These are changes to the examples, not to the published packages ([#1748](https://github.com/cacheplane/threadplane/pull/1748), [#1749](https://github.com/cacheplane/threadplane/pull/1749)).

### 🚀 Features

- **angular:** show a fenced code block's title in threadplane-markdown ([#1750](https://github.com/cacheplane/threadplane/pull/1750))
- **cockpit:** open Angular examples in light mode ([#1751](https://github.com/cacheplane/threadplane/pull/1751))
- **cockpit:** message editing on the remaining React AG-UI examples ([#1749](https://github.com/cacheplane/threadplane/pull/1749))
- **website:** page actions live in the workspace header menu ([#1755](https://github.com/cacheplane/threadplane/pull/1755))
- **website:** restore documentation links and guide Angular chat discovery ([#1756](https://github.com/cacheplane/threadplane/pull/1756))

### 🩹 Fixes

- **chat:** announce a version selection the session refuses ([#1746](https://github.com/cacheplane/threadplane/pull/1746))
- **chat:** make inline code stand out on light themes ([#1743](https://github.com/cacheplane/threadplane/pull/1743))
- **cockpit:** edit and regenerate keep history the fork checkpoint lacks ([#1748](https://github.com/cacheplane/threadplane/pull/1748))

### 🔥 Performance

- **website:** stop shipping the whole route table and API index in every page ([#1754](https://github.com/cacheplane/threadplane/pull/1754))

## 0.4.0-rc.3 (2026-12-13)

### ✨ Highlights

- **A stopped edit or regenerate keeps its answer, and its versions stay reachable.** On LangGraph, Stop during an edit or a regenerate dropped the text it interrupted, and the version switcher could not step to or past the stopped version. The text is now written to the thread, and `selectVersion` enters a checkpoint a stopped run left the way it enters a completed one. A version that waits on a decision is still refused ([#1724](https://github.com/cacheplane/threadplane/pull/1724), [#1739](https://github.com/cacheplane/threadplane/pull/1739)).
- **A streaming answer no longer re-renders the history above it.** In the Angular chat, each delta now updates only the streaming row, and message controls read run state without refreshing earlier rows. The LangGraph session processes a snapshot as one batch; with 10,000 history messages and 200 text deltas, median completion fell from 5,124 ms to 98 ms ([#1719](https://github.com/cacheplane/threadplane/pull/1719), [#1728](https://github.com/cacheplane/threadplane/pull/1728), [#1732](https://github.com/cacheplane/threadplane/pull/1732), [#1735](https://github.com/cacheplane/threadplane/pull/1735)).
- **AG-UI: a resumed run keeps the finished answer complete.** A run resumed without a new user message marked the last finished answer as streaming again, and a development build logged a markdown contract violation on every approval ([#1729](https://github.com/cacheplane/threadplane/pull/1729)).
- **Edit and regenerate replace the turn on the AG-UI example backends.** The session resends history from the edited or regenerated message; a backend that keeps its own history has to drop the turns after it. The LangGraph bridge and Mastra examples now do, and the Mastra example also rewinds working memory. These are changes to the example servers, not to the published packages; the edit and versions guide describes what a stateful backend needs ([#1723](https://github.com/cacheplane/threadplane/pull/1723), [#1727](https://github.com/cacheplane/threadplane/pull/1727), [#1731](https://github.com/cacheplane/threadplane/pull/1731), [#1738](https://github.com/cacheplane/threadplane/pull/1738)).

### 🚀 Features

- **chat:** show a fenced code block's title in its header ([#1730](https://github.com/cacheplane/threadplane/pull/1730))
- **cockpit:** the React AG-UI client-tools example offers message editing ([#1734](https://github.com/cacheplane/threadplane/pull/1734))
- **examples:** move every example backend to the gpt-6 models ([#1717](https://github.com/cacheplane/threadplane/pull/1717))

### 🩹 Fixes

- make local-only test failures pass on a clean checkout ([#1737](https://github.com/cacheplane/threadplane/pull/1737))
- **ag-ui:** a resumed run keeps the finished answer complete; refund demo names its customer ([#1729](https://github.com/cacheplane/threadplane/pull/1729))
- **ag-ui:** regenerate replaces its answer on stateful backends; Mastra working memory rewinds ([#1738](https://github.com/cacheplane/threadplane/pull/1738))
- **angular:** isolate streaming response updates from history templates ([#1728](https://github.com/cacheplane/threadplane/pull/1728))
- **cockpit:** an edit replaces its turn on the AG-UI LangGraph backends ([#1727](https://github.com/cacheplane/threadplane/pull/1727))
- **cockpit:** name the build command when a React example is not built ([#1733](https://github.com/cacheplane/threadplane/pull/1733))
- **examples:** an edit replaces its turn on the AG-UI example server ([#1723](https://github.com/cacheplane/threadplane/pull/1723))
- **langgraph:** keep the answer a stop interrupted on regenerate and edit ([#1724](https://github.com/cacheplane/threadplane/pull/1724))
- **langgraph:** a version a stopped run left can be selected again ([#1739](https://github.com/cacheplane/threadplane/pull/1739))
- **mastra:** an edit replaces its turn in Mastra memory; cover AG-UI edits end to end ([#1731](https://github.com/cacheplane/threadplane/pull/1731))
- **website:** generate API docs through Nx instead of committing them ([#1740](https://github.com/cacheplane/threadplane/pull/1740))

### 🔥 Performance

- **langgraph:** batch snapshot reconciliation and canonical message updates ([#1719](https://github.com/cacheplane/threadplane/pull/1719))
- **angular:** skip unchanged history in response reconciliation ([#1732](https://github.com/cacheplane/threadplane/pull/1732))
- **angular:** observe run state in message controls without refreshing history ([#1735](https://github.com/cacheplane/threadplane/pull/1735))

## 0.4.0-rc.2 (2026-12-11)

### ✨ Highlights

- **Edit a sent message and switch between versions.** The session contract gains optional `edit(messageId, content)` and `selectVersion(messageId, index)`, with `versions` and `branch` on the snapshot. LangGraph forks from the checkpoint before the edited message and, with `historyState: true`, publishes versions; AG-UI resends from the edited message and has no versions. The Angular and React chat UIs add a message editor, a version switcher and an Edit button on user messages ([#1710](https://github.com/cacheplane/threadplane/pull/1710)).
- **A stopped answer survives a reload.** On LangGraph, the text streamed before Stop is written to the thread instead of being lost ([#1718](https://github.com/cacheplane/threadplane/pull/1718)).
- **`zod` is an optional peer of `@threadplane/angular`.** The package imports no validator, so an application without client tools no longer gets a missing-peer warning, and one on zod 3 for its own code no longer gets a conflict. Applications that declare client tools with zod keep `zod ^4.2.0` in their own dependencies ([#1721](https://github.com/cacheplane/threadplane/pull/1721)).

### 🚀 Features

- **chat:** edit a sent message and switch between versions ([#1710](https://github.com/cacheplane/threadplane/pull/1710))

### 🩹 Fixes

- **langgraph:** keep the answer a stop interrupted. After Stop, once the backend reports the run interrupted, the session writes the stopped answer's text to the thread, so a reload keeps it and the next run knows what was said. A queued run waits for that write ([#1718](https://github.com/cacheplane/threadplane/pull/1718))
- **angular:** make zod an optional peer ([#1721](https://github.com/cacheplane/threadplane/pull/1721))
- **ag-ui:** the peer range on `@ag-ui/client` rises from `^1.0.1` to `^1.0.4`. Client releases before 1.0.4 depend on zod 3, which puts a second copy of zod in an application that uses zod 4. Applications on `@ag-ui/client` 1.0.1 to 1.0.3 should update it ([#1720](https://github.com/cacheplane/threadplane/pull/1720))

## 0.4.0-rc.1 (2026-12-11)

### ⚠️  Breaking Changes

- **zod 4.2 or later.** The `zod` peer range of `@threadplane/angular` is now `^4.2.0`. Client tool schemas describe themselves as JSON Schema through zod's own `toJSONSchema()` method, and chat no longer imports zod. A schema from zod 3.25, 4.0 or 4.1 passed to `tools()` throws an error that names the tool ([#1707](https://github.com/cacheplane/threadplane/pull/1707)).

### ✨ Highlights

- **zod is out of the initial load.** With zod 4 and a backend or renderer that also uses zod, one import in chat put about 450 kB of zod in the JavaScript a chat application loads up front. That import is gone, a build check keeps it out, and the size gate now measures against zod 4 ([#1707](https://github.com/cacheplane/threadplane/pull/1707)).
- **Client tools accept any Standard JSON Schema validator**, not only zod ([#1707](https://github.com/cacheplane/threadplane/pull/1707)).
- **`FakeAgent` type-checks beside a second RxJS copy.** `@ag-ui/client` pins RxJS `7.8.1` exactly, so an application on another `7.8.x` holds two copies, and `new FakeAgent()` failed to compile there. Its `run()` is now declared with the client's own stream type. The AG-UI installation page shows the override that keeps one copy ([#1709](https://github.com/cacheplane/threadplane/pull/1709)).

### 🩹 Fixes

- **ag-ui:** FakeAgent type-checks beside a second rxjs copy ([#1709](https://github.com/cacheplane/threadplane/pull/1709))
- **langgraph:** cancel the active run on the backend when stop is called ([#1708](https://github.com/cacheplane/threadplane/pull/1708))

### 🔥 Performance

- ⚠️  **angular:** keep zod out of a chat app's initial load ([#1707](https://github.com/cacheplane/threadplane/pull/1707))

## 0.4.0-rc.0 (2026-12-10)

### ⚠️  Breaking Changes

- **New package layout.** The Angular bindings, the chat UI and the render engine ship as one package, `@threadplane/angular`, with `@threadplane/angular/chat` and `@threadplane/angular/render` entry points. `@threadplane/chat` and `@threadplane/render` are retired at 0.3.7. `@threadplane/core` and `@threadplane/content` are new packages that `@threadplane/angular` depends on ([#1686](https://github.com/cacheplane/threadplane/pull/1686)).
- **Angular agent on the session contract.** `provideAgent()` and `injectAgent()` move to `@threadplane/angular` and take a `createSession` factory; `@threadplane/langgraph` and `@threadplane/ag-ui` export `createSession()` and no Angular code. The injected agent is the session's snapshot fields as signals plus its commands ([#1685](https://github.com/cacheplane/threadplane/pull/1685)).
- **Session factories are async.** `createSession` must return a Promise of the session. Write it with `import('@threadplane/langgraph')` and the backend loads on demand ([#1694](https://github.com/cacheplane/threadplane/pull/1694)).
- **A2UI has its own entry point.** Every A2UI export moves from the chat entry to `@threadplane/angular/a2ui`, and `<chat>` renders A2UI through a new `[a2ui]` input ([#1691](https://github.com/cacheplane/threadplane/pull/1691)).
- **Threads, citations and the select menu have their own entry points.** Their components move to `@threadplane/angular/chat/threads`, `/chat/citations`, `/chat/select` and `/chat/overlay` ([#1696](https://github.com/cacheplane/threadplane/pull/1696)).
- **Math is opt in.** Chat no longer imports `katex`. Add `provideChatMath(() => import('katex'))` from `@threadplane/angular/chat/math` to render math ([#1686](https://github.com/cacheplane/threadplane/pull/1686)).

The upgrade guide lists every moved import: `apps/website/content/docs/angular/chat/migrations/upgrading.mdx`.

### ✨ Highlights

- **Smaller initial load.** A minimal Angular chat application loads 451 kB of JavaScript up front, down from 1,556 kB. The backend, the generative UI renderer with json-render, A2UI, the thread list, the model picker and citations load when they are first used ([#1691](https://github.com/cacheplane/threadplane/pull/1691), [#1692](https://github.com/cacheplane/threadplane/pull/1692), [#1694](https://github.com/cacheplane/threadplane/pull/1694), [#1696](https://github.com/cacheplane/threadplane/pull/1696)).
- **Initial-load size gate.** CI builds minimal Angular and React chat applications from the packed packages and fails when their initial JavaScript grows past a budget ([#1690](https://github.com/cacheplane/threadplane/pull/1690)).
- **Framework-neutral sessions.** One `AgentSession` contract in `@threadplane/core` backs LangGraph and AG-UI, so the same session drives Angular and the React work in the repository ([#1685](https://github.com/cacheplane/threadplane/pull/1685)).

### 🚀 Features

- connected thread sidebar for React and Angular ([#1637](https://github.com/cacheplane/threadplane/pull/1637))
- ⚠️  move Angular onto the framework-neutral AgentSession contract ([#1685](https://github.com/cacheplane/threadplane/pull/1685), [#1679](https://github.com/cachepla
- **ag-ui:** claim client tool calls in an execution store ([#1689](https://github.com/cacheplane/threadplane/pull/1689))
- **ag-ui:** publish finished child agents from earlier runs and accept them when restoring a session ([#1526](https://github.com/cacheplane/threadplane/pull/1526))
- **ag-ui:** fill the session plan from the todos state key for React apps ([#1544](https://github.com/cacheplane/threadplane/pull/1544))
- **ag-ui:** project the native transcript to core messages with timed reasoning ([#1591](https://github.com/cacheplane/threadplane/pull/1591))
- **ag-ui:** project native tool calls and tool records to core tool calls ([#1592](https://github.com/cacheplane/threadplane/pull/1592))
- **ag-ui:** export the core message and tool-call selectors from the candidate entry ([#1595](https://github.com/cacheplane/threadplane/pull/1595))
- **ag-ui:** wrap the native session as a core AgentSession ([#1596](https://github.com/cacheplane/threadplane/pull/1596))
- **ag-ui:** project sources listed in state as message citations ([#1598](https://github.com/cacheplane/threadplane/pull/1598))
- **ag-ui:** read the pending decision and its phase for approval views ([#1599](https://github.com/cacheplane/threadplane/pull/1599))
- **ag-ui:** keep the HTTP status of a failed request and name a rejected credential ([#1600](https://github.com/cacheplane/threadplane/pull/1600))
- **ag-ui:** regenerate a response from the React AG-UI session ([#1645](https://github.com/cacheplane/threadplane/pull/1645))
- **ag-ui:** type the session's state and publish it in the core view ([#1658](https://github.com/cacheplane/threadplane/pull/1658))
- **ag-ui:** make the session a core AgentSession ([#1659](https://github.com/cacheplane/threadplane/pull/1659))
- **ag-ui:** answer interrupts through the core resume command ([#1677](https://github.com/cacheplane/threadplane/pull/1677))
- **ag-ui:** keep earlier child agents and continue a paused child ([#1681](https://github.com/cacheplane/threadplane/pull/1681), [#1679](https://github.com/cacheplane/th
- ⚠️  **angular:** move the chat UI and render engine into @threadplane/angular ([#1686](https://github.com/cacheplane/threadplane/pull/1686), [#1679](https://github.
- ⚠️  **angular:** move A2UI to @threadplane/angular/a2ui ([#1691](https://github.com/cacheplane/threadplane/pull/1691))
- ⚠️  **angular:** async session factories, so the backend loads on demand ([#1694](https://github.com/cacheplane/threadplane/pull/1694))
- **benchmark:** show the child agent card in the React consumer ([#1554](https://github.com/cacheplane/threadplane/pull/1554))
- **blog:** Debugging an Angular Agent UI with AG-UI DevTools ([#1441](https://github.com/cacheplane/threadplane/pull/1441))
- **chat:** show confirmed tool outcomes and unify recovery UX ([#1485](https://github.com/cacheplane/threadplane/pull/1485))
- **chat:** tool labels, progress view and inline approvals ([#1515](https://github.com/cacheplane/threadplane/pull/1515))
- **chat:** one-line record after an inline approval is answered ([#1536](https://github.com/cacheplane/threadplane/pull/1536))
- **chat:** "Retrying …" lead while a declared retry runs, "Retry response" on run errors ([#1537](https://github.com/cacheplane/threadplane/pull/1537))
- **chat:** show each call's sources under its row in an open tool group ([#1538](https://github.com/cacheplane/threadplane/pull/1538))
- **chat:** chat-approval-card takes a request, so client-tool asks use the approval pattern ([#1559](https://github.com/cacheplane/threadplane/pull/1559))
- **chat:** list the plan's pending steps after a browser view the turn waits on ([#1561](https://github.com/cacheplane/threadplane/pull/1561))
- **chat:** list what a child agent read in the message's Sources panel ([#1568](https://github.com/cacheplane/threadplane/pull/1568))
- **chat:** copy code blocks and replace Markdown node views ([#1601](https://github.com/cacheplane/threadplane/pull/1601))
- **chat,react:** app-declared tool failures and a per-call result slot ([#1501](https://github.com/cacheplane/threadplane/pull/1501))
- **chat,react:** outcome registry, declared retry, receipts and a status panel ([#1504](https://github.com/cacheplane/threadplane/pull/1504))
- **chat,react:** list tool-declared sources in the message Sources panel ([#1513](https://github.com/cacheplane/threadplane/pull/1513))
- **chat,react:** source snippets and icons, a React option for custom Sources panels, panel polish ([#1514](https://github.com/cacheplane/threadplane/pull/1514))
- **cockpit:** the client-tools graph writes a plan for multi-tool turns ([#1557](https://github.com/cacheplane/threadplane/pull/1557))
- **cockpit:** the AG-UI client-tools demo plans trips and asks through the approval card ([#1563](https://github.com/cacheplane/threadplane/pull/1563))
- **cockpit:** the React AG-UI client-tools demo runs on Chat, plans trips and asks through the approval card ([#1565](https://github.com/cacheplane/threadplane/pull/1565
- **cockpit,docs:** partial-failure recovery recipe for tool calls ([#1503](https://github.com/cacheplane/threadplane/pull/1503))
- **content:** add citation display helpers for React cards ([#1455](https://github.com/cacheplane/threadplane/pull/1455))
- **core:** expose runtime custom events on framework-neutral sessions ([#1631](https://github.com/cacheplane/threadplane/pull/1631))
- **core:** add a fake agent session to @threadplane/core/testing ([#1632](https://github.com/cacheplane/threadplane/pull/1632))
- **core:** add typed application state to the session contract ([#1654](https://github.com/cacheplane/threadplane/pull/1654))
- **core,langgraph,react:** progress view for running tool groups, with the session plan ([#1529](https://github.com/cacheplane/threadplane/pull/1529))
- **docs:** integrate resizable learning workbench with replay, live, and source ([#1467](https://github.com/cacheplane/threadplane/pull/1467))
- **examples:** pass running to MessageList in the React examples ([#1587](https://github.com/cacheplane/threadplane/pull/1587))
- **examples:** render the React deep-agents planning and subagents examples with Chat defaults ([#1589](https://github.com/cacheplane/threadplane/pull/1589))
- **langgraph:** measure reasoning time in the framework-neutral session ([#1588](https://github.com/cacheplane/threadplane/pull/1588))
- **langgraph:** add a framework-neutral thread directory to the runtime ([#1636](https://github.com/cacheplane/threadplane/pull/1636))
- **langgraph:** create the thread on the first message in the React session ([#1646](https://github.com/cacheplane/threadplane/pull/1646))
- **langgraph:** time reasoning in subgraph messages ([#1653](https://github.com/cacheplane/threadplane/pull/1653))
- **langgraph:** record lifecycle timestamps on the runtime session ([#1651](https://github.com/cacheplane/threadplane/pull/1651))
- **langgraph:** type the session's graph state and rename values to state ([#1657](https://github.com/cacheplane/threadplane/pull/1657))
- **langgraph:** publish child graphs as core child agents ([#1678](https://github.com/cacheplane/threadplane/pull/1678), [#1679](https://github.com/cacheplane/threadplan
- **react:** add default citation card visuals ([#1463](https://github.com/cacheplane/threadplane/pull/1463))
- **react:** show current streaming message caret ([#1496](https://github.com/cacheplane/threadplane/pull/1496))
- **react:** support previous message role context and spacing ([#1498](https://github.com/cacheplane/threadplane/pull/1498))
- **react:** reveal assistant message controls on hover and focus ([#1499](https://github.com/cacheplane/threadplane/pull/1499))
- **react:** support compact message action icons ([3127bf17f](https://github.com/cacheplane/threadplane/commit/3127bf17f))
- **react:** add controlled Select and share the anchored-menu engine ([#1505](https://github.com/cacheplane/threadplane/pull/1505))
- **react:** add controlled MessageRating for response feedback ([#1509](https://github.com/cacheplane/threadplane/pull/1509))
- **react:** add app-owned leading, trailing and footer slots to ChatInput ([#1516](https://github.com/cacheplane/threadplane/pull/1516))
- **react:** call-specific tool labels, quieter grouped rows, sources under their call ([#1527](https://github.com/cacheplane/threadplane/pull/1527))
- **react:** "Retrying …" lead while a declared retry runs, "Retry response" on run errors ([#1528](https://github.com/cacheplane/threadplane/pull/1528))
- **react:** add label typeahead to Select and OverflowMenu ([#1519](https://github.com/cacheplane/threadplane/pull/1519))
- **react:** add app-owned banner and attachments slots to ChatInput ([#1521](https://github.com/cacheplane/threadplane/pull/1521))
- **react:** let apps render one tool call themselves with renderToolCall ([#1524](https://github.com/cacheplane/threadplane/pull/1524))
- **react:** add SubagentCard and place child agents in the tool call that started them ([#1525](https://github.com/cacheplane/threadplane/pull/1525))
- **react:** Sources count pill, index badges and whole-card links to match Angular ([#1520](https://github.com/cacheplane/threadplane/pull/1520))
- **react:** inline approval panel, Chat approval slot and an answered-approval record ([#1530](https://github.com/cacheplane/threadplane/pull/1530))
- **react:** the client-tools booking follows the approval pattern ([#1546](https://github.com/cacheplane/threadplane/pull/1546))
- **react:** render a read-only A2UI surface with the static basic catalog ([#1532](https://github.com/cacheplane/threadplane/pull/1532))
- **react:** add Image, Icon, List, Video and AudioPlayer to the A2UI catalog ([#1534](https://github.com/cacheplane/threadplane/pull/1534))
- **react:** add Tabs and Modal to the A2UI catalog ([#1535](https://github.com/cacheplane/threadplane/pull/1535))
- **react:** write A2UI TextField, CheckBox and Slider edits to the surfaces store ([#1543](https://github.com/cacheplane/threadplane/pull/1543))
- **react:** add the A2UI Button and hand its event action to onAction ([#1548](https://github.com/cacheplane/threadplane/pull/1548))
- **react:** add A2UI ChoicePicker and DateTimeInput ([#1549](https://github.com/cacheplane/threadplane/pull/1549))
- **react:** keep child agent cards across turns and reloads ([#1533](https://github.com/cacheplane/threadplane/pull/1533))
- **react:** dogfood Chat's progress view and approval slot in the client-tools example ([#1547](https://github.com/cacheplane/threadplane/pull/1547))
- **react:** gate A2UI actions on validation checks ([#1552](https://github.com/cacheplane/threadplane/pull/1552))
- **react:** run A2UI function calls in props and Button actions ([#1555](https://github.com/cacheplane/threadplane/pull/1555))
- **react:** stamp A2UI child templates per list item ([#1556](https://github.com/cacheplane/threadplane/pull/1556))
- **react:** apply the A2UI surface theme ([#1558](https://github.com/cacheplane/threadplane/pull/1558))
- **react:** add Replay and Fork requests to Timeline rows ([#1562](https://github.com/cacheplane/threadplane/pull/1562))
- **react:** add a GenerativeUiSkeleton placeholder ([#1564](https://github.com/cacheplane/threadplane/pull/1564))
- **react:** add a Trace disclosure for one step of work ([#1566](https://github.com/cacheplane/threadplane/pull/1566))
- **react:** add LauncherButton and ChatWindow ([#1572](https://github.com/cacheplane/threadplane/pull/1572))
- **react:** mark Markdown code blocks with their language class ([#1574](https://github.com/cacheplane/threadplane/pull/1574))
- **react:** add a toggle shortcut to ChatPopup ([#1575](https://github.com/cacheplane/threadplane/pull/1575))
- **react:** add replay and fork requests to the debug panel ([#1576](https://github.com/cacheplane/threadplane/pull/1576))
- **react:** let Chat show a welcome greeting for an empty conversation ([#1577](https://github.com/cacheplane/threadplane/pull/1577))
- **react:** let Chat say how a run ended and explain a blocked send ([#1579](https://github.com/cacheplane/threadplane/pull/1579))
- **react:** add built-in copy and rating under assistant messages ([#1582](https://github.com/cacheplane/threadplane/pull/1582))
- **react:** let Markdown typeset math with an app-supplied renderer ([#1584](https://github.com/cacheplane/threadplane/pull/1584))
- **react:** show the typing indicator inside MessageList while running ([#1583](https://github.com/cacheplane/threadplane/pull/1583))
- **react:** add built-in row actions to ThreadList and ProjectList ([#1585](https://github.com/cacheplane/threadplane/pull/1585))
- **react:** show a multi-step turn's reasoning once with steps and duration ([#1586](https://github.com/cacheplane/threadplane/pull/1586))
- **react:** skip tool rows whose call the transcript already shows ([#1593](https://github.com/cacheplane/threadplane/pull/1593), [#1589](https://github.com/cacheplane/t
- **react:** render generated UI carried by a message in the transcript ([#1604](https://github.com/cacheplane/threadplane/pull/1604))
- **react:** run spec actions and write state from RenderSpec ([#1605](https://github.com/cacheplane/threadplane/pull/1605))
- **react:** accumulate a message's A2UI envelopes into rendered surfaces ([#1609](https://github.com/cacheplane/threadplane/pull/1609))
- **react:** add a dialog presentation to ApprovalCard ([#1618](https://github.com/cacheplane/threadplane/pull/1618))
- **react:** run actions and write state from spec surfaces in the transcript ([#1617](https://github.com/cacheplane/threadplane/pull/1617))
- **react:** list conversations beside Chat with a threads prop ([#1622](https://github.com/cacheplane/threadplane/pull/1622))
- **react:** regenerate an answer from the built-in message actions ([#1607](https://github.com/cacheplane/threadplane/pull/1607))
- **react:** answer interactive client tools in the Chat transcript ([#1603](https://github.com/cacheplane/threadplane/pull/1603))
- **react:** add composed sidebar sections for ChatSidenav ([#1621](https://github.com/cacheplane/threadplane/pull/1621))
- **react:** drag pinned thread rows to reorder them ([#1619](https://github.com/cacheplane/threadplane/pull/1619))
- **react:** report agent signals and render resolution to Threadplane DevTools ([#1633](https://github.com/cacheplane/threadplane/pull/1633))
- **react:** add an opt-in source disclosure under transcript surfaces ([#1620](https://github.com/cacheplane/threadplane/pull/1620))
- **react:** add a header slot to Chat ([#1613](https://github.com/cacheplane/threadplane/pull/1613))
- **react:** add a per-message activity slot to Chat and MessageList ([#1616](https://github.com/cacheplane/threadplane/pull/1616))
- **react:** seed a writable store from a spec's own state ([#1627](https://github.com/cacheplane/threadplane/pull/1627))
- **react:** report render lifecycle events and record their timings ([#1628](https://github.com/cacheplane/threadplane/pull/1628))
- **react:** read the Angular --tplane-chat-* theme tokens in React chat ([#1630](https://github.com/cacheplane/threadplane/pull/1630))
- **react:** add an opt-in model picker to Chat ([#1611](https://github.com/cacheplane/threadplane/pull/1611))
- **react:** add a2uiClientCapabilities for A2UI catalog negotiation ([#1629](https://github.com/cacheplane/threadplane/pull/1629))
- **react:** add an opt-in Devtools button to ChatSidenav ([#1643](https://github.com/cacheplane/threadplane/pull/1643))
- **react:** add a run-activity slot to Chat ([#1615](https://github.com/cacheplane/threadplane/pull/1615))
- **react:** show A2UI actions by their label in the transcript ([#1641](https://github.com/cacheplane/threadplane/pull/1641))
- **react:** hide generative UI dispatcher tool rows in Chat ([#1639](https://github.com/cacheplane/threadplane/pull/1639))
- **react:** follow a data-theme ancestor in React chat ([#1640](https://github.com/cacheplane/threadplane/pull/1640))
- **react:** stream generated UI elements as they arrive ([#1647](https://github.com/cacheplane/threadplane/pull/1647), [#1604](https://github.com/cacheplane/threadplane/
- **react:** report the Chat lifecycle to content inside it and to the app ([#1642](https://github.com/cacheplane/threadplane/pull/1642))
- **react:** keep the active thread in the URL with useThreadRouting ([#1649](https://github.com/cacheplane/threadplane/pull/1649))
- **react:** show a placeholder while generated UI props are still undefined ([#1648](https://github.com/cacheplane/threadplane/pull/1648))
- **react:** show the session's child agents as subagent cards in Chat ([#1682](https://github.com/cacheplane/threadplane/pull/1682), [#1679](https://github.com/cacheplan
- **react:** answer session interrupts from Chat with renderInterrupt ([#1683](https://github.com/cacheplane/threadplane/pull/1683), [#1679](https://github.com/cacheplane
- **react:** add AgentProvider for async, provider-owned sessions ([#1695](https://github.com/cacheplane/threadplane/pull/1695))
- **react,angular:** add typed state observers for sessions ([#1660](https://github.com/cacheplane/threadplane/pull/1660))
- **runtime:** retry a confirmed failed run and report AG-UI token usage ([#1634](https://github.com/cacheplane/threadplane/pull/1634))
- **runtime:** configurable client-tool continuation limit ([#1688](https://github.com/cacheplane/threadplane/pull/1688))
- **website:** make documentation framework-aware ([#1458](https://github.com/cacheplane/threadplane/pull/1458))

### 🩹 Fixes

- restore main changes reverted by the A2UI stack landing ([#1556](https://github.com/cacheplane/threadplane/pull/1556), [#1567](https://github.com/cacheplane/threadplane
- **ag-ui:** follow snapshot order and keep reasoning time across a messages snapshot ([#1594](https://github.com/cacheplane/threadplane/pull/1594))
- **ag-ui,chat:** keep settled subagent cards across runs and label their tool calls ([#1518](https://github.com/cacheplane/threadplane/pull/1518))
- **chat:** keep mobile conversations and approvals usable ([bf10f3d6f](https://github.com/cacheplane/threadplane/commit/bf10f3d6f))
- **chat:** preserve iOS Safari viewport and reading position ([#1460](https://github.com/cacheplane/threadplane/pull/1460))
- **chat:** keep mobile Safari surfaces usable with the keyboard ([#1465](https://github.com/cacheplane/threadplane/pull/1465))
- **chat:** bound long-thread reactive dependencies ([#1488](https://github.com/cacheplane/threadplane/pull/1488))
- **chat:** consolidate chat tokens and enforce them with a style contract ([#1506](https://github.com/cacheplane/threadplane/pull/1506))
- **chat:** show a browser client tool as running while the agent works ([#1551](https://github.com/cacheplane/threadplane/pull/1551), [#1547](https://github.com/cachepla
- **chat:** give retry and Stop buttons their border, and separate the subagent name from its status ([#1570](https://github.com/cacheplane/threadplane/pull/1570))
- **chat:** compact the hidden actions row under earlier answers ([#1580](https://github.com/cacheplane/threadplane/pull/1580))
- **chat:** correct the A2UI theme presets and accent contrast, and add them to React ([#1606](https://github.com/cacheplane/threadplane/pull/1606))
- **chat:** show only the generated surface, without its source ([#1626](https://github.com/cacheplane/threadplane/pull/1626))
- **chat,react:** skip a run-error notice that only repeats a failed tool call ([#1510](https://github.com/cacheplane/threadplane/pull/1510))
- **chat,react:** head unlabelled tool rows with the tool name as words ([#1581](https://github.com/cacheplane/threadplane/pull/1581))
- **ci:** leave the runner's Ubuntu mirror list in place instead of forcing the public archive ([#1542](https://github.com/cacheplane/threadplane/pull/1542))
- **ci:** read index.html tags case-insensitively in the size gate ([#1693](https://github.com/cacheplane/threadplane/pull/1693))
- **deploy:** regenerate the ag-ui-dev deployment config after the client-tools graph change ([#1573](https://github.com/cacheplane/threadplane/pull/1573))
- **examples:** raise the canonical demo's initial bundle budget to 1.85 MB ([#1679](https://github.com/cacheplane/threadplane/pull/1679), [#1637](https://github.com/cach
- **parity:** drop the duplicate thread-directory disposition ([#1676](https://github.com/cacheplane/threadplane/pull/1676))
- **react:** move focus to the next waiting ask when one of several is answered ([#1635](https://github.com/cacheplane/threadplane/pull/1635))
- **react:** let useAgent render on the server ([#1644](https://github.com/cacheplane/threadplane/pull/1644))
- **smoke:** check idle interrupts composer readiness ([#1459](https://github.com/cacheplane/threadplane/pull/1459))
- **website:** upgrade Next to 16.4.6 to stop the dev server heap leak ([#1610](https://github.com/cacheplane/threadplane/pull/1610))
- **website:** serve built Angular examples in the control-plane CI pool ([#1602](https://github.com/cacheplane/threadplane/pull/1602))
- **workspace:** resize iframe hosts above the iOS keyboard ([#1468](https://github.com/cacheplane/threadplane/pull/1468))

### 🔥 Performance

- ⚠️  **angular:** load generative UI's renderer and json-render on demand ([#1692](https://github.com/cacheplane/threadplane/pull/1692))
- ⚠️  **angular:** load the thread list, model picker and citations on demand ([#1696](https://github.com/cacheplane/threadplane/pull/1696))
- **chat:** share transcript configuration reads ([#1475](https://github.com/cacheplane/threadplane/pull/1475))
- **chat:** skip unchanged historical markdown views ([#1480](https://github.com/cacheplane/threadplane/pull/1480))

## 0.3.7 (2026-11-06)

### Features

- **chat:** add a configurable composer `placeholder`, public `clearDraft()` methods on `ChatComponent` and `ChatInputComponent`, and projected composer footer/status content ([#1447](https://github.com/cacheplane/threadplane/pull/1447)).

### Performance

- **chat:** skip unrelated grouping preparation when a message's scoped tool-call list is empty. In the H1000 Angular regression fixture, 501 empty scopes avoid four configuration reads each during a fresh-wrapper tail update. Nonempty grouping and later live tool calls remain observable; native latency and FPS improvements have not been established ([#1453](https://github.com/cacheplane/threadplane/pull/1453)).

### Fixes

- **chat:** fix constrained textarea scrolling, mobile placeholder width, Firefox Markdown list flow, and message speaker positioning ([#1447](https://github.com/cacheplane/threadplane/pull/1447), [e524ab11d](https://github.com/cacheplane/threadplane/commit/e524ab11d)).
- **smoke:** pin the verified LangGraph SDK artifact ([#1450](https://github.com/cacheplane/threadplane/pull/1450)).

### Repository React work

- The private React implementation adds inline citation previews, collapsible Sources panels, merged Markdown sidecar sources, and custom citation-card rendering ([#1444](https://github.com/cacheplane/threadplane/pull/1444), [#1446](https://github.com/cacheplane/threadplane/pull/1446), [#1448](https://github.com/cacheplane/threadplane/pull/1448), [#1452](https://github.com/cacheplane/threadplane/pull/1452)). These are repository changes; the six synchronized npm packages remain chat, langgraph, ag-ui, render, a2ui, and telemetry.

## 0.3.6 (2026-11-05)

### Performance

- **chat:** read the shared transcript once per render instead of repeatedly reading it for every message's previous role and current state. Fresh message projections and mutable message updates remain observable. A real Angular 10,000-message regression fixture reduced transcript reads from 15,007 to 7 for one tail update; native latency and FPS improvements have not yet been established.

### Fixes

- **chat:** align spacing, typography and radii with the token scale ([#1439](https://github.com/cacheplane/threadplane/pull/1439)).
- **chat:** render approvals inside chat, popup and sidebar transcripts ([#1440](https://github.com/cacheplane/threadplane/pull/1440)).

## 0.3.5 (2026-11-04)

### ✨ Highlights

- **langgraph:** indexed exact-ID reconciliation removes triangular searches in full history snapshots.
- **langgraph:** unchanged empty tool-call and subagent state no longer repeatedly invalidates historical consumers during text streaming. Nonempty updates and thread resets remain observable.
- **chat:** task controls, keyboard behavior, speaker labels and bidirectional text improve ([#1435](https://github.com/cacheplane/threadplane/pull/1435)).

### 🚀 Features

- **docs:** generate SDK API reference for Angular and React ([#1418](https://github.com/cacheplane/threadplane/pull/1418))
- **growth:** LinkedIn engagement leads pipeline ([#1426](https://github.com/cacheplane/threadplane/pull/1426))
- **marketing:** voice lint, [BRIAN:] markers, and missed-slot hold ([#1422](https://github.com/cacheplane/threadplane/pull/1422))
- **react:** dogfood project overflow menus ([#1419](https://github.com/cacheplane/threadplane/pull/1419))
- **react:** add controlled welcome suggestions ([#1427](https://github.com/cacheplane/threadplane/pull/1427))
- **react:** resolve inline message citations ([#1433](https://github.com/cacheplane/threadplane/pull/1433))
- **react:** add controlled follow-up suggestions ([#1434](https://github.com/cacheplane/threadplane/pull/1434))
- **website:** align brand typography and spacing grid ([#1421](https://github.com/cacheplane/threadplane/pull/1421))

### 🩹 Fixes

- **ci:** pin the actual shared deployment image ([#1428](https://github.com/cacheplane/threadplane/pull/1428))
- **deploy:** validate the current shared image repository ([#1424](https://github.com/cacheplane/threadplane/pull/1424))
- **docs:** resolve source TSDoc and API declaration links ([#1423](https://github.com/cacheplane/threadplane/pull/1423))
- **website:** align API docs and prevent nested card links ([#1429](https://github.com/cacheplane/threadplane/pull/1429))

### 🔥 Performance

- **langgraph:** index exact IDs in history snapshots ([#1431](https://github.com/cacheplane/threadplane/pull/1431))
- **langgraph:** avoid redundant empty derived-state publications ([#1437](https://github.com/cacheplane/threadplane/pull/1437))

## 0.3.4 (2026-10-31)

### ✨ Highlights

- **chat:** upward scrolling during a streamed reply keeps history in view across token rendering and stream completion; the native return control resumes following the response.
- **langgraph:** interrupted and dispatched runs recover through read-only history reconciliation.

### 🚀 Features

- development-only devtools hook — adapters report which signals each event wrote ([#1203](https://github.com/cacheplane/threadplane/pull/1203))
- **blog:** publish AG-UI vs. WebMCP post with a custom share card ([#1370](https://github.com/cacheplane/threadplane/pull/1370))
- **langgraph:** reconcile interrupted resume attempts from history ([#1361](https://github.com/cacheplane/threadplane/pull/1361))
- **marketing:** add LinkedIn channel adapter ([#1379](https://github.com/cacheplane/threadplane/pull/1379))
- **marketing:** weekly content queue, cloud posting, and /week planning ([#1396](https://github.com/cacheplane/threadplane/pull/1396))
- **react:** present pinned conversation metadata ([#1349](https://github.com/cacheplane/threadplane/pull/1349))
- **react:** support collapsed sidenav content ([#1352](https://github.com/cacheplane/threadplane/pull/1352))
- **react:** add opt-in sidenav toggle shortcut ([#1353](https://github.com/cacheplane/threadplane/pull/1353))
- **react:** add app-owned sidenav search request ([#1354](https://github.com/cacheplane/threadplane/pull/1354))
- **react:** support app-owned thread row actions ([#1355](https://github.com/cacheplane/threadplane/pull/1355))
- **react:** add controlled overflow menu ([#1357](https://github.com/cacheplane/threadplane/pull/1357))
- **react:** support conversation context menus ([#1358](https://github.com/cacheplane/threadplane/pull/1358))
- **react:** support app-owned conversation renaming ([#1359](https://github.com/cacheplane/threadplane/pull/1359))
- **react:** support conversation pin and unpin ([#1362](https://github.com/cacheplane/threadplane/pull/1362))
- **react:** support conversation archive and unarchive ([#1363](https://github.com/cacheplane/threadplane/pull/1363))
- **react:** group and reorder pinned conversations ([#1365](https://github.com/cacheplane/threadplane/pull/1365))
- **react:** confirm conversation deletion ([#1368](https://github.com/cacheplane/threadplane/pull/1368))
- **react:** support custom conversation row templates ([#1373](https://github.com/cacheplane/threadplane/pull/1373))
- **react:** add controlled loaded project navigation ([#1377](https://github.com/cacheplane/threadplane/pull/1377))
- **react:** add project creation and browser-local names ([#1380](https://github.com/cacheplane/threadplane/pull/1380))
- **react:** add confirmed conversation project assignment ([#1383](https://github.com/cacheplane/threadplane/pull/1383))
- **react:** create conversations in the selected project ([#1384](https://github.com/cacheplane/threadplane/pull/1384))
- **react:** delete projects while preserving conversations ([#1386](https://github.com/cacheplane/threadplane/pull/1386))
- **react:** add loaded conversation search palette ([#1403](https://github.com/cacheplane/threadplane/pull/1403))
- **react:** inspect loaded checkpoint metadata in native timeline ([17088c979](https://github.com/cacheplane/threadplane/commit/17088c979))
- **react:** add bounded state comparison ([#1407](https://github.com/cacheplane/threadplane/pull/1407))
- **react:** add native pinned conversation drag ordering ([#1413](https://github.com/cacheplane/threadplane/pull/1413))
- **render, chat:** development-only render report for the AG-UI DevTools UI tab ([#1215](https://github.com/cacheplane/threadplane/pull/1215))

### 🩹 Fixes

- **chat:** preserve upward scrolling during streamed replies ([a11b2225f](https://github.com/cacheplane/threadplane/commit/a11b2225f))
- **chat-popup:** exposing message action buttons ([#1269](https://github.com/cacheplane/threadplane/pull/1269), [#1268](https://github.com/cacheplane/threadplane/issues/1268))
- **chat-sidebar:** forward message action outputs from the inner chat ([#1369](https://github.com/cacheplane/threadplane/pull/1369), [#1268](https://github.com/cacheplane/threadplane/issues/1268))
- **ci:** pin the aimock drift check to ubuntu-24.04 ([#1367](https://github.com/cacheplane/threadplane/pull/1367))
- **ci:** await Debug fixture response shutdown ([#1401](https://github.com/cacheplane/threadplane/pull/1401))
- **e2e:** give live-provider drift recordings a 120s test budget ([#1372](https://github.com/cacheplane/threadplane/pull/1372))
- **langgraph:** recover dispatched runtime runs through read-only checks ([#1360](https://github.com/cacheplane/threadplane/pull/1360))
- **langgraph:** run the automatic history read when a stream throws ([#1364](https://github.com/cacheplane/threadplane/pull/1364))
- **lifecycle:** enrichment reconciliation backs off and gives up ([#1107](https://github.com/cacheplane/threadplane/pull/1107))
- **marketing:** reject LinkedIn firstComment without partner access ([#1388](https://github.com/cacheplane/threadplane/pull/1388))
- **posthog:** the weekly report reports real numbers ([#1109](https://github.com/cacheplane/threadplane/pull/1109))
- **react:** scope project deletion absence to winning association ([#1392](https://github.com/cacheplane/threadplane/pull/1392))
- **react:** preserve focus after deleting the last project ([#1395](https://github.com/cacheplane/threadplane/pull/1395))
- **react-parity:** keep candidate vendor overrides effective under npm 11 ([#1366](https://github.com/cacheplane/threadplane/pull/1366))
- **test:** allow bounded graceful debug worker exit ([#1356](https://github.com/cacheplane/threadplane/pull/1356))
- **website:** remove a fabricated anecdote from the 0.1.0 post ([#1076](https://github.com/cacheplane/threadplane/pull/1076))

### 🔥 Performance

- **ci:** reuse Website runtime consumer preparation ([#1399](https://github.com/cacheplane/threadplane/pull/1399))


## 0.3.3 (2026-10-23)

### ✨ Highlights

- **chat:** inactive typing indicators no longer reserve layout space; active typing retains its existing styling and visibility conditions.

### 🚀 Features

- add native React Skills example and read-only mount ([8a0175a52](https://github.com/cacheplane/threadplane/commit/8a0175a52))
- add native AG-UI A2UI React example ([166235e08](https://github.com/cacheplane/threadplane/commit/166235e08))
- add native AG-UI A2UI React example ([#1334](https://github.com/cacheplane/threadplane/pull/1334))
- **ag-ui:** execute native client tools with owned continuations ([d618a6fc2](https://github.com/cacheplane/threadplane/commit/d618a6fc2))
- **chat:** dogfood generative UI with native React ([2fe8e7b99](https://github.com/cacheplane/threadplane/commit/2fe8e7b99))
- **ci:** add guarded manual main recovery ([112946bc2](https://github.com/cacheplane/threadplane/commit/112946bc2))
- **cockpit:** add native React Mastra reservation preview ([3748fd5bd](https://github.com/cacheplane/threadplane/commit/3748fd5bd))
- **content:** add owned A2UI surfaces and installed native proof ([acdf34e67](https://github.com/cacheplane/threadplane/commit/acdf34e67))
- **content:** add application-owned render state ([e017dcbcb](https://github.com/cacheplane/threadplane/commit/e017dcbcb))
- **examples:** add native React Deep Agents Planning preview ([dd545f8c0](https://github.com/cacheplane/threadplane/commit/dd545f8c0))
- **examples:** add native React Deep Agents Planning preview ([#1294](https://github.com/cacheplane/threadplane/pull/1294))
- **examples:** add native React scoped Memory demo ([54d9a356b](https://github.com/cacheplane/threadplane/commit/54d9a356b))
- **lifecycle:** link founder booking through threadplane.ai/call ([0c4b0eda8](https://github.com/cacheplane/threadplane/commit/0c4b0eda8))
- **react:** add native Deep Agents Subagents preview ([ad762d9a6](https://github.com/cacheplane/threadplane/commit/ad762d9a6))
- **react:** dogfood native MAF expense approvals ([865500eec](https://github.com/cacheplane/threadplane/commit/865500eec))
- **react:** add native Strands meeting approval preview ([70b4b1e76](https://github.com/cacheplane/threadplane/commit/70b4b1e76))
- **react:** add native chat theming example ([35de1f1c4](https://github.com/cacheplane/threadplane/commit/35de1f1c4))
- **react:** dogfood native Chat Debug with explicit checkpoint inspection ([69057b532](https://github.com/cacheplane/threadplane/commit/69057b532))
- **react:** add controlled chat popup and native dogfood ([#1335](https://github.com/cacheplane/threadplane/pull/1335))
- **react:** add controlled chat sidebar and native dogfood ([#1337](https://github.com/cacheplane/threadplane/pull/1337))
- **react:** add controlled conversation sidenav and native dogfood ([#1338](https://github.com/cacheplane/threadplane/pull/1338))
- **react:** add controlled sidenav backdrop and native dogfood ([#1339](https://github.com/cacheplane/threadplane/pull/1339))
- **react:** add optional sidebar page pushing and native dogfood ([#1340](https://github.com/cacheplane/threadplane/pull/1340))
- **react:** add controlled thread list and native dogfood ([#1342](https://github.com/cacheplane/threadplane/pull/1342))
- **react:** add app-owned thread list creation action ([#1343](https://github.com/cacheplane/threadplane/pull/1343))
- **react:** show relative conversation update times ([#1347](https://github.com/cacheplane/threadplane/pull/1347))
- **react:** support custom thread title content ([#1348](https://github.com/cacheplane/threadplane/pull/1348))
- **website:** list each post's picture in the blog RSS feed ([fedbfbaa2](https://github.com/cacheplane/threadplane/commit/fedbfbaa2))

### 🩹 Fixes

- deploy shared backend when chat and render inputs change ([fd89062b4](https://github.com/cacheplane/threadplane/commit/fd89062b4))
- confirm Skills responses with filtered stream values ([b654abd3d](https://github.com/cacheplane/threadplane/commit/b654abd3d))
- retain Strands fixture listener ownership through startup ([ec469e692](https://github.com/cacheplane/threadplane/commit/ec469e692))
- include Strands native fixtures in affected CI ([74e9855db](https://github.com/cacheplane/threadplane/commit/74e9855db))
- make Strands fixture startup atomic and run its CI lane ([#1333](https://github.com/cacheplane/threadplane/pull/1333))
- provision Python for A2UI workspace regression tests ([ef1e201ab](https://github.com/cacheplane/threadplane/commit/ef1e201ab))
- preserve A2UI browser hosts through website checks ([81086a032](https://github.com/cacheplane/threadplane/commit/81086a032))
- **a2ui:** validate canonical booking picker domains ([2b733bf97](https://github.com/cacheplane/threadplane/commit/2b733bf97))
- **a2ui:** sync generated deployment validation ([c414a7eb6](https://github.com/cacheplane/threadplane/commit/c414a7eb6))
- **ag-ui:** register native client tool migration inventory ([0b9e8efdd](https://github.com/cacheplane/threadplane/commit/0b9e8efdd))
- **chat:** require validated generative UI action execution ([c224f3e0d](https://github.com/cacheplane/threadplane/commit/c224f3e0d))
- **chat:** remove idle typing indicator from layout ([#1351](https://github.com/cacheplane/threadplane/pull/1351))
- **ci:** pin isolated middleware provider graph ([8ae7f48c1](https://github.com/cacheplane/threadplane/commit/8ae7f48c1))
- **ci:** deploy AG-UI demo when shared build inputs change ([ad5e31703](https://github.com/cacheplane/threadplane/commit/ad5e31703))
- **ci:** preload pinned PostgreSQL integration image ([beabb1d39](https://github.com/cacheplane/threadplane/commit/beabb1d39))
- **ci:** install Python for website preview fixtures ([6770b797a](https://github.com/cacheplane/threadplane/commit/6770b797a))
- **ci:** install Python for deployed website verification ([a2b4e11cb](https://github.com/cacheplane/threadplane/commit/a2b4e11cb))
- **ci:** fall back to the same pinned PostgreSQL image ([355211e79](https://github.com/cacheplane/threadplane/commit/355211e79))
- **ci:** pin shared LangGraph deployment images by digest ([64c6a6aff](https://github.com/cacheplane/threadplane/commit/64c6a6aff))
- **ci:** pin Vercel CLI to the verified deployment release ([fe2e67bc0](https://github.com/cacheplane/threadplane/commit/fe2e67bc0))
- **ci:** bound Ubuntu package downloads and avoid stalled mirror ([#1344](https://github.com/cacheplane/threadplane/pull/1344))
- **docs:** align Planning metadata and fixture contracts ([fe1d037fa](https://github.com/cacheplane/threadplane/commit/fe1d037fa))
- **examples:** use the model's default reasoning effort unless the client picks one ([#1336](https://github.com/cacheplane/threadplane/pull/1336))
- **maf:** preserve unique historical tool snapshots ([2badd3c3a](https://github.com/cacheplane/threadplane/commit/2badd3c3a))
- **maf:** finish emitter cleanup during cancellation ([12b1cd592](https://github.com/cacheplane/threadplane/commit/12b1cd592))
- **native:** contain Nx plugin workers during preparation ([31018d8d5](https://github.com/cacheplane/threadplane/commit/31018d8d5))
- **native:** include protocol inputs in isolated content builds ([053f0f338](https://github.com/cacheplane/threadplane/commit/053f0f338))
- **react:** confirm native batched expense approvals ([687a594cb](https://github.com/cacheplane/threadplane/commit/687a594cb))
- **react:** preserve native cleanup failure and MAF history order ([5c0833e36](https://github.com/cacheplane/threadplane/commit/5c0833e36))
- **smoke:** pin npm resolver for Angular compatibility ([8b224ad24](https://github.com/cacheplane/threadplane/commit/8b224ad24))
- **verification:** lock isolated Angular consumer graphs ([1309ed87e](https://github.com/cacheplane/threadplane/commit/1309ed87e))
- **website:** keep announcements clear of active Run controls ([3d31a1ff1](https://github.com/cacheplane/threadplane/commit/3d31a1ff1))

## 0.3.2 (2026-10-08)

### ✨ Highlights

- **chat:** `chatRunActivityTemplate` renders a run's activity before its first assistant message exists, replacing the typing indicator in that window
- **chat:** `chatInterruptTemplate` renders a host's interrupt UI at the end of the transcript while `agent.interrupt()` is pending

### 🚀 Features

- **chat:** add run-activity and interrupt slots to <chat> ([#1287](https://github.com/cacheplane/threadplane/pull/1287))

## 0.3.1 (2026-10-08)

### ✨ Highlights

- **ag-ui:** a `replay` adapter option and an `httpReplay` helper rebuild a reloaded thread from the server's recorded protocol events
- **langgraph:** reloading a thread restores its subagent cards and reasoning
- **ag-ui:** tool calls streamed without a parent message now get an assistant message, `chat.css` ships with the package, and local-only message fields stay out of the run input
- **chat:** a `chatToolCallTemplate` projected through `<chat>` now renders

### 🚀 Features

- **ag-ui:** replay a thread's protocol events on hydration ([#1283](https://github.com/cacheplane/threadplane/pull/1283))
- **langgraph:** restore subagent cards and reasoning when a thread is reloaded ([#1284](https://github.com/cacheplane/threadplane/pull/1284))

### 🩹 Fixes

- **ag-ui:** render tool calls streamed without a parent message ([#1285](https://github.com/cacheplane/threadplane/pull/1285))
- **chat:** render chatToolCallTemplate projected through <chat> ([#1282](https://github.com/cacheplane/threadplane/pull/1282), [#1276](https://github.com/cacheplane/threadplane/issues/1276))
- **website:** make docs and site tables readable at every width ([#1281](https://github.com/cacheplane/threadplane/pull/1281), [#1275](https://github.com/cacheplane/threadplane/issues/1275))

## 0.3.0 (2026-10-07)

### ⚠️  Breaking Changes

- **ag-ui:** the peer range on `@ag-ui/client` and `@ag-ui/core` moves from `^0.0.59` to `^1.0.1`; the adapter imports validators from `@ag-ui/core/schemas`, which the 0.0.x line does not ship

### ✨ Highlights

- **render, chat:** in development, A2UI surfaces and json-render specs report which elements mounted, showed a fallback, did not resolve against the registry, or did not render, as a `threadplane:devtools` `CustomEvent` with `kind: 'render'` — names and states only, never props; stripped from production builds; same opt-out
- **langgraph, ag-ui:** in development, the AG-UI DevTools run simulator can script an agent's next runs with `threadplane:devtools:arm` / `:disarm` / `:ack` `CustomEvent`s on `window`; the scripted frames or events go through the adapter's real event handling with no network call; stripped from production builds; same opt-out
- **langgraph, ag-ui:** in development, each agent reports which signals every event wrote as a `threadplane:devtools` `CustomEvent` on `window` — names and timing only, never values; stripped from production builds; opt out with `window.__THREADPLANE_DEVTOOLS_DISABLED__ = true`
- **ag-ui:** upgrade to AG-UI 1.0.1; the adapter now declares `^1.0.1` peers on `@ag-ui/client` and `@ag-ui/core`, imports validators from `@ag-ui/core/schemas`, declares `protocolVersion` on every run, and runs the private request path through the 1.0 compatibility boundary
- **chat:** `Agent.usage`, `ToolCall.parts`, and an `authoritativeIds` input to `selectPendingClientToolCalls`
- **ag-ui:** cancelled run outcomes settle as `aborted`; content-part tool results map to chat content blocks
- **chat:** `chatActivityTemplate`, a per-message activity slot on `<chat>` that replaces the reasoning pill and tool-call region of each assistant message ([#1253](https://github.com/cacheplane/threadplane/issues/1253))
- **chat:** the `zod` peer range widens to `^3.25.0 || ^4.0.0`; the library imports only the `zod/v4` entry point, which both lines ship

### 🚀 Features

- load persisted LangGraph history in shared sessions ([cd56b9647](https://github.com/cacheplane/threadplane/commit/cd56b9647))
- expose LangGraph state through native snapshots ([78df2f1de](https://github.com/cacheplane/threadplane/commit/78df2f1de))
- add public React persistence preview ([#1221](https://github.com/cacheplane/threadplane/pull/1221))
- dogfood native React subgraphs on the public guide ([#1225](https://github.com/cacheplane/threadplane/pull/1225))
- dogfood React Chat Messages in the native example ([#1250](https://github.com/cacheplane/threadplane/pull/1250))
- dogfood React Chat Input in the native example ([#1258](https://github.com/cacheplane/threadplane/pull/1258))
- dogfood React Chat Interrupts in the native example ([#1259](https://github.com/cacheplane/threadplane/pull/1259))
- dogfood React Chat Tool Calls in the native example ([#1260](https://github.com/cacheplane/threadplane/pull/1260))
- dogfood React Chat Subagents in the native example ([#1261](https://github.com/cacheplane/threadplane/pull/1261))
- dogfood React Chat Threads in the native example ([#1263](https://github.com/cacheplane/threadplane/pull/1263))
- deployed demo metadata and SEO polish ([#1262](https://github.com/cacheplane/threadplane/pull/1262))
- **ag-ui:** own private HTTP request lifetimes ([#1162](https://github.com/cacheplane/threadplane/pull/1162))
- **ag-ui:** distinguish run outcomes from HTTP completion ([#1163](https://github.com/cacheplane/threadplane/pull/1163))
- **ag-ui:** preserve owned protocol transcripts at request egress ([#1164](https://github.com/cacheplane/threadplane/pull/1164))
- **ag-ui:** preserve streamed messages through snapshot reconciliation ([#1166](https://github.com/cacheplane/threadplane/pull/1166))
- **ag-ui:** own state updates and preserve portable patch data ([#1167](https://github.com/cacheplane/threadplane/pull/1167))
- **ag-ui:** preserve tool, activity and encrypted observations ([#1168](https://github.com/cacheplane/threadplane/pull/1168))
- **ag-ui:** retain native child lifecycle evidence ([#1169](https://github.com/cacheplane/threadplane/pull/1169))
- **ag-ui:** compose private protocol session ownership ([#1170](https://github.com/cacheplane/threadplane/pull/1170))
- **ag-ui:** admit per-turn application state atomically ([#1174](https://github.com/cacheplane/threadplane/pull/1174))
- **ag-ui:** correlate native resume and preserve dispatch uncertainty ([#1176](https://github.com/cacheplane/threadplane/pull/1176))
- **ag-ui:** declare protocol version 1.0 on every outgoing run ([b36b7f26b](https://github.com/cacheplane/threadplane/commit/b36b7f26b))
- **ag-ui:** run the private request path through the 1.0 compatibility boundary ([f68f9f52e](https://github.com/cacheplane/threadplane/commit/f68f9f52e))
- **ag-ui:** treat a cancelled run outcome as aborted ([034f94945](https://github.com/cacheplane/threadplane/commit/034f94945))
- **ag-ui:** expose the raw protocol event stream as rawEvents$ ([#1273](https://github.com/cacheplane/threadplane/pull/1273), [#1252](https://github.com/cacheplane/threadplane/issues/1252))
- **bindings:** observe native session snapshots directly ([#1171](https://github.com/cacheplane/threadplane/pull/1171))
- **chat:** add native text transcript components ([#1173](https://github.com/cacheplane/threadplane/pull/1173))
- **chat:** add literal tool observation components ([#1178](https://github.com/cacheplane/threadplane/pull/1178))
- **chat:** add a per-message activity slot to <chat> ([#1275](https://github.com/cacheplane/threadplane/pull/1275), [#1253](https://github.com/cacheplane/threadplane/issues/1253))
- **chat:** let liveloveapp.com embed the hero demo replay-only ([#1277](https://github.com/cacheplane/threadplane/pull/1277))
- **chat,ag-ui:** expose per-run token usage on the agent contract ([0f13ad187](https://github.com/cacheplane/threadplane/commit/0f13ad187))
- **chat,ag-ui:** carry content-part tool results through the neutral contract ([baf6bdc70](https://github.com/cacheplane/threadplane/commit/baf6bdc70))
- **chat,ag-ui:** honor the run's declared pending tool-call ids ([142a2447b](https://github.com/cacheplane/threadplane/commit/142a2447b))
- **cockpit:** dogfood native React AG-UI streaming ([#1229](https://github.com/cacheplane/threadplane/pull/1229))
- **cockpit:** dogfood native React AG-UI approvals ([#1230](https://github.com/cacheplane/threadplane/pull/1230))
- **cockpit:** dogfood native React AG-UI weather views ([#1231](https://github.com/cacheplane/threadplane/pull/1231))
- **cockpit:** dogfood native React AG-UI dashboards ([#1232](https://github.com/cacheplane/threadplane/pull/1232))
- **cockpit:** dogfood native React AG-UI trip specialists ([#1234](https://github.com/cacheplane/threadplane/pull/1234))
- **cockpit:** dogfood native React render spec playback ([#1236](https://github.com/cacheplane/threadplane/pull/1236))
- **content:** own incremental Markdown documents ([#1182](https://github.com/cacheplane/threadplane/pull/1182))
- **content:** add native Markdown presentation ([#1183](https://github.com/cacheplane/threadplane/pull/1183))
- **content:** own reasoning Markdown in message rows ([1008c5efe](https://github.com/cacheplane/threadplane/commit/1008c5efe))
- **content:** own incremental JSON snapshots ([#1205](https://github.com/cacheplane/threadplane/pull/1205))
- **deployments:** fail the ag-ui requirements union on a protocol cap conflict ([40b4b91f4](https://github.com/cacheplane/threadplane/commit/40b4b91f4))
- **deployments:** host the MAF runtime as its own ag-ui-maf service ([0d97ce0f1](https://github.com/cacheplane/threadplane/commit/0d97ce0f1))
- **deployments:** generate a separate MAF deployment from the ag-ui config generator ([3419a3660](https://github.com/cacheplane/threadplane/commit/3419a3660))
- **examples:** add native React conversation app ([#1184](https://github.com/cacheplane/threadplane/pull/1184))
- **examples:** add native Angular conversation app ([#1185](https://github.com/cacheplane/threadplane/pull/1185))
- **examples:** add native approval controls ([#1186](https://github.com/cacheplane/threadplane/pull/1186))
- **examples:** add terminal trip summaries ([#1187](https://github.com/cacheplane/threadplane/pull/1187))
- **examples:** refresh the selected conversation title ([3af47aff9](https://github.com/cacheplane/threadplane/commit/3af47aff9))
- **examples:** declare protocol version 1.0 on RUN_STARTED from the LangGraph subclasses ([48e940b38](https://github.com/cacheplane/threadplane/commit/48e940b38))
- **langgraph:** observe readonly interrupt batches ([e4862cfaa](https://github.com/cacheplane/threadplane/commit/e4862cfaa))
- **langgraph:** resume observed interrupts explicitly ([bcf0597c7](https://github.com/cacheplane/threadplane/commit/bcf0597c7))
- **langgraph:** reconnect owned runs without replay ([5788ce255](https://github.com/cacheplane/threadplane/commit/5788ce255))
- **langgraph:** submit owned application state once ([e577149e9](https://github.com/cacheplane/threadplane/commit/e577149e9))
- **langgraph:** observe isolated subgraph streams ([c600429e1](https://github.com/cacheplane/threadplane/commit/c600429e1))
- **langgraph:** observe compact checkpoint history ([2088de1d6](https://github.com/cacheplane/threadplane/commit/2088de1d6))
- **langgraph:** own per-command run options ([c49f78717](https://github.com/cacheplane/threadplane/commit/c49f78717))
- **langgraph:** retain completed checkpoint fork authority ([#1156](https://github.com/cacheplane/threadplane/pull/1156))
- **native:** present readonly React background observations ([#1211](https://github.com/cacheplane/threadplane/pull/1211))
- **react:** add Chat, ChatInput and MessageList ([11ae9b11f](https://github.com/cacheplane/threadplane/commit/11ae9b11f))
- **react:** dogfood typed MessageList in native example ([38de28e63](https://github.com/cacheplane/threadplane/commit/38de28e63))
- **react:** dogfood owned reasoning in native chat ([5e8971e04](https://github.com/cacheplane/threadplane/commit/5e8971e04))
- **react:** dogfood borrowed approval card in native example ([271c46c00](https://github.com/cacheplane/threadplane/commit/271c46c00))
- **react:** dogfood message actions in native example ([69327681d](https://github.com/cacheplane/threadplane/commit/69327681d))
- **react:** render readonly trees in native trip recaps ([#1206](https://github.com/cacheplane/threadplane/pull/1206))
- **react:** show readonly citation sources in native chat ([#1207](https://github.com/cacheplane/threadplane/pull/1207))
- **react:** dogfood client tools in the public cockpit ([#1220](https://github.com/cacheplane/threadplane/pull/1220))
- **react:** dogfood durable execution in public cockpit ([#1222](https://github.com/cacheplane/threadplane/pull/1222))
- **react:** dogfood time travel in public cockpit ([#1226](https://github.com/cacheplane/threadplane/pull/1226))
- **react:** dogfood deployment runtime in public cockpit ([#1228](https://github.com/cacheplane/threadplane/pull/1228))
- **react:** dogfood native repeat loops ([#1243](https://github.com/cacheplane/threadplane/pull/1243))
- **react:** dogfood native Registry rendering ([#1244](https://github.com/cacheplane/threadplane/pull/1244))
- **react:** dogfood native Element Rendering ([#1245](https://github.com/cacheplane/threadplane/pull/1245))
- **react:** support pure computed render functions ([#1246](https://github.com/cacheplane/threadplane/pull/1246))
- **react:** integrate native computed functions preview ([#1248](https://github.com/cacheplane/threadplane/pull/1248))
- **runtime:** bind durable tools to invocation ownership ([#1152](https://github.com/cacheplane/threadplane/pull/1152))
- **runtime:** preserve owned citation metadata ([#1158](https://github.com/cacheplane/threadplane/pull/1158))
- **runtime:** preserve reasoning and supported answer text ([#1159](https://github.com/cacheplane/threadplane/pull/1159))
- **website:** fit the navbar and its dropdowns to the page container on wide screens ([#1264](https://github.com/cacheplane/threadplane/pull/1264))

### 🩹 Fixes

- make runtime review cleanup tolerate exiting process groups ([1a11e0611](https://github.com/cacheplane/threadplane/commit/1a11e0611))
- preserve durable completion identities from JSON messages ([#1223](https://github.com/cacheplane/threadplane/pull/1223))
- **ag-ui:** scope reasoning timing to its delivery run ([#1160](https://github.com/cacheplane/threadplane/pull/1160))
- **ag-ui:** isolate child reasoning with real HTTP lifecycle coverage ([#1161](https://github.com/cacheplane/threadplane/pull/1161))
- **ag-ui:** enforce owned patch paths and safe data writes ([#1165](https://github.com/cacheplane/threadplane/pull/1165))
- **ag-ui:** retain native interruption evidence until terminal ([#1175](https://github.com/cacheplane/threadplane/pull/1175))
- **ag-ui:** import protocol validators from @ag-ui/core/schemas ([8433305d5](https://github.com/cacheplane/threadplane/commit/8433305d5))
- **ag-ui:** normalize resume entries explicitly and compile the runtime against 1.0 types ([b6a5d2921](https://github.com/cacheplane/threadplane/commit/b6a5d2921))
- **ag-ui:** align the private runtime with the 1.0 client's enforcement and null semantics ([ac804e00c](https://github.com/cacheplane/threadplane/commit/ac804e00c))
- **ag-ui:** land a producer-cancelled resume in a recoverable interrupt phase ([6186dda4a](https://github.com/cacheplane/threadplane/commit/6186dda4a))
- **ag-ui:** record pending tool-call ids only when the run finalizes ([873e52837](https://github.com/cacheplane/threadplane/commit/873e52837))
- **ag-ui:** honor empty pending lists, record usage only on finalize, require the 1.0 store fields ([333524379](https://github.com/cacheplane/threadplane/commit/333524379))
- **ag-ui:** declare the protocol version through @ag-ui/client on the private path ([c6f4072b1](https://github.com/cacheplane/threadplane/commit/c6f4072b1))
- **ag-ui:** settle a cancelled outcome as aborted on the private runtime ([64aa49982](https://github.com/cacheplane/threadplane/commit/64aa49982))
- **chat:** reduced motion, disclosure semantics and contrast fixes ([#1274](https://github.com/cacheplane/threadplane/pull/1274), [#1254](https://github.com/cacheplane/threadplane/issues/1254), [#1255](https://github.com/cacheplane/threadplane/issues/1255), [#1256](https://github.com/cacheplane/threadplane/issues/1256))
- **ci:** rebuild child policy for affected website previews ([#1224](https://github.com/cacheplane/threadplane/pull/1224))
- **cockpit:** explain browser render execution ([#1249](https://github.com/cacheplane/threadplane/pull/1249))
- **deploy:** move the Vercel function runtime to nodejs22.x ([90bb6ea4f](https://github.com/cacheplane/threadplane/commit/90bb6ea4f))
- **deploy:** use supported Node 22 function runtimes ([13ff89908](https://github.com/cacheplane/threadplane/commit/13ff89908))
- **deployments:** pin @ag-ui/core 1.0.1 as a runtime dependency of ag-ui-mastra ([47d8d1897](https://github.com/cacheplane/threadplane/commit/47d8d1897))
- **deployments:** title each generated server after its deployment ([4e0886c05](https://github.com/cacheplane/threadplane/commit/4e0886c05))
- **deployments:** commit ag-ui-maf's generated deps and fail the drift gate on untracked files ([edec1a9f9](https://github.com/cacheplane/threadplane/commit/edec1a9f9))
- **deployments:** gate on an ignored or untracked deps/ and stop staging pytest caches ([656edd596](https://github.com/cacheplane/threadplane/commit/656edd596))
- **examples:** preserve empty backups and require exact approval ([#1188](https://github.com/cacheplane/threadplane/pull/1188))
- **examples:** keep generated titles out of conversation streams ([cadcf27eb](https://github.com/cacheplane/threadplane/commit/cadcf27eb))
- **examples:** preserve physical run identity through proxy ([#1227](https://github.com/cacheplane/threadplane/pull/1227))
- **langgraph:** honor cancellation for state writes ([#1138](https://github.com/cacheplane/threadplane/pull/1138))
- **langgraph:** preserve outstanding tool claim ownership ([#1143](https://github.com/cacheplane/threadplane/pull/1143))
- **langgraph:** serialize terminal tool persistence ([#1146](https://github.com/cacheplane/threadplane/pull/1146))
- **langgraph:** preserve sparse tool array changes ([#1147](https://github.com/cacheplane/threadplane/pull/1147))
- **langgraph:** retain admitted tool invocation identity ([#1150](https://github.com/cacheplane/threadplane/pull/1150))
- **langgraph:** reconcile streamed response identities ([d73809417](https://github.com/cacheplane/threadplane/commit/d73809417))
- **langgraph:** accept checkpoints without saved run metadata ([#1272](https://github.com/cacheplane/threadplane/pull/1272))
- **libs:** align the generated version constants with the manifests ([#1111](https://github.com/cacheplane/threadplane/pull/1111))
- **lifecycle:** project observations in the tick behind the existing switch ([#1108](https://github.com/cacheplane/threadplane/pull/1108))
- **lifecycle:** reduce idle Neon wakeups with fifteen-minute fallback ([#1115](https://github.com/cacheplane/threadplane/pull/1115))
- **middleware:** preserve execution ownership during receipt ingestion ([#1145](https://github.com/cacheplane/threadplane/pull/1145))
- **middleware:** preserve execution store string identities ([#1149](https://github.com/cacheplane/threadplane/pull/1149))
- **react:** follow late message height growth while pinned ([#1208](https://github.com/cacheplane/threadplane/pull/1208))
- **react:** follow transcript viewport resizing while pinned ([#1209](https://github.com/cacheplane/threadplane/pull/1209))
- **react:** correct Subagents example page title ([#1265](https://github.com/cacheplane/threadplane/pull/1265))
- **react-parity:** expect protocolVersion in the native review envelope ([2b17e9e39](https://github.com/cacheplane/threadplane/commit/2b17e9e39))
- **react-parity:** expect protocolVersion in the native Mastra proof envelope ([b2b527f16](https://github.com/cacheplane/threadplane/commit/b2b527f16))
- **website:** await native JSON Render readiness ([#1233](https://github.com/cacheplane/threadplane/pull/1233))
- **website:** preserve mode and frontend history during rapid navigation ([#1238](https://github.com/cacheplane/threadplane/pull/1238))
- **website:** work around React hydration replay bug on docs pages in dev ([#1266](https://github.com/cacheplane/threadplane/pull/1266), [#37584](https://github.com/cacheplane/threadplane/issues/37584))

## 0.2.0 (2026-09-18)

### ⚠️  Breaking Changes

- **langgraph:** `LangGraphClientOptions.apiKey` is removed and `defaultHeaders` is added. The SDK client is always constructed with `apiKey: null`, so the adapter never attaches a deployment key and never reads one from the environment. Send a per-user session token with `clientOptions.defaultHeaders` for LangGraph custom auth, and keep deployment credentials on an endpoint you own.
- **cockpit-telemetry:** the LangSmith runtime target forwards its key as `clientOptions.defaultHeaders['x-api-key']` instead of `clientOptions.apiKey`.
- **ag-ui:** native batches take precedence over compatibility events in `auto` mode. Select `legacy-command` or `mastra-command` explicitly for backends requiring command transport.
- **ag-ui:** resume requires a pending batch and each native ID exactly once; scalar responses apply only to single-entry batches. New messages, regeneration, and client-tool continuation cannot abandon an unresolved interrupt.
- **ag-ui:** uncertain resumes require authoritative reconciliation before retry. Durable client claims require an application-provided atomic store; backend duplicate-effect protection requires server idempotency.

### 🚀 Features

- detect unexpectedly closed streams and offer only safe recovery ([#1103](https://github.com/cacheplane/threadplane/pull/1103))
- **ag-ui:** add interrupt durability and align adapter resume retry ([a38669280](https://github.com/cacheplane/threadplane/commit/a38669280))
- **growth:** founder install digest with one-click approve links ([#1102](https://github.com/cacheplane/threadplane/pull/1102))
- **lifecycle:** attach the whitepaper PDF to the fulfillment email ([#1092](https://github.com/cacheplane/threadplane/pull/1092))
- **sdk:** report a development session when an integration is created ([#1101](https://github.com/cacheplane/threadplane/pull/1101))
- **website:** the reliability band becomes a preflight checklist ([#1067](https://github.com/cacheplane/threadplane/pull/1067), [#1058](https://github.com/cacheplane/threadplane/issues/1058))
- **website:** the open-source strip becomes the Fork us band ([#1073](https://github.com/cacheplane/threadplane/pull/1073))
- **website:** five-beat interactive homepage stage ([#1075](https://github.com/cacheplane/threadplane/pull/1075))
- **website:** the compatibility band becomes an airport diagram ([#1080](https://github.com/cacheplane/threadplane/pull/1080))
- **website:** link hero workflow capabilities to docs ([#1082](https://github.com/cacheplane/threadplane/pull/1082))
- **website:** For teams becomes the briefing block ([#1081](https://github.com/cacheplane/threadplane/pull/1081))
- **website:** rebuild the navbar as four triggers with hover panels, a transparent hero surface, and a mobile drill-in stack ([#1083](https://github.com/cacheplane/threadplane/pull/1083), [#1084](https://github.com/cacheplane/threadplane/issues/1084))
- **website:** homepage sequencing, plate trim, and diagram scaling ([#1089](https://github.com/cacheplane/threadplane/pull/1089), [#1067](https://github.com/cacheplane/threadplane/issues/1067))
- **website:** the trust band keeps only third-party proof, and a No-runtime band lands after the architecture diagram ([#1096](https://github.com/cacheplane/threadplane/pull/1096), [#8](https://github.com/cacheplane/threadplane/issues/8), [#11](https://github.com/cacheplane/threadplane/issues/11))
- **ag-ui:** expose complete interrupt sessions, optional atomic persistence and authoritative recovery, and provider lifetime cleanup.

### 🩹 Fixes

- **chat:** reclassify replaced content during stage playback ([#1077](https://github.com/cacheplane/threadplane/pull/1077))
- **cockpit-chat-debug:** give the devtools State tab real state to show ([#1070](https://github.com/cacheplane/threadplane/pull/1070))
- **examples:** align stylesheet and telemetry loading with CSP ([#1095](https://github.com/cacheplane/threadplane/pull/1095))
- **growth:** suppress abusive forms and remove recipient BCC ([#1094](https://github.com/cacheplane/threadplane/pull/1094))
- **libs:** pin the type-tests compiler; document the tsconfig baseUrl blocker ([#1066](https://github.com/cacheplane/threadplane/pull/1066), [#1064](https://github.com/cacheplane/threadplane/issues/1064))
- **mastra:** verify cancellation outcomes with aimock ([03b579645](https://github.com/cacheplane/threadplane/commit/03b579645))
- **stage:** make chat scroll exploration explicit ([#1090](https://github.com/cacheplane/threadplane/pull/1090))
- **tsconfig:** stop four library tsconfigs from shadowing the workspace baseUrl ([#1071](https://github.com/cacheplane/threadplane/pull/1071))
- **website:** keep the heading fragment on a hard-loaded docs deep link ([#1079](https://github.com/cacheplane/threadplane/pull/1079))
- **website:** bridge the dead zone between a nav trigger and its panel ([#1087](https://github.com/cacheplane/threadplane/pull/1087))
- **langgraph:** retain null-payload resume commands and combined message/state input for intentional retry without reusing an aborted signal.
- **ag-ui:** retain exact resume decisions, roll failed state back to committed boundaries, and reject stale callbacks and concurrent recovery actions.

### 🔥 Performance

- **chat:** parse cumulative A2UI arguments incrementally ([#1078](https://github.com/cacheplane/threadplane/pull/1078))

## 0.1.0 (2026-09-08)

### 🚀 Features

- one route family — every capability is a docs page ([#1010](https://github.com/cacheplane/angular-agent-framework/pull/1010))
- **ag-ui:** scriptable provideFakeAgent() and a duplicate-AgentRef warning ([#1053](https://github.com/cacheplane/angular-agent-framework/pull/1053))
- **chat:** public scrollToBottom() on ChatComponent; the stage pins through it ([#1045](https://github.com/cacheplane/angular-agent-framework/pull/1045))
- ⚠️  **chat:** remove provideChat(), fix app-level markdown registry overrides, and three API cleanups ([#1055](https://github.com/cacheplane/angular-agent-framework/pull/1055))
- **docs:** ExampleCode include + guards; retire the walkthrough renderer ([#1025](https://github.com/cacheplane/angular-agent-framework/pull/1025))
- **examples/chat:** executable approval tools behind the hero's pause ([#1011](https://github.com/cacheplane/angular-agent-framework/pull/1011))
- **examples/chat:** /stage — the real chat beside the real devtools, seekable to any recorded time (live-stage plan 2 of 3) ([#1030](https://github.com/cacheplane/angular-agent-framework/pull/1030))
- **growth:** add inspectable company research pilot ([#1009](https://github.com/cacheplane/angular-agent-framework/pull/1009))
- **growth:** explain company capture failures ([#1015](https://github.com/cacheplane/angular-agent-framework/pull/1015))
- **growth:** attribute campaign sends per template with a bounded Resend tag ([#1020](https://github.com/cacheplane/angular-agent-framework/pull/1020))
- **growth:** enrich install activations and report developer journeys ([#1027](https://github.com/cacheplane/angular-agent-framework/pull/1027))
- **growth:** integrate gated Dawn company enrichment ([#1028](https://github.com/cacheplane/angular-agent-framework/pull/1028))
- **growth:** cut over company enrichment to Dawn ([#1041](https://github.com/cacheplane/angular-agent-framework/pull/1041))
- **growth:** schedule founder emails on Pacific business mornings ([#1044](https://github.com/cacheplane/angular-agent-framework/pull/1044))
- **lifecycle:** founder session offer as step one, one-word unsubscribe link ([#1012](https://github.com/cacheplane/angular-agent-framework/pull/1012))
- **lifecycle:** add optional bounded Firecrawl company capture ([#1017](https://github.com/cacheplane/angular-agent-framework/pull/1017))
- **lifecycle:** integrate self-hosted Firecrawl browser scraper ([#1019](https://github.com/cacheplane/angular-agent-framework/pull/1019))
- **lifecycle:** fulfillment mail in the campaign register ([#1018](https://github.com/cacheplane/angular-agent-framework/pull/1018))
- **lifecycle:** print the business postal address in every email footer ([#1021](https://github.com/cacheplane/angular-agent-framework/pull/1021))
- **website:** homepage restructure (live-stage plan 1 of 3) ([#1024](https://github.com/cacheplane/angular-agent-framework/pull/1024))
- **website:** whitepaper block and toast on the form kit; old form CSS removed ([#1026](https://github.com/cacheplane/angular-agent-framework/pull/1026))
- **website:** the stage on the homepage — one real run, scrubbed by scroll (live-stage plan 3 of 3) ([#1032](https://github.com/cacheplane/angular-agent-framework/pull/1032))
- **website:** the stage rail is a completeness ledger ([#1043](https://github.com/cacheplane/angular-agent-framework/pull/1043))
- **website:** the social card shows the product, and the brand gets a real mark ([#1047](https://github.com/cacheplane/angular-agent-framework/pull/1047))
- **website:** retire the last stale positioning from the brand assets ([#1051](https://github.com/cacheplane/angular-agent-framework/pull/1051))
- **website:** architecture diagram — the UI layer between your users and your agents ([#1048](https://github.com/cacheplane/angular-agent-framework/pull/1048))
- **website:** the homepage closes on a quiet open-source strip ([#1057](https://github.com/cacheplane/angular-agent-framework/pull/1057))
- **website:** ATC theme spike — aviation yellow, Archivo Black, scope navy ([#1058](https://github.com/cacheplane/angular-agent-framework/pull/1058), [#15253](https://github.com/cacheplane/angular-agent-framework/issues/15253), [#004090](https://github.com/cacheplane/angular-agent-framework/issues/004090), [#1048](https://github.com/cacheplane/angular-agent-framework/issues/1048), [#963](https://github.com/cacheplane/angular-agent-framework/issues/963), [#1057](https://github.com/cacheplane/angular-agent-framework/issues/1057))

### 🩹 Fixes

- **growth:** validate telemetry and align PostHog dashboards ([#1050](https://github.com/cacheplane/angular-agent-framework/pull/1050))
- **langgraph:** lifecycle token, error kind, root registry, required interrupt, awaitable mock transport ([#1054](https://github.com/cacheplane/angular-agent-framework/pull/1054))
- **libs:** make the type-tests targets runnable again ([#1064](https://github.com/cacheplane/angular-agent-framework/pull/1064))
- **lifecycle:** ground company research in substantive evidence ([add9e6801](https://github.com/cacheplane/angular-agent-framework/commit/add9e6801))
- ⚠️  **middleware:** server_tools router default; Python emit_custom_event helper ([#1052](https://github.com/cacheplane/angular-agent-framework/pull/1052))
- **render:** honor every ActionBinding field, per-item visible, real element lifecycle and state paths ([#1056](https://github.com/cacheplane/angular-agent-framework/pull/1056))
- **render:** resolve repeated element readiness and props in the row's own scope ([#1062](https://github.com/cacheplane/angular-agent-framework/pull/1062))
- **website:** pin the stage hold one millisecond inside it so the frame reports pause ([#1034](https://github.com/cacheplane/angular-agent-framework/pull/1034), [#1032](https://github.com/cacheplane/angular-agent-framework/issues/1032))
- **website:** ATC theme follow-ups — favicon, social cards, whitepapers ([#1059](https://github.com/cacheplane/angular-agent-framework/pull/1059), [#004090](https://github.com/cacheplane/angular-agent-framework/issues/004090), [#15253](https://github.com/cacheplane/angular-agent-framework/issues/15253))
- **website:** give arch-flow console badges an on-dark palette ([#1060](https://github.com/cacheplane/angular-agent-framework/pull/1060), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1), [#15253](https://github.com/cacheplane/angular-agent-framework/issues/15253))

### ⚠️  Breaking Changes

- **chat:** remove provideChat(), fix app-level markdown registry overrides, and three API cleanups  ([#1055](https://github.com/cacheplane/angular-agent-framework/pull/1055))
- **middleware:** server_tools router default; Python emit_custom_event helper  ([#1052](https://github.com/cacheplane/angular-agent-framework/pull/1052))
  the default is now 'server_tools'. Rename your server tool
  node to server_tools and drop the override, or keep the override pointing at
  whatever name your node uses. There is no shim. The Python package's
  route_after_agent() keeps tools_node="tools"; Python LangGraph has no such
  namespace collision.
  Two integration specs record the behavior: one invokes a graph whose ToolNode
  is named server_tools with no override and asserts the tool actually ran (it
  failed with "Branch condition returned unknown or null destination" before the
  fix), and one pins the addNode('tools', …) throw so the reason is written down.
  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>

## 0.0.66 (2026-09-05)

### 🚀 Features

- **growth:** add synthetic Dawn research app for LangSmith ([#1003](https://github.com/cacheplane/angular-agent-framework/pull/1003))
- **growth:** link install and development runtime to founder outreach ([#1004](https://github.com/cacheplane/angular-agent-framework/pull/1004))
- **telemetry:** collect installs and development progress for founder outreach ([#1007](https://github.com/cacheplane/angular-agent-framework/pull/1007))
- **website:** lead-form kit and footer newsletter fix ([#994](https://github.com/cacheplane/angular-agent-framework/pull/994))
- **website:** contact page on the form kit; enterprise form merges into it ([#995](https://github.com/cacheplane/angular-agent-framework/pull/995))
- **website:** replace the Yes wall with the reliability band ([#996](https://github.com/cacheplane/angular-agent-framework/pull/996))
- **website:** homepage rebuild — category hero, live demo, install dialog ([#997](https://github.com/cacheplane/angular-agent-framework/pull/997))
- **website:** phone-width hero poster, re-recorded desktop poster, redesigned OG card ([#1002](https://github.com/cacheplane/angular-agent-framework/pull/1002))

### 🩹 Fixes

- **growth:** accept Resend's current webhook payload shape ([#989](https://github.com/cacheplane/angular-agent-framework/pull/989))
- **growth:** accept Resend webhook payloads that carry a headers array; log every outcome ([#991](https://github.com/cacheplane/angular-agent-framework/pull/991))
- **hero:** drop the internal tool name from the walkthrough prompt ([#1006](https://github.com/cacheplane/angular-agent-framework/pull/1006))
- **langgraph:** adopt a transport-created thread id instead of aborting the run ([#1005](https://github.com/cacheplane/angular-agent-framework/pull/1005))
- **langgraph, ag-ui:** give each AgentRef its own agent instead of aliasing one token ([#1000](https://github.com/cacheplane/angular-agent-framework/pull/1000))
- **release:** update internal peer ranges with synchronized versions ([#1007](https://github.com/cacheplane/angular-agent-framework/pull/1007))
- **telemetry:** keep contributor workspace installation inert ([#1007](https://github.com/cacheplane/angular-agent-framework/pull/1007))
- **telemetry:** provide inert install bridges in source checkouts ([#1007](https://github.com/cacheplane/angular-agent-framework/pull/1007))
- **telemetry:** exclude automated browsers from developer collection ([#1007](https://github.com/cacheplane/angular-agent-framework/pull/1007))
- **website:** readable code panes, self-healing hero handshake, focus ring, mobile hero ([#998](https://github.com/cacheplane/angular-agent-framework/pull/998))
- **website:** restore the works-with ribbon and subhead highlight; retime the hero walkthrough ([#999](https://github.com/cacheplane/angular-agent-framework/pull/999))

## 0.0.65 (2026-09-03)

### 🚀 Features

- Mastra runtime Lane B — ag-ui-mastra Node service, proxy map, rt-mastra example, deploy workflow ([#903](https://github.com/cacheplane/angular-agent-framework/pull/903), [#899](https://github.com/cacheplane/angular-agent-framework/issues/899))
- add operational sidebar control plane ([#921](https://github.com/cacheplane/angular-agent-framework/pull/921))
- unify docs and cockpit workspace ([#949](https://github.com/cacheplane/angular-agent-framework/pull/949))
- unify docs and runtime control plane ([#963](https://github.com/cacheplane/angular-agent-framework/pull/963))
- **ag-ui:** upgrade @ag-ui/* to 0.0.59 and send protocol-standard top-level resume ([#891](https://github.com/cacheplane/angular-agent-framework/pull/891))
- **ag-ui:** consume the protocol's SUBAGENT_* events and subagentRunId attribution ([#955](https://github.com/cacheplane/angular-agent-framework/pull/955))
- **cockpit:** per-topic framework adapters in the AG-UI deployment generator ([#894](https://github.com/cacheplane/angular-agent-framework/pull/894))
- **cockpit:** Microsoft Agent Framework runtime example (cockpit/runtimes) ([#896](https://github.com/cacheplane/angular-agent-framework/pull/896), [#888](https://github.com/cacheplane/angular-agent-framework/issues/888), [#889](https://github.com/cacheplane/angular-agent-framework/issues/889), [#891](https://github.com/cacheplane/angular-agent-framework/issues/891))
- **cockpit:** AWS Strands runtime example (rt-strands) ([#898](https://github.com/cacheplane/angular-agent-framework/pull/898))
- **cockpit:** make Run discoverable from Code ([#934](https://github.com/cacheplane/angular-agent-framework/pull/934))
- **cockpit:** ag-ui subagents demo emits the protocol's SUBAGENT_* events ([#962](https://github.com/cacheplane/angular-agent-framework/pull/962))
- **e2e-harness:** restore aimock — replay+record wrapper, drift infra, scrub repairs ([#947](https://github.com/cacheplane/angular-agent-framework/pull/947))
- **e2e-harness:** bucket metadata-hash mismatches as promptChanged in the drift differ ([#951](https://github.com/cacheplane/angular-agent-framework/pull/951))
- **examples:** ag-ui demo emits the protocol's SUBAGENT_* events ([#964](https://github.com/cacheplane/angular-agent-framework/pull/964))
- **examples/chat:** /hero route — replayed LangGraph walkthrough with live takeover ([#976](https://github.com/cacheplane/angular-agent-framework/pull/976))
- **runtimes:** strands subagent delegation demo with standard SUBAGENT_* emission ([#956](https://github.com/cacheplane/angular-agent-framework/pull/956))
- **runtimes:** maf subagent delegation demo with queue-merged SUBAGENT_* emission ([#957](https://github.com/cacheplane/angular-agent-framework/pull/957))
- **runtimes:** mastra subagent delegation demo with SUBAGENT_* injection in the bridge ([#958](https://github.com/cacheplane/angular-agent-framework/pull/958))
- **runtimes:** mastra sub-agent streaming via a public-API stream tee ([#961](https://github.com/cacheplane/angular-agent-framework/pull/961))
- **runtimes:** stand-down guard so the mastra subagent injector retires ([#971](https://github.com/cacheplane/angular-agent-framework/pull/971))
- **website:** homepage punch list — hero merge, FAQ copy, FeatureBlock rows everywhere ([#897](https://github.com/cacheplane/angular-agent-framework/pull/897))
- **website:** homepage lower half — ledgers, numerals, paper, intent-gated toast ([#901](https://github.com/cacheplane/angular-agent-framework/pull/901))
- **website:** add 'We Measured the Runtime Swap' blog post ([#905](https://github.com/cacheplane/angular-agent-framework/pull/905), [#888](https://github.com/cacheplane/angular-agent-framework/issues/888), [#889](https://github.com/cacheplane/angular-agent-framework/issues/889), [#891](https://github.com/cacheplane/angular-agent-framework/issues/891))
- **website:** tighten the pricing page ([#908](https://github.com/cacheplane/angular-agent-framework/pull/908))
- **website:** library pages in the homepage manner ([#914](https://github.com/cacheplane/angular-agent-framework/pull/914))
- **website:** design-program follow-ups — showcase rails, Angular proof cell, closer order ([#919](https://github.com/cacheplane/angular-agent-framework/pull/919))
- **website:** align the docs index with the control plane ([#923](https://github.com/cacheplane/angular-agent-framework/pull/923), [#920](https://github.com/cacheplane/angular-agent-framework/issues/920), [#911](https://github.com/cacheplane/angular-agent-framework/issues/911))
- **website:** ninth arc — solutions and pilot join the design language ([#927](https://github.com/cacheplane/angular-agent-framework/pull/927))
- **website:** wire the docs -> cockpit handoff for deep-agents and runtimes ([#938](https://github.com/cacheplane/angular-agent-framework/pull/938), [#937](https://github.com/cacheplane/angular-agent-framework/issues/937), [#913](https://github.com/cacheplane/angular-agent-framework/issues/913))

### 🩹 Fixes

- subagent hardening batch — eviction order, args-buffer scoping, field-based lookup, AIMOCK_MODE warning ([#960](https://github.com/cacheplane/angular-agent-framework/pull/960))
- **ag-ui:** detect protocol-standard RUN_FINISHED interrupt outcomes ([#888](https://github.com/cacheplane/angular-agent-framework/pull/888))
- **ag-ui:** carry interrupt identity on the resume payload ([#889](https://github.com/cacheplane/angular-agent-framework/pull/889))
- **ag-ui:** relative imports in subagents topic + deploy boot gate ([#899](https://github.com/cacheplane/angular-agent-framework/pull/899))
- **ag-ui:** resolve the subagents agent URL against <base href> ([#902](https://github.com/cacheplane/angular-agent-framework/pull/902))
- **ag-ui:** attributed TOOL_CALL_START links the child message's toolCallIds so cards draw the call ([#965](https://github.com/cacheplane/angular-agent-framework/pull/965))
- **ci:** unbreak main — drop verify assertions for the removed pricing matrix ([#915](https://github.com/cacheplane/angular-agent-framework/pull/915), [#908](https://github.com/cacheplane/angular-agent-framework/issues/908))
- **ci:** accept branded AG-UI compatibility marker ([#930](https://github.com/cacheplane/angular-agent-framework/pull/930))
- **ci:** stop fanning out the whole cockpit e2e matrix for unrelated changes ([#939](https://github.com/cacheplane/angular-agent-framework/pull/939), [#932](https://github.com/cacheplane/angular-agent-framework/issues/932))
- **ci:** bump scorecard-action to v2.4.4 so the image pulls again ([#940](https://github.com/cacheplane/angular-agent-framework/pull/940), [#367732848534](https://github.com/cacheplane/angular-agent-framework/issues/367732848534))
- **ci:** compare requirements.txt drift against git, not a scratch export ([#967](https://github.com/cacheplane/angular-agent-framework/pull/967), [#966](https://github.com/cacheplane/angular-agent-framework/issues/966))
- **ci:** give the Website Vercel build its growth form policy ([#981](https://github.com/cacheplane/angular-agent-framework/pull/981), [#968](https://github.com/cacheplane/angular-agent-framework/issues/968))
- **ci:** scope vercel promote to the team that owns the deployment ([#982](https://github.com/cacheplane/angular-agent-framework/pull/982), [#963](https://github.com/cacheplane/angular-agent-framework/issues/963), [#945](https://github.com/cacheplane/angular-agent-framework/issues/945))
- **ci:** open the protected immutable cockpit preview with its own automation bypass ([#984](https://github.com/cacheplane/angular-agent-framework/pull/984), [#983](https://github.com/cacheplane/angular-agent-framework/issues/983), [#974](https://github.com/cacheplane/angular-agent-framework/issues/974))
- **cockpit:** teach the cockpit the runtimes product ([#910](https://github.com/cacheplane/angular-agent-framework/pull/910))
- **cockpit:** point docsPath at docs pages that actually exist ([#918](https://github.com/cacheplane/angular-agent-framework/pull/918))
- **cockpit:** accept the platform slash collapse for the consecutive-slash raw canary ([#987](https://github.com/cacheplane/angular-agent-framework/pull/987))
- **deployments:** regenerate ag-ui-dev artifacts after the --no-dev re-export ([#970](https://github.com/cacheplane/angular-agent-framework/pull/970), [#967](https://github.com/cacheplane/angular-agent-framework/issues/967), [#963](https://github.com/cacheplane/angular-agent-framework/issues/963))
- **examples:** sync requirements.txt with uv.lock; guard drift in CI ([#966](https://github.com/cacheplane/angular-agent-framework/pull/966), [#964](https://github.com/cacheplane/angular-agent-framework/issues/964))
- **examples/chat:** keep reading pauses in the hero walkthrough under reduced motion ([#979](https://github.com/cacheplane/angular-agent-framework/pull/979))
- **langgraph:** harden subagent attribution — ladder tests, empty-description guard, nested-delegation streams ([#945](https://github.com/cacheplane/angular-agent-framework/pull/945))
- **lifecycle:** own enrichment provenance in code; **mailbox-poller:** drop numeric separators ([#985](https://github.com/cacheplane/angular-agent-framework/pull/985))
- **website:** repair and redesign the docs adapter picker ([#911](https://github.com/cacheplane/angular-agent-framework/pull/911), [#892](https://github.com/cacheplane/angular-agent-framework/issues/892))
- **website:** give library-neutral docs pages an honest control plane ([#920](https://github.com/cacheplane/angular-agent-framework/pull/920), [#892](https://github.com/cacheplane/angular-agent-framework/issues/892))
- **website:** final-review fix batch ([#922](https://github.com/cacheplane/angular-agent-framework/pull/922))
- **website:** restore padding on Shiki code blocks ([#924](https://github.com/cacheplane/angular-agent-framework/pull/924), [#863](https://github.com/cacheplane/angular-agent-framework/issues/863), [#926](https://github.com/cacheplane/angular-agent-framework/issues/926))
- **website:** close the docs shell's nav-height and column-measure defects ([#942](https://github.com/cacheplane/angular-agent-framework/pull/942), [#932](https://github.com/cacheplane/angular-agent-framework/issues/932))
- **website:** legible diagram text on phones — 600px floor + scroll shadows ([#953](https://github.com/cacheplane/angular-agent-framework/pull/953))
- **website:** production-smoke spec must not use import.meta.url ([#973](https://github.com/cacheplane/angular-agent-framework/pull/973), [#963](https://github.com/cacheplane/angular-agent-framework/issues/963))
- **website:** keep the post-promotion e2e run off the local fixture runtime ([#983](https://github.com/cacheplane/angular-agent-framework/pull/983), [#982](https://github.com/cacheplane/angular-agent-framework/issues/982))
- **workspace:** keep utility panel focus when the drawer opens in one commit ([#972](https://github.com/cacheplane/angular-agent-framework/pull/972))

## 0.0.64 (2026-08-31)

### 🚀 Features

- support Angular 22 consumers ([#887](https://github.com/cacheplane/angular-agent-framework/pull/887))
- **website:** Basecamp-informed homepage — Yes wall, proof strip, problem-first hero ([#885](https://github.com/cacheplane/angular-agent-framework/pull/885), [#881](https://github.com/cacheplane/angular-agent-framework/issues/881))
- **website:** homepage cohesion — logo ribbon + feature-block rows ([#890](https://github.com/cacheplane/angular-agent-framework/pull/890))
- **website:** add 'What Changes in Your Angular Code When the Agent Runtime Changes' ([#884](https://github.com/cacheplane/angular-agent-framework/pull/884))

### 🩹 Fixes

- **website:** mobile polish for the homepage ([#886](https://github.com/cacheplane/angular-agent-framework/pull/886))

## 0.0.63 (2026-08-31)

### 🚀 Features

- move all packages to MIT ([#881](https://github.com/cacheplane/angular-agent-framework/pull/881))
- **examples/chat:** announce the research subagent's stream identity ([#874](https://github.com/cacheplane/angular-agent-framework/pull/874))
- **website:** unify all fonts onto the next/font variables ([#876](https://github.com/cacheplane/angular-agent-framework/pull/876))
- **website:** redesign pricing and licensing journey ([#875](https://github.com/cacheplane/angular-agent-framework/pull/875))

### 🩹 Fixes

- **proxy:** remove unauthenticated _proxy_debug disclosure endpoint ([#882](https://github.com/cacheplane/angular-agent-framework/pull/882))
- **website:** AnnouncementToast mobile presentation and a11y ([#877](https://github.com/cacheplane/angular-agent-framework/pull/877))
- **website:** fit meta descriptions to the search-snippet budget ([#880](https://github.com/cacheplane/angular-agent-framework/pull/880), [#826](https://github.com/cacheplane/angular-agent-framework/issues/826))

## 0.0.62 (2026-08-30)

### 🚀 Features

- **cockpit:** wire the dark design tokens into the 14 dark-designed apps ([#868](https://github.com/cacheplane/angular-agent-framework/pull/868))
- **design-tokens:** generate tokens-dark.css for the dark-designed cockpit apps ([#867](https://github.com/cacheplane/angular-agent-framework/pull/867), [#111](https://github.com/cacheplane/angular-agent-framework/issues/111), [#64](https://github.com/cacheplane/angular-agent-framework/issues/64))
- **langgraph:** server-announced subagent identity ([#869](https://github.com/cacheplane/angular-agent-framework/pull/869), [#864](https://github.com/cacheplane/angular-agent-framework/issues/864))
- **website:** premium-polish pass on the docs chrome ([#872](https://github.com/cacheplane/angular-agent-framework/pull/872), [#865](https://github.com/cacheplane/angular-agent-framework/issues/865), [#004090](https://github.com/cacheplane/angular-agent-framework/issues/004090))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 5

## 0.0.61 (2026-08-30)

### 🚀 Features

- **website:** add 'What Fixture Replay Can't Catch' blog post ([#854](https://github.com/cacheplane/angular-agent-framework/pull/854), [#846](https://github.com/cacheplane/angular-agent-framework/issues/846))

### 🩹 Fixes

- **langgraph:** don't guess subagent attribution when it's a coin flip ([#864](https://github.com/cacheplane/angular-agent-framework/pull/864))
- **website:** docs polish 1/3 — sticky rails, anchor offsets, honest mobile widths ([#861](https://github.com/cacheplane/angular-agent-framework/pull/861))
- **website:** docs polish 2/3 — breadcrumb, tables, rails, and mdx details ([#863](https://github.com/cacheplane/angular-agent-framework/pull/863))
- **website:** docs polish 3/3 — a11y and interaction ([#865](https://github.com/cacheplane/angular-agent-framework/pull/865))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 5

## 0.0.60 (2026-08-29)

### 🚀 Features

- **ci:** working aimock drift detection ([#846](https://github.com/cacheplane/angular-agent-framework/pull/846))
- **design-tokens:** complete the CSS-var surface so the website can leave inline styles ([#845](https://github.com/cacheplane/angular-agent-framework/pull/845), [#555770](https://github.com/cacheplane/angular-agent-framework/issues/555770), [#8](https://github.com/cacheplane/angular-agent-framework/issues/8), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1))

### 🩹 Fixes

- **langgraph:** subagent cards rendered an empty transcript ([#847](https://github.com/cacheplane/angular-agent-framework/pull/847), [#751](https://github.com/cacheplane/angular-agent-framework/issues/751))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 5

## 0.0.59 (2026-08-29)

### 🚀 Features

- **examples/chat:** open the demo on a chosen suggestion via ?featured= ([#832](https://github.com/cacheplane/angular-agent-framework/pull/832))
- ⚠️  **langgraph:** classify any namespaced event as child content ([#844](https://github.com/cacheplane/angular-agent-framework/pull/844))
- **website:** AI search optimization — Search Console harness, structured data, and measurement ([#826](https://github.com/cacheplane/angular-agent-framework/pull/826), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1))
- **website:** first-person /about prose, sourced and guarded ([#828](https://github.com/cacheplane/angular-agent-framework/pull/828), [#826](https://github.com/cacheplane/angular-agent-framework/issues/826))
- **website:** link Brian's X and LinkedIn profiles from the Person node ([#829](https://github.com/cacheplane/angular-agent-framework/pull/829))
- **website:** give each solutions page real code, and split the duplicated proof point ([#830](https://github.com/cacheplane/angular-agent-framework/pull/830))
- **website:** let homepage sections switch between video and code ([#831](https://github.com/cacheplane/angular-agent-framework/pull/831))
- **website:** finish the medium switcher — Render, Ship, and live tabs ([#833](https://github.com/cacheplane/angular-agent-framework/pull/833), [#832](https://github.com/cacheplane/angular-agent-framework/issues/832))
- **website:** add 'What injectAgent() Actually Returns' blog post ([#836](https://github.com/cacheplane/angular-agent-framework/pull/836))
- **website:** add 'json-render vs A2UI' blog post ([#837](https://github.com/cacheplane/angular-agent-framework/pull/837))
- **website:** add 'LangGraph Subgraphs: When to Split a Graph and When Not To' blog post ([#839](https://github.com/cacheplane/angular-agent-framework/pull/839), [#838](https://github.com/cacheplane/angular-agent-framework/issues/838), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1))

### 🩹 Fixes

- **cockpit-langgraph:** make the subgraphs example demonstrate real nesting ([#838](https://github.com/cacheplane/angular-agent-framework/pull/838))
- **website:** repair frontmatter handling in docs, then use it for SERP descriptions ([#827](https://github.com/cacheplane/angular-agent-framework/pull/827))

### ⚠️  Breaking Changes

- **langgraph:** classify any namespaced event as child content  ([#844](https://github.com/cacheplane/angular-agent-framework/pull/844))

### ❤️ Thank You

- Brian Love @blove
- Claude Fable 5
- Claude Opus 5

## 0.0.58 (2026-08-18)

### 🚀 Features

- ⚠️  **a2ui:** migrate to A2UI v0.9.1 stable wire format ([#817](https://github.com/cacheplane/angular-agent-framework/pull/817))
- **a2ui:** client-side functions (Phase 2 of the v0.9 migration) ([#818](https://github.com/cacheplane/angular-agent-framework/pull/818))
- **a2ui:** validation checks + client error message (Phase 3 of the v0.9 migration) ([#819](https://github.com/cacheplane/angular-agent-framework/pull/819))
- **a2ui:** live sendDataModel round-trip + capabilities helper (Phase 4 of the v0.9 migration) ([#820](https://github.com/cacheplane/angular-agent-framework/pull/820))
- **a2ui:** advertise client capabilities through the transports ([#822](https://github.com/cacheplane/angular-agent-framework/pull/822))
- **chat:** render A2UI surface theme chrome (agentDisplayName + iconUrl) ([#823](https://github.com/cacheplane/angular-agent-framework/pull/823))

### 🩹 Fixes

- **ci:** never promote a superseded commit to production ([#816](https://github.com/cacheplane/angular-agent-framework/pull/816), [#813](https://github.com/cacheplane/angular-agent-framework/issues/813), [#814](https://github.com/cacheplane/angular-agent-framework/issues/814))
- **deploy:** restore shared-deployment namespace merge broken by src/__init__.py ([#825](https://github.com/cacheplane/angular-agent-framework/pull/825), [#642](https://github.com/cacheplane/angular-agent-framework/issues/642))
- **examples:** raise AG-UI demo initial bundle budget to chat parity ([#821](https://github.com/cacheplane/angular-agent-framework/pull/821))
- **langgraph:** reject non-durable client tool flushes ([#809](https://github.com/cacheplane/angular-agent-framework/pull/809))
- **langgraph:** retain client tool results across failed runs ([#810](https://github.com/cacheplane/angular-agent-framework/pull/810))
- **website:** render grouped API entries on middleware helpers page ([#815](https://github.com/cacheplane/angular-agent-framework/pull/815))

### ⚠️  Breaking Changes

- **a2ui:** migrate to A2UI v0.9.1 stable wire format  ([#817](https://github.com/cacheplane/angular-agent-framework/pull/817))

### ❤️ Thank You

- Brian Love @blove
- Claude Fable 5
- Claude Opus 5

## 0.0.57 (2026-08-09)

### 🚀 Features

- add client tool abort signal ([#786](https://github.com/cacheplane/angular-agent-framework/pull/786))
- add client tool execution guard ([#788](https://github.com/cacheplane/angular-agent-framework/pull/788))
- add client tool execution claims ([#789](https://github.com/cacheplane/angular-agent-framework/pull/789))
- batch client tool continuations ([#792](https://github.com/cacheplane/angular-agent-framework/pull/792))
- add signal resource agent proof ([448503dc](https://github.com/cacheplane/angular-agent-framework/commit/448503dc))
- add signal resource adapter package ([7ee0b445](https://github.com/cacheplane/angular-agent-framework/commit/7ee0b445))
- **chat-graph:** spike client-tool binding + client-tool-aware routing (#itinerary) ([74d45e2b](https://github.com/cacheplane/angular-agent-framework/commit/74d45e2b))
- **chat-graph:** add itinerary Stop state channel ([e23fb54a](https://github.com/cacheplane/angular-agent-framework/commit/e23fb54a))
- **chat-graph:** planner framing + itinerary context injection when client tools present ([cdaeeeac](https://github.com/cacheplane/angular-agent-framework/commit/cdaeeeac))
- **cockpit-langgraph:** redesign 7 langgraph examples' bespoke UI (encapsulated CSS, sky-blue accent) ([#777](https://github.com/cacheplane/angular-agent-framework/pull/777))
- **examples-chat:** wire Google Maps key via inject-env (local only) ([de8f706e](https://github.com/cacheplane/angular-agent-framework/commit/de8f706e))
- **examples-chat:** port map-bounds, geocoding, google-maps-loader ([e55515c7](https://github.com/cacheplane/angular-agent-framework/commit/e55515c7))
- **examples-chat:** port ItineraryStore — empty start, value hydration, no localStorage ([0f37460b](https://github.com/cacheplane/angular-agent-framework/commit/0f37460b))
- **examples-chat:** port itinerary panel/map/day-card/clear-day UI (langgraph agent) ([662c94a4](https://github.com/cacheplane/angular-agent-framework/commit/662c94a4))
- **examples-chat:** port itinerary client tools (drop get_itinerary, use demo agent) ([cc953105](https://github.com/cacheplane/angular-agent-framework/commit/cc953105))
- **examples-chat:** sync itinerary — submit state + value hydration + SDK checkpoint push ([d5bae8ac](https://github.com/cacheplane/angular-agent-framework/commit/d5bae8ac))
- **examples-chat:** App-mode toggle + map-compatible routing (embed↔sidebar coercion) ([62b456f7](https://github.com/cacheplane/angular-agent-framework/commit/62b456f7))
- **examples-chat:** App-mode cockpit layout (map bg + itinerary overlay + sidenav→drawer) ([7d941ad6](https://github.com/cacheplane/angular-agent-framework/commit/7d941ad6))
- **examples-chat:** wire client tools + cockpit into modes; context-aware welcome suggestions ([77ababf3](https://github.com/cacheplane/angular-agent-framework/commit/77ababf3))
- **examples-chat:** dark map via colorScheme, drop cloud-style dependency ([f8e1383d](https://github.com/cacheplane/angular-agent-framework/commit/f8e1383d))
- **examples-chat:** map light/dark follows the app color scheme ([eee067b5](https://github.com/cacheplane/angular-agent-framework/commit/eee067b5))

### 🩹 Fixes

- remove unused fake agent delay variable ([#787](https://github.com/cacheplane/angular-agent-framework/pull/787))
- **AG-UI:** version authoritative snapshot rewrites ([#804](https://github.com/cacheplane/angular-agent-framework/pull/804))
- **chat:** closed drawer sidenav must not intercept clicks on content ([#778](https://github.com/cacheplane/angular-agent-framework/pull/778))
- **chat:** never leave a client tool call unanswered on the server ([#807](https://github.com/cacheplane/angular-agent-framework/pull/807), [#782](https://github.com/cacheplane/angular-agent-framework/issues/782), [#805](https://github.com/cacheplane/angular-agent-framework/issues/805))
- **cockpit-examples:** use CSS sidebar widths ([496db8e8](https://github.com/cacheplane/angular-agent-framework/commit/496db8e8))
- **examples-chat:** import vitest globals in client-tools.spec (build compiles specs) ([2ab792e0](https://github.com/cacheplane/angular-agent-framework/commit/2ab792e0))
- **examples-chat:** drop dangling get_itinerary reference in client-tool error strings ([c81c7b87](https://github.com/cacheplane/angular-agent-framework/commit/c81c7b87))
- **examples-chat:** reliably persist itinerary to checkpoint (retry mid-run 409) ([f3f29ede](https://github.com/cacheplane/angular-agent-framework/commit/f3f29ede))
- **examples-chat:** retry checkpoint push only on 409, capped (review) ([3fb99b46](https://github.com/cacheplane/angular-agent-framework/commit/3fb99b46))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.8
- Claude Opus 5

## 0.0.47 (2026-05-26)

### 🚀 Features

- **billing:** Stripe Customer Portal route + email + /thanks link ([#537](https://github.com/cacheplane/angular-agent-framework/pull/537))
- **blog:** brand-polish landing + Recent articles home section ([#543](https://github.com/cacheplane/angular-agent-framework/pull/543))
- ⚠️  **chat:** relicense @ngaf/chat — MIT → PolyForm Noncommercial 1.0.0 OR commercial ([#501](https://github.com/cacheplane/angular-agent-framework/pull/501))
- **examples-chat:** URL-based thread routing — /<mode>/:threadId ([#500](https://github.com/cacheplane/angular-agent-framework/pull/500))
- **examples-chat:** round-trip agent knobs through URL query params ([#527](https://github.com/cacheplane/angular-agent-framework/pull/527))
- **licensing:** verification runtime — minting deploy + prod public-key wiring (PR C) ([#510](https://github.com/cacheplane/angular-agent-framework/pull/510))
- **minting:** handle charge.refunded to revoke license + email customer ([#529](https://github.com/cacheplane/angular-agent-framework/pull/529))
- **website:** pricing rebuild + sitewide MIT-qualification (PR B) ([#502](https://github.com/cacheplane/angular-agent-framework/pull/502))
- **website:** Stripe Checkout for paid pricing tiers (PR B-Stripe) ([#508](https://github.com/cacheplane/angular-agent-framework/pull/508))
- **website:** AG-UI tutorial blog post + brand-polished blog template ([#528](https://github.com/cacheplane/angular-agent-framework/pull/528))

### 🩹 Fixes

- **ci:** minting-deploy health check uses correct domain mint.threadplane.ai ([#512](https://github.com/cacheplane/angular-agent-framework/pull/512), [#510](https://github.com/cacheplane/angular-agent-framework/issues/510))
- **ci:** add required PR gate ([bd2bebb7](https://github.com/cacheplane/angular-agent-framework/commit/bd2bebb7))
- **ci:** repair main test regressions ([9e17fcb6](https://github.com/cacheplane/angular-agent-framework/commit/9e17fcb6))
- **examples-chat:** collapse mode routes via UrlMatcher to preserve component instance ([#504](https://github.com/cacheplane/angular-agent-framework/pull/504), [#500](https://github.com/cacheplane/angular-agent-framework/issues/500))
- **graph:** use SDK in-process ASGI transport for thread metadata writes ([#493](https://github.com/cacheplane/angular-agent-framework/pull/493), [#492](https://github.com/cacheplane/angular-agent-framework/issues/492), [#474](https://github.com/cacheplane/angular-agent-framework/issues/474))
- **minting:** handle one-time-payment Checkout sessions + align tier slugs (PR D) ([#516](https://github.com/cacheplane/angular-agent-framework/pull/516))
- **minting:** rename DATABASE_URL → MINTING_DATABASE_URL to avoid Neon integration override ([#525](https://github.com/cacheplane/angular-agent-framework/pull/525))
- **minting:** read current_period_end from subscription item ([#534](https://github.com/cacheplane/angular-agent-framework/pull/534), [#532](https://github.com/cacheplane/angular-agent-framework/issues/532))

### ⚠️  Breaking Changes

- **chat:** relicense @ngaf/chat — MIT → PolyForm Noncommercial 1.0.0 OR commercial  ([#501](https://github.com/cacheplane/angular-agent-framework/pull/501))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7 (1M context)
- Claude Sonnet 4.6

## 0.0.35 (2026-05-16)

### 🚀 Features

- **gtm:** Spec 1E — qualified lead + drift guard (analytics-foundation 1e) ([#376](https://github.com/cacheplane/angular-agent-framework/pull/376))

### 🩹 Fixes

- **chat:** lifecycle-guaranteed root token injection (production regression) ([#375](https://github.com/cacheplane/angular-agent-framework/pull/375))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7
- Claude Opus 4.7 (1M context)

## 0.0.34 (2026-05-16)

### 🚀 Features

- validate telemetry install and dogfood runtime events ([#370](https://github.com/cacheplane/angular-agent-framework/pull/370))
- **gtm:** Spec 1D — website reconciliation (analytics-foundation 1d) ([#365](https://github.com/cacheplane/angular-agent-framework/pull/365), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1))

### 🩹 Fixes

- remove legacy licensing telemetry ([#367](https://github.com/cacheplane/angular-agent-framework/pull/367))
- **c-generative-ui:** tighten plan_tools to call ONE tool for filter/scope ([#363](https://github.com/cacheplane/angular-agent-framework/pull/363))
- **c-generative-ui:** use gpt-5 + minimal reasoning for planner LLM ([#372](https://github.com/cacheplane/angular-agent-framework/pull/372), [#363](https://github.com/cacheplane/angular-agent-framework/issues/363))
- **chat:** user-bubble word-wrap — give .chat-message__layout width:100% ([#362](https://github.com/cacheplane/angular-agent-framework/pull/362), [#313](https://github.com/cacheplane/angular-agent-framework/issues/313), [#325](https://github.com/cacheplane/angular-agent-framework/issues/325))
- **chat:** A2UI surface progressive renderer must route through render-spec ([#371](https://github.com/cacheplane/angular-agent-framework/pull/371))
- **render:** strip undeclared inputs in NgComponentOutlet pass (NG0303) ([#368](https://github.com/cacheplane/angular-agent-framework/pull/368))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7
- Claude Opus 4.7 (1M context)

## 0.0.33 (2026-05-16)

### 🚀 Features

- **c-generative-ui:** airline operations KPI dashboard (PR 3 of 4) ([#355](https://github.com/cacheplane/angular-agent-framework/pull/355))
- **chat:** chat-launcher-button emits (clicked) output ([#354](https://github.com/cacheplane/angular-agent-framework/pull/354))
- **cockpit:** aimock harness library + per-example e2e (Phase 2) ([#356](https://github.com/cacheplane/angular-agent-framework/pull/356))

### 🩹 Fixes

- **c-generative-ui:** switch emit_state to get_stream_writer (LangGraph 1.x) ([#360](https://github.com/cacheplane/angular-agent-framework/pull/360))
- **chat:** chat-debug right-dock self-feedback (peer-only claim reads) ([#359](https://github.com/cacheplane/angular-agent-framework/pull/359), [#346](https://github.com/cacheplane/angular-agent-framework/issues/346))
- **cockpit:** Spec 1C smoke-test fixes (nx run, env, hydration, posthog) ([#357](https://github.com/cacheplane/angular-agent-framework/pull/357))
- **website-e2e:** assert differentiator section by stable id, not stale heading copy ([#358](https://github.com/cacheplane/angular-agent-framework/pull/358))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7
- Claude Opus 4.7 (1M context)

## v0.0.32 (2026-05-16)

### 🚀 Features

- **c-examples:** aviation foundation + c-tool-calls + c-subagents (PR 1 of 4) ([#347](https://github.com/cacheplane/angular-agent-framework/pull/347))
- **c-examples:** aviation prompts for 7 simple c-* graphs (PR 2 of 4) ([#350](https://github.com/cacheplane/angular-agent-framework/pull/350))
- **chat:** move chat-debug launcher + fix Dark theme override ([#341](https://github.com/cacheplane/angular-agent-framework/pull/341))
- **chat:** chat-debug × chat-sidebar coexistence (edge-claim primitive + auto-dock) ([#346](https://github.com/cacheplane/angular-agent-framework/pull/346))
- **cockpit:** aimock E2E harness — Phase 1 (streaming pilot, replaces legacy cockpit e2e) ([#349](https://github.com/cacheplane/angular-agent-framework/pull/349))
- **gtm:** Spec 1C — cockpit instrumentation (analytics-foundation 1c) ([#351](https://github.com/cacheplane/angular-agent-framework/pull/351), [#328](https://github.com/cacheplane/angular-agent-framework/issues/328))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7
- Claude Opus 4.7 (1M context)

## 0.0.31 (2026-05-15)

### 🚀 Features

- **example-layouts:** PR-0 auto-install side effect + pilot cleanup ([#338](https://github.com/cacheplane/angular-agent-framework/pull/338))
- **website:** Phase 5 — marketing rewire to canonical demo ([#335](https://github.com/cacheplane/angular-agent-framework/pull/335))

### 🩹 Fixes

- **telemetry:** preserve public publish packaging and add install reporting dashboards ([#340](https://github.com/cacheplane/angular-agent-framework/pull/340))
- **telemetry:** publish package as public ([4f463f35](https://github.com/cacheplane/angular-agent-framework/commit/4f463f35))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4.7
- Claude Opus 4.7 (1M context)

## 0.0.29 — 2026-05-08

### Fixed

- **`@ngaf/langgraph`** — `regenerate(index)` now repositions the LangGraph thread via `as_node: '__start__'` before re-submitting, so the next pull resumes at the entry node and re-runs `generate` against the rolled-back state. Previously the run could resume mid-graph and skip generation. (#209)

### Added

- **`@ngaf/langgraph`** — `regenerate(assistantMessageIndex)` is now declared on the public `LangGraphAgent` surface (previously implemented + tested but missing from `agent.types.ts`). JSDoc matches the canonical `Agent.regenerate` contract in `@ngaf/chat`. (#207, #208)
- **`AgentTransport.updateState`** — optional `options.asNode` parameter mirrors LangGraph's `as_node`, used by `regenerate()` to anchor the rolled-back state at the entry node.

### Changed

- All 7 publishable @ngaf libraries synchronized to `0.0.29` per project policy (single version across the suite).

---

## 0.0.28 — 2026-05-07

### Breaking

- **`@ngaf/langgraph`** — removed the `messagesKey` option from `AgentOptions`. The messages slot is now fixed at the `messages` state key, matching the LangGraph Python/JS conventions. Consumers passing `messagesKey: 'customKey'` should rename the upstream graph state slot to `messages` instead. (Landed in #202; this entry backfills the release notes.)

### Fixed

- **`@ngaf/langgraph`** — `RemoveMessage` wire-shape now includes `role` + `content` so checkpoint rollback (used by `regenerate()`) round-trips correctly through the LangGraph SDK serializer.

---

## 0.0.27 — 2026-05-06

### Fixed

- **`@ngaf/langgraph`** — `regenerate(N)` now performs proper server-side rollback: emits `RemoveMessage` instances for every raw `BaseMessage` at index > userIdx and calls `client.threads.updateState` to roll back LangGraph thread state. Local buffer truncated **inclusive** of the preceding user message; re-runs via `manager.submit(null)`. Fixes the 2u/2a duplication regression from 0.0.26. (#200)
- **`@ngaf/ag-ui`** — `regenerate(N)` truncates inclusive of user, syncs source agent state via `source.setMessages(trimmed)`, then calls `source.runAgent()`. (#200)

### Added

- **`AgentTransport.updateState()`** — optional method on the transport interface; `FetchStreamTransport` implements it via `client.threads.updateState`. `StreamManagerBridge` exposes `updateState()` + `currentThreadId`. Safe no-op when unsupported. (#200)

### Changed

- **`@ngaf/ag-ui`** — replaced `fast-json-patch.applyPatch` with an inline ~50-line RFC-6902 helper (`apply-patch.ts`). Eliminates the CommonJS-in-ESM crash in Vite/vitest ESM contexts. (#200)

---

## 0.0.26 — 2026-05-05

### Added

- **`Agent.regenerate(index)`** — new method on the `Agent` interface implemented by both LangGraph and AG-UI adapters. Replace-semantics: discards the target assistant message and all subsequent messages, then re-runs against the prior user prompt. (#199)
- **`<chat-message-actions>`** — regenerate button is disabled while `agent.isLoading()`. (#199)

### Fixed

- **Regenerate semantics** — clicking "Regenerate response" no longer duplicates the conversation; runs the agent on the prior user prompt and replaces. (#199)

### Changed

- **`@ngaf/chat`** — `@cacheplane/partial-markdown` peer bumped to `^0.3.0` (consumes nested-list parser fix and `StreamStatus` rename).
- All 16 @ngaf libraries synchronized to `0.0.26`.

---

## 0.0.25 — 2026-05-04

### Fixed (live-browser smoke)

- **`<chat-input>`** — textarea now auto-resizes from `scrollHeight` (capped at 200px / ~8 lines) so multi-line input via Shift+Enter is visible. Previously stuck at the fixed 24px / `rows="1"` height. (#198)
- **`<chat-select>`** — Escape now closes the menu when focus is on the trigger (previously only handled keydown inside the menu). (#198)
- **`<chat-message-actions>`** — thumbs-up/down rating buttons gain `[attr.aria-pressed]` bound to the rating signal so screen readers can communicate toggle state. (#198)

---

## 0.0.24 — 2026-05-04

### Fixed (live-browser smoke)

- **Markdown table rendering** — `MarkdownTableComponent` now imports and dispatches `MarkdownTableRowComponent` directly instead of walking row children, so the `IS_HEADER_ROW` DI provider runs and `<thead>`/`<tbody>` cells render as proper `<th>`/`<td>`. (#197)
- **Citation marker without URL** — splits resolved branch into "with URL" (`<a [attr.href]>`) and "without URL" (`<span class="chat-citation-marker--no-url">`); switched to `[attr.href]` for explicit attribute removal so we no longer emit `<a href="">`. (#197)
- **Sources panel** — Pandoc-only citations (`[^id]:` defs in message content with no provider metadata) now render in `<chat-citations>`. Optionally injects `CitationsResolverService` and merges markdown-sidecar defs; `Message.citations` takes precedence by id. (#197)
- **Task-list checkbox layout** — checkbox + text now flow on a single line via flexbox on `.chat-md-list-item--task` with collapsed inner `<p>` margin. Multi-paragraph task items still wrap correctly. (#197)

---

## 0.0.23 — 2026-05-04

### Added

- **`@ngaf/langgraph`** — public-API export of `extractCitations` (already wired internally in 0.0.21; advanced consumers building custom adapters can now reuse). (#196)
- **`@ngaf/ag-ui`** — public-API export of `bridgeCitationsState`. (#196)

### Changed

- All 16 @ngaf libraries synchronized to `0.0.23`.

---

## 0.0.22 — 2026-05-04

### Added

- **`@ngaf/chat`** — markdown view components for GFM tables (`chat-md-table`, `chat-md-table-row`, `chat-md-table-cell`) and task-list checkbox prefix on `MarkdownListItemComponent`. The view registry now exposes all 22 node types emitted by `@cacheplane/partial-markdown@0.2.0`.

### Changed

- All 16 @ngaf libraries synchronized to `0.0.22`.

---

## 0.0.21 — 2026-05-04

### Added

- **`@ngaf/chat`** — `Citation` interface, `Message.citations` field, `<chat-citations>` primitive (sources panel), `MarkdownCitationReferenceComponent` registered in the markdown view registry, `CitationsResolverService` for message-first / markdown-fallback citation lookup.
- **`@ngaf/langgraph`** — `extractCitations()` populates `Message.citations` from `additional_kwargs.citations` or `additional_kwargs.sources`.
- **`@ngaf/ag-ui`** — `bridgeCitationsState()` populates `Message.citations` from STATE_DELTA at JSON Pointer `/citations/{messageId}`.
- **`@cacheplane/partial-markdown`** peer in `@ngaf/chat` bumped to `^0.2.0`.

### Changed

- **All @ngaf libraries synchronized to `0.0.21`** per project policy (single version across the suite).

## 0.0.2 (2026-05-01)

### 🩹 Fixes

- **minting-service:** rename @cacheplane/* imports to @ngaf/* ([#150](https://github.com/cacheplane/angular-agent-framework/pull/150), [#145](https://github.com/cacheplane/angular-agent-framework/issues/145))

### ❤️ Thank You

- Brian Love @blove
- Claude Opus 4

## 0.0.1 (2026-05-01)

### 🚀 Features

- add cockpit registry foundation ([758995c2](https://github.com/cacheplane/angular-agent-framework/commit/758995c2))
- scaffold cockpit app and harness ([d14ff406](https://github.com/cacheplane/angular-agent-framework/commit/d14ff406))
- add manifest-driven cockpit shell ([78e8f5e3](https://github.com/cacheplane/angular-agent-framework/commit/78e8f5e3))
- add cockpit registry foundation ([f199b6fd](https://github.com/cacheplane/angular-agent-framework/commit/f199b6fd))
- scaffold cockpit app and harness ([60591a9c](https://github.com/cacheplane/angular-agent-framework/commit/60591a9c))
- add manifest-driven cockpit shell ([54ddcc37](https://github.com/cacheplane/angular-agent-framework/commit/54ddcc37))
- add metadata-driven cockpit docs system ([a6fa88f4](https://github.com/cacheplane/angular-agent-framework/commit/a6fa88f4))
- roll out cockpit capability matrix ([89147140](https://github.com/cacheplane/angular-agent-framework/commit/89147140))
- add cockpit testing and deployment gates ([ec0aba99](https://github.com/cacheplane/angular-agent-framework/commit/ec0aba99))
- refresh cockpit workspace ui ([83f069a1](https://github.com/cacheplane/angular-agent-framework/commit/83f069a1))
- glassy gradient website redesign + docs refresh ([#3](https://github.com/cacheplane/angular-agent-framework/pull/3))
- autogenerated API reference from JSDoc ([#4](https://github.com/cacheplane/angular-agent-framework/pull/4))
- Mintlify-aligned docs design + code highlighting ([#6](https://github.com/cacheplane/angular-agent-framework/pull/6))
- animated arch diagram, copy buttons, tab labels, deploy docs ([#8](https://github.com/cacheplane/angular-agent-framework/pull/8))
- gradient feature chips, copy icon, TOC fix ([#9](https://github.com/cacheplane/angular-agent-framework/pull/9))
- add @cacheplane/render and @cacheplane/chat libraries ([d2a8bd63](https://github.com/cacheplane/angular-agent-framework/commit/d2a8bd63))
- rebrand to Angular Agent Framework — agent() + @cacheplane/angular ([#39](https://github.com/cacheplane/angular-agent-framework/pull/39), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- add lead capture form to whitepaper announcement toast ([#49](https://github.com/cacheplane/angular-agent-framework/pull/49), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- animated company logo scroll strip for social proof ([#50](https://github.com/cacheplane/angular-agent-framework/pull/50), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- add Loops.so integration for drip email campaigns ([#51](https://github.com/cacheplane/angular-agent-framework/pull/51), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- replace Loops with self-hosted drip via Resend scheduled_at ([#52](https://github.com/cacheplane/angular-agent-framework/pull/52), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- unified gradient-header email template design ([#53](https://github.com/cacheplane/angular-agent-framework/pull/53), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- generative UI views system — views() API + chat integration ([#57](https://github.com/cacheplane/angular-agent-framework/pull/57), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14), [#55](https://github.com/cacheplane/angular-agent-framework/issues/55), [#48](https://github.com/cacheplane/angular-agent-framework/issues/48), [#56](https://github.com/cacheplane/angular-agent-framework/issues/56), [#8](https://github.com/cacheplane/angular-agent-framework/issues/8), [#9](https://github.com/cacheplane/angular-agent-framework/issues/9), [#10](https://github.com/cacheplane/angular-agent-framework/issues/10), [#11](https://github.com/cacheplane/angular-agent-framework/issues/11), [#12](https://github.com/cacheplane/angular-agent-framework/issues/12), [#13](https://github.com/cacheplane/angular-agent-framework/issues/13), [#2](https://github.com/cacheplane/angular-agent-framework/issues/2), [#16](https://github.com/cacheplane/angular-agent-framework/issues/16), [#19](https://github.com/cacheplane/angular-agent-framework/issues/19), [#24](https://github.com/cacheplane/angular-agent-framework/issues/24), [#25](https://github.com/cacheplane/angular-agent-framework/issues/25), [#26](https://github.com/cacheplane/angular-agent-framework/issues/26), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29), [#30](https://github.com/cacheplane/angular-agent-framework/issues/30), [#31](https://github.com/cacheplane/angular-agent-framework/issues/31), [#32](https://github.com/cacheplane/angular-agent-framework/issues/32), [#33](https://github.com/cacheplane/angular-agent-framework/issues/33))
- real SVG brand logos in social proof scroll strip ([#62](https://github.com/cacheplane/angular-agent-framework/pull/62), [#8](https://github.com/cacheplane/angular-agent-framework/issues/8), [#9](https://github.com/cacheplane/angular-agent-framework/issues/9), [#10](https://github.com/cacheplane/angular-agent-framework/issues/10), [#11](https://github.com/cacheplane/angular-agent-framework/issues/11), [#12](https://github.com/cacheplane/angular-agent-framework/issues/12), [#13](https://github.com/cacheplane/angular-agent-framework/issues/13), [#2](https://github.com/cacheplane/angular-agent-framework/issues/2), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14), [#16](https://github.com/cacheplane/angular-agent-framework/issues/16), [#19](https://github.com/cacheplane/angular-agent-framework/issues/19), [#24](https://github.com/cacheplane/angular-agent-framework/issues/24), [#25](https://github.com/cacheplane/angular-agent-framework/issues/25), [#26](https://github.com/cacheplane/angular-agent-framework/issues/26), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29), [#30](https://github.com/cacheplane/angular-agent-framework/issues/30), [#31](https://github.com/cacheplane/angular-agent-framework/issues/31), [#32](https://github.com/cacheplane/angular-agent-framework/issues/32), [#33](https://github.com/cacheplane/angular-agent-framework/issues/33), [#34](https://github.com/cacheplane/angular-agent-framework/issues/34), [#35](https://github.com/cacheplane/angular-agent-framework/issues/35), [#36](https://github.com/cacheplane/angular-agent-framework/issues/36), [#37](https://github.com/cacheplane/angular-agent-framework/issues/37), [#38](https://github.com/cacheplane/angular-agent-framework/issues/38), [#39](https://github.com/cacheplane/angular-agent-framework/issues/39), [#40](https://github.com/cacheplane/angular-agent-framework/issues/40), [#41](https://github.com/cacheplane/angular-agent-framework/issues/41), [#42](https://github.com/cacheplane/angular-agent-framework/issues/42), [#44](https://github.com/cacheplane/angular-agent-framework/issues/44), [#43](https://github.com/cacheplane/angular-agent-framework/issues/43), [#45](https://github.com/cacheplane/angular-agent-framework/issues/45), [#46](https://github.com/cacheplane/angular-agent-framework/issues/46), [#47](https://github.com/cacheplane/angular-agent-framework/issues/47), [#49](https://github.com/cacheplane/angular-agent-framework/issues/49), [#50](https://github.com/cacheplane/angular-agent-framework/issues/50), [#51](https://github.com/cacheplane/angular-agent-framework/issues/51), [#48](https://github.com/cacheplane/angular-agent-framework/issues/48), [#52](https://github.com/cacheplane/angular-agent-framework/issues/52), [#53](https://github.com/cacheplane/angular-agent-framework/issues/53), [#55](https://github.com/cacheplane/angular-agent-framework/issues/55))
- streaming generative UI with partial JSON parser ([#69](https://github.com/cacheplane/angular-agent-framework/pull/69), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14))
- A2UI v0.9 protocol support — message parsing, surface rendering, 12-component catalog ([#78](https://github.com/cacheplane/angular-agent-framework/pull/78))
- A2UI v0.9 Phase 2 — functions, validation, template expansion, two-way binding, actions ([#81](https://github.com/cacheplane/angular-agent-framework/pull/81))
- A2UI Phase 3 — render events, 6 new components, custom catalogs ([#89](https://github.com/cacheplane/angular-agent-framework/pull/89), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14))
- add A2UI cockpit integration with auto event routing ([#93](https://github.com/cacheplane/angular-agent-framework/pull/93))
- handler injection context and consumer-extensible A2UI handlers ([#94](https://github.com/cacheplane/angular-agent-framework/pull/94))
- generative UI phase 2 — SaaS metrics dashboard ([#127](https://github.com/cacheplane/angular-agent-framework/pull/127))
- relicense to MIT (selective; minting-service stays proprietary) ([#141](https://github.com/cacheplane/angular-agent-framework/pull/141))
- **a2ui:** align validation with v0.9 CheckRule spec ([#97](https://github.com/cacheplane/angular-agent-framework/pull/97))
- **a2ui:** v0.9 action envelope and sendDataModel transport ([#101](https://github.com/cacheplane/angular-agent-framework/pull/101))
- **AG-UI:** @cacheplane/ag-ui adapter wrapping @ag-ui/client ([#139](https://github.com/cacheplane/angular-agent-framework/pull/139))
- **AG-UI:** FakeAgent for offline cockpit demo ([#140](https://github.com/cacheplane/angular-agent-framework/pull/140))
- **agent:** run license check at provider init ([fd95400f](https://github.com/cacheplane/angular-agent-framework/commit/fd95400f))
- **chat:** Apple-clean UI redesign + streaming example integration ([499ef645](https://github.com/cacheplane/angular-agent-framework/commit/499ef645))
- **chat:** eliminate streaming jank with append-only markdown and frame-synced pipeline ([#107](https://github.com/cacheplane/angular-agent-framework/pull/107))
- **chat:** run license check at provider init ([6addcd17](https://github.com/cacheplane/angular-agent-framework/commit/6addcd17))
- **chat:** decouple primitives from LangGraph via runtime-neutral ChatAgent contract ([#135](https://github.com/cacheplane/angular-agent-framework/pull/135))
- **chat:** complete runtime decoupling — compositions back to @cacheplane/chat ([#136](https://github.com/cacheplane/angular-agent-framework/pull/136))
- **chat:** require events$ on Agent contract with structured AgentEvent union ([#138](https://github.com/cacheplane/angular-agent-framework/pull/138))
- **chat): ship-readiness polish — Tailwind, auto-scroll, markdown, a11y (#27) * docs(chat): add ship-readiness polish implementation plan Addresses all 19 audit issues: theme consolidation, Tailwind conversion, auto-scroll, textarea auto-expand, markdown rendering, empty state, responsive sidebar, SVG icons, ARIA, and API cleanup. * feat(chat): consolidate theme into shared TS module, add icons + markdown utils * feat(chat): convert ChatComponent to Tailwind, add auto-scroll + empty state + responsive sidebar - Replace 80+ lines of inlined CSS vars with CHAT_THEME_STYLES import - Add CHAT_MARKDOWN_STYLES + renderMarkdown for AI message rendering - Convert all inline style="" attributes to Tailwind utility classes - Add auto-scroll via viewChild + effect tracking message count - Add empty state when no messages and not loading - Make thread sidebar responsive with hidden md:flex + mobile toggle - Add ARIA attributes: role=log, aria-live=polite, role=navigation - Use ViewEncapsulation.None for markdown styles * feat(chat): convert primitives to Tailwind, add textarea auto-expand + focused signal * feat(chat): convert ChatDebug + sub-components to theme-aware Tailwind * feat(chat): convert remaining compositions to Tailwind with SVG icons + theme vars * feat(chat:** clean up public API, add marked peer dep, verify build Remove legacy cp-chat/cp-chat-input/cp-chat-message components and migrate all cockpit examples to the new ChatComponent composition. Export shared styles, icons, and markdown utilities from public API. Update ChatConfig with renderRegistry, avatarLabel, assistantName. Add marked as optional peer dep and fix dynamic import for library build. Add @source directive to cockpit styles for Tailwind scanning. ([#27](https://github.com/cacheplane/angular-agent-framework/pull/27))
- **cockpit:** complete cockpit application with 14 capability examples ([#2](https://github.com/cacheplane/angular-agent-framework/pull/2))
- **cockpit:** complete cockpit application with 14 capability examples ([#14](https://github.com/cacheplane/angular-agent-framework/pull/14))
- **cockpit:** add design tokens CSS, Tailwind v4 to Angular apps, fix sidebar and code overflow ([#16](https://github.com/cacheplane/angular-agent-framework/pull/16))
- **cockpit:** wire all 13 remaining Angular examples to @cacheplane/chat ([40def35a](https://github.com/cacheplane/angular-agent-framework/commit/40def35a))
- **cockpit:** production deployment - LangGraph Cloud, Angular hosting, CI ([#19](https://github.com/cacheplane/angular-agent-framework/pull/19))
- **cockpit:** Tier 1 example customization — thread management + capability sidebars ([7e2da191](https://github.com/cacheplane/angular-agent-framework/commit/7e2da191))
- **cockpit:** Tier 2 — memory sidebar, subagent tracking, interrupt panel ([f0f1967c](https://github.com/cacheplane/angular-agent-framework/commit/f0f1967c))
- **cockpit:** Tier 3 — time-travel checkpoint nav + durable-execution step pipeline ([170b3047](https://github.com/cacheplane/angular-agent-framework/commit/170b3047))
- **cockpit:** wire view components into all 6 examples ([#67](https://github.com/cacheplane/angular-agent-framework/pull/67))
- **cockpit:** add render and chat product sections ([#68](https://github.com/cacheplane/angular-agent-framework/pull/68))
- **cockpit:** update generative-ui example for streaming auto-detection ([#75](https://github.com/cacheplane/angular-agent-framework/pull/75))
- **cockpit:** full-screen mobile navigation overlay ([#91](https://github.com/cacheplane/angular-agent-framework/pull/91))
- **cockpit): complete sidebar implementations for all 14 capability examples (#31) * fix(stream-resource): fix 3 runtime errors in streaming chat flow 1. Guard Object.keys(v) against null/undefined in values$ subscriber    (stream-resource.fn.ts:94) — crashed when values event had no data 2. Handle plain JSON messages from SSE (not hydrated BaseMessage instances)    in getMessageType() — _getType() is a class method not available on    plain objects; fall back to reading the `type` property 3. Fix event data extraction in processEvent — normalizeSdkEvent spreads    data into the event object, so event['values'] was always undefined;    use extractEventData() to read from event['data'] instead. Also sync    messages$ from values events and merge messages/partial updates by id    to preserve the full message history including human messages. * fix(stream-resource): handle both SDK and mock event formats in extractEventData * docs(cockpit): add cockpit examples validation implementation plan * feat(cockpit): add thread picker sidebar to persistence example * feat(cockpit): add checkpoint timeline sidebar to time-travel example * feat(cockpit): add step progress sidebar to durable-execution example * feat(cockpit): add plan checklist sidebar to planning example * feat(cockpit): add skill invocations sidebar to skills example * feat(cockpit): add delegation tracker sidebar to subagents example Derive delegations from stream.messages() by finding tool_calls in AI messages and matching them with tool result messages. Each delegation shows a status dot (green=complete, amber=running, red=error), agent name, and status text. * feat(cockpit): add file operations sidebar to filesystem example * feat(cockpit): add execution output sidebar to sandboxes example * feat(cockpit:** add learned facts sidebar to memory example Derive memory entries from stream.value() by checking for agent_memory or memory dict fields in graph state. Sidebar displays each fact as a bold key with muted value text, plus a count in the header. ([#31](https://github.com/cacheplane/angular-agent-framework/pull/31))
- **db:** scaffold @cacheplane/db lib ([eea577c3](https://github.com/cacheplane/angular-agent-framework/commit/eea577c3))
- **db:** add Drizzle client factory ([15dcbd88](https://github.com/cacheplane/angular-agent-framework/commit/15dcbd88))
- **db:** add licenses table schema ([aea37a5f](https://github.com/cacheplane/angular-agent-framework/commit/aea37a5f))
- **db:** add processed_events table schema ([3d46420d](https://github.com/cacheplane/angular-agent-framework/commit/3d46420d))
- **db:** configure drizzle-kit and generate initial migration ([9dc0ad3e](https://github.com/cacheplane/angular-agent-framework/commit/9dc0ad3e))
- **db:** add testcontainers-based integration test helpers ([42c5a44d](https://github.com/cacheplane/angular-agent-framework/commit/42c5a44d))
- **db:** add processed-events queries with idempotency ([00c0cb73](https://github.com/cacheplane/angular-agent-framework/commit/00c0cb73))
- **db:** add license queries (upsert, get, revoke, updateToken, byEmail) ([97f23917](https://github.com/cacheplane/angular-agent-framework/commit/97f23917))
- **example-layouts:** shared responsive layout library for 30 cockpit apps ([#95](https://github.com/cacheplane/angular-agent-framework/pull/95))
- **generative-ui:** update standalone graph to Phase 2 dashboard ([#129](https://github.com/cacheplane/angular-agent-framework/pull/129))
- **licensing:** scaffold @cacheplane/licensing library ([3c825f1a](https://github.com/cacheplane/angular-agent-framework/commit/3c825f1a))
- **licensing:** add license token schema and parser ([17ae35f8](https://github.com/cacheplane/angular-agent-framework/commit/17ae35f8))
- **licensing:** add offline ed25519 license verification ([5f0464d2](https://github.com/cacheplane/angular-agent-framework/commit/5f0464d2))
- **licensing:** add license status evaluation with grace window ([952d0671](https://github.com/cacheplane/angular-agent-framework/commit/952d0671))
- **licensing:** add nag UX with per-package dedupe ([192cdc73](https://github.com/cacheplane/angular-agent-framework/commit/192cdc73))
- **licensing:** add non-blocking telemetry client with opt-out ([5e3787c2](https://github.com/cacheplane/angular-agent-framework/commit/5e3787c2))
- **licensing:** embed ed25519 public key at build time ([b9aac384](https://github.com/cacheplane/angular-agent-framework/commit/b9aac384))
- **licensing:** add runLicenseCheck orchestrator and public API ([f8d816b3](https://github.com/cacheplane/angular-agent-framework/commit/f8d816b3))
- **licensing:** add signLicense for minting signed license tokens ([bb2d6255](https://github.com/cacheplane/angular-agent-framework/commit/bb2d6255))
- **minting-service:** scaffold Nx Node app ([6d248412](https://github.com/cacheplane/angular-agent-framework/commit/6d248412))
- **minting-service:** add runtime deps and .env.example ([cfd6cd3a](https://github.com/cacheplane/angular-agent-framework/commit/cfd6cd3a))
- **minting-service:** add env var validation ([6091cb4b](https://github.com/cacheplane/angular-agent-framework/commit/6091cb4b))
- **minting-service:** add tier extraction and seat computation ([ff392a0d](https://github.com/cacheplane/angular-agent-framework/commit/ff392a0d))
- **minting-service:** add mintToken wrapper over @cacheplane/licensing ([08711164](https://github.com/cacheplane/angular-agent-framework/commit/08711164))
- **minting-service:** add license email renderer and Resend wrapper ([c1be7713](https://github.com/cacheplane/angular-agent-framework/commit/c1be7713))
- **minting-service:** add Stripe SDK singleton ([351f0d05](https://github.com/cacheplane/angular-agent-framework/commit/351f0d05))
- **minting-service:** add handleEvent dispatcher with idempotency + compensating delete ([3eea7110](https://github.com/cacheplane/angular-agent-framework/commit/3eea7110))
- **minting-service:** implement handleCheckoutCompleted ([84595278](https://github.com/cacheplane/angular-agent-framework/commit/84595278))
- **minting-service:** implement handleSubscriptionUpdated with material-change check ([43f86e58](https://github.com/cacheplane/angular-agent-framework/commit/43f86e58))
- **minting-service:** add /api/health probe ([d65b2e5b](https://github.com/cacheplane/angular-agent-framework/commit/d65b2e5b))
- **minting-service:** add /api/stripe-webhook endpoint ([e1ce4082](https://github.com/cacheplane/angular-agent-framework/commit/e1ce4082))
- **minting-service:** add Vercel deployment config ([c8e80ca3](https://github.com/cacheplane/angular-agent-framework/commit/c8e80ca3))
- **minting-service:** add manual re-mint CLI ([7907e787](https://github.com/cacheplane/angular-agent-framework/commit/7907e787))
- **render:** run license check at provider init ([ad8a5e73](https://github.com/cacheplane/angular-agent-framework/commit/ad8a5e73))
- **website:** add Examples link to header and footer ([#25](https://github.com/cacheplane/angular-agent-framework/pull/25))
- **website:** lead gen with Resend + mobile fixes + design improvements ([#36](https://github.com/cacheplane/angular-agent-framework/pull/36), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- **website:** multi-library docs for agent, render, and chat ([#48](https://github.com/cacheplane/angular-agent-framework/pull/48))
- **website:** replace FullStackSection with LibrariesSection teaser cards ([316bf2bc](https://github.com/cacheplane/angular-agent-framework/commit/316bf2bc))
- **website:** add Libraries column to footer for SEO/bot discovery ([0a41e5d5](https://github.com/cacheplane/angular-agent-framework/commit/0a41e5d5))
- **website:** merge DocsMobileNav into header for unified mobile navigation ([f7e1d703](https://github.com/cacheplane/angular-agent-framework/commit/f7e1d703))
- **website:** add /angular landing page with full conversion funnel ([63daf39e](https://github.com/cacheplane/angular-agent-framework/commit/63daf39e))
- **website:** add /render landing page — Vercel json-render generative UI ([0495a109](https://github.com/cacheplane/angular-agent-framework/commit/0495a109))
- **website:** add /chat landing page — batteries-included agent chat UI ([cae4b94f](https://github.com/cacheplane/angular-agent-framework/commit/cae4b94f))
- **website:** refactor whitepaper pipeline for multi-config generation ([d712c256](https://github.com/cacheplane/angular-agent-framework/commit/d712c256))
- **website:** whitepaper signup API accepts paper field for library-specific tracking ([d0812ba1](https://github.com/cacheplane/angular-agent-framework/commit/d0812ba1))
- **website:** add library-specific download confirmation and drip email campaigns ([8c0eeb06](https://github.com/cacheplane/angular-agent-framework/commit/8c0eeb06))
- **website:** full-screen mobile nav overlay with tab-based docs navigation ([aa751c4d](https://github.com/cacheplane/angular-agent-framework/commit/aa751c4d))
- **website:** wire whitepaper signup to email pipeline ([90bd1046](https://github.com/cacheplane/angular-agent-framework/commit/90bd1046))
- **website:** update landing pages with A2UI specifics ([f1879c3f](https://github.com/cacheplane/angular-agent-framework/commit/f1879c3f))
- **website:** add Shiki syntax highlighting to landing page code blocks ([2a4e2d8f](https://github.com/cacheplane/angular-agent-framework/commit/2a4e2d8f))
- **website:** home page narrative funnel redesign ([#125](https://github.com/cacheplane/angular-agent-framework/pull/125))
- **website:** add solutions landing pages for enterprise use cases ([#128](https://github.com/cacheplane/angular-agent-framework/pull/128))
- **website:** align product landing pages with home page narrative ([#130](https://github.com/cacheplane/angular-agent-framework/pull/130))
- **website): add narrative sections, pilot-to-prod page, and rebrand integration (#29) * fix(website): add track shake animation to ProblemSection stall phase * fix(website): ProblemSection quality fixes — timer cleanup, unique SVG ID, aria-hidden, correct import - Store setTimeout IDs and clear them on unmount (prevents state updates on unmounted component) - Use useId() to generate unique hatchId per instance (prevents SVG pattern id collision) - Add role=progressbar + aria-valuenow to track container for screen readers - Add aria-hidden=true to decorative animated elements (pins, labels, badge, counter) - Fix import: use local lib/design-tokens instead of unresolved @cacheplane/design-tokens - Add invariant comment for done-timeout vs counter-duration coupling * feat: add FullStackSection with animated stack diagram and roadmap strip * feat: add ChatFeaturesSection with 4 interactive chat scenarios * feat: add FairComparisonSection comparison table * feat: wire ProblemSection, FullStackSection, ChatFeaturesSection, FairComparisonSection into landing page - Insert ProblemSection + FullStackSection + ChatFeaturesSection after StatsStrip - Insert FairComparisonSection after DeepAgentsShowcase - Add two ambient gradient blobs for extended page height - Task 5 (FeatureStrip copy): no-op — the problematic 'no established pattern' copy was not present in this branch * chore: add puppeteer devDependency and generate-whitepaper script * feat: add whitepaper signup API route with NDJSON persistence * feat: add whitepaper generation script * feat: add WhitePaperSection with free download and optional lead-gen form * feat: add WhitePaperSection to landing page; remove useStream parity copy from FeatureStrip * fix(whitepaper): add JetBrains Mono to Google Fonts URL and regenerate preview Fixes missing code font in whitepaper output. Regenerates whitepaper-preview.html with correct 'EB Garamond' and 'JetBrains Mono' font references throughout. * feat: add PilotHero component and /pilot-to-prod page skeleton * fix: PilotHero responsive padding, eyebrow style conflict, page metadata * feat: add WhatIsIncluded 3-column component for pilot-to-prod page * feat: add HowItWorks 3-phase timeline for pilot-to-prod page * feat: add PricingSignal pricing callout for pilot-to-prod page * feat: add WhitePaperGate 5-field lead gen form for pilot-to-prod page * fix: change role=alert to role=status to match aria-live=polite in WhitePaperGate * feat: add PilotFooterCTA and wire complete pilot-to-prod page * fix: use tokens.colors.accent in PilotFooterCTA, add aria-hidden to page blobs * feat: add Pilot to Prod nav link and restructure homepage (remove FeatureStrip/CockpitCTA/CodeBlock, add PilotProgram CTA) * fix: correct design-tokens import path in pilot-to-prod page (3 levels up) * fix: apply full review findings — messaging, mobile, UX, and RiskRemoval section - Remove useStream() parity messaging from HeroTwoCol, WhatIsIncluded, StatsStrip - Fix PricingSignal: remove ambiguous '/year', clarify as fixed fee + pilot included - Add PricingSignal mobile padding reduction via media query - Fix ProblemSection stat grid to collapse on mobile (auto-fit minmax) - Add RiskRemoval section to pilot-to-prod page (between PricingSignal and WhitePaperGate) - Fix Nav Examples link: external=true, target=_blank, rel=noopener noreferrer - Fix WhitePaperGate: role field sent in message body, not merged into company string - Fix PilotFooterCTA: replace broken whileHover borderColor with CSS class hover - Fix PilotHero: remove opacity from initial animations (prevents blank hero flash) - Increase PilotHero CTA padding to meet 44px touch target * fix: remove remaining useStream parity messaging from layout, Footer, and ValueProps * fix: second review pass — docs messaging, title, broken link, a11y labels - introduction.mdx: remove parity/useStream opening line, use Signal-native positioning - AGENTS.md.template + CLAUDE.md.template: update tagline to Signal-native - layout.tsx: update <title> from LangChain to LangGraph - Footer.tsx: fix /api-reference → /docs/api/stream-resource (was 404) - PilotHero.tsx: add aria-hidden to decorative gradient blobs - WhitePaperSection.tsx: add sr-only labels + aria-label to name/email inputs - LeadForm.tsx (pricing): add sr-only labels + aria-label to all four form inputs * feat: add whitepaper.pdf to public directory Generated from whitepaper-preview.html via Puppeteer. All 6 chapters present (Streaming State Management, Thread Persistence, Tool-Call Rendering, Human Approval Flows, Generative UI, Deterministic Testing). Fixes dead 'Download the Guide' CTAs on pilot-to-prod and homepage. * feat: citation badges on stats, pricing reframe to app deployment license Citation badges: - New CitationBadge component — click-to-open popover with source, stat, note, and link - 66% stat → Stack Overflow Developer Survey 2025 - 31% stat → ISG AI Adoption Reports - 75% stat → Stack Overflow Developer Survey 2025 - Keyboard (Escape) and outside-click dismissal, ARIA dialog role Pricing reframe (app deployment license): - Remove ALL refund/money-back/guarantee language site-wide - PilotHero: trust line → "App deployment license · $20,000 · 3-month co-pilot engagement" - PilotHero: subheadline removes "guaranteed outcome" - WhatIsIncluded: card 3 renamed from "Production Guarantee" → "App Deployment License" - HowItWorks: phase 3 removes "full refund" language, deliverable → "Production deployment" - PricingSignal: subtitle + features list updated to license/co-pilot framing - RiskRemoval: section reframed from guarantee → "What's included in the license"   Replaces money-back card with "We work alongside your team" card - PilotFooterCTA: fine print updated - pilot-to-prod/page.tsx: meta description updated * feat: subtler citation badge + citations on all 77% claims CitationBadge: - Reduced to 13px, transparent background, faint border (rgba 0.2) - Text color rgba(0,64,144,0.35) at rest — nearly invisible until hovered - No fill on idle state, border-only approach New citation placements: - PilotHero subheadline: 77% → McKinsey State of AI 2024 - PilotFooterCTA body copy: 77% → McKinsey State of AI 2024 - HomePilotCTA (new component): extracts inline pilot CTA from page.tsx   so it can be a client component with CitationBadge on the 77% claim - page.tsx: replaces inline section with <HomePilotCTA /> * docs: add FullStackSection redesign spec (EM/CTO layer narrative + Gen UI bug fix) * feat(website): redesign FullStackSection for EM/CTO audience * docs: apply Angular Stream Resource rebrand to narrative components * chore: sync package-lock.json after merge * fix(website:** update e2e test for new landing page structure ([#29](https://github.com/cacheplane/angular-agent-framework/pull/29))

### 🩹 Fixes

- guard cockpit secret integration in ci ([01d6c738](https://github.com/cacheplane/angular-agent-framework/commit/01d6c738))
- stabilize cockpit integration workflows ([1dc96157](https://github.com/cacheplane/angular-agent-framework/commit/1dc96157))
- align website cockpit integration checks ([f18745f5](https://github.com/cacheplane/angular-agent-framework/commit/f18745f5))
- stabilize cockpit deployment verification ([7e431109](https://github.com/cacheplane/angular-agent-framework/commit/7e431109))
- align chat agent with langgraph dev runtime ([542b7448](https://github.com/cacheplane/angular-agent-framework/commit/542b7448))
- verify website deploy via custom domain ([1427f8d2](https://github.com/cacheplane/angular-agent-framework/commit/1427f8d2))
- align chat agent e2e stream assertions ([768d2f38](https://github.com/cacheplane/angular-agent-framework/commit/768d2f38))
- deploy affected apps via nx ([a124eaaf](https://github.com/cacheplane/angular-agent-framework/commit/a124eaaf))
- use portable deploy target detection ([7a8e6fa9](https://github.com/cacheplane/angular-agent-framework/commit/7a8e6fa9))
- fetch base commit for affected deploys ([4e43963c](https://github.com/cacheplane/angular-agent-framework/commit/4e43963c))
- stabilize cockpit e2e shell hydration ([bf0a8f58](https://github.com/cacheplane/angular-agent-framework/commit/bf0a8f58))
- TOC links, mobile polish, glass callouts, expanded intro ([#7](https://github.com/cacheplane/angular-agent-framework/pull/7), [#1](https://github.com/cacheplane/angular-agent-framework/issues/1), [#3](https://github.com/cacheplane/angular-agent-framework/issues/3), [#4](https://github.com/cacheplane/angular-agent-framework/issues/4), [#5](https://github.com/cacheplane/angular-agent-framework/issues/5))
- complete rebrand audit — nav bug, hero copy, templates ([#42](https://github.com/cacheplane/angular-agent-framework/pull/42), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- API docs, pricing updates, rebrand audit fixes ([#44](https://github.com/cacheplane/angular-agent-framework/pull/44), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- docs tables, pricing, favicon, animation, announcement toast ([#47](https://github.com/cacheplane/angular-agent-framework/pull/47), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- redesign logo strip with larger ghost-style logos ([#58](https://github.com/cacheplane/angular-agent-framework/pull/58), [#8](https://github.com/cacheplane/angular-agent-framework/issues/8), [#9](https://github.com/cacheplane/angular-agent-framework/issues/9), [#10](https://github.com/cacheplane/angular-agent-framework/issues/10), [#11](https://github.com/cacheplane/angular-agent-framework/issues/11), [#12](https://github.com/cacheplane/angular-agent-framework/issues/12), [#13](https://github.com/cacheplane/angular-agent-framework/issues/13), [#2](https://github.com/cacheplane/angular-agent-framework/issues/2), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14), [#16](https://github.com/cacheplane/angular-agent-framework/issues/16), [#19](https://github.com/cacheplane/angular-agent-framework/issues/19), [#24](https://github.com/cacheplane/angular-agent-framework/issues/24), [#25](https://github.com/cacheplane/angular-agent-framework/issues/25), [#26](https://github.com/cacheplane/angular-agent-framework/issues/26), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29), [#30](https://github.com/cacheplane/angular-agent-framework/issues/30), [#31](https://github.com/cacheplane/angular-agent-framework/issues/31), [#32](https://github.com/cacheplane/angular-agent-framework/issues/32), [#33](https://github.com/cacheplane/angular-agent-framework/issues/33), [#34](https://github.com/cacheplane/angular-agent-framework/issues/34), [#35](https://github.com/cacheplane/angular-agent-framework/issues/35), [#36](https://github.com/cacheplane/angular-agent-framework/issues/36), [#37](https://github.com/cacheplane/angular-agent-framework/issues/37), [#38](https://github.com/cacheplane/angular-agent-framework/issues/38), [#39](https://github.com/cacheplane/angular-agent-framework/issues/39), [#40](https://github.com/cacheplane/angular-agent-framework/issues/40), [#41](https://github.com/cacheplane/angular-agent-framework/issues/41), [#42](https://github.com/cacheplane/angular-agent-framework/issues/42), [#44](https://github.com/cacheplane/angular-agent-framework/issues/44), [#43](https://github.com/cacheplane/angular-agent-framework/issues/43), [#45](https://github.com/cacheplane/angular-agent-framework/issues/45), [#46](https://github.com/cacheplane/angular-agent-framework/issues/46), [#47](https://github.com/cacheplane/angular-agent-framework/issues/47), [#49](https://github.com/cacheplane/angular-agent-framework/issues/49), [#50](https://github.com/cacheplane/angular-agent-framework/issues/50), [#51](https://github.com/cacheplane/angular-agent-framework/issues/51), [#48](https://github.com/cacheplane/angular-agent-framework/issues/48), [#52](https://github.com/cacheplane/angular-agent-framework/issues/52), [#53](https://github.com/cacheplane/angular-agent-framework/issues/53), [#55](https://github.com/cacheplane/angular-agent-framework/issues/55))
- resolve merge conflicts in SocialProof, increase logo visibility ([#60](https://github.com/cacheplane/angular-agent-framework/pull/60), [#8](https://github.com/cacheplane/angular-agent-framework/issues/8), [#9](https://github.com/cacheplane/angular-agent-framework/issues/9), [#10](https://github.com/cacheplane/angular-agent-framework/issues/10), [#11](https://github.com/cacheplane/angular-agent-framework/issues/11), [#12](https://github.com/cacheplane/angular-agent-framework/issues/12), [#13](https://github.com/cacheplane/angular-agent-framework/issues/13), [#2](https://github.com/cacheplane/angular-agent-framework/issues/2), [#14](https://github.com/cacheplane/angular-agent-framework/issues/14), [#16](https://github.com/cacheplane/angular-agent-framework/issues/16), [#19](https://github.com/cacheplane/angular-agent-framework/issues/19), [#24](https://github.com/cacheplane/angular-agent-framework/issues/24), [#25](https://github.com/cacheplane/angular-agent-framework/issues/25), [#26](https://github.com/cacheplane/angular-agent-framework/issues/26), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29), [#30](https://github.com/cacheplane/angular-agent-framework/issues/30), [#31](https://github.com/cacheplane/angular-agent-framework/issues/31), [#32](https://github.com/cacheplane/angular-agent-framework/issues/32), [#33](https://github.com/cacheplane/angular-agent-framework/issues/33), [#34](https://github.com/cacheplane/angular-agent-framework/issues/34), [#35](https://github.com/cacheplane/angular-agent-framework/issues/35), [#36](https://github.com/cacheplane/angular-agent-framework/issues/36), [#37](https://github.com/cacheplane/angular-agent-framework/issues/37), [#38](https://github.com/cacheplane/angular-agent-framework/issues/38), [#39](https://github.com/cacheplane/angular-agent-framework/issues/39), [#40](https://github.com/cacheplane/angular-agent-framework/issues/40), [#41](https://github.com/cacheplane/angular-agent-framework/issues/41), [#42](https://github.com/cacheplane/angular-agent-framework/issues/42), [#44](https://github.com/cacheplane/angular-agent-framework/issues/44), [#43](https://github.com/cacheplane/angular-agent-framework/issues/43), [#45](https://github.com/cacheplane/angular-agent-framework/issues/45), [#46](https://github.com/cacheplane/angular-agent-framework/issues/46), [#47](https://github.com/cacheplane/angular-agent-framework/issues/47), [#49](https://github.com/cacheplane/angular-agent-framework/issues/49), [#50](https://github.com/cacheplane/angular-agent-framework/issues/50), [#51](https://github.com/cacheplane/angular-agent-framework/issues/51), [#48](https://github.com/cacheplane/angular-agent-framework/issues/48), [#52](https://github.com/cacheplane/angular-agent-framework/issues/52), [#53](https://github.com/cacheplane/angular-agent-framework/issues/53), [#55](https://github.com/cacheplane/angular-agent-framework/issues/55))
- resolve merge conflicts + cockpit iframe URL + stale references ([#61](https://github.com/cacheplane/angular-agent-framework/pull/61), [#57](https://github.com/cacheplane/angular-agent-framework/issues/57))
- clean up remaining stale stream-resource references ([#72](https://github.com/cacheplane/angular-agent-framework/pull/72))
- add production error handling for streaming JSON parsing ([#82](https://github.com/cacheplane/angular-agent-framework/pull/82))
- deploy 17 chat/render examples to LangGraph Cloud ([#115](https://github.com/cacheplane/angular-agent-framework/pull/115))
- **a2ui:** remove unused EnvelopeKey type alias breaking production builds ([#84](https://github.com/cacheplane/angular-agent-framework/pull/84))
- **a2ui:** improve catalog tests and fix misleading _bindings docs ([#106](https://github.com/cacheplane/angular-agent-framework/pull/106))
- **agent:** filter SDK metadata from messages/partial events ([#102](https://github.com/cacheplane/angular-agent-framework/pull/102))
- **agent:** consolidate chat graphs into streaming LangGraph deployment ([#113](https://github.com/cacheplane/angular-agent-framework/pull/113))
- **angular:** normalize relative apiUrl to absolute for LangGraph SDK ([#43](https://github.com/cacheplane/angular-agent-framework/pull/43))
- **chat:** fix broken style interpolation in ChatInput border-color ([5fb4a584](https://github.com/cacheplane/angular-agent-framework/commit/5fb4a584))
- **chat:** send simple {role, content} dict instead of HumanMessage object ([b35ea6af](https://github.com/cacheplane/angular-agent-framework/commit/b35ea6af))
- **chat:** refocus input after submit + force scroll on new messages ([#34](https://github.com/cacheplane/angular-agent-framework/pull/34))
- **chat:** wrap content classifier in untracked() to fix NG0600 streaming crash ([#104](https://github.com/cacheplane/angular-agent-framework/pull/104))
- **chat:** correct generative-ui prompt — use root not rootKey ([#116](https://github.com/cacheplane/angular-agent-framework/pull/116))
- **chat:** align a2ui assistant ID with deployed graph name ([#117](https://github.com/cacheplane/angular-agent-framework/pull/117))
- **chat:** revert a2ui assistant ID to c-a2ui to match deployment ([#118](https://github.com/cacheplane/angular-agent-framework/pull/118), [#117](https://github.com/cacheplane/angular-agent-framework/issues/117))
- **chat:** use c-a2ui assistant ID matching standalone deployment ([#119](https://github.com/cacheplane/angular-agent-framework/pull/119), [#117](https://github.com/cacheplane/angular-agent-framework/issues/117), [#118](https://github.com/cacheplane/angular-agent-framework/issues/118))
- **chat:** replace LLM-based a2ui graph with hardcoded JSONL ([#120](https://github.com/cacheplane/angular-agent-framework/pull/120))
- **chat:** route chat examples through streaming backend ([#121](https://github.com/cacheplane/angular-agent-framework/pull/121), [#113](https://github.com/cacheplane/angular-agent-framework/issues/113), [#120](https://github.com/cacheplane/angular-agent-framework/issues/120))
- **chat:** add trailing newline to a2ui JSONL for parser compatibility ([#122](https://github.com/cacheplane/angular-agent-framework/pull/122))
- **chat): fix runtime errors + ViewEncapsulation breaking theme (#30) * fix(stream-resource): fix 3 runtime errors in streaming chat flow 1. Guard Object.keys(v) against null/undefined in values$ subscriber    (stream-resource.fn.ts:94) — crashed when values event had no data 2. Handle plain JSON messages from SSE (not hydrated BaseMessage instances)    in getMessageType() — _getType() is a class method not available on    plain objects; fall back to reading the `type` property 3. Fix event data extraction in processEvent — normalizeSdkEvent spreads    data into the event object, so event['values'] was always undefined;    use extractEventData() to read from event['data'] instead. Also sync    messages$ from values events and merge messages/partial updates by id    to preserve the full message history including human messages. * fix(chat): fix ViewEncapsulation breaking all CSS theme variables ViewEncapsulation.None caused :host selectors in CHAT_THEME_STYLES to not match anything (no shadow DOM = :host doesn't apply). All 40+ CSS custom properties were empty, breaking the entire design. Fix: remove ViewEncapsulation.None from ChatComponent and ChatDebugComponent (default Emulated encapsulation processes :host correctly). Prefix markdown styles with ::ng-deep for innerHTML content penetration. * fix(chat): replace [innerHTML] icon bindings with inline SVG (sanitizer fix) * fix(chat): center input text, remove Assistant label, ChatGPT pattern - Input: items-end → items-center for vertical centering of single-line text - Input: inline SVG for send button (replaces [innerHTML] which Angular sanitizes) - AI messages: remove "Assistant" label, use avatar inline with content (ChatGPT pattern) - Typing indicator: match new AI message layout (avatar + dots, no label) * fix(stream-resource:** handle both SDK and mock event formats in extractEventData ([#30](https://github.com/cacheplane/angular-agent-framework/pull/30))
- **ci:** isolate examples deploy to prevent overwriting website ([#26](https://github.com/cacheplane/angular-agent-framework/pull/26))
- **ci:** trigger examples redeploy when libs change ([#46](https://github.com/cacheplane/angular-agent-framework/pull/46), [#43](https://github.com/cacheplane/angular-agent-framework/issues/43))
- **cockpit:** production review pass — 22 fixes across 14 examples ([647aa50e](https://github.com/cacheplane/angular-agent-framework/commit/647aa50e))
- **cockpit:** restore streaming and deployment-runtime to use ChatComponent (reverted by PR #19) ([#19](https://github.com/cacheplane/angular-agent-framework/issues/19))
- **cockpit:** update e2e tests for current UI ([#24](https://github.com/cacheplane/angular-agent-framework/pull/24))
- **cockpit:** restore fileReplacements for dev environment in all 13 Angular examples ([ef804f1a](https://github.com/cacheplane/angular-agent-framework/commit/ef804f1a))
- **cockpit:** use full URLs in dev environments (SDK requires absolute URLs) ([9d3e02a9](https://github.com/cacheplane/angular-agent-framework/commit/9d3e02a9))
- **cockpit:** align all proxy configs to port 8123 ([#35](https://github.com/cacheplane/angular-agent-framework/pull/35))
- **cockpit:** fix chat/input and chat/threads production builds ([#77](https://github.com/cacheplane/angular-agent-framework/pull/77))
- **cockpit:** add Render/Chat to sidebar labels and prefix stripping ([#80](https://github.com/cacheplane/angular-agent-framework/pull/80))
- **cockpit:** prevent [object Object] rendering when props contain unresolved $state bindings ([#83](https://github.com/cacheplane/angular-agent-framework/pull/83))
- **cockpit:** add render and chat to examples deployment pipeline ([79e8e0c6](https://github.com/cacheplane/angular-agent-framework/commit/79e8e0c6))
- **cockpit:** preserve iframe when switching between Run and Code tabs ([#112](https://github.com/cacheplane/angular-agent-framework/pull/112))
- **cockpit:** align production smoke checks with chat demos ([#124](https://github.com/cacheplane/angular-agent-framework/pull/124))
- **deploy:** rewrite base href per example so assets resolve to correct subpath ([#37](https://github.com/cacheplane/angular-agent-framework/pull/37))
- **e2e:** update stale selectors from pre-rebrand cp-chat to chat ([cf3a2a29](https://github.com/cacheplane/angular-agent-framework/commit/cf3a2a29))
- **e2e:** fix stale selectors in production smoke and all e2e tests ([26143a6c](https://github.com/cacheplane/angular-agent-framework/commit/26143a6c))
- **e2e:** update stale test — FairComparisonSection removed, test LibrariesSection instead ([4811c95b](https://github.com/cacheplane/angular-agent-framework/commit/4811c95b))
- **e2e:** use .first() for .chat-md locator to avoid strict mode violation ([525c8324](https://github.com/cacheplane/angular-agent-framework/commit/525c8324))
- **licensing:** make library dist ESM-loadable ([4c19e299](https://github.com/cacheplane/angular-agent-framework/commit/4c19e299))
- **licensing:** repair fixtures.ts import after signLicense consolidation ([de34a3de](https://github.com/cacheplane/angular-agent-framework/commit/de34a3de))
- **licensing:** make library browser-safe for Angular consumers ([1d394107](https://github.com/cacheplane/angular-agent-framework/commit/1d394107))
- **minting-service:** bundle Vercel functions via Nx esbuild build ([#133](https://github.com/cacheplane/angular-agent-framework/pull/133))
- **minting-service:** move handler sources out of api/ for Vercel deploy ([#134](https://github.com/cacheplane/angular-agent-framework/pull/134), [#133](https://github.com/cacheplane/angular-agent-framework/issues/133))
- **stream-resource:** persist thread ID across messages + smooth scroll ([#32](https://github.com/cacheplane/angular-agent-framework/pull/32))
- **website:** replace unsourced stats with verified Gartner citations ([#33](https://github.com/cacheplane/angular-agent-framework/pull/33), [#27](https://github.com/cacheplane/angular-agent-framework/issues/27), [#28](https://github.com/cacheplane/angular-agent-framework/issues/28), [#29](https://github.com/cacheplane/angular-agent-framework/issues/29))
- **website:** fix flaky e2e test blocking production deploys ([#38](https://github.com/cacheplane/angular-agent-framework/pull/38))
- **website:** correct api reference e2e test path after rebrand ([#40](https://github.com/cacheplane/angular-agent-framework/pull/40))
- **website:** remove invalid eslint-disable blocking all deploys ([#64](https://github.com/cacheplane/angular-agent-framework/pull/64))
- **website:** fix API nav link, comment out logo strip, add missing deps ([#87](https://github.com/cacheplane/angular-agent-framework/pull/87))
- **website:** correct cockpit iframe URLs to match 5-segment route pattern ([0336c75d](https://github.com/cacheplane/angular-agent-framework/commit/0336c75d))
- **website:** simplify mobile docs nav — remove pills, uppercase labels, background highlights ([fefed4ba](https://github.com/cacheplane/angular-agent-framework/commit/fefed4ba))
- **website:** redesign mobile docs nav — larger touch targets, match sidebar style ([0706e9f8](https://github.com/cacheplane/angular-agent-framework/commit/0706e9f8))
- **website:** enlarge mobile nav section headers — match link size with SVG chevron ([56e6a206](https://github.com/cacheplane/angular-agent-framework/commit/56e6a206))
- **website:** lock body scroll when mobile menu open, fix overlay gap, bigger chevrons ([0aa329e0](https://github.com/cacheplane/angular-agent-framework/commit/0aa329e0))
- **website:** remove unused headerColor variable breaking Vercel build ([d1006300](https://github.com/cacheplane/angular-agent-framework/commit/d1006300))
- **website:** resolve all 27 lint warnings — zero warnings ([01cb4950](https://github.com/cacheplane/angular-agent-framework/commit/01cb4950))
- **website:** update SVG assets — replace streamResource with agent() and cacheplane branding ([309010db](https://github.com/cacheplane/angular-agent-framework/commit/309010db))
- **website:** address code review — responsive grid, unique IDs, iframe sandbox, design tokens ([#1](https://github.com/cacheplane/angular-agent-framework/issues/1), [#5](https://github.com/cacheplane/angular-agent-framework/issues/5))
- **website:** prevent mobile horizontal overflow on docs pages ([906f5290](https://github.com/cacheplane/angular-agent-framework/commit/906f5290))
- **website:** remove fair comparison section and fix mobile alignment ([e845ed5a](https://github.com/cacheplane/angular-agent-framework/commit/e845ed5a))
- **website:** make all landing page sections responsive on mobile ([a081862c](https://github.com/cacheplane/angular-agent-framework/commit/a081862c))
- **website:** landing page polish — code padding, SDK comparison, embed frames ([3bd6d267](https://github.com/cacheplane/angular-agent-framework/commit/3bd6d267))
- **website:** add mobile responsive padding and sizing to home page sections ([#126](https://github.com/cacheplane/angular-agent-framework/pull/126))
- **website:** correct stale GitHub URL in Footer and Nav ([a59d0b12](https://github.com/cacheplane/angular-agent-framework/commit/a59d0b12))

### ❤️ Thank You

- Brian Love @blove
- Claude Haiku 4.5
- Claude Opus 4
- Claude Opus 4.6
- Claude Opus 4.6 (1M context)
- Claude Opus 4.7
- Claude Sonnet 4.6
