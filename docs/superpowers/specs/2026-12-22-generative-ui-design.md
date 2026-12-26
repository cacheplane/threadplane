# Generative UI in one conversation: A2UI, JSON Render and Answer UI

**Status:** design for an experimental release candidate. Written 2026-12-22 against `origin/main` at `b6f3ebae8` with the Answer UI prototype applied on top.

**Update, 2026-12-25: on by default.** The owner approved Answer UI in both chats with no setup, and `@threadplane/answer-ui` becomes public with the next release as a dependency of `@threadplane/react` and `@threadplane/angular`. This replaces the opt-in rule below:

- A block of a new reply runs by itself. New means that the page saw the message arrive, or joined the run that wrote it.
- A block of any other message shows "This interactive block has not run yet." and a Run button. Nothing of it is compiled or run before the press.
- `accepts` is optional. When given it decides alone, as sections 4.4 and 6 describe.
- `generativeUi={{ answerUi: false }}` and `[answerUi]="false"` turn blocks off.

**Evidence base.** Every "today" statement below was read from source on that tree. Two defects were confirmed by code reading, not by running; the tests in section 12 pin them first.

## 1. Intent

An application should be able to enable **A2UI 1.0, JSON Render and Answer UI in the same conversation** and learn one chat lifecycle. Each renderer keeps what makes it different:

| Format | The agent supplies | The application supplies | Local state lives in |
| --- | --- | --- | --- |
| JSON Render | A spec (`root`, `elements`) as the whole message | Registry, optional shared store, permitted handlers | The app's store, or a per-message store |
| A2UI 1.0 | `---a2ui_JSON---` plus JSONL envelopes as the whole message | Catalog and protocol runtime | The A2UI surface model |
| Answer UI | Markdown with up to four `answer-ui-v1` fences | Nothing, and optionally `accepts` or control overrides | An isolated QuickJS guest per block |

The design is independent of any one demo. The airline conversation in section 11 is the acceptance scenario, not the shape of the API.

### Goals

1. One framework-independent decision drives rendering, fallback, message actions and Copy in React and Angular.
2. Existing A2UI and JSON Render wire formats and public options keep working unchanged.
3. Mixed Markdown and Answer UI blocks render in order, with stable ownership per block.
4. Three adoption levels in both frameworks: ready-made, composable, headless.
5. A Markdown-only application loads no compiler, no QuickJS and no Effect.
6. Model output is untrusted. It runs only inside QuickJS, and only in a new reply, after the reader presses Run, or in a message that the application's `accepts` allows by provenance.

### Non-goals

- Inline (mid-message) A2UI or JSON Render. Section 4.6 records why and what would be needed.
- Resource orchestration, compensation, workflow engines, more drawing primitives.
- A general renderer plug-in framework. Three concrete formats do not justify one yet.
- Durable user edits to an Answer UI block across reloads. Section 5.5 names the three kinds of state and which one this release restores.

### Anti-goals

- A paid model request started by rendering, remounting, a local edit or replay.
- Generated code that can reach the DOM, the network, the app's render store or its handlers.
- Deterministic golden tests that require a model to emit identical source.

## 2. What exists today

| Concern | React (`libs/react/src/chat`) | Angular (`libs/angular/chat`) |
| --- | --- | --- |
| Classifier | `contentKind(content)` in `generative-ui.tsx`: prefix sniff, no delivery phase | `detectType(content)` in `streaming/content-classifier.ts`: prefix sniff, no delivery phase |
| Result names | `text`, `undecided`, `spec`, `a2ui` | `pending`, `markdown`, `json-render`, `a2ui` |
| Rows | `createMessageContent()` rows | Own per-message owners; never calls `createMessageContent` |
| JSON Render | `generativeUi.registry`, lazy `#chat-renderer` | `[views]`, `[loadRender]`, `[store]`, `[handlers]`, `@defer` |
| A2UI | `generativeUi.renderA2ui` | `[a2ui]` with `a2uiRenderer()` from `@threadplane/angular/chat/a2ui` |
| Answer UI (prototype) | `content` projector with `interactiveAnswers`, top-level `renderInteractiveAnswer` | `[interactiveAnswer]` selector returning a `TemplateRef`, rendered inside the Markdown tree |

### Defects this design fixes

1. **Completed non-spec JSON.** For a completed `{"answer":42}` with `generativeUi.registry` set, React shows Markdown (`SpecSurface` finds no renderable root) while `carriesGenerativeUi` returns true and removes the built-in actions. Angular routes the same message into the spec path: `materialize(parser.root) as Spec` is truthy, the renderer chunk downloads, and the bubble is empty.
2. **Completed marker prefix.** A completed message that is only `---` (or any strict prefix of `---a2ui_JSON---`) stays `pending` in Angular forever, because `update(content)` never sees the delivery phase. React renders it as Markdown.
3. **Copy copies program source.** Both frameworks pass raw `message.content` to Copy, so a mixed answer copies the `answer-ui-v1` fence and its JSX.
4. **Duplicated policy.** The Answer UI eligibility predicate is copied verbatim in `create-message-content.ts` and `chat.component.ts`. The fence tag, the four-block limit and the 65,536 limit are bare literals in eight places across two packages.
5. **Tool-bearing messages.** The prototype refuses any assistant message with `toolCallIds`. The canonical graph replaces an assistant message in place and keeps `tool_calls`, so that legitimate final surface could never host a block.
6. **Unstable ownership.** Block identity is `(message id, delivery.generation, ordinal)`. On LangGraph, `generation` is a run UUID while live and the message ID after any `load()`, so an unchanged answer loses its guest when history reloads. Angular tracks blocks by root child position.
7. **Per-block full-message work.** `fromAgentMessage` opens one session subscription and one full-message Markdown parse per block, on the caller's thread, then serializes programs to NDJSON only to parse them again.
8. **No failure containment.** React has no error boundary around `renderInteractiveAnswer`. The "incomplete" fallback is a hardcoded English `<p>`.

## 3. Approaches considered

**A. Keep three paths, patch each defect in place.** Smallest diff. It leaves two classifiers that will drift again, and every new behavior (Copy, fallback, identity) has to be built twice. Rejected.

**B. A renderer plug-in registry in core.** Each format registers a detector, a projector and a renderer. It would be the most general, but it puts presentation in `@threadplane/core`, needs a stable plug-in contract before a second independent integration exists, and makes lazy loading the registry's problem. Deferred until a concrete fourth format needs it.

**C. One shared decision in `@threadplane/content/messages`, execution stays with each format.** Content owns classification, ordered parts, block identity and Copy text. React and Angular chat keep their public options and consume the shared result. The Answer UI engine stays in its own package and registers itself through a small structural slot, the way `a2uiRenderer()` already does. **Chosen.** It fixes the defects once, adds no dependency from the published chat packages to the private engine, and keeps the three state engines independent.

