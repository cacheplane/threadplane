# @threadplane/a2ui

The TypeScript runtime for [Threadplane](https://github.com/cacheplane/threadplane) handles A2UI 1.0 messages, model changes, validation and actions. The same runtime powers the native Angular and React renderers.

<p align="center">
  <a href="https://www.npmjs.com/package/@threadplane/a2ui">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Fa2ui?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://opensource.org/licenses/MIT">
    <img alt="MIT" src="https://img.shields.io/badge/License-MIT-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
</p>

## Installation

```bash
npm install --save-exact @threadplane/a2ui@0.5.0-rc.11
```

Install the matching framework package for a native renderer. Import the surface from `@threadplane/angular/a2ui` or `@threadplane/react/a2ui`. React applications also import `@threadplane/react/a2ui/styles.css` once.

## A2UI Basic 1.0

The protocol package includes the 18 Basic components’ schemas, 14 functions, validation, streaming, model updates and action dispatch. The default runtime advertises Basic alone.

Create one runtime per session **and creating agent**. Never share a runtime across agents. An edit updates the local model. An action or function message calls `send`. The host owns transport and delivery errors.

```ts
import { basicCatalogId, createA2uiRuntime, createA2uiStream } from '@threadplane/a2ui';

const runtime = createA2uiRuntime({
  send(message, metadata) {
    // Send the strict message as application/a2ui+json.
    // Pass metadata separately through the host transport.
    console.log(message.version, Object.keys(metadata));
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

* Angular applications import `A2uiSurfaceComponent` from `@threadplane/angular/a2ui` and use `<a2ui-surface [runtime]="runtime" surfaceId="booking" />`.
* React applications import `A2uiSurface` from `@threadplane/react/a2ui` and use `<A2uiSurface runtime={runtime} surfaceId="booking" />`. Keep the runtime stable across renders. Use the existing `@threadplane/react/a2ui/styles.css` and theme imports.
* The default A2UI theme follows the system color scheme. Set `data-theme="light"` or `data-theme="dark"` on a wrapper to select Threadplane navy or yellow actions. Existing Material stylesheets and CSS variable overrides remain available.
* Use `catalog` for Basic overrides. For a trusted extension register its document in the runtime's `catalogs` array and pass a view map such as `{ [document.catalogId]: { Slider: MySlider } }` to the surface's `catalogs` input or prop. Specify `@catalogId` on components outside the surface default. A missing extension view stays inert even if Basic has a component with that name. No catalog URL is fetched.
* React views receive `node` and `renderSlot(name)`. Angular views receive `node` and `spec` as signal inputs. Render each child in `node().slots[name]` through `<render-element [elementKey]="child.key" [spec]="spec()" />`. Declare writable fields on the runtime with `writableFields: { [document.catalogId]: { Slider: ['value', 'endValue'] } }`. Omitted component types allow only `value`. Use `node.canEdit(field)` and `node.write(field, value)` for independent writable bindings. Invoke `node.press()` for the component's action.
* Read `runtime.surface(id)` for the current view and `runtime.model(id)` for a detached model copy. Call `runtime.dispose()` on session end or source replacement. For history, create a separate runtime with `readOnly: true`. Never replay an effectful stream into a live session. Invalid frames throw. The JSONL reader stops after a malformed or oversized line (default limit 1,048,576 UTF-16 code units).

## Experimental Foundation

Foundation is experimental and pinned to **v1.0.0-alpha.12**. It adds 26 components and 31 functions. Basic remains available. Enable Foundation only in sessions that can render it.

```ts
import { createA2uiRuntime } from '@threadplane/a2ui';
import { foundationCatalogId } from '@threadplane/a2ui/foundation';
import { experimentalFoundation } from '@threadplane/react/a2ui/foundation';
import '@threadplane/react/a2ui/styles.css';
import '@threadplane/react/a2ui/foundation/styles.css';

const extension = experimentalFoundation();
const runtime = createA2uiRuntime({ ...extension.runtime, send: console.log });
runtime.apply({
  version: '1.0',
  createSurface: {
    surfaceId: 'preferences',
    catalogId: foundationCatalogId,
    components: [{ id: 'root', component: 'Switch', label: 'Alerts',
                   checked: { '@path': '/alerts' } }],
    dataModel: { alerts: false }
  }
});
```

Pass `catalogs={extension.catalogs}` to the React surface. Angular uses `experimentalFoundation` from `@threadplane/angular/a2ui/foundation` and `[catalogs]="extension.catalogs"`. Angular includes the control styles. For chat, pass the extension to `a2uiRenderer(extension)` or spread it onto `A2uiMessageSurfaces`. Keep that object stable for the session.

Load Material Symbols Outlined for built-in icon names. To supply your own paths, use Angular’s `FOUNDATION_ICONS` token or React’s `FoundationIcons` context. Specify `@catalogId` when mixing catalogs. A name shared by two catalogs, such as Slider, resolves against its own catalog. Override just that view with `experimentalFoundation({ Slider: MySlider })`.

Foundation’s `setValue`, `adjustValue` and `toggleValue` can modify model fields from a trusted user action. Keep authorization and secrets outside the surface model.

## Migration from 0.9 and 0.9.1

**Breaking change.** The root entry points now require `version: "1.0"` on every frame. The existing 1.0 subpaths remain available. Old or unversioned chat messages render an inactive notice. Regenerate them from their source data if they need to be interactive.

Use `a2uiRendererCapabilities()` or `runtime.capabilities` as the `a2uiRendererCapabilities` option on LangGraph and AG-UI sessions. The Python state key is `a2ui_renderer_capabilities`. Read `caps["1.0"]["supportedCatalogIds"]`. The capability object does not contain executable inline catalogs. Use `event.userMessage` for transcript labels and CSS for host theming.

1. Configure the producer explicitly or pass version-keyed capabilities to `negotiateA2ui`. It returns `1.0` only when the peer advertises the 1.0 Basic catalog, otherwise `undefined`. Never switch an active surface's version, infer from prop names or retry by translating a failed frame.
2. Run `inspectA2ui(frame)` locally for migration hints. Review component IDs, collisions and references in child lists, tabs, modals and templates. Convert bindings only in dynamic positions. Keep `updateDataModel.path`, template paths and ordinary application data intact. Use `@accessibility`, `@checks`, `@catalogId` and `@metadata` for component mixins. Escape a literal leading `@` with `@@` in evaluated dictionaries. To check whether a whole finished message draws, run `inspectA2uiMessage(source)`.
3. Create the surface before updating it. Every update needs a value. A null value deletes a named property, resets the root object or preserves an array slot as null. Review old literal nulls manually. Bind TextField values and replace `validationRegexp` with a regex check. Repeat blocking predicates on the button. Basic Text supports headings, emphasis, strong text, lists and inline code. Links and images show labels and alt text without navigation or media requests. HTML is escaped.
4. Use `runtime.a2aMetadata()` for outgoing A2A messages to the creating agent. Requests for `sendDataModel` fail unless the host sets `allowDataModel: true`. Only opt in if every field can be shared. Pass transport metadata separately from the action frame.
5. RPC is opt-in. Register `rendererFunctions` with a catalog ID, name, explicit `allowedCallers: 'agentOnly'` or `'rendererOrAgent'`, argument and result predicates, and a `run` handler. Register separate `agentFunctions` contracts for `runtime.callAgent(surfaceId, call)`. The runtime checks correlated responses and times out after 30 seconds by default. It rejects remote privileged operations and nested calls in renderer RPC arguments. A handler may still finish locally after cancellation, so use side-effect-safe handlers. For reactive calls, declare the same function in a trusted catalog document and provide its matching `agentFunctions` contract. Set `catalogId` on the call if the surface uses a different default. Identical reactive calls share work within one surface. Use this only for cacheable reads. Explicit `callAgent` calls remain independent. Pending checks follow the core’s non-failing pending behavior. Validate the action again on the server. The host handles catalog negotiation and AG-UI transport for 1.0.

## License

MIT. See [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md) for the catalog and bundled engine attributions.
