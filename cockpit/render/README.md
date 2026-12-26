# Render cockpit browser coverage

## Interactive answers

The [Answer UI example](./answer-ui) adds a seventh render topic. It is the headless level of the experimental `@threadplane/answer-ui` package: the build packages the workspace source, and compiles three recordings (`studio`, `retreat` and `rooms`) with the packaged compiler. Each app's own bundler carries the engine and its worker.

- **React** ([main.tsx](./answer-ui/react/src/main.tsx)) reads the recording with `useAnswerUi` from `@threadplane/answer-ui/react`.
- **Angular** ([app.ts](./answer-ui/angular/src/app.ts)) reads it with `injectAnswerUi` from `@threadplane/answer-ui/angular`.
- Both draw each node with `NodeView`, a thin wrapper in [`libs/answer-ui/demo`](../../libs/answer-ui/demo) around the package's default DOM renderer (`createNodeView` in `libs/answer-ui/src/view`). That is the renderer `<AnswerUiView>` and `<tp-answer-ui-view>` use. The example mounts one view per node so that **Changed components** can show which nodes kept their identity, and it keeps its own style sheet.

A chat application needs none of this: stock chat in both frameworks runs blocks with no setup. See the [package guide](../../libs/answer-ui/README.md).

Run the following checks with Chromium installed. They exercise early edits, selective updates, charts, switching examples, worker loss, mobile layout and that the build needs no copied engine file. Both use a static preview server that the run starts and stops, without Python or API credentials. Nothing in the example makes a model request.

```sh
npx nx run-many -p cockpit-render-answer-ui-angular cockpit-render-answer-ui-react -t smoke
```

See the [playground guide](../../libs/answer-ui/DEVELOPMENT.md) for local servers, a live model connection and failure tests.

## JSON render examples

The six JSON render capabilities (`spec-rendering`, `element-rendering`, `state-management`, `registry`, `repeat-loops`, `computed-functions`) have direct Playwright browser coverage in both Angular and React, configured by each frontend's Nx `e2e` target.

The UI uses a spec picker and local samples, with no chat prompt or LLM-driven assertions. Angular streams the selected spec through the shared [StreamingSimulator](./shared/streaming-simulator.ts); React uses local [playback](./repeat-loops/react/src/playback.ts). For example, the Repeat Loops samples live in [Angular specs](./repeat-loops/angular/src/app/specs.ts) and [React specs](./repeat-loops/react/src/specs.ts).

Local UI playback does not remove the existing Angular browser harness prerequisites: all six Angular global setups call the [shared setup factory](../../libs/e2e-harness/src/global-setup-factory.ts), which unconditionally starts aimock and the Python LangGraph dev service before the Angular dev server. See the Repeat Loops [Angular setup](./repeat-loops/angular/e2e/global-setup-impl.ts) and [Playwright config](./repeat-loops/angular/e2e/playwright.config.ts). React e2e instead serves the installed static build: its [Nx target](./repeat-loops/react/project.json) depends on `build`, and its [Playwright config](./repeat-loops/react/e2e/playwright.config.ts) starts the [local static server](../../scripts/react-cockpit/serve.mjs).

Coverage varies by suite. The [Angular Repeat Loops suite](./repeat-loops/angular/e2e/r-repeat-loops.spec.ts) checks the picker, timeline, JSON pane and row addition. The [React Repeat Loops suite](./repeat-loops/react/e2e/repeat-loops.spec.ts) checks row identity across list edits, source preservation, capacity and empty recovery, playback, narrow layout and cleanup. These establish bounded browser behavior, not equal test depth across frameworks or full render parity.

Existing unit and structural coverage complements the browser suites:

- [StreamingSimulator unit tests](./shared/streaming-simulator.spec.ts) cover local Angular streaming behavior.
- [React playback unit tests](./repeat-loops/react/src/playback.spec.ts) cover the local playback owner.
- [Render matrix](./matrix.spec.ts) and [footprint](./footprint.spec.ts) tests provide structural checks.

Run a configured suite from the repository root after installing the repository dependencies and Chromium, with the Angular harness tools available for Angular runs. The [Angular project](./repeat-loops/angular/project.json) and React target above define these exact commands and their prerequisites:

```sh
npx nx e2e cockpit-render-repeat-loops-react --skip-nx-cache
npx nx e2e cockpit-render-repeat-loops-angular --skip-nx-cache
```