## 4. Shared presentation contract

All of this section lives in `@threadplane/content/messages`. Nothing here imports a renderer, a compiler or a protocol runtime. `@threadplane/core` is unchanged: it keeps the original text, blocks, citations, reasoning, tool identity and delivery.

### 4.1 Classification

```ts
export type ContentClassification =
  | { readonly kind: 'pending' }
  | { readonly kind: 'markdown' }
  | { readonly kind: 'json-render'; readonly settled: boolean }
  | { readonly kind: 'a2ui'; readonly source: string };

export function classifyMessageContent(
  content: string,
  phase: 'streaming' | 'complete'
): ContentClassification;
```

Rules, in order, on the first non-whitespace character:

| Content | While streaming | When complete |
| --- | --- | --- |
| Empty or whitespace | `pending` | `markdown` |
| Starts with `{`, and the next non-whitespace character is neither `"` nor `}` | `markdown` | `markdown` |
| Starts with `{` otherwise | `json-render`, `settled: false` | If the text parses as JSON: `json-render`, `settled: true` when `renderableSpec(value)` holds, else `markdown`. If it does not parse (a truncated spec, or a spec followed by prose): `json-render`, `settled: false` |
| Starts with `---a2ui_JSON---` | `a2ui` | `a2ui` |
| A strict prefix of the marker | `pending` | `markdown` |
| Anything else | `markdown` | `markdown` |

For the `{` rows, whitespace means JSON whitespace: space, tab, line feed, carriage return. The empty row and the two marker rows skip any Unicode whitespace (`\S`), as both chats did before, so a no-break space before the marker is still A2UI while the same character before a spec is Markdown. `source` for A2UI is the text after the marker, as today. The function is pure and holds no state.

```ts
/** `root` is a string and `elements[root]` is an own object with a string `type`. */
export function renderableSpec(value: unknown): boolean;
```

`renderableSpec` is the one predicate for "this spec can render". A streaming `{` stays a candidate, and so does a completed text that is not valid JSON: a spec cut off by an abort or a token limit renders its partial tree today and must keep doing so. Each framework resolves a candidate by applying `renderableSpec` to the tree its own incremental parser materialized. An unrenderable completed candidate is Markdown with normal actions. `{name} said hello` is prose from its second character, so it never shows a skeleton.

**Roles.** Only assistant messages are classified. Every other role is presented as plain Markdown whatever its content, so a tool result or a user message that begins with the A2UI marker or a valid spec stays inert. This is the rule that keeps fetched text away from the application's handlers and store.

**Configuration.** A presentation describes the content. A framework treats a format as a surface only when the matching renderer is configured (`registry`, `renderA2ui`, `[views]`, `[a2ui]`); otherwise it renders `row.markdown` with normal actions, as today.

The A2UI marker is exported as a function result, not a constant, because `verify-packages` requires every listed runtime export of `content/messages` to be a function (section 10.3).

### 4.2 Presentation

```ts
export interface MessagePresentation {
  /** What the whole message is. */
  readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
  /** 'message': one surface owns the message. 'inline': ordered Markdown and blocks. */
  readonly placement: 'message' | 'inline';
  /** Ordered. Never empty except while pending. */
  readonly parts: readonly MessagePart[];
  /** True when a surface, not prose, is what the reader sees. */
  readonly surface: boolean;
  /** What Copy copies. */
  readonly copyText: string;
}

export type MessagePart =
  | { readonly type: 'markdown'; readonly key: string; readonly markdown: MarkdownSnapshot }
  | { readonly type: 'json-render'; readonly key: string; readonly source: string; readonly settled: boolean }
  | { readonly type: 'a2ui'; readonly key: string; readonly source: string }
  | AnswerUiPart;

export interface AnswerUiPart {
  readonly type: 'answer-ui';
  /** Stable for the life of this block's content. See 5.2. */
  readonly key: string;
  /** Ordinal among interactive blocks in the message, from 0. Blocks past the limit of four are numbered too: a fifth has index 4 and is `incomplete`, `limit`. */
  readonly index: number;
  /** Root child index in the Markdown document, for renderers that walk the tree. */
  readonly position: number;
  /** Bumps when the block's source is replaced rather than extended. */
  readonly epoch: number;
  /** Untrusted input for the compiler. Never evaluated by the host. */
  readonly source: string;
  readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
  /** Present only when phase is 'incomplete'. */
  readonly reason?: 'unclosed' | 'limit';
}
```

**Placement is separate from format.** A JSON Render or A2UI message is `placement: 'message'` with exactly one part. A Markdown message is `placement: 'inline'`: one Markdown part, or Markdown slices alternating with interactive parts. An A2UI part can publish several surfaces; that stays inside the A2UI reader and is not a part boundary.

**Derived behavior.** `surface` is true for `a2ui`, for `json-render` while streaming, and for `json-render` once settled. It is false for Markdown, including a Markdown message that contains interactive parts: those messages keep their actions, because the prose is the answer and the block is an aid.

React hides the built-in actions on a surface, as it does today. Angular shows actions on every assistant message today, including surfaces, and keeps doing so; this is a recorded divergence, not something this release changes.

`copyText` is the raw content while streaming, for `message` placement and for plain Markdown. For a completed mixed answer it is the content with each interactive block removed, from its fence line through its closing line (to the end of the content for an unclosed block), leaving one blank line at the seam. The result is then checked: detection runs on it, and if any block is still found, or the number removed differs from the number of parts, the raw content is returned. Copy must never drop prose while keeping program source.

### 4.3 Where rows get it

```ts
export interface MessageRow {
  // existing fields unchanged, including `markdown`
  readonly presentation: MessagePresentation;
}

export interface MessageContentOptions {
  /** Which messages may have blocks. Never infer permission from model text. */
  readonly answerUi?: (message: Message) => boolean;
}

export function presentMessage(
  message: Message,
  markdown: MarkdownSnapshot,
  parts?: MessageParts
): MessagePresentation;
```

`createMessageContent` always sets `presentation`. `row.markdown` stays the whole-document snapshot, so an application that renders `row.markdown` itself sees no change. The prototype's `row.parts`, `interactiveAnswers`, `MessagePart` (old shape) and `interactiveMessageParts` are unreleased and are replaced, not deprecated.

Angular does not use `createMessageContent`, and its Markdown parse lives inside the streaming Markdown component, below the row that owns Copy. So for a message that is authorized and contains the tag, and only for those, the row entry in `ChatComponent` owns a content Markdown document and a `MessageParts` tracker, calls `presentMessage`, uses `copyText` for Copy and hands the interactive parts down. The Markdown component places each part at `part.position`. Every other message costs nothing extra.

