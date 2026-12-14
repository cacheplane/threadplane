# Cockpit Module Contract

The `cockpit/` tree is product-first by design.

- product-first roots:
  - `cockpit/deep-agents/<capability>/<language>`
  - `cockpit/langgraph/<capability>/<language>`
- canonical identity stays aligned with the registry:
  - `product / section / topic / page / language`
- capability modules own runtime adapters and metadata
- docs-only entries stay in the shared manifest and website docs system

Every capability module should make the mapping between its product-first directory and the canonical registry identity explicit.

## E2E Coverage

Runnable cockpit Playwright specs live under `cockpit/<product>/<capability>/<angular|react>/e2e/` when the corresponding frontend project has an Nx `e2e` target with its own Playwright config and any required setup and fixtures. Consult that project's target and config for its harness and build prerequisites. Historical exploratory checks that are not wired into Nx live under `e2e/manual/` with a `.manual.ts` suffix until they are promoted to a configured target-backed suite.

## Light and Dark Themes

Opened on its own, an example follows the browser's `prefers-color-scheme` setting, so the browser or operating system appearance switches it. Angular examples also take a `?theme=light` or `?theme=dark` URL parameter, for example `http://localhost:4501/?theme=light`, which wins over the browser setting.

Inside an iframe, a host sets an Angular example's theme by posting `{ type: 'tplane:theme', theme: 'light' | 'dark' }`. The cockpit shell and the website workspace do this through `ThemedFrame`, which also answers the example's `tplane:theme-request` on load. An Angular example starts dark in an iframe until the host replies. A `tplane:theme` message always wins over the starting theme. The Angular behavior lives in `installEmbeddedTheme()` in `libs/example-layouts`, which every Angular example runs when it imports `@threadplane/example-layouts`.
