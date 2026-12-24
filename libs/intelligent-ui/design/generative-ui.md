# Where Intelligent UI belongs in Threadplane

**Architecture review. The direction below was adopted.** The review compared the chat libraries and examples on local `main` at `c2e8fc8ff` with the Intelligent UI prototype based on `f5727c7f4`, before the A2UI 1.0 migration in `37c57548b`. The [design specification](../../../docs/superpowers/specs/2026-12-22-generative-ui-design.md) turned the recommendation into a contract, and the working tree implements it: the shared classifier and presentation live in `@threadplane/content/messages`, React chat has `generativeUi.intelligentUi`, Angular chat has `[intelligentUi]`, and the middleware has `selectGenerativeUiFormat`. Read the [agent guide](agents.md) for what runs today and for the [migration from the prototype names](agents.md#migrating-from-the-prototype). `@threadplane/intelligent-ui` stays a private preview that is not on npm.

The sections "What existed at the time of the review" and "Where the paths diverge" describe the tree **before** that work and are kept as the record of why it was done. [What changed since this review](#what-changed-since-this-review) maps each finding to its outcome.

## The product decision

Offer three ways to put UI in the same conversation. Let the application choose which ones to enable. Give the agent a reason to choose each one.

| A traveler asks                                                              | Best fit       | Who defines the behavior?                                                                 | What survives a new turn?                                                                                   |
| ---------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| “Ask me which flight delays I want to hear about.”                           | A2UI           | The catalog supplies controls. The agent chooses a surface, bindings and actions.         | The surface runtime owns edits. Submitting a configured action can send a turn.                             |
| “Show our operations dashboard. Now filter it to cancellations.”             | JSON Render    | The app registers its own components, store and handlers. The agent supplies a layout.    | An explicit shared store can update existing dashboards. A spec can also own local state.                   |
| “What connection time would I have if my first flight were 25 minutes late?” | Intelligent UI | The model can write a new calculation and interaction using restricted JSX and functions. | A live guest retains changes across revisions. Reopening the original source starts from authored defaults. |

A useful first demo is **one thread with all three turns**. The alert preview should send one action. Filtering the dashboard should update the existing view. Adjusting the delay should make zero requests. Change the default for the next answer and verify that all three prior answers still work.

## What existed at the time of the review

Paths in this section refer to the main checkout at the revision above. The prototype names in the last column (`renderInteractiveAnswer`, `[interactiveAnswer]`) no longer exist.

| Layer              | A2UI                                                                         | JSON Render                                                                                                              | Intelligent UI prototype                                                                                                |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Durable message    | `---a2ui_JSON---` followed by JSONL envelopes                                | Assistant text containing a spec with `root` and `elements`                                                              | Markdown with top-level `threadplane-ui-v1` fences                                                                      |
| Content owner      | `@threadplane/content/a2ui` reader and A2UI 1.0 runtime                      | React uses `@threadplane/content/json`. Angular has its own partial JSON store.                                          | `@threadplane/content/messages` projects ordered parts. Each mounted adapter also parses the message to find its block. |
| React Chat         | `generativeUi.renderA2ui` with `A2uiMessageSurfaces`                         | `generativeUi.registry`, optional progressive mode, handlers and store                                                   | Separate `content` policy and top-level `renderInteractiveAnswer`                                                       |
| Angular Chat       | `[a2ui]` with a deferred renderer                                            | `[views]`, `[store]`, `[handlers]`, `(renderEvent)`                                                                      | `[interactiveAnswer]` selects a template via the Markdown renderer                                                      |
| Streaming boundary | Completed envelope lines, followed by runtime validation and surface updates | Renderable root and elements. In React progressive mode, partial strings can appear before action bindings are complete. | Independent compiler revisions per block. A closed fence remains provisional until successful delivery.                 |

### Where the paths diverge

- **Routing and history.** `examples/chat/python/src/graph.py` currently selects A2UI for one mode and JSON Render for the other. An unrecognized third value takes the JSON Render branch. The Angular shell also restricts persisted values. The graph replaces the tool-calling assistant message in place and preserves tool calls. Applying the prototype's blanket exclusion of tool-bearing messages to every format would hide valid results. Identify the final authorized payload separately from the tool arguments.
- **Capabilities.** The LangGraph and AG-UI session options on main advertise A2UI catalog IDs via `a2uiRendererCapabilities` and `a2ui_renderer_capabilities`. The worktree still uses the older client capability names. JSON Render relies on the app registry and matching prompt. Intelligent UI currently assumes the host understands the language. A preference such as `gen_ui_mode` and a list of supported formats answer different questions.
- **Classification.** `libs/react/src/chat/generative-ui.tsx` and `libs/angular/chat/src/lib/streaming/content-classifier.ts` inspect the message prefix separately. In a local probe, completed `{"answer":42}` selected Angular's spec path. React rendered Markdown while `carriesGenerativeUi` returned true, suppressing standard actions. A completed `---` stayed pending in Angular and became Markdown in React. React's display check and action check disagree even within one framework.
- **Identity.** React spec events report a message ID. Angular's `ChatRenderEvent` carries a message index and optional surface ID. A2UI can have several surfaces and the prototype can have several blocks. A transcript index can change after an edit, prepend or fork. A surface ID can repeat in another message.
- **Copy and failure.** Both chat implementations can pass the original message to Copy. For an interactive answer this can copy program source instead of the visible explanation. React's surface boundary, skeleton and optional source disclosure live outside the new JSX callback. A failed interactive block should leave the surrounding explanation and other blocks usable.
- **Examples.** Some React cockpits render custom rows with their own A2UI bridge or direct `RenderSpec`. The Angular generative UI cockpit uses the chat inputs. A successful cockpit demo alone does not prove that the published React and Angular chat paths agree.

## Recommended common layer

Use `@threadplane/content/messages` to produce a framework-neutral, ordered presentation of an assistant message. Keep the original text, structured content, citations, reasoning and tool identities in `@threadplane/core`. No new wire envelope is necessary for these formats.

1. **Classify once.** Treat leading JSON as a candidate until a renderable root exists. Recognize the existing A2UI marker and let the A2UI reader validate frames. Otherwise preserve Markdown and split only eligible top-level UI blocks. A completed ambiguous prefix falls back to text. Avoid enabling arbitrary JSON examples or source snippets by inference.
2. **Separate placement from format.** An existing full-message spec is one part. An A2UI stream is one part whose reader can publish multiple surfaces. A mixed answer can alternate Markdown and isolated interactive parts. Keep today's wire forms. Defer inventing inline A2UI or JSON Render syntax.
3. **Give each part a stable owner.** Scope by session, message ID, block index and epoch. The review first proposed the delivery generation as part of this key; the adopted contract leaves it out, because a generation changes when nothing about the answer did (a run ID while live, the message ID after a reload). Add surface ID where applicable. Preserve state through append-only updates. Invalidate stale callbacks on replacement, fork or disposal. When a same-ID tool result replaces its prefix, reset the affected reader. Keep message index as a compatibility field for Angular events.
4. **Derive chat behavior from the same result.** Provide the renderer, fallback, skeleton, source disclosure, copyable text and diagnostics with the same part identity. Preserve full-document Markdown definitions. Copy prose by default for mixed answers. Expose source separately when the host permits it. A rejected block gets a local fallback. A cancelled run cannot leave provisional controls active.
5. **Keep execution with each format.** A2UI performs protocol checks, data-model updates and action dispatch. JSON Render resolves bindings and invokes registered handlers. QuickJS evaluates validated programs with local state. Sharing a host component or design tokens should never give generated code ambient access to the app's handlers or store.

### Developer experience

In React, the existing `generativeUi` option gained one slot. An external projector remains an advanced override. The normal path needs one registration.

```tsx
import { intelligentUi } from '@threadplane/intelligent-ui/react/chat';

const answers = intelligentUi({ accepts: authorizedAnswer });

<Chat
  session={session}
  generativeUi={{ registry, renderA2ui, intelligentUi: answers }}
/>
```

In Angular, the existing inputs are unchanged and `intelligentUiRenderer({ accepts })` from `@threadplane/intelligent-ui/angular/chat` returns a deferred renderer, as `a2uiRenderer()` does. Template overrides are not part of this candidate; the typed `range` component override is the customization point.

```html
<chat
  [agent]="agent"
  [views]="registry"
  [a2ui]="a2ui"
  [intelligentUi]="answers"
/>
```

Both adapters pass a stable block handle, the `InteractivePart`, to the renderer. The renderer does not resubscribe to the transcript or reparse Markdown per block: `createPartFeed()` compiles from `part.source`. Only a registered renderer imports the engine, and the chat packages import nothing from it. The headless compiler and framework bindings stay available independently.

## What changed since this review

| Finding | Outcome |
| --- | --- |
| Two classifiers that disagree | One `classifyMessageContent(content, phase)` in `@threadplane/content/messages`, used by both chats. Only assistant messages are classified |
| Completed `{"answer":42}` selects Angular's spec path and hides React's actions | Renders as Markdown with actions in both frameworks. This is an intentional behavior change |
| Completed `---` stays pending in Angular | Renders as Markdown. This is an intentional behavior change |
| Copy copies program source | Copy uses `presentation.copyText`: the prose with each block removed for a completed mixed answer |
| Tool-bearing assistant messages refused | Eligible. `interactiveEligible(message)` is true for every assistant message, and blocks are read from `content` only |
| Identity includes `delivery.generation` and a child position | `(session, message ID, index, epoch)`; `part.key` is `` `${index}:${epoch}` `` |
| One full-message parse and one subscription per block | One feed per block from `part.source` |
| No failure containment | Chat owns the `incomplete` fallback and contains a renderer failure; a broken block leaves its neighbors usable |
| Graph treats an unknown mode as JSON Render | `selectGenerativeUiFormat` / `select_generative_ui_format`: a missing or unknown preference is the fallback, default `'markdown'` |
| Inline A2UI or JSON Render | Still deferred. Placement (`message` or `inline`) is separate from format, so the shape is ready |
| General plug-in API | Still deferred |

## Server and release sequence

This was the recommended order. Steps 1 to 4 are done in the working tree. Step 5 is in progress: the Angular example in `examples/chat` registers `intelligentUiRenderer()` and its graph accepts the `intelligent-ui` mode through `select_generative_ui_format`.

1. Integrate the A2UI 1.0 changes from main before changing the shared public API. Exercise both stock chat components against the same recorded turns. Check prefix ambiguity, ordinary JSON, failed or aborted output, same-ID replacement and source visibility.
2. Extract the shared classifier and presentation policy first. Migrate existing full-message paths behind their public options. Verify Copy and fallback behavior before extending the model to multiple parts. Avoid coupling this change to a parser rewrite.
3. Register Intelligent UI through the shared path. Keep source compilation optional on the server. A server validating a completed message and a browser compiling it for display currently duplicate work. Reuse trusted compiled artifacts where the host already supports them. Keep native token streaming available on B4.run because its AG-UI after hook buffers the final message.
4. Make the agent's format selection explicit. Preserve the A2UI capability contract. Supply the JSON Render catalog version and the supported JSX language version through app-owned configuration first. Intersect these hints with server policy. Choose a readable Markdown fallback for unsupported clients. Advertised support alone never authorizes execution.
5. Prove coexistence in the existing airline demo, with both stock chat components, then extend transport coverage. Verify that a Markdown-only client loads no QuickJS or compiler, an old thread retains its original formats, and a malformed block cannot remove adjacent prose. Defer a general plug-in API until a second independent integration needs it.