**Where the block code lives.** A Markdown-only application must not pay for the fence scanner or the tracker, and a bundler keeps a dynamically imported module in the initial chunk whenever anything loaded up front imports it statically, unused barrel re-exports included. An internal split was measured and made Angular larger, so the block code has its own entry points:

- `@threadplane/content/message-parts` exports `createMessageParts` and `answerUiBlocks`. `@threadplane/content/messages` keeps their types, the classifier, `presentMessage` and `loadMessageParts()`.
- `@threadplane/angular/chat/answer-ui` is an internal lazy entry holding the block host and row logic. It imports only `@angular/core`.

`createMessageContent` loads the tracker the first time an authorized message names the tag. Until it arrives that row is its Markdown with the designated fences withheld and raw Copy text; then the projector notifies its subscriber (`MessageContent.subscribe`) and the row re-projects. No request goes to the agent. The first projection is the same on a cold and a warm page, so server and client markup agree. A host that needs blocks in the first render, such as a static or server render, passes the tracker itself: `createMessageContent({ answerUi, parts: createMessageParts })`, or `generativeUi.answerUi.parts` on React `Chat`. Angular places blocks after its first browser render and never loads the code on a server.

The Angular classifier delegates to `classifyMessageContent` and takes the delivery phase. That alone is not enough: today the classifier is only called when content changes, and the last streaming-to-complete update usually carries identical content. The two guards in `ChatComponent` therefore also compare the phase, and a phase change re-runs classification. Angular exposes a spec to its template only when `renderableSpec` holds for the materialized tree, so a non-spec object no longer downloads the renderer.

### 4.4 Interactive eligibility

One exported predicate replaces the two copies:

```ts
export function answerUiEligible(message: Message): boolean;
```

True when the role is `assistant`. That is all. Specifically:

- **Tool-bearing assistant messages are eligible.** Blocks are located in `message.content` only. Raw tool arguments live in `blocks` and in tool calls, never in `content`, so they stay inert without excluding the message. This preserves the canonical graph's same-ID final surface.
- **Non-text blocks do not disqualify.** Same reasoning.
- **Delivery outcome is a lifecycle input, not an eligibility input.** A failed or interrupted message still produces parts. A block whose closing fence arrived is `complete` and stays usable. The one that was cut off is `incomplete` with the reason `'unclosed'`, so the reader sees a labelled fallback instead of raw program source.
- User, system and tool messages are never eligible, whatever they contain.

The projector's `answerUi(message)` predicate says which messages may have blocks. Stock chat supplies one that allows every assistant message and then holds back the ones that are not new; an application's `accepts` replaces both. The fence is only the location. The projector evaluates it on every projection for assistant messages whose content contains the tag, and the result is part of row reuse, so a message authorized after it first appeared gains its blocks and one whose authorization is withdrawn loses them.

### 4.5 Limits

```ts
export function answerUiLimits(): {
  readonly language: 'answer-ui-v1';
  readonly blocks: 4;
  readonly messageUnits: 65536;
};
```

The compiler, the CLI, the message feed and both chat libraries read this one function. On the client a fifth block, or any block in an over-long message, is `incomplete` with `reason: 'limit'`; **its neighbors stay usable**. Server validation with `compileMessage` stays strict and rejects such a message whole, which is the right answer for a server deciding whether to accept a response.

**Detection.** A block is interactive when the Markdown parser reports a root-level fenced code block whose info string is exactly `answer-ui-v1` with no metadata, **and** its opening fence starts in column one of the raw text. A fence in a blockquote, a fence indented under a list item, a fence with a title and ordinary JSX samples stay code.

The column rule is checked by a line scan of the raw text, and the scan can disagree with the parser: a look-alike fence inside an HTML block is a fence to the scan and plain HTML to the parser. When the number of tagged fences the scan finds differs from the number of tagged root code blocks the parser reports, **no block in that message is interactive** and Copy returns the raw content. Refusing the whole message is deliberate. Pairing the two lists by position or by source text can attach authority to the wrong fence.

Two parser facts shape this. `@cacheplane/partial-markdown` 0.6.2 closes a list on any fence indented up to three spaces, which is why the column rule exists. It also does not recognize fences of four or more backticks, so a block quoted inside a four-backtick outer fence is still detected. That is pinned by a test as a known limitation, and the generation instructions tell the model never to quote a block. It is a presentation wart and not an escalation: the message was authorized, and the code runs in the sandbox either way.

While the info string of a trailing fence is still arriving, an authorized message withholds that fence from its Markdown slice, so the reader does not see a code block labelled `thread` turn into a block. Spaces and tabs between the fence marks and the info string are skipped when deciding this.

### 4.6 Inline A2UI and JSON Render, later

Neither format has an inline representation, and this release does not invent one. If one is needed, the shape is already here: an inline part with `type: 'a2ui'` or `'json-render'`, a versioned fence for each, and the same key and epoch rules. It would need a decision about whether one A2UI reader spans several fences, and a per-part store rule for JSON Render. No wire format changes until a use case asks.

## 5. Lifecycle and identity

### 5.1 States of an interactive block

| Event | Phase | What the reader sees | What survives |
| --- | --- | --- | --- |
| Fence opens, no source yet | (no part) | Preceding Markdown | n/a |
| Source arriving | `streaming` | Skeleton until the first usable frame, then live controls | Guest state across revisions |
| Fence closes, run still going | `closed` | Live controls, marked provisional to assistive tech | Guest state |
| Delivery completes, with any outcome, and the closing fence arrived | `complete` | Live controls | Guest state |
| Delivery completes, with any outcome, without a closing fence | `incomplete`, `unclosed` | Fallback | Surrounding Markdown and other blocks |
| Fifth block, or message over the limit | `incomplete`, `limit` | Fallback | Same |
| Compiler or guest rejects the block | phase unchanged; owner reports `rejected` | Fallback with Retry | Same |
| The compiler, runtime or renderer fails to load | phase unchanged; owner reports `runtime-unavailable` | Asks for a reload, no Retry | Same |
| Source replaced, not extended | new `epoch`, new owner | New block from seed state | Nothing from the old guest |
| Row leaves the transcript | owner disposed | n/a | Nothing |

The outcome of a delivery says how the run ended, not whether a block is whole. A reader who presses Stop after the calculator they asked for has arrived keeps it, with the values they set. A server that refuses an answer after it streamed therefore leaves its finished blocks on the page: a check that must stop a block runs before the text is sent.

A `closed` block is provisional: streamed revisions were published from speculative parses. A later policy error invalidates the block, and the owner moves to `rejected`. Controls that were already interactive become inert in the same update.

