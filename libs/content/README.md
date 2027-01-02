# @threadplane/content

Framework-neutral content preparation, shared by the Angular and React bindings. `/markdown` owns an incremental document
using the locked `@cacheplane/partial-markdown` 0.6.2 parser. The root stays empty;
`/testing` remains a reserved stub.

## Install

`@threadplane/angular` declares this package as a peer, so npm installs it with the Angular package.
Install it yourself only when your own code imports from it, and keep it on the same version as `@threadplane/core`.

```bash
npm install --save-exact @threadplane/content@0.5.0-rc.10 @threadplane/core@0.5.0-rc.10
```

Both chats and `createMarkdown` pass a message through `createParserText()` before the parser. It is
experimental. It gives line endings as LF and shortens long runs of spaces and number signs on lines the
parser reads slowly: a line that starts with `#` or three backticks, or that holds only the marks of a rule
or a table edge, such as dashes. Such a line in a code block is not told apart. Once it has more than 128
repeated spaces, or number signs that repeat after a space, it loses the further ones, on screen and in Copy
on the code block.

`/json` exports `createJson`, an application-owned incremental JSON document using
the exact `@cacheplane/json-stream` 0.1.2 kernel. It follows the Markdown document
contract: explicit generation, source phase and content; suffix-only updates;
cached immutable snapshots; subscriptions; terminal disposal outside views.

```ts
import { createJson } from '@threadplane/content/json';

const json = createJson({
  generation: 'spec-1', phase: 'streaming', content: '{"title":"Hel',
});
json.update({
  generation: 'spec-1', phase: 'complete', content: '{"title":"Hello"}',
});
const snapshot = json.getSnapshot();
// snapshot.root?.value is owned partial data, not an inferred or validated Spec.
json.dispose();
```

JSON snapshots expose `document`, `root`, `complete` and `error`. Nodes carry
generation-local IDs, kind, status (`incomplete` or `complete`), partial value,
scalar buffers where relevant, and readonly children. Object children are records
and array children are arrays; no parent pointers or vendor objects escape.
Object keys, including empty and `__proto__` keys, are own data properties on
ordinary frozen objects. Duplicate keys retain their last value. Pending literals
and unfinished numbers have undefined values; partial strings expose arrived text.
All nested nodes and values are owned and frozen, with unchanged subtrees and plain
values sharing identity. Projection traverses the current graph on accepted updates;
sharing does not imply constant-time processing.

A document may nest 128 levels. The bracket that opens another ends the document
with an `INVALID_SYNTAX` error, before the parser reads it. `createJsonDepthGuard`
applies the same limit to text you parse yourself, chunk by chunk, and
`withinJsonDepth` to a value that is already parsed.

`complete` means complete JSON syntax without an error, independently of delivery
phase. A complete root can arrive while the source is still streaming; trailing
content can subsequently invalidate it. Syntax diagnostics are accepted snapshots
with code, message and source position, not thrown document-contract errors.
Finalized empty or unfinished input reports `UNEXPECTED_END`; malformed syntax
reports `INVALID_SYNTAX`, and extra root content reports `TRAILING_CONTENT`.
Error states are terminal for suffix updates; a new generation or explicit rebuild
can replace them. The partial root stays available for diagnostics. Callers decide
whether data is suitable for rendering and validate any application schema.

JSON reads, no-ops, listener notifications, exception rollback/replay and disposal
use the ownership semantics described below for Markdown. Disposal does not finish
the parser. The generic React/Angular observer bindings can borrow a JSON owner;
views unsubscribe without disposing it. This is a content foundation;
automatic classification, RenderSpec views and SSR are separate.

`/a2ui` owns a 1.0 session and publishes immutable snapshots when a root is live. Use one store per conversation and creating agent. The store's `runtime` is the source of truth for actions, checks, templates and local edits.

