# @threadplane/angular/render

The generative-UI render engine of [Threadplane](https://github.com/cacheplane/threadplane), the open-source thread-plane for agents. `@json-render/core`-backed: it maps a JSON spec to Angular components through a registry you define, so agent-generated UI can only render the design-system components you registered. `@threadplane/angular/chat` uses it for generative UI.

<p>
  <a href="https://www.npmjs.com/package/@threadplane/angular">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Fangular?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://angular.dev">
    <img alt="Angular 20 | 21 | 22" src="https://img.shields.io/badge/Angular-20%20%7C%2021%20%7C%2022-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="../../LICENSE">
    <img alt="MIT" src="https://img.shields.io/badge/License-MIT-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
</p>

## What it does

- Renders a JSON spec tree to Angular components via a named view registry (`<render-spec>`) or a single node (`<render-element>`).
- Registry composition utilities (`views`, `withViews`, `overrideViews`, `withoutViews`) let you build, extend, replace, and trim registries without mutation.
- Signal-based state store (`signalStateStore`) and per-component fallback support keep UI consistent during streaming.

## Install

```bash
npm install --save-exact @threadplane/angular@0.5.0-rc.10
```

**Peer dependencies:** the render engine is the `@threadplane/angular/render` entry point of `@threadplane/angular`, which declares `@angular/core ^20.0.0 || ^21.0.0 || ^22.0.0`, `@angular/common ^20.0.0 || ^21.0.0 || ^22.0.0`, `@json-render/core ^0.24.0` and the chat UI's peers.

`@json-render/core` supplies the spec types and evaluation engine that `@threadplane/angular/render` adapts to Angular.

## Quick start

**1. Define your view registry and provide it.**

```typescript
// app.config.ts
import { ApplicationConfig } from '@angular/core';
import { provideRender, provideViews, views, toRenderRegistry } from '@threadplane/angular/render';
import { CardComponent } from './card.component';
import { HeroComponent } from './hero.component';

const myRegistry = toRenderRegistry(
  views({ card: CardComponent, hero: HeroComponent })
);

export const appConfig: ApplicationConfig = {
  providers: [
    provideRender({ registry: myRegistry }),
  ],
};
```

**2. Render a spec in your component.**

```typescript
import { Component, signal } from '@angular/core';
import { RenderSpecComponent } from '@threadplane/angular/render';
import type { Spec } from '@json-render/core';

@Component({
  selector: 'app-agent-ui',
  imports: [RenderSpecComponent],
  template: `<render-spec [spec]="spec()" />`,
})
export class AgentUiComponent {
  spec = signal<Spec | null>(null);

  onAgentMessage(incoming: Spec) {
    this.spec.set(incoming);
  }
}
```

## Capabilities

With `@json-render/core` 0.24, a view can receive named child groups through `slotKeys` alongside `childKeys`. Nested repeats can read an array on the current item with `repeat: { statePath: { $item: "tasks" } }`. Pass a custom directive registry through `[directives]` or `provideRender({ directives })`. Action bindings accept a single follow-up or an ordered list of steps in `onSuccess` and `onError`.

**View registry composition** — `views(map)` creates a frozen registry. Use `withViews(base, additions)` to add new keys, `overrideViews(base, overrides)` to replace entries and `withoutViews(base, ...keys)` to remove them. Convert the result to an `AngularRegistry` with `toRenderRegistry`. Pass it to `provideRender({ registry })` or bind `[registry]` on `<render-spec>`.

**Signal state store** — `signalStateStore(initialState?)` provides a `StateStore` backed by Angular Signals, suitable for two-way bindings declared in a spec.

**DI providers** — `provideRender(config)` sets defaults for the registry, store, functions, directives and handlers. `<render-spec>` checks its `[registry]` input first, then `provideRender` and finally `provideViews`. If none supplies views, the registry is empty. Nested `<render-element>` instances use the surrounding spec's render context.

**Actions** — Declare `readonly host = injectRenderHost()` on a view. Use `host.emit('press', { seats: 2 }, $event)` in its template to override resolved parameters and let a binding with `preventDefault: true` cancel the browser event. The optional third argument stays separate from the action data. The view's `emit` input accepts the same arguments.

**Fallback** — A registered view shows `DefaultFallbackComponent` while it waits for bound values or synchronous schema validation. Set `fallback` on a `RenderViewEntry` to supply a custom placeholder. Unregistered elements render nothing.

## DevTools render report (development only)

In Angular development mode, `<a2ui-surface>` from `@threadplane/angular/a2ui`
and `<chat-generative-ui>` from `@threadplane/angular/chat` report how each spec
resolved. The UI tab in the AG-UI DevTools Chrome extension shows which
components mounted. When a surface's resolution changes, it dispatches

```ts
window.dispatchEvent(new CustomEvent('threadplane:devtools', {
  detail: { v: 1, kind: 'render', surface, seq, registry, elements, tMs },
}));
```

- `surface` is the A2UI `surfaceId`, or `'spec:' + root key` for a json-render
  spec (1–128 characters; a longer id is not reported).
- `seq` counts render reports per page from 1; `tMs` is `performance.now()`.
- `registry` lists the registry's names, at most 500.
- `elements` lists `{ key, type, state }` for every spec element, root first,
  at most 2,000. `state` is `unresolved` (no registry entry for `type`),
  `fallback` (the entry's fallback is shown because the props are not ready),
  `hidden` (it does not render: `visible` is false, an empty repeat, or it sits
  under an element that rendered no children, such as an unresolved one), or
  `mounted`.

Past the caps, extras are dropped in that order; a name, key or type longer
than 128 characters is left out rather than shortened. Changes within 50 ms
coalesce, and nothing is sent when the resolution is unchanged. Two surfaces
with the same id (two json-render specs with the same root key) share a name in
the report.

Prop values are never read or sent: the state comes from the renderer's own
mount decision, and the report carries names, keys, types and states only.
`<render-spec>` reports only when an ancestor provides the private
`ɵRENDER_DEVTOOLS` hook, which the chat components do; a spec rendered inside
another spec's view reports only through a hook provided closer to it.
Production builds remove the reporter and the element tracker (CI verifies the
bundle). The signals report's opt-out applies:
`window.__THREADPLANE_DEVTOOLS_DISABLED__ = true`.

## Reliability

Powers `@threadplane/angular/chat` generative-UI rendering in production. Patch-only `0.0.x` releases. Validated by the CI job "Library — lint / test / build" on every commit.

## Installation collection

This package includes automatic first-party installation collection, including CI.
It reports the package/version, basic execution environment, a random installation
identifier, configured Git display name and full email, and a recognized repository
hosting provider/owner when available. CI is labeled separately; install counts are
not developer counts, and Git identity is an unverified hint. A usable install email
can qualify for the generic founder hello after a linked development activation;
this does not verify email ownership, employment, or account membership. Existing
unsubscribe, reply, bounce, and suppression controls still apply.

An enabled non-CI install writes a random package-local correlation token to the
`./development-install` export. It contains no email or Git metadata and is separate
from the home installation ID. Published packages contain null; development runtime
events can carry the installed token. Production bundles remove it and do not collect
runtime events. CI alone cannot create an eligible bridge or trigger a hello.

Disabled and CI lifecycle runs first try to reset an earlier token to null. Copied or
cached packages can retain tokens: read-only packages may prevent that reset, and
skipped scripts leave existing files unchanged. A token therefore does not prove a
unique installation or developer. The independent browser opt-out below still stops
runtime transmission, including when a stale token remains.

Set `DO_NOT_TRACK=1` or `TPLANE_TELEMETRY_DISABLED=1` before installing to disable
collection before identity reads, persistence, or network. Package-manager controls
such as `--ignore-scripts` also prevent the hook from running. Installation succeeds
independently of collection, with one request and a five-second execution budget.

The random ID is stored at `~/.threadplane/installation-id` where writable; otherwise
it lasts for one invocation. Git includes, system config, and command/environment
identity overrides are not inspected. Unsupported checkout/configuration layouts,
blocked scripts or network, and reused caches can leave gaps or duplicate identities.
Raw repository URLs/names, local paths, source code, credentials, and application
content are excluded from install reports. See [Privacy](https://threadplane.ai/privacy).

## License

MIT. See [LICENSE](../../LICENSE).

## Development browser collection

Supported LangGraph/AG-UI runtime use and real JSON-render component mounts automatically
report development progress to Threadplane. Angular development mode and browser APIs are
required. Production builds, SSR, imports, and automated browsers reporting
`navigator.webdriver` are inert. Creating an agent (or a render element) in a
development-mode browser reports one session start per integration per session; milestones
are reported only when the runtime is actually used.
Reports contain package/version, integration, closed milestones, timestamps, a random
browser-origin ID, and a session with a 30-minute inactivity boundary. They exclude
prompts, messages, application state, private URLs, thread/run IDs, and credentials.
The IDs describe an origin/session, not a verified person or repository.

Set adapter `telemetry: false` to disable automatic collection; a custom sink replaces
the automatic destination while preserving its existing callbacks. Chat carries that
choice into nested JSON renderers. Standalone render supports
`provideRender({ telemetry: false })` or `<render-spec [telemetry]="false" ... />`.

For a page-wide control, call `setDevelopmentCollectionEnabled(false)` from
`@threadplane/telemetry/browser` before creating runtimes. From the browser console,
run `localStorage.setItem('THREADPLANE_TELEMETRY_DISABLED', '1')` and reload.
Node environment variables do not configure a compiled browser app.

The credential-free announcement exchange records progress before returning optional
plain-text console announcements. No click or registration is required. It has bounded
queues/retries and a three-second request deadline; collection failures do not affect
application use. A linked eligible install email can receive the generic founder hello;
runtime evidence alone does not approve a contact. See the
[telemetry controls and collection details](https://github.com/cacheplane/threadplane/tree/main/libs/telemetry#automatic-development-runtime-collection)
and [Privacy](https://threadplane.ai/privacy).