### 5.2 Identity

A block's owner is keyed by **`(session, message id, index, epoch)`**. `part.key` is `` `${index}:${epoch}` ``, unique within a message.

`delivery.generation` is deliberately not in the key, and not in any staleness rule. It is an opaque string: a run UUID on live LangGraph, the message ID on restored LangGraph, the message ID always on AG-UI. It changes when nothing about the answer did, and it has no order. An owner is stale when its epoch is no longer current or its abort signal fired.

`epoch` is what distinguishes "the same block, more of it" from "a different block". The tracker keeps, per index and for its whole life, the epoch (from 0, never reset), the longest source seen in that epoch, and whether the epoch has finished (`closed` or `complete`) or failed (`incomplete`).

Same epoch when any of these holds:

- The longest source starts with the new source. This covers the parser briefly withholding a line that might be a closing fence, and identical text replayed from a prefix under a new generation.
- The new source starts with the longest source, and the epoch has neither finished nor failed. This is token streaming.
- The new source equals the longest source. This is a reload.

Otherwise the epoch bumps. It also bumps when a failed epoch sees any change, when a finished epoch grows past the longest source it finished with (even when that is still a prefix of the longest source the epoch streamed), and for every later index when an earlier index is replaced by different text, because a shifted ordinal can no longer vouch for what it points at.

Two cases follow the ordinary rules on purpose:

- **A block over the limit is not "failed".** `incomplete` with `reason: 'limit'` does not mark the epoch failed, so a fifth block, or any block in an over-long message, keeps one key while it streams instead of getting a new one on every token.
- **A block that disappears and comes back is compared, not bumped.** While it is absent there is no part. When it returns it keeps its epoch if its source is prefix-comparable with the longest source of that epoch, and bumps otherwise. This is what lets identical text replayed from an empty prefix under a new generation keep its key from the first token to the last. The key is kept; the mounted owner is not. For the snapshots that end before the block's opening fence there is no part, so both chats unmount its renderer, and the block that returns under the same key is a new owner that starts from authored defaults (5.3).

The tracker is deliberately lenient about a prefix: a finished block replaced by a strict prefix of itself keeps its key. The engine's owner check (`ownPart` in `libs/answer-ui/src/part-feed.ts`) is stricter and starts a new owner when a finished block's source is not the one it finished with, or when a block closes with fewer whole lines than it streamed. A headless caller that keys owners by `row.id` plus `part.key` alone must make the same comparison, or use `useAnswerUiPart` / `injectAnswerUiPart`, which do.

A mounted owner lives in its component and is disposed on unmount. A headless caller keys by `row.id` plus `part.key`.

`MessageParts` is the small stateful tracker that implements this, one per message:

```ts
export interface MessageParts {
  update(markdown: MarkdownSnapshot, message: Message, authorized: boolean): readonly MessagePart[];
}
export function createMessageParts(): MessageParts;
```

It also returns the **same object** for a part whose fields did not change, so a row rebuild during streaming does not hand every renderer a new prop.

### 5.3 Transitions for a whole message

| Transition | Rule |
| --- | --- |
| Partial prefix | `pending` renders nothing while streaming and resolves to Markdown at completion. |
| Same-ID replacement | Reclassify from the new content. Readers reset if the format or the epoch changed. Tool calls on the message are irrelevant to classification. |
| Replay or reload | Parts are recomputed from durable content. Identical text keeps its epoch. A reload that delivers the whole content also keeps the mounted owner and its state. A replay that streams the same text again from a prefix that ends before a block's opening fence has no part for that block until the fence returns, so its renderer is unmounted and the block restarts from authored defaults under the same key; a replay that starts inside a block keeps that block's owner. A newly mounted owner starts from authored defaults. |
| Edit or fork | Rows after the fork point leave the transcript and their owners are disposed. New rows get new owners. A message index is never an identity; Angular keeps `messageIndex` on events for compatibility only. |
| Interruption or cancel | A block whose closing fence arrived becomes `complete` and keeps its guest. The one that was cut off becomes `incomplete`, `unclosed`, and its controls go. |
| Offscreen | The existing visibility target suspends the guest and restores it on return. This is independent of delivery. A row removed by Angular's experimental measured history is unmounted, so its block restarts from authored defaults when it returns. |
| Stale event | An owner drops any frame, rejection or input acknowledgement once its epoch is no longer current or its signal has aborted. |

### 5.4 Format switching

Each message is classified from its own content. Changing the next-turn preference changes what the agent is asked to produce next and touches no earlier row. The acceptance test in section 11 switches the preference twice and re-exercises all three earlier answers.

### 5.5 Three kinds of state

1. **Authored defaults.** The seed values in the durable source. Any mount restores these. Supported.
2. **Suspended guest state.** A checkpoint held in memory while a block is offscreen. Restored on visibility. Supported, internal.
3. **Durable user edits.** Values the reader changed, surviving a reload. Not in this release. It needs a public checkpoint and a place to store it, and it must not be faked by replaying inputs.

## 6. Framework APIs

The chat packages gain one structural slot each, and it is optional. Without it they load the engine's registration on demand, with the first block that runs.

### 6.1 React

```tsx
// The registration-only entry. `/react` also exports the renderer.
import { answerUi } from '@threadplane/answer-ui/react/chat';

const answers = answerUi({ accepts: (message) => trustedIds.has(message.id) });

<Chat session={session} generativeUi={{ registry, renderA2ui, answerUi: answers }} />
```

In `@threadplane/react/chat`, `MessageGenerativeUi` gains:

```ts
readonly answerUi?: {
  readonly accepts?: (message: Message) => boolean;
  readonly render?: (props: AnswerUiPartProps) => ReactNode;
  /** Overrides for the strings chat itself shows. */
  readonly labels?: Partial<{ incomplete: string; unavailable: string; retry: string; waiting: string; run: string }>;
} | false;

export interface AnswerUiPartProps {
  readonly part: AnswerUiPart;
  readonly message: Message;
  /** Localizable; defaults in English. */
  readonly labels: { readonly incomplete: string; readonly unavailable: string; readonly retry: string };
}
```

`Chat` creates its default projector once per session and reads the current `accepts` through a ref. An inline `accepts` closure therefore never rebuilds the projector, and section 4.4's re-evaluation keeps the answer current. An application that passes its own `content` projector authorizes there; chat then renders whatever interactive parts the rows carry. `MessageList` used alone behaves the same way: rows arrive projected. `answerUi()` returns a `render` that wraps a `React.lazy` renderer, so the compiler and the worker load on the first block that runs and never for a Markdown-only transcript.