```ts
import { createA2uiSurfaces } from '@threadplane/content/a2ui';
import { basicCatalogId } from '@threadplane/a2ui';

const store = createA2uiSurfaces({ send: (frame, metadata) => console.log(frame, metadata) });
const stop = store.subscribe(() => console.log(store.getSnapshot().surfaces.length));
store.apply({ version: '1.0', createSurface: {
  surfaceId: 'trip', catalogId: basicCatalogId,
  components: [{ id: 'root', component: 'Text', text: { '@path': '/title' } }],
  dataModel: { title: 'Lyon' }
}});
store.setValue('trip', '/title', 'Paris');
stop();
store.dispose();
```

For asynchronous actions, return your submission promise from `send` or a `store.listen` handler. The store ignores repeat actions for that message until all returned promises settle. Handle any errors in your callback. The snapshot exposes `actionPending` while a submission is outstanding. A synchronous callback completes immediately.

Use `createA2uiMessageReader()` to consume cumulative chat text. Call `reader.read(source, streaming)` as the source grows. The result includes the store and a rejection flag. A replacement source releases the old store. Call `reader.dispose()` at the end of the session. Use `replayA2uiSurface(snapshot)` for detached read-only views.

Message text can be replayed on mount, during streaming or when restoring history. The reader validates RPC frames but never executes renderer functions, sends agent calls or consumes RPC replies. This applies to the Angular and React Chat renderers too. User edits and actions still work. For RPC, own a live `createA2uiSurfaces({ send, rendererFunctions })` session outside the view, apply each incoming frame once and dispose it when the conversation ends. Keep historical snapshots read-only.

`/render-state` exports the runtime factory `createRenderState` and four readonly
types: `RenderState`, `RenderStateValue`, `RenderStateSnapshot` and
`RenderStateChange`. This optional entry owns application state; its
runtime graph has no framework, backend SDK, parser or protocol dependency.
The package root and its existing dependencies are unchanged.

```ts
import { createRenderState } from '@threadplane/content/render-state';

// Create outside rendering, at the application's chosen lifetime boundary.
const state = createRenderState({ trip: { destination: 'Paris' }, selected: false });
const release = state.subscribe(() => console.log(state.getSnapshot()));
state.set('/selected', true);
state.update({ '/trip/destination': 'Lisbon', '/trip/days': 3 });
// Views borrow state through useAgent(state) or observeAgent(state).
release();
state.dispose(); // The application disposes it when that lifetime ends.
```

The initial state and root replacements must be ordinary or null-prototype
records; the default is `{}`. Nested values can be finite numbers, strings,
booleans, null, undefined, plain records and standard arrays. Capture copies own
enumerable string data into recursively frozen null-prototype records and frozen
arrays. Sparse slots and array-growth gaps become own undefined entries.
Non-enumerable record data is ignored. Accessors are rejected without evaluation,
as are symbol keys, cycles, classes, functions, nonfinite numbers and nonstandard
array properties/prototypes. Repeated noncyclic aliases are accepted and captured
independently. Caller mutations cannot alter current or retained snapshots.
Hostile Proxy behavior is outside this plain-data boundary.

`getSnapshot()` returns the owned record directly. `get(path)` reads only own
properties. Both `''` and `'/'` address the root; other paths must start with `/`.
Segments decode `~0` to `~` and `~1` to `/`; malformed escapes throw. The root
slash alias excludes addressing an empty root member. Missing valid paths read
undefined. Existing arrays accept only canonical nonnegative indices below
2^32 - 1; negative/noncanonical indices, `length` and other array properties
throw, while reads beyond the current length return undefined. Record keys,
including numeric and prototype-named keys, remain own data. Deep writes through
missing or scalar branches create records, including numeric branches; they do
not infer arrays. Existing arrays retain their array behavior.

Writes validate input before considering a no-op. The original incoming value
is compared with the current owned value using strict equality. Equal primitives,
an exact existing snapshot branch, or undefined at an absent path preserve the
snapshot and `lastChange()` identity and send no notification. A new equivalent
object is an accepted write. Reusing a mutated caller object remains a write
because accepted values were captured separately. Unchanged owned branches retain
identity; there is no schema inference or validation of application fields.

