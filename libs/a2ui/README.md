# @threadplane/a2ui

The A2UI (Agent-to-UI) protocol layer behind generative UI in [Threadplane](https://github.com/cacheplane/threadplane), the open-source thread-plane for agents, with **v0.9.1** at the root and opt-in **1.0** support at `@threadplane/a2ui/v1`. It defines the wire format an agent uses to drive a UI surface, plus the parser and resolver that read it — framework-agnostic, pure TypeScript, no Angular dependency, usable in any TypeScript environment.

<p align="center">
  <a href="https://www.npmjs.com/package/@threadplane/a2ui">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Fa2ui?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://opensource.org/licenses/MIT">
    <img alt="MIT" src="https://img.shields.io/badge/License-MIT-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
</p>

## What it does

- **Protocol types** — the root entry models v0.9 messages, components, dynamic values and actions. The [Basic 1.0 runtime](#a2ui-basic-10) has its own entry point and validates incoming frames.
- **Streaming message parser** — `createA2uiMessageParser()` returns a stateful parser that accepts JSONL chunks from a streaming agent response and emits typed `A2uiMessage` values as lines complete.
- **Dynamic value resolution** — `resolveDynamic()` resolves a dynamic value (bare literal or `{ path }` binding) against a client data model; `isPathRef` / `isFunctionCall` guards narrow dynamic values before use.
- **JSON-pointer utilities** — `getByPointer`, `setByPointer`, and `deleteByPointer` navigate and mutate the A2UI client data model using JSON-pointer paths, including the v0.9 array-delete rule (index set to `undefined`, length preserved).
- **Root import** — pure TypeScript, no runtime dependencies, works in browsers and Node.js alike. Consumed by `@threadplane/angular/chat` to render agent-emitted generative UI.

## Install

Install the same version as your Angular or React renderer.

```bash
npm install --save-exact @threadplane/a2ui@0.4.1-rc.0
```

The root import needs no peers. Its parser frames legacy input and can accept an unfamiliar version. Select the protocol before parsing an untrusted stream. Passing 1.0 through the legacy store can leave unresolved bindings in v0.9 actions.

## A2UI Basic 1.0

The v1 entry includes its own engine and needs no extra SDK or validation peer. Load it only on routes that use it.

| Feature | Existing imports | Opt-in 1.0 imports |
| --- | --- | --- |
| Wire protocol | v0.9 and v0.9.1 inputs, v0.9 actions | Exact `"1.0"`, one operation per frame |
| Rendering | Existing Angular and React chat integrations, themes and overrides | Standalone native surfaces, same styles, host-provided catalog views |
| Data | Staged creation, `path` and `call` | Inline or incremental creation, `@path`, `@call`, templates and explicit null deletion |
| Validation | Existing submit callbacks | Field errors and independent button checks, structured results |
| Transport | Existing AG-UI and Strands producer conventions | Host-supplied send callback, optional A2A metadata, explicit function contracts |

Create one runtime per session **and creating agent**. Never share a runtime across agents. An edit updates the local model. An action or function message calls `send`. The host owns transport and delivery errors.

```ts
import { basicCatalogId, createA2uiRuntime, createA2uiStream } from '@threadplane/a2ui/v1';

const runtime = createA2uiRuntime({
  send(message, metadata) {
    // Send the strict message as application/a2ui+json.
    // Pass metadata separately through the host transport.
    console.log(message, Object.keys(metadata));
  },
});
const guest = { '@path': '/guest' };
const checks = [{
  condition: { '@call': 'required', args: { value: guest } },
  message: 'Enter a guest name.',
}];
runtime.apply({
  version: '1.0',
  createSurface: {
    surfaceId: 'booking',
    catalogId: basicCatalogId,
    dataModel: { guest: '' },
    components: [
      { id: 'root', component: 'Column', children: ['name', 'save'] },
      { id: 'name', component: 'TextField', label: 'Guest', value: guest, '@checks': checks },
      { id: 'save', component: 'Button', child: 'title', '@checks': checks,
        action: { event: { name: 'saveGuest', context: { guest } } } },
      { id: 'title', component: 'Text', text: 'Save guest' },
    ],
  },
});

// For subsequent JSONL input, call stream.push(chunk) and stream.end() at EOF.
const stream = createA2uiStream(runtime);
```

* Angular applications import `A2uiV1SurfaceComponent` from `@threadplane/angular/a2ui/v1` and use `<a2ui-v1-surface [runtime]="runtime" surfaceId="booking" />`.
* React applications import `A2uiV1Surface` from `@threadplane/react/a2ui/v1` and use `<A2uiV1Surface runtime={runtime} surfaceId="booking" />`. Keep the runtime stable across renders. Use the existing `@threadplane/react/a2ui/styles.css` and theme imports.
* Both accept a `catalog` of native views. Register trusted 1.0 catalog documents with `catalogs` on the runtime as well. Use unique component names across catalogs. No catalog URL is fetched. The default projection handles Basic child slots. Custom schemas with other child slots need their own projection.
* Read `runtime.surface(id)` for the current view and `runtime.model(id)` for a detached model copy. Call `runtime.dispose()` on session end or source replacement. For history, create a separate runtime with `readOnly: true`. Never replay an effectful stream into a live session. Invalid frames throw. The JSONL reader stops after a malformed or oversized line (default limit 1,048,576 UTF-16 code units).

### Migration and limits

1. Configure the producer explicitly or pass version-keyed capabilities to `negotiateA2ui`. It picks the newest shared Basic version or returns `undefined`. Route legacy sessions to existing imports. Never switch an active surface's version, infer from prop names or retry by translating a failed frame. Existing AG-UI state keys and the Strands toolkit stay on their legacy paths.
2. Run `inspectA2ui(frame)` locally for migration hints. Review component IDs, collisions and references in child lists, tabs, modals and templates. Convert bindings only in dynamic positions. Keep `updateDataModel.path`, template paths and ordinary application data intact. Use `@accessibility`, `@checks`, `@catalogId` and `@metadata` for component mixins. Escape a literal leading `@` with `@@` in evaluated dictionaries.
3. Create the surface before updating it. Every update needs a value. A null value deletes a named property, resets the root object or preserves an array slot as null. Review old literal nulls manually. Bind TextField values and replace `validationRegexp` with a regex check. Repeat blocking predicates on the button. Basic Text supports headings, emphasis, strong text, lists and inline code. Links and images show labels and alt text without navigation or media requests. HTML is escaped.
4. Use `runtime.a2aMetadata()` for outgoing A2A messages to the creating agent. Requests for `sendDataModel` fail unless the host sets `allowDataModel: true`. Only opt in if every field can be shared. Keep application labels and transport metadata outside the wire envelope.
5. RPC is opt-in. Register `rendererFunctions` with a catalog ID, name, explicit `allowedCallers: 'agentOnly'` or `'rendererOrAgent'`, argument and result predicates, and a `run` handler. Register separate `agentFunctions` contracts for `runtime.callAgent(surfaceId, call)`. The runtime checks correlated responses and times out after 30 seconds by default. It rejects remote privileged operations and nested calls in renderer RPC arguments. A handler may still finish locally after cancellation, so use side-effect-safe handlers. For reactive calls, declare the same function in a trusted catalog document and provide its matching `agentFunctions` contract. Set `catalogId` on the call if the surface uses a different default. Identical reactive calls share work within one surface. Use this only for cacheable reads. Explicit `callAgent` calls remain independent. Pending checks follow the core’s non-failing pending behavior. Validate the action again on the server. The host handles catalog negotiation and AG-UI transport for 1.0.
6. For rollback, stop advertising 1.0 for new sessions. Drain or restart existing sessions explicitly. Retain the matching reader for saved histories.

### Compatibility and limits

The runtime rejects wire collections above 10,000 entries or frames above 524,288 JSON values, including containers. It bounds JSON nesting and pointer depth before evaluation. Array validation stops at the first invalid element. Bound total traffic and session lifetime at the transport too. The private engine uses the compatibility API in Zod 4.6.7 with additional early termination for [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). The template parser preserves a literal `null` inside function arguments and renders a standalone null interpolation as empty text.

Register catalogs before starting a session. Late catalog additions and SDK schema generation are outside the runtime API. The standard native buttons require a trusted browser click to open a URL. A programmatic press cannot reuse a preceding gesture.

* Set `renderFallbacks: true` to render inert placeholders and receive diagnostics for unknown types and same-scope cycles. Template cycles remain invalid. The default rejects unknown components and cycles. The separate `strictMode: false` option discards the retired `createSurface.theme` field. Version and operation checks still apply.
* A host may extend Basic with `localActions`. Each entry names a fixed model `path` and a synchronous `update(current, args)` function. Validate the supplied arguments before returning the next value. Only register trusted, gesture-driven updates. These extensions are local to a runtime and unavailable to renderer RPC.

## Quick start

The examples below use the root v0.9 parser. For 1.0, see the [Angular](https://threadplane.ai/docs/angular/a2ui/getting-started/quickstart#basic-guest-form) and [React](https://threadplane.ai/docs/react/a2ui/getting-started/quickstart#basic-guest-form) guest forms.

### Parse a streaming A2UI response

```typescript
import { createA2uiMessageParser } from '@threadplane/a2ui';
import type { A2uiMessage } from '@threadplane/a2ui';

const parser = createA2uiMessageParser();

// Feed chunks as they arrive from your agent's streaming response:
function onChunk(chunk: string): void {
  const messages: A2uiMessage[] = parser.push(chunk);
  for (const msg of messages) {
    if ('createSurface' in msg) {
      console.log('New surface:', msg.createSurface.surfaceId);
    } else if ('updateComponents' in msg) {
      console.log('Components for:', msg.updateComponents.surfaceId);
    } else if ('updateDataModel' in msg) {
      console.log('Data model update at:', msg.updateDataModel.path ?? '/');
    } else if ('deleteSurface' in msg) {
      console.log('Delete surface:', msg.deleteSurface.surfaceId);
    }
  }
}
```

Each v0.9 example envelope carries `"version": "v0.9"`. The component whose `id` is `"root"` is the tree root — rendering can begin as soon as it arrives, and the tree fills in progressively.

### Resolve dynamic values against a data model

```typescript
import { resolveDynamic } from '@threadplane/a2ui';

const model = { user: { name: 'Alice' } };

// Bare literal — passes through unchanged
const label = resolveDynamic('Submit', model);
// => 'Submit'

// Path binding — resolves against the model via JSON pointer
const name = resolveDynamic({ path: '/user/name' }, model);
// => 'Alice'
```

### JSON-pointer utilities

```typescript
import { getByPointer, setByPointer, deleteByPointer } from '@threadplane/a2ui';

const model = { items: [{ id: 1 }, { id: 2 }] };

getByPointer(model, '/items/0/id');       // => 1
const updated = setByPointer(model, '/items/0/id', 99);
const removed = deleteByPointer(updated, '/items/0/id');
```

## Capabilities

### Protocol message parsing

`createA2uiMessageParser()` returns an `A2uiMessageParser` with a single `push(chunk: string): A2uiMessage[]` method. The parser is stateful — it buffers partial lines between calls and emits complete messages as JSONL lines arrive. Malformed lines and unknown envelope keys are silently skipped. A recognized operation can still pass through with a different version. Use the guarded 1.0 entry point for 1.0 streams.

```typescript
const parser = createA2uiMessageParser();
const messages = parser.push(chunk); // A2uiMessage[]
```

### Dynamic value resolution

`resolveDynamic(value, model, scope?)` resolves A2UI v0.9 dynamic values:

- Bare literals (string, number, boolean, string arrays, plain objects) — pass through unchanged.
- `{ path: string }` — looked up in `model` via JSON pointer. If an `A2uiScope` is provided, relative paths resolve against `scope.basePath` (used inside `children` templates).
- `{ call: string, args? }` — client-side function calls, executed through the registry passed as the fourth argument (`createA2uiFunctionRegistry()` provides the standard set: `formatString` with `${...}` interpolation, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`, `and`, `or`, `not`). Args resolve recursively. Without a registry, or for unknown names, calls resolve to `undefined`.

Type guards:

| Guard | Narrows to |
|---|---|
| `isPathRef(v)` | `{ path: string }` |
| `isFunctionCall(v)` | `{ call: string; args?: Record<string, unknown> }` |

### JSON-pointer utilities

Three immutable helpers operate on `Record<string, unknown>` data models:

| Function | Description |
|---|---|
| `getByPointer(model, pointer)` | Read the value at `pointer`. Returns `undefined` if the path does not exist. |
| `setByPointer(model, pointer, value)` | Return a new model with `value` written at `pointer`. |
| `deleteByPointer(model, pointer)` | Return a new model with the key at `pointer` removed. Array indices are set to `undefined`, preserving length (v0.9 rule). |

Pointers follow standard `/segment/segment` syntax. An empty pointer (`''` or `'/'`) targets the root.

### Type system

`@threadplane/a2ui` exports the complete A2UI v0.9 type vocabulary. Categories include:

- **Protocol constants** — `A2UI_WIRE_VERSION` (`'v0.9'`), `A2UI_MIME_TYPE` (`'application/a2ui+json'`), `A2UI_BASIC_CATALOG_ID`
- **Envelopes** — `A2uiMessage`, `A2uiCreateSurface`, `A2uiUpdateComponents`, `A2uiUpdateDataModel`, `A2uiDeleteSurface`
- **Components** — `A2uiComponent`, `A2uiComponentBase`, `A2uiCatalogComponent`, plus per-component shapes: `A2uiText`, `A2uiImage`, `A2uiIcon`, `A2uiVideo`, `A2uiAudioPlayer`, `A2uiRow`, `A2uiColumn`, `A2uiList`, `A2uiCard`, `A2uiTabs`, `A2uiModal`, `A2uiDivider`, `A2uiButton`, `A2uiCheckBox`, `A2uiTextField`, `A2uiDateTimeInput`, `A2uiChoicePicker`, `A2uiSlider`
- **Dynamic values** — `DynamicString`, `DynamicNumber`, `DynamicBoolean`, `DynamicStringList`, `DynamicValue`, `A2uiPathRef`, `A2uiFunctionCall`
- **Actions and checks** — `A2uiAction`, `A2uiEventAction`, `A2uiFunctionAction`, `A2uiCheck`, `A2uiCheckable`
- **Client → agent** — `A2uiActionMessage`, `A2uiErrorMessage`, `A2uiClientDataModel`, `A2uiClientCapabilities`
- **Theming** — `A2uiTheme`
- **Parser and scope** — `A2uiMessageParser`, `A2uiScope`, `A2uiChildren`

## Reliability

The root import is pure TypeScript with no runtime dependencies. The optional 1.0 entry point bundles its own private engine. To verify packed consumers locally, run `npx nx run-many -t build -p angular,react` and `node scripts/react-parity/verify-a2ui-v1.mjs` with Playwright Chromium installed.

## License

MIT. See [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md) for the Basic Catalog and bundled engine attributions.