Chat wraps each interactive part in the same `SurfaceBoundary` used for specs and A2UI, and in its own `Suspense`, so a lazy renderer suspends one block and never the transcript. A throw shows the part's fallback and leaves the rest of the message alone; the boundary resets when the block reaches a later phase. **Chat owns the `incomplete` fallback**: `render` is never called for an `incomplete` part, which is what guarantees that controls already on screen are removed. An assistant row with `answerUi` configured renders `presentation.parts` from the first token, so prose does not remount when the first block appears. With `answerUi: false`, and in a custom `renderMessage` without an `answerUi` object, the fences show as code and Copy returns the raw content, in both frameworks. `sourceDetails` extends to `'answer-ui'`.

The prototype's `renderInteractiveAnswer` prop and `content`-only opt-in are removed.

### 6.2 Angular

```ts
// The registration-only entry. `/angular` also exports the renderer, which
// the Angular CLI would then put in the initial chunks (about 30 kB).
import { answerUi } from '@threadplane/answer-ui/angular/chat';

readonly answers = answerUi({ accepts: (message) => this.trusted.has(message.id) });
```

```html
<chat [agent]="agent" [views]="registry" [a2ui]="a2ui" [answerUi]="answers" />
```

`[answerUi]` takes `false` or a `ChatAnswerUiRenderer`, the same shape as `ChatA2uiRenderer`:

```ts
export interface ChatAnswerUiRenderer {
  readonly component: Type<unknown>;
  readonly accepts?: (message: Message) => boolean;
  readonly options?: unknown;
}
export interface ChatAnswerUiInputs {
  readonly part: AnswerUiPart;
  readonly message: Message;
  readonly options: unknown;
}
```

`answerUi()` returns a private host component whose template is `@defer (on immediate)` around the real renderer, as `a2uiRenderer()` from `@threadplane/angular/chat/a2ui` does. Chat creates it through `ViewContainerRef.createComponent` in a small internal host at the block's position in the Markdown tree, tracked by `part.key`, not by root child position. The host is what lets chat catch a failure, which `ngComponentOutlet` cannot. A renderer component must declare all four inputs. Template overrides are not part of this candidate; the typed `range` component override in 6.3 is the customization point.

`ChatAnswerUiInputs` also carries `labels`, with the same strings as React, set through `[answerUiLabels]` on chat, popup and sidebar. The host catches a renderer failure during construction, input setting and the first change detection, shows the `unavailable` label with a retry button, and retries once when the block reaches a later phase. Angular has no per-view error boundary, so a failure in later change detection, an effect or async work is not contained; the README says so. As in React, chat owns the `incomplete` fallback. `chat-message-actions` gains `canCopy` so a block-only answer does not offer a Copy that copies nothing. `accepts` is read in a reactive context and re-run when the message object changes; an application whose trust set changes without a new message uses a signal.

`ChatPopupComponent` and `ChatSidebarComponent` declare and forward `[answerUi]`, as they do `[a2ui]`.

The prototype's `[interactiveAnswer]` selector and its two exported types are removed.

### 6.3 The three levels

| Level | React | Angular | The application owns |
| --- | --- | --- | --- |
| Ready-made | Nothing in chat, or `<AnswerUiBlock part={part} />` | Nothing in chat, or `<tp-answer-ui-block [part]="part" />` | Outside chat, which blocks run |
| Composable | `answerUi({ components: { range: Stepper } })` | `answerUi({ components: { range: StepperComponent } })` | Selected controls and theme tokens |
| Headless | `useAnswerUiPart(part, { rowId })` or `useAnswerUi(source)` | `injectAnswerUiPart(part, { rowId })` or `injectAnswerUi(source)` | Rendering, accessibility, error UI |

Owners are keyed by row ID plus `part.key`. Both chat registrations pass the message ID; a headless caller passes `rowId` itself, since two messages can each have a block `0:0` with identical text.

**One typed override ships: `range`.** It applies to a range input inside a view and to a frame-level slider. The shared DOM renderer exposes one mount hook per range item, which the React and Angular wrappers fill with the application's component. It receives `RangeControl { label, min, max, step, value, disabled, change }` and nothing else. It cannot reach guest functions or application commands, and its `change` callback goes inert when its control is replaced. Checkbox and button overrides follow the same pattern later.

**Theme.** Five CSS custom properties on the wrapper: `--tp-answer-ui-ink`, `--tp-answer-ui-paper`, `--tp-answer-ui-signal`, `--tp-answer-ui-muted`, `--tp-answer-ui-tint`. Defaults come from the chat theme tokens. No model-authored CSS crosses the boundary.

**Accessibility.** The default renderer gives every control an accessible name from its label, keeps focus on the same control across revisions and selective updates, announces a `rejected` or `incomplete` block with `role="status"`, and never moves focus on its own. Pointer, drag and keyboard input use the existing `viewPointer`, `viewKey` and `viewChange` encodings.

**What must be extracted from the demo.** The default renderer today is `libs/answer-ui/demo/{answer-view.ts, primitive-view.ts, chart.ts, react.tsx}` plus CSS, imported by the cockpit by source path. It moves into the package as `src/view/`, with the DOM primitive renderer shared and thin React and Angular wrappers. The headless bindings already exist.

### 6.4 Migration of prototype APIs

| Prototype | Replacement |
| --- | --- |
| `createMessageContent({ interactiveAnswers })` | `createMessageContent({ answerUi })`, or let `Chat` do it |
| `row.parts` | `row.presentation.parts` |
| `AnswerUiBlockPart` | `AnswerUiPart` |
| `interactiveAnswerLanguage`, literals `4`, `65536` | `answerUiLimits()` |
| React `renderInteractiveAnswer` | `generativeUi.answerUi` |
| Angular `[interactiveAnswer]` | `[answerUi]` |
| `fromAgentMessage(session, location)` per block | `useAnswerUiPart(part)` / `injectAnswerUiPart(part)`; `fromAgentMessage` stays for hosts with no projector, switched to `answerUiEligible` and without the generation check |

## 7. Engine: compile and execute

### 7.1 One feed per block, no re-observation

A renderer already holds the block's growing source in `part.source`. It does not need the session or the Markdown document again.

```ts
// @threadplane/answer-ui/messages
export interface PartFeed {
  /** Call with each new snapshot of the same block. */
  update(part: AnswerUiPart): void;
  readonly source: AnswerUiSource;
  dispose(): void;
}
export function createPartFeed(): PartFeed;
```