`update(updates)` validates the entire plain updates record, paths and values
before accepting anything. Own enumerable paths run in observed enumeration order
against a private working state, including overlapping paths and root aliases.
Array traversal is checked against that ordered working state. Any later error
discards the whole batch. An accepted batch commits once and publishes one
invalidation; `lastChange()` records the final applied original path and its owned
written value. Empty/all-no-op batches preserve metadata. A batch that applies
writes and returns to equivalent data still publishes.

Subscriptions have independent idempotent releases, including duplicate callbacks,
and do not notify initially. Snapshot and change metadata commit before callbacks.
Observer errors are contained; reentrant writes execute synchronously and queue
invalidation passes without recursive callback delivery. Later observers can read
a newer accepted snapshot. Removed observers are skipped and disposal clears
pending delivery. `dispose()` is terminal and idempotent: it releases listeners,
retains readable snapshot/get/change results, makes new subscriptions inert and
makes later `set`/`update` commands throw. Mounting, StrictMode replay, unmounting,
subscription release and owner replacement issue no commands or disposal.

This is a bounded T20 state foundation. Readiness, form sessions, validation,
actions, catalog rendering, SSR and public release remain open. The installed
SDK StateStore assignment proves structural compatibility only; these documented
path/data boundaries do not establish complete SDK, legacy or RFC parity.

`/messages` exports `createMessageContent`, which projects immutable agent
snapshots into cached transcript rows. Each row owns answer `markdown` and, when
the backend supplies a nonempty `Message.reasoning`, a separate optional
`reasoning` Markdown snapshot. Reasoning uses `${delivery.generation}:reasoning`
and the same delivery phase, but is complete as soon as the step writes text or
calls a tool. Empty and omitted reasoning release its owner;
whitespace stays intact. All roles preserve explicit reasoning; views decide
which roles to display. No answer text or timing is inferred as reasoning.

The first assistant reasoning row of a turn also carries `reasoningRun`: the
`snapshot` to show for the whole turn, the number of `steps`, and `durationMs`,
the sum of the steps' `Message.reasoningDurationMs` (absent when no step
reported one). Later assistant reasoning rows join the same run when only tool
messages separate them; text in the last step, a user message or an assistant
message without reasoning ends it. A one-step run borrows the row's own
`reasoning` snapshot. A longer run owns one document with the generation of its
first step's `reasoning`, holding the steps' reasoning separated by blank lines
with the last step's phase, so later steps extend it. A change to any step
replaces the first row of its run.

Unchanged documents and rows retain identity. Reasoning-only updates preserve
the answer snapshot and unrelated rows. Removed messages release both owners;
disposing the projection releases all owners once and makes later projections
inert. Previously returned rows remain readable. Keep this owner outside views
and dispose it at the application transcript lifetime boundary.

Every row carries `row.presentation`: its `format` (`pending`, `markdown`, `json-render` or `a2ui`), its `placement`, its ordered `parts`, whether a `surface` rather than prose is what the reader sees, and the `copyText` for Copy. A presentation describes the content, not the host: a framework treats a format as a surface only when the matching renderer is configured, and otherwise renders `row.markdown` with the normal actions. Every message the assistant did not write is plain Markdown, whatever its text.

Text that starts with `{` follows the JSON Render rule. If the first character after the brace is neither `"` nor `}`, it is Markdown at once, so `{name} said` is prose. Otherwise it is a `json-render` candidate while it streams. When complete, text that parses is `json-render` and settled if `renderableSpec` accepts it (a plain object whose `root` names an own key of `elements` holding an object with a string `type`), and Markdown if not. Complete text that does not parse, such as a truncated spec or a spec followed by prose, stays an unsettled candidate with `surface: false`: a framework resolves it by applying `renderableSpec` to the tree its own partial parser built, and shows an unrenderable one as Markdown with actions.

