# examples/chat/smoke

Interactive CLI that scaffolds a fresh, npm-installed Angular consumer
of the canonical `examples/chat` demo. Used to validate that the
published `@threadplane/*` packages still behave correctly in a clean
external consumer.

## Run

Installation requires Node >=22.22.3 and exactly npm 11.21.3. Use the
scoped command below to run the pinned CLI without changing global npm.

```bash
bash tools/cli/setup.sh npm node examples/chat/smoke/cli.mjs
```

`--no-install` can generate a consumer with another npm version. The CLI checks
npm after the installation choice and before packing or changing the target.
The generated consumer pins `@langchain/langgraph-sdk` to `1.10.0` so the smoke
test uses the same SDK version as the workspace lockfile. Your application can
use any version in the peer range declared by `@threadplane/langgraph`.

The following direct commands also work when npm 11.21.3 is already on PATH.

```bash
npx nx run examples-chat-smoke:run
# or, equivalently:
node examples/chat/smoke/cli.mjs
```

To build a generated consumer and run the backend-free browser compatibility
smoke, include `--runtime`. It requires installation and automatically runs the
production build before launching Chromium:

```bash
bash tools/cli/setup.sh npm node examples/chat/smoke/cli.mjs --non-interactive --install --runtime
```

`--runtime` launches Chromium through the root `@playwright/test` dependency.
Install its browser locally first when needed with `npx playwright install chromium`.
Use `--runtime --port 4567` to override the runtime server’s default port of `4300`.

CI also prerenders four Chat instances with every combination of the optional
footer and welcome suggestions. To reproduce the hydration check from the
workspace root, set `target` to the installed consumer directory and run

```bash
npm --prefix "$target" run ng -- build --configuration hydration
node examples/chat/smoke/hydration.mjs "$target/dist/hydration/browser"
```

The check verifies server markup, browser errors and two sends across the
transition from the welcome screen to the transcript.

## Flow

1. Prompts for target directory (default: `~/tmp/threadplane`).
2. If the target exists, asks: refresh / update in place / cancel.
3. Resolves the latest `@threadplane/angular` version from npm and prompts for an override.
4. Copies `template/` (Angular CLI scaffold sans `src/app/`) into the target.
5. Copies `examples/chat/angular/src/app/` into the target's `src/app/`.
6. Selects exact Angular, CLI and TypeScript versions from `angular-versions.mjs` with `--angular-major 20|21|22` (default `21`).
7. Sets the `@threadplane/*` ranges and installs with strict peer resolution (`legacy-peer-deps=false`). Fresh consumers use `npm install`. In-place updates run `npm update` so npm resolves the new Angular peers together and refreshes dependencies within their declared ranges.
8. Optionally runs the production build and, with `--runtime`, checks the
   generated `/embed` page in Chromium. The runtime smoke stubs only the
   cold-start thread search and telemetry ingest API calls, so no backend is
   required.
9. Optionally runs `npm start`.
10. Drops `CHECKLIST.md` and `SMOKE_RUN.md` (capture metadata, including the selected Angular lane) in the target.

## What's in `template/`

The Angular CLI bones — `package.json`, `angular.json`, `tsconfig`s,
`src/main.ts`, `src/styles.css`, `src/index.html`, `public/favicon.ico`.
The actual app code (`src/app/`) is **not** in the template — it's
copied from the live demo at generate-time. Result: the generator's
reviewable surface is just the scaffold; the app body never drifts.

`template/package.json` names every `@threadplane/*` package the consumer
installs: `@threadplane/angular` (the one Angular provider: `provideAgent`,
`injectAgent`, the thread directory), `@threadplane/core` (the session
contract the provider and the backends share), `@threadplane/content` (a peer
of the Angular package), the backend packages `@threadplane/langgraph` and
`@threadplane/ag-ui` (each exports `createSession`), and chat, render, a2ui
and telemetry. `cli.mjs` packs and pins the same list from
`--local-dist-root`, so a package added to one must be added to the other;
`consumer-package.spec.mjs` checks that they agree.

`template/src/compatibility-probe.ts` boots a second, tiny application beside
the demo. It imports one symbol from each package and injects an agent built
by `provideFakeAgent` from `@threadplane/angular/testing`, so the runtime smoke
proves the packaged provider works in the consumer without a backend.

The placeholder `"@threadplane/angular": "*"` in `template/package.json` is a
valid semver range ("any version"); the CLI replaces it with the
explicit `^X.Y.Z` it resolved before writing. The template supplies a
direct dependency closure for the default Angular 21 scaffold, while the
generator owns the exact Angular version pins for every generated consumer.

The template overrides affected dependency versions in the Angular 20 and 21
build tools. Check `npm audit` in a fresh consumer for each supported major
when updating the pins. Remove overrides once the tools resolve patched versions
on their own. In-place updates refresh the previous scaffold's KaTeX, Zod and
`ws` pins and preserve custom versions and overrides.

## Don't run `npm install` directly in `template/`

`template/` is a template, not a runnable consumer. Use the CLI from
the workspace root.