`source.open()` starts a fresh region compiler over the current source and then follows updates, so Retry and a Strict Mode remount both work and neither makes a request. The feed pushes whole lines only. If the source is briefly shorter than what was pushed it waits. It finishes the region when the block is `closed`, emits `done` when it is `complete`, and fails on `incomplete`, except for reason `limit`, where it holds and can continue (5.2). A new epoch is a new feed. `AnswerUiSource` gains a fourth variant so programs reach the binding as objects, not as NDJSON that is parsed and validated twice:

```ts
export type AnswerUiSource =
  | string
  | ((signal: AbortSignal) => Response | Promise<Response>)
  | readonly Program[]
  | { readonly open: (receive: (event: StreamEvent) => void, signal: AbortSignal) => Promise<void> };
```

Cost for a message with *N* blocks drops from *N* full-message Markdown parses per token to none while streaming. One extra parse happens once, at completion, for a message that contains the tag: telling an explicit closing fence from one the parser closed at end of input needs it. Programs are still validated on install whatever the source variant; the feed removes a serialization round trip, not a validation layer.

### 7.2 Where compilation runs

| Option | For | Against |
| --- | --- | --- |
| **Lazy compile of durable source in the browser** (this release) | Works on every transport, including ones that buffer or have no server hook. Restores from history with no extra storage. Early interaction. | Babel in a lazy chunk. Runs on the caller's thread today. |
| Trusted server artifacts | No compiler in the browser. One compile per answer. | Needs a durable, authenticated channel for programs, and a compiler-version stamp. Custom events and `state_update` are transient and already mean something else. Duplicates work when the server also validates. |

This release ships the first and specifies the second. `Program` gains nothing yet; when server artifacts land they carry `{ language, compiler }` and the client refuses a mismatch and falls back to compiling the source. The lazy compile stays on the main thread. Measured in Chromium on 18 recorded answers (300 to 1,034 characters, streamed by line): with a 6x CPU slowdown the first block's longest step is 21 ms and later blocks stay under 7 ms. The slowest inputs found are near the size limit and handed over at once, as a saved conversation does: 55,000 characters that are mostly inner functions block for 0.1 s, or 0.7 to 1 s at 6x, with one line that ends in a tag or with 125 of them. Those 125 lines took 0.7 s, or 5 to 6 s at 6x, while each was read again from the start, so a block now stops reading ahead after 1,000,000 characters in all and the last parse brings the rest. A block of 7,400 characters with 60 such lines stays under that and still appears part by part. Only an answer built to be slow comes near this, so it does not justify a second worker and its messages. Measure again if the limits (65,536 units, 128 speculative parses, 1,000,000 characters read ahead, 32 revisions) are raised.

Authenticated history: the source is the message content, so it has exactly the authentication of the transcript. No second fetch and no answers endpoint.

### 7.3 Isolation and quotas

Unchanged from the prototype and now stated as contract:

| Boundary | Limit |
| --- | --- |
| Message | 65,536 UTF-16 units, 4 blocks |
| Block | 32 direct children (revisions), 98,304 units of emitted program |
| Guest | 4 MiB heap, 256 KiB stack, 100 ms initial deadline, 50 ms per operation |
| State | 16 slots; number, boolean, string up to 1,024, flat arrays up to 256 |
| Hooks | 20 per render; 4 clocks of 50 to 60,000 ms, effect phase only |
| Frame | 65,536 units of JSON, validated on the host |

The guest has two host functions, `track` and `local`, and no fetch, DOM, timers, render store or handlers. The host owns real timers and drops ticks on suspend. Guest errors are never forwarded as text; the host sees a code. A worker failure retires that worker; with a pool, neighbors recover once from their last checkpoint and the suspect block is `rejected`. Pooling stays opt-in because pooled blocks share a failure boundary.

**Worker policy.** `options.workers` is `'always' | 'managed' | 'pooled'`. The two chat registrations default to `managed`: every block draws where it mounts, then blocks off screen are suspended and their workers released, keeping their state. `<AnswerUiBlock>`, `<tp-answer-ui-block>` and the headless bindings default to `always`. With 20 answers in one conversation, `always` kept 21 workers and `managed` kept 2, at 361 against 245 MiB in React and 492 against 359 to 377 MiB in Angular. Managed still starts every worker briefly on reload.

**Authorization** is by provenance: whether the page saw the message arrive, the reader's press, or the application's `accepts`. A fence, a message ID supplied by a client, or text in a user or tool message never grants it.

### 7.4 Failure, feedback and one repair

A `rejected` block shows the fallback and a Retry control. Retry re-runs compile and execute locally from the same source; it makes no request. Asking the model to repair a block is a new user turn that the application sends explicitly, with the compiler diagnostic, and it produces a new message. The original answer and its local settings stay mounted while the repair is reviewed. Nothing in the library starts a model call.

A file of the package that fails to load is a state of its own. Browsers remember a failed `import()` for as long as the page is open, so Retry could never work: the block says that part of the page did not load and offers to reload it, or calls `options.onReload` where the host owns the page. An import that has not settled after 30 seconds is a `timeout` instead and keeps Retry, which waits for the same import again. A request for the engine that has not been answered after 8 seconds gives way to the inline copy, as a missing file does.

## 8. Server

### 8.1 Generation policy

Three questions that are separate today only by accident:

| Question | Answered by |
| --- | --- |
| What can this client render? | The client: `a2uiRendererCapabilities` (unchanged), plus an app-owned list of formats in submit state |
| What may this deployment produce? | Server configuration |
| What should the next answer use? | A preference, for example `gen_ui_mode` |

```ts
// @threadplane/middleware/langgraph, and the Python twin
export function selectGenerativeUiFormat(input: {
  preference?: string;
  supported?: readonly string[];
  allowed: readonly GenerativeUiFormat[];
}): GenerativeUiFormat; // 'a2ui' | 'json-render' | 'answer-ui' | 'markdown'
```

The input also takes `fallback`, default `markdown`. The result is the preference when it is allowed and not ruled out by `supported`; otherwise the fallback. An undefined `supported` means the client did not advertise, and the preference is trusted. A missing or unknown preference is the fallback, never a silent JSON Render. Two rules keep the result readable: an explicit `markdown` preference is always honored, because every client reads Markdown; and a fallback the client ruled out through `supported` becomes `markdown`, so the helper never returns a format the client said it cannot render. The canonical example passes `fallback: 'a2ui'` to keep its current default. That default holds for a client that does not advertise `supported`. The A2UI capability shape `{ '1.0': { supportedCatalogIds } }` is untouched. Advertised support never authorizes execution on the client; it only stops the server producing something unreadable.

A dedicated session option for format capabilities is deferred. App-owned submit state is enough for one integration and changes no transport API.

### 8.2 Instructions