Stock chat in both frameworks finds interactive blocks with no setup. A projector of your own finds them only when you pass `createMessageContent({ answerUi: selectMessage })`, which selects the assistant messages that may have blocks. The predicate is asked on every projection, for each assistant message whose content names the `answer-ui-v1` language (or `threadplane-ui-v1`, its former name) or, while it streams, ends in a line of fence marks that may still name it. A message selected later gains its parts and one no longer selected renders as plain Markdown. For a selected message, `row.presentation.parts` preserves the order of Markdown slices and interactive blocks.

A block opens at column 0 with three backticks or three tildes and only the `answer-ui-v1` language. It must be at the root of the Markdown document. An indented fence, such as one under a list item, stays ordinary code.

To show an example, wrap it in a longer fence of backticks or tildes. The example stays ordinary code while streaming and if the reply is cut short. A line containing only whitespace and a run of at least as many matching marks closes the outer fence. Real blocks before and after the example keep their order, and Copy preserves the example.

The locator checks the Markdown parser's root nodes against a scan of the raw lines. When they count a different number of designated fences, as they do when one sits inside an HTML block, no block in that message is interactive and Copy returns the raw content. Pairing different lists could give the wrong fence permission to run.

Even when the counts agree, literal fence marks in HTML or display math can make the start of a later example look like a closing fence. When the locator finds such an ambiguity, it leaves the rest of the message as Markdown. Copy keeps that text, and earlier verified blocks keep their positions.

While a selected message streams, a last fence that may still become a block is withheld from its Markdown slice, so the reader never sees an empty code block, or one labelled `answer`, turn into a block. That covers a last line that is only the fence marks (three backticks or tildes, with or without spaces after them), and an empty fence whose info string is a prefix of the language. Once the opening line ends without the language, or with another one, the fence is ordinary code. A message that is not selected withholds nothing.

Each interactive part includes its `key`, `index`, `position` (its child index in the Markdown root), `epoch`, untrusted JSX source and phase. The key is `${index}:${epoch}`. For each index the tracker keeps the epoch, the longest source seen in it, and whether a snapshot in it finished (`closed` or `complete`) or failed (`incomplete` with reason `unclosed`). A new source keeps the epoch when:

- the longest source starts with it and a finished block has not finished again with other source, which covers a parser that withholds a line that may still close the fence and identical text streamed again from a prefix under a new generation;
- it starts with the longest source and the epoch has neither finished nor failed, which is token streaming;
- it equals the longest source, which is a reload.

Anything else starts a new epoch. So does any change after a failure, a finished block that finishes again with any other source or grows past the source it finished with, and every later block in a message once an earlier one changed epoch, except a block that finished with exactly the source it still has. So a server can correct one block and leave its neighbours as they are. An epoch is never reset. Two cases follow these rules and nothing else:

- **A block over the limit has not failed.** `incomplete` with reason `limit` does not mark the epoch failed, so a fifth block, or any block in a message over the size limit, keeps one key while it streams.
- **A block that goes away and comes back is compared, not bumped.** While it is absent it has no part. When it returns it keeps its epoch if its source is prefix-comparable with the longest source of that epoch, and starts a new one otherwise. Identical text streamed again from an empty prefix keeps its key from the first token to the last. The key is what is kept: while the block has no part a chat unmounts its renderer, so the block that returns starts from its authored defaults.

Unchanged parts, and Markdown slices whose nodes did not change, keep their identity. `delivery.generation` is not part of a key.

A block is `complete` when the delivery is complete and its closing fence arrived, however the delivery ended: a reply that was stopped, failed or lost its connection keeps its finished blocks under the keys they had. Three marks on the last line are a closing fence, also when a longer one was cut short. A closed fence during streaming stays provisional. A block is `incomplete` with a `reason` when it has no closing fence (`unclosed`) or is past the limits from `answerUiLimits()` (`limit`); the other blocks stay usable. Read `message.delivery` to know whether the reply itself finished. `copyText` is the raw content while a message streams. When it is complete and has interactive blocks, `copyText` is the prose with each block removed, from its opening line through its closing line or the end of the content, with one blank line left at the seam. The result is read again: if a block cannot be found, one would remain, or the number removed differs from the number of parts, it is the raw content. The original `row.markdown` remains available. Code of an assistant message that is not selected, and reasoning, tools and user content, remain inert. Use a trusted route or stored association for selection, never the presence of a fence alone.

