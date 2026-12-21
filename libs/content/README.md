# @threadplane/content

Framework-neutral content preparation, shared by the Angular and React bindings. `/markdown` owns an incremental document
using the locked `@cacheplane/partial-markdown` 0.6.1 parser. The root stays empty;
`/testing` remains a reserved stub.

## Install

`@threadplane/angular` declares this package as a peer, so npm installs it with the Angular package.
Install it yourself only when your own code imports from it, and keep it on the same version as `@threadplane/core`.

```bash
npm install --save-exact @threadplane/content@0.4.1-rc.0 @threadplane/core@0.4.1-rc.0
```

`/json` exports `createJson`, an application-owned incremental JSON document using
the exact `@cacheplane/json-stream` 0.1.1 kernel. It follows the Markdown document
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

For Basic 1.0, the runtime from `@threadplane/a2ui/v1` maintains the model
and surfaces for one agent session. Use `runtime.apply(frame)` for incoming
frames and `runtime.model(surfaceId)` for a copy of the data.

`/a2ui` exports `createA2uiSurfaces`, an application-owned accumulator for
parsed and validated A2UI v0.9 envelopes. Create one owner per
caller-selected message and delivery generation. The caller applies envelopes,
replaces the owner on that lifetime boundary, and disposes the old owner.

`setValue(surfaceId, path, value)` writes one local edit, such as a typed
character, into a live surface's data model. It replaces the value at `path`
exactly as an agent `updateDataModel` would, publishes a new snapshot, and sends
nothing anywhere. It returns `false` and publishes nothing for a surface that is
not live or a primitive that is already there, and throws for a path that is not
below the root.

`createA2uiActionMessage(surface, componentId)` builds the v0.9 action message
for one component's `action.event` from a surface snapshot. Context values are
resolved against the snapshot's data model, the Button's literal text becomes `label`,
and the data model is attached as `metadata.a2uiClientDataModel` only when the
surface was created with `sendDataModel: true`. It returns `null` when there is
no event action, and sends nothing.

`evaluateA2uiChecks(surface)` returns the first failing validation check of each
component as `{ componentId, message, path? }`, evaluated against the snapshot's
data model. A check passes only when its condition resolves to `true`. It
stores nothing and sends nothing.

`resolveA2uiValue(surface, value)` resolves one authored value against the
snapshot's data model: a literal is returned as it is, `{ path }` is read from
the data model, a list is resolved item by item, and `{ call, args }` runs one
of the basic catalog's functions (`formatString`, `formatNumber`,
`formatCurrency`, `formatDate`, `pluralize`, `and`, `or`, `not`, `required`,
`regex`, `length`, `numeric`, `email`). Numbers and plural forms use the
viewer's locale. An unknown function gives `undefined`.

Child templates (`children: { path, componentId }`) are understood by all
three functions. `evaluateA2uiChecks` evaluates a templated component once per
list item and reports that item's path as `basePath`.
`createA2uiActionMessage` and `resolveA2uiValue` take the item's path as a last
`basePath` argument, and then read paths without a leading slash from that
item.

```ts
import { createA2uiSurfaces } from '@threadplane/content/a2ui';

// This owner belongs to one chosen message and delivery generation.
const surfaces = createA2uiSurfaces();
surfaces.apply({
  version: 'v0.9',
  createSurface: { surfaceId: 'booking', catalogId: 'application-catalog' },
});
surfaces.apply({
  version: 'v0.9',
  updateComponents: {
    surfaceId: 'booking',
    components: [{ id: 'root', component: 'Text', text: 'Choose a trip' }],
  },
});
const snapshot = surfaces.getSnapshot();
// snapshot.surfaces is immutable raw state; the host chooses how to render it.
surfaces.dispose();
```

Creation and updates stay staged until both creation and a `root` component are
available. Published snapshots preserve surface/component order, own and freeze
nested data, and retain identity until a published command. Accepted input
mutations cannot change retained snapshots. Supported values are finite scalars,
null, undefined, plain records and arrays (including holes). Classes, cycles,
accessors, symbol keys, nonfinite numbers and unsupported array properties throw
before changing staged or published state. Hostile Proxy behavior is outside this
plain-data boundary. Pointer paths use simple slash segments, without RFC6901
unescaping; supported legacy array/deletion behavior is preserved.

Borrow this owner with `useAgent` from `@threadplane/react` or `observeAgent` from
`@threadplane/angular`. Subscriptions only observe: mounting and unmounting do not
apply envelopes or dispose the owner. Each subscription has an independent,
idempotent release. Disposal is terminal, releases staging and listeners, and
retains the last readable snapshot; later `apply` calls throw.

This is an accumulator foundation. It does not parse or classify text,
infer message identity, deduplicate deliveries, expose renderer readiness, or
provide catalog views, forms, validation, actions or publishing. Full legacy
renderer parity and SSR remain separate work.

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
and the same delivery phase. Empty and omitted reasoning release its owner;
whitespace stays intact. All roles preserve explicit reasoning; views decide
which roles to display. No answer text or timing is inferred as reasoning.

The first assistant reasoning row of a turn also carries `reasoningRun`: the
`snapshot` to show for the whole turn, the number of `steps`, and `durationMs`,
the sum of the steps' `Message.reasoningDurationMs` (absent when no step
reported one). Later assistant reasoning rows join the same run when only tool
messages separate them; a user message or an assistant message without
reasoning ends it. A one-step run borrows the row's own `reasoning` snapshot. A
longer run owns one document named `${delivery.generation}:reasoning-run` after
its first step, holding the steps' reasoning separated by blank lines with the
last step's delivery phase, so later steps extend it. A change to any step
replaces the first row of its run.

Unchanged documents and rows retain identity. Reasoning-only updates preserve
the answer snapshot and unrelated rows. Removed messages release both owners;
disposing the projection releases all owners once and makes later projections
inert. Previously returned rows remain readable. Keep this owner outside views
and dispose it at the application transcript lifetime boundary.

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