`@threadplane/answer-ui/compiler` gains `messageInstructions()`, returning the same text the CLI prints with `answer-ui instructions --message`. Python servers read the CLI output from a file committed next to the graph, with a test that fails when it drifts from the compiler. Programming rules live here, in the server contract. User prompts stay natural.

### 8.3 Validation

`answerUiNode` / `answer_ui_node` stay final-node helpers that preserve the streamed assistant ID and never checkpoint the instructions. The `compile` callback stays validation-only in this release. They gain a check that the model result has an ID.

Validation is optional. Without it, a broken block is contained on the client (section 5.1). With it, a rejected node ends the run with an error after tokens streamed. The client keeps the text and every finished block that works.

### 8.4 Transports

| Path | Live tokens | Restore | Notes |
| --- | --- | --- | --- |
| LangGraph JS and Python, native session | Yes | Yes, from checkpoints | Generation changes on `load()`; epoch absorbs it |
| AG-UI, including `ag-ui-langgraph` | Yes | From `messages`, replay or persistence | Set `emit_raw_events=False` on the server. Client filtering is too late |
| B4.run AG-UI with an `after` hook | No, the hook buffers | Yes | Use when server validation matters more than early interaction |
| B4.run native Agent Protocol | Yes | No | `createB4MessageFeed` covers one fresh single-assistant POST. Reconnect, tool loops and interrupted runs are out of scope and stay documented as such |

Transient custom events are never the only copy of an answer. `state_update` keeps its render-store meaning and is not reused.

**Cancellation and backpressure.** Cancelling a run ends delivery with a non-success outcome. The block it was cut off in goes `incomplete` and finished ones stay. A feed holds at most the block's source. The binding installs programs in order and the worker serializes one request per block.

## 9. Canonical example

`examples/chat` gets a third preference value and an explicit three-way match in the graph:

- `examples/chat/python/src/graph.py`: `select_generative_ui_format` with `fallback="a2ui"`, no implicit branch. In `answer-ui` mode the existing `generate` node appends `message_instructions` to its system prompt and binds no generative UI tool; the other tools stay bound. The final-node helper is not used here, because it requires an unbound model.
- Angular shell (stock `<chat>`, `<chat-popup>`, `<chat-sidebar>`): `ALLOWED.genUiMode` and `genUiOptions` gain `answer-ui`; every mode passes `[answerUi]`.
- React: `examples/chat/native/react` renders its own rows through `renderMessage`, so it is not a stock host and is left alone. A small stock `<Chat>` app, `examples/chat/react`, is added against the same graph with `generativeUi={{ registry, renderA2ui, answerUi }}` and the same preference control.

The React cockpits that render custom rows are also left alone and are not evidence for this design.

**As built.**

- The preference travels as `gen_ui_mode` in the run input state on every submit. A missing or unknown value is `a2ui`; `markdown` binds no generative UI tool. Regenerate and edit send the current preference as run metadata, because `config.configurable` persists on the thread and would mark later runs.
- In `answer-ui` mode the graph stamps the answer with `additional_kwargs.generative_ui_format = "answer-ui"`. Both shells pass `accepts`, so that marked answers run after a reload with no press. They accept an assistant message on one of two grounds, never on a fence or an ID in text: that server mark, or the message being the answer to a turn this shell submitted in `answer-ui` mode in this session. The mark is only as trustworthy as the thread store. This demo has no per-user authorization, so anyone who can write thread state can forge it; a real deployment signs or stores provenance where the model and the user cannot write.
- The example pins a released `threadplane-middleware` that lacks the helper, so `src/generative_ui.py` holds a local mirror, tested against the shared case table, with a comment naming the helper to switch to on release. The message instructions are a checked-in text file regenerated by `npx nx run examples-chat-python:answer-ui-instructions`, with a drift test.
- The `examples/ag-ui` twin has its own graph and shell and is not extended in this candidate.

## 10. Release and migration

### 10.1 What ships

| Package | Change | Public? |
| --- | --- | --- |
| `@threadplane/content` | `classifyMessageContent`, `presentMessage`, `createMessageParts`, `answerUiEligible`, `answerUiLimits`, `MessageRow.presentation`, `interactive` option | Yes, marked experimental in JSDoc |
| `@threadplane/react` | Blocks on by default; `generativeUi.answerUi`; shared classification; prose Copy | Yes |
| `@threadplane/angular` | Blocks on by default; `[answerUi]`; shared classification; prose Copy | Yes |
| `@threadplane/middleware`, `threadplane-middleware` | `selectGenerativeUiFormat`, Answer UI node | Yes, next version after 0.1.0 / 0.3.0 |
| `@threadplane/answer-ui` | Engine, default renderer, registrations, CLI | Yes, first with the release after `0.5.0-rc.5` |

### 10.2 Breaking-change avoidance

- `MessageRow.presentation` is additive. Code that builds a `MessageRow` by hand must add it; the repository has no such code outside tests.
- React `generativeUi` and Angular `[views]`, `[loadRender]`, `[store]`, `[handlers]`, `[a2ui]` are unchanged.
- Angular's exported `ContentClassifier` keeps its shape; `update` gains an optional second argument for the delivery phase. `ContentType` keeps its four names.
- These behaviors change on purpose and are release notes (CHANGELOG, "Behavior changes"): completed non-spec JSON renders as Markdown with actions in both frameworks; a completed marker prefix renders as Markdown in Angular; streaming text that starts with `{` but whose next non-whitespace character is neither `"` nor `}` is Markdown at once in both frameworks, where React showed the placeholder and Angular held the JSON Render path; in React, only JSON whitespace may precede a streaming spec candidate (main skipped any Unicode whitespace); and `a2uiBasicCatalog()` used as a JSON Render `registry` has editable bound inputs once the tree is answerUi (`handlers`, `store` or `onRenderEvent`), where they were read-only.

### 10.3 Repository gates this touches

| Gate | Required change |
| --- | --- |
| `scripts/react-parity/verify-packages.mjs` `SUPPORTED_EXPORTS` | Add the new `content/messages` functions. No string constants |
| `scripts/footprint/budgets.json` | React holds its existing 384,872 budget (383,704 measured; 377,605 on main). Angular is re-measured from 467,835 to 471,712 (467,609 on main): about 1.4 kB of shared classifier and the rest the `[answerUi]` slot wiring and the eager check that decides which fences to withhold |
| `fixtures/react-parity/consumers/angular` consumer budget | Raised from 500 kB to 503 kB (502.71 measured; 498.58 on main). Approved by the owner on 2026-12-23, with the initial-load raise above: the shared classifier explains about 1.2 kB of the 3.35 kB; the rest is the new slot. Reverting is one line plus its assertion |
| `scripts/check-dx-coverage.mjs` | JSDoc on every new `libs/angular/chat` public export |
| `scripts/react-parity/verify-angular-package.mjs` | Eager-reachability stays empty; the engine is reachable from `/chat` only through a dynamic import |
| `eslint` layer rules, `package-policy.mjs` | Chat packages import the engine only through a dynamic import |
| `ci.yml` library steps | Unchanged in this candidate. One example step is added for `examples-chat-react`. Wiring `answer-ui` into CI is a follow-up with its fixture entry |
| Website API registry, `tsconfig.base.json`, `SUPPORTED_EXPORTS`, inventory dispositions | Updated for the two new entry points, `@threadplane/content/message-parts` (public) and `@threadplane/angular/chat/answer-ui` (internal, excluded from the API reference) |