The tracker, the fence scanner and the block locator load on first use, so in a build that splits code, an application whose messages are all plain Markdown never downloads them. The first time a selected message names the language, the projector starts loading them. That row initially has one Markdown part with every designated fence withheld, and its `copyText` is the raw content. If the download takes more than 30 seconds, the fences appear as code until the tracker arrives. `content.subscribe(listener)` calls `listener` when the wait expires and when the tracker arrives, so the same snapshot can be projected again.

**A projector made this way does not return the blocks from one call.** The first projection of a selected message is always the withheld row, in every process and whatever was loaded before, so a server and a browser render the same thing. A caller that projects once and never listens (a server render, an export, a transport that delivers one final snapshot) gets neither code nor a part for the block. Such a caller hands the projector the tracker, and every projection is then complete and synchronous:

```ts
import { createMessageContent } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';

const content = createMessageContent({
  answerUi: (message) => trusted.has(message.id),
  parts: createMessageParts,
});
const rows = content.project(snapshot); // interactive parts included
```

Importing `createMessageParts` puts the tracker in the application's first download. To keep it out and still project synchronously later, pass what `loadMessageParts()` resolves to: `createMessageContent({ answerUi, parts: await loadMessageParts() })`.

If loading fails, selected messages render as ordinary Markdown with a code block.

`classifyMessageContent`, `renderableSpec` and `presentMessage` expose the same decisions to a host that does not use the projector. The tracker itself is `createMessageParts`, exported with the low-level `answerUiBlocks` locator from their own entry point, which loads them up front:

```ts
import { presentMessage } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';

const parts = createMessageParts(); // one per message
const presentation = presentMessage(message, markdown, parts);
```

`/messages` exports their types and never the two functions: a bundler keeps a lazily loaded module out of an application's initial JavaScript only when nothing the application loads up front imports it, a re-export included. Passing a tracker to `presentMessage` authorizes interactive blocks for that message. Copy text without the blocks comes from the tracker's optional `prose(content, parts)` method, which the trackers of `createMessageParts` and `loadMessageParts` have; with a tracker that has none, Copy copies the raw content. This surface is experimental.

The same `/messages` entry exports pure citation display helpers:
`deriveDomain`, `deriveSourceType`, `deriveMonogram`, `monogramHue`,
`monogramColor`, `formatPublished`, `citationTypeMeta`, `citationTypeLabel`, and
`citationSourceVisual`. They borrow readonly core `Citation` metadata and return
derived display values without fetching, subscribing, or changing the input.
The six display types describe readonly type metadata and image, type-icon, or
monogram descriptors; returned records are not promised to be frozen snapshots.

```ts
import { deriveDomain, formatPublished } from '@threadplane/content/messages';

const host = deriveDomain(citation.url);
const published = formatPublished(citation.publishedAt);
// The application chooses whether to display these derived values.
```

`deriveDomain` strips a leading `www.` from an absolute URL's hostname. Missing,
malformed, or relative URLs return `null`; valid hostless URLs return `''`.
This is display extraction, not navigation approval or publisher verification.
`deriveSourceType` trims a nonempty explicit type, otherwise infers `web` from
any nonempty URL and `unknown` when absent. Known type matching is case
insensitive; custom types retain their spelling and get readable labels.
Provider icon URLs take precedence in visual descriptors, but are never fetched
or approved for rendering by these helpers. Consumers own URL and image policy.