### 10.4 Docs

Package READMEs for content, react chat, angular chat and both middleware packages. The two existing Answer UI guides are updated for the chat path. `libs/answer-ui/design/agents.md` and `design/README.md` are updated to the new names. Agent context and narrative docs are regenerated only if the affected sources changed.

### 10.5 Instrumentation

No telemetry is added. The owner exposes timings (first frame, revisions, compile time) to the host through the existing `onPhase` and frame callbacks, which is what the profile targets read.

### 10.6 Rollback

Set `answerUi` to `false` and the feature is off; messages render as Markdown with a code block. The shared classifier affects every application, and it is covered by the parity tests in section 12.

## 11. Acceptance

1. **Coexistence.** One conversation: a flight-alert form (A2UI), an operations dashboard (JSON Render), a connection-delay simulator (Answer UI). Preview sends exactly one authorized action. Filtering updates the existing dashboard. Moving the simulator's slider sends zero network requests. All three still work after switching the next-turn preference. On stock React chat and stock Angular chat.
2. **Two calculators.** The road-trip prompt from the handoff. Edit both before completion. Independent state, intact surrounding Markdown, focus, keyboard and pointer input, Copy copies prose, replay restores authored defaults, a broken block leaves its neighbor working.
3. **Inert content.** Ordinary JSON, a horizontal rule, quoted code, incomplete fences, history that waits for Run, cancellation, same-ID replacement, edited and forked turns, late events. Safe fallback, nothing executed outside an authorized block, no stale controls, no duplicate generation.
4. **Cost.** 1, 5 and 20 answers: first usable frame, update latency, heap, Wasm allocation, restore, idle. Baseline against candidate on the same machine. A Markdown-only bundle contains no compiler, QuickJS or Effect.

## 12. Verification

| Layer | What | How |
| --- | --- | --- |
| Content | Classification table; parts order, keys, epochs, object stability; limits; Copy text; eligibility | `nx test content`, `content:type-tests` |
| React | Same recorded turns as Angular; non-spec JSON keeps actions; boundary contains a throw; lazy load; Copy | `nx test react`, `react:type-tests` |
| Angular | Same recorded turns; completed `---` and `{"answer":42}`; part tracking by key; deferred load | `nx test angular`, `angular:type-tests` |
| Parity | One fixture of recorded turns asserted by both frameworks | Shared fixture at `fixtures/generative-ui/turns.json`, read by content (`libs/content/src/messages/recorded-turns.spec.ts`), both chats and the engine |
| Engine | Feed: suffix-only compile, epoch reset, failure isolation | `nx test answer-ui` |
| Middleware | Format selection, ID check, TS and Python agree | `nx test middleware`, `pytest` |
| Browser | Acceptance 1 to 3 | Playwright against the canonical example, both frameworks |
| Live | Same natural prompts over native LangGraph, the Python bridge, B4 AG-UI and native B4 | Recorded separately: model, route, raw-event setting, timings, compile, render, behavior, arithmetic, fallback, repair. First pass and retries reported apart |

Model output is never asserted byte for byte. Invariants are.

## 13. Open risks

1. Browser compile runs on the caller's thread. Recorded answers stay well under a 50 ms step; a hostile answer near the size limit can block a slow phone once for about 1 s (7.2). It stays there by decision; the [roadmap](../../../libs/answer-ui/ROADMAP.md#m1--keep-failures-inside-the-affected-block) says when to look again.
2. `ag-ui-langgraph` renames some records in its final snapshot. Two recorded live runs kept the assistant message ID, so the block did not restart. Tool-bearing turns were not captured.
3. On AG-UI a non-last assistant message is stamped `success` before the run outcome is known, so its blocks reach `complete` before the run ends. That no longer matters: a finished block stays whatever the outcome (5.1).
4. Guest deadlines are wall-clock. A throttled device can reject a valid block.
5. CI runs the engine's lint, unit tests and package check in the Library quality lane.
6. Durable user edits are not restored.
7. **In the parser, guarded here:** `@cacheplane/partial-markdown` 0.6.1 threw on a fenced code block whose opening line ends in a carriage return or holds a Unicode line separator. 0.6.2 reads both and made its fence pattern linear. The block locator follows the same rule. Its patterns for a heading and a table's alignment row still take a time cubic in a run of spaces or worse, so one line of 2,000 characters froze the page for seconds and a longer one for good, with or without this feature. Both chats now read every message through `createParserText`, which gives LF and shortens such a run to 128 characters. Both are tested with LF, CRLF and lone CR, whole, one character at a time and cut between CR and LF, for ordinary fences and `answer-ui-v1` fences. Those tests found one more fault, now fixed: in text that uses lone CR, an interactive block showed as an empty code block while its opening line arrived. **Still open:** other lines cost a time quadratic in their length (a long run of spaces or backslashes in a paragraph, many `<`, `$` or `[a](` on one line). 13,000 characters take up to about 1.5 s and a message at the size limit 2 to 15 s. That needs a parser release.
8. **Depth closed, streaming cost reduced:** JSON may nest 128 levels, the limit A2UI already has. `createJsonDepthGuard` in `@threadplane/content/json` counts the levels of new text only, before a parser reads it, and the bracket past the limit is treated as a syntax error. The deepest of the JSON files checked into this repository nests 10 levels; the parsers overflow between 2,000 and 3,000. **Still open:** each update still visits every element, so the total for an answer streamed in many small chunks grows faster than its length. React now keeps one document for each streaming message and reuses finished parts: 1,000 elements in 1,457 updates went from 15.3 s to 1.0 s of processor time, and 3,000 in 4,519 updates take 11 to 15 s. Angular was not changed and takes 2.3 s and 24.3 s. The Markdown that is prepared for the same message in case it turns out to be text costs more than either.
9. The live model runs predate the `managed` default and the registration-only entries. Those are covered by replay in browsers, not by a paid run.

## 14. Left to the builder

File layout inside each package, test names, the default renderer's markup and CSS, the exact English fallback strings, and the order of work inside each phase of the execution plan.