Monogram colors use a deterministic hue from the domain or title.
`formatPublished` accepts strings, numeric milliseconds, and standalone `Date`
values; missing or invalid dates return `null`. Formatting uses the host locale
and timezone, so callers must account for differences between server and client
environments. Core citation snapshots continue to accept primitive publication
values only. Default React views keep supplied text literal; custom cards can
opt into these helpers. The published Angular adapter retains its existing
implementation until its package migration.

```ts
import { createMarkdown } from '@threadplane/content/markdown';

const markdown = createMarkdown({
  generation: 'answer-1',
  phase: 'streaming',
  content: '# Hello',
});
const release = markdown.subscribe(() => console.log(markdown.getSnapshot()));
markdown.update({
  generation: 'answer-1',
  phase: 'complete',
  content: '# Hello world',
});
release();
markdown.dispose();
```

Construction parses synchronously. Reads and subscriptions return the cached frozen
snapshot without parsing or projection. Same-generation updates append only a
suffix, and completion finishes once. A new generation replaces the parser.
Identical input preserves the snapshot and does no work. Same-generation shrink,
divergence, completed-content changes or reopening throw before parser mutation.
Choose `{ violationPolicy: 'rebuild' }` explicitly to replace on those violations.

Published nodes, children, tasks and definitions are owned and immutable; parent
links are null. Definition collections support lookup, iteration and `forEach`
without exposing mutators or the backing map. Unchanged subtrees share identity.
Projection inspects the canonical graph on accepted updates; sharing does not
imply constant-time append processing. Empty content has a null root even after
completion.

Each primitive document field is captured once. Getter-triggered commands remain
real commands; the outer update classifies against the latest accepted snapshot.
Updates commit before notifying. Notifications are invalidations: reentrant updates
execute synchronously and their notifications coalesce after the current pass.
Later listeners may see a newer snapshot. Registrations are independent, removed
listeners are skipped, newly added listeners join subsequent passes, and listener
errors are contained.

An unexpected parser or projection failure leaves the accepted snapshot unchanged
and discards derived state. The next accepted update reconstructs from that
snapshot; reads and no-ops remain inert. Disposal drops parser/cache/subscriptions,
retains the last snapshot, does not finish, and is terminal. Later subscriptions
are inert and updates throw. The unchanged generic React/Angular bindings can
borrow this observer shape; releasing a view does not dispose the owner.

Native views accept the whole `MarkdownSnapshot` through the
`@threadplane/angular/markdown` entry and the `@threadplane/react/markdown` entry. The app
owns this object and observes it with `useAgent` or `observeAgent`; the views do
not parse, update, subscribe to or dispose it. Keep an owner outside rendering and
release it when its document lifetime ends, independently of a view's lifetime.

`codeBlockTitle(meta)` reads a fenced code block's title from its `meta`, the
info string after the language: `title="a.ts"` or `title='a.ts'` gives `a.ts`.
Other meta, an unquoted value or a blank title gives `undefined`.

The feature also exports the pure `markdownUrl(value, 'link' | 'image')` helper.
It returns an accepted destination unchanged, or `undefined`. HTTP/HTTPS and
relative destinations are supported; links also support `mailto:` and `tel:`.
Empty/malformed values, ASCII control characters, ambiguous raw prefixes and
other schemes are rejected, including data images. Classification uses a fixed
HTTPS base, not the page location; that base never appears in the returned value.
Ordinary relative values such as `./a&b` retain their spelling. The views render
blocked links as their text and missing, blocked or failed images as an accessible
alt-text fallback. HTML nodes render literally, not as inserted markup.

The native views include semantic headings, lists, tasks and tables. Math stays
delimited text and citations use numbered or unresolved text markers; there is no
math engine, syntax highlighter, citation overlay or node registry. This is
not a completed legacy extraction. Existing public Angular
Markdown components and their lifecycle remain unchanged. SSR serialization,
hydration and full legacy renderer parity are separate work.

Build with `npx nx build content`. Packaging and dependency boundaries are
verified by the scripts in `scripts/react-parity`. Optional and testing entry
points must remain unreachable from the root runtime and declarations.
