# examples-chat-angular e2e

Cross-stack E2E harness for the chat example. A repository-owned fixture server provides deterministic OpenAI-compatible responses; the Python LangGraph dev server is launched with `OPENAI_BASE_URL` pointed at it; Playwright drives the Angular `/embed` route in real Chromium.

## Run the suite

```
npx nx e2e examples-chat-angular
```

Replay-only. No `OPENAI_API_KEY` needed. Reads committed fixtures from `fixtures/`.

## Check tool calls and plain replies

Run `AIMOCK_MODE=replay npx playwright test --config examples/chat/angular/e2e/playwright.config.ts --grep @drift` from the workspace root. The approval and research cases require the requested tool. The companion cases in `missing-tool-calls.spec.ts` replay a plain response and send another turn. They fail if the UI invents an approval or delegation.

For existing recordings, `npx nx run examples-chat-angular:drift` compares `e2e/.aimock-recordings` with committed fixtures. A title, a tool selection and the answer after an interrupt can all have the same prompt. The report uses request selectors to distinguish repeated steps. Review `ambiguous` groups by hand when a recording lacks the selectors to pair them. The report cannot establish how often a live model will call a tool.

## Layout

- `aimock-runner.ts` — programmatic boot of the mock server.
- `fixtures/` — committed JSON fixtures keyed by scenario name.
- `playwright.config.ts` — Playwright config with globalSetup that boots aimock + LangGraph + Angular dev server.
- `initial-render.spec.ts` — checklist pre-flight browser hygiene and welcome-state render.
- `send-receive.spec.ts` — basic deterministic send/receive and stream completion.
- `stop-streaming.spec.ts` — skipped harness pilot for stop-button abort behavior.
- `markdown-surfaces.spec.ts` — final-state markdown matrix.
- `regenerate.spec.ts` — regenerate replacement and server-state invariants.
- `mode-routing.spec.ts` — embed/popup/sidebar routing and cross-mode persistence.
- `model-picker.spec.ts` — model picker persistence and backend state.
- `debug-devtools.spec.ts` — chat-debug accessibility plus sidebar coexistence.
- `control-palette.spec.ts` — palette default/collapsed state and route controls.
- `color-scheme.spec.ts` — light/dark persistence and A2UI theme sync.
- `keyboard-accessibility.spec.ts` — keyboard send/newline, Escape, and core button names.
- `error-handling.spec.ts` — network-failure alert and recovery.
- `lifecycle.spec.ts` — reload reconnect, new conversation, welcome suggestion submit.
- `browser-hygiene.spec.ts` — pilot automation for repeated mode-switch hygiene.
- `visual-polish.spec.ts` — responsive overflow checks at checklist widths.
- `a2ui-single-bubble.spec.ts`, `interrupt-approval.spec.ts`, `research-subagent.spec.ts` — capability smoke coverage for GenUI, HITL, and subagents.
- `generative-ui-coexistence.spec.ts` — one conversation with an A2UI form, a JSON Render dashboard and an Answer UI simulator: all three stay interactive, the form's button sends exactly one action turn, all three survive a reload and a popup remount with no model request, and the simulator is inert code when its answer is not authorized. A second test checks the dashboard's "delayed only" filter: the on-time rows leave the same surface and return when it is unchecked, with no request to the graph or a model.
- `answer-ui-blocks.spec.ts` — two Answer UI blocks in one message keep independent state, take input while the answer is still streaming, and are left out of Copy; a block that does not compile shows the labelled fallback and leaves its neighbor usable; one the graph corrects comes back without disturbing the others.
- `answer-ui-regenerate.spec.ts` — a regenerated Answer UI answer comes back as controls, on a first turn and after a turn in another format; one asked for in another format stays code.

Specs that prove a step asked no model anything read the fixture server's
journal through `modelRequestCount()` in `test-helpers.ts`. Global setup
exports the server's address as `EXAMPLES_CHAT_AIMOCK_URL`. The journal keeps
its newest 1000 requests, so the helper throws once it is full instead of
reporting a count that can no longer change.

The fixtures in `fixtures/generative-ui.json` hold Answer UI programs.
Two blocks are refused on purpose: the tip splitter, and the cruising speed
block, whose correction is a fixture of its own. Check an edited answer with
`node dist/libs/answer-ui/cli.js check-message <file>` after
`npx nx run answer-ui:build`.

## Checklist coverage

The suite mirrors `examples/chat/smoke/CHECKLIST.md` by section. Items that
need live-model semantics or visual judgment stay represented by deterministic
proxies here and by the smoke checklist for manual release validation. The
browser-hygiene coverage has graduated into CI-grade assertions using Chromium
performance metrics and repeated route churn. The remaining skipped pilot is
stop-streaming, which needs the harness to expose an in-flight stream state
reliably enough for deterministic abort assertions.

## Env vars

- `AIMOCK_FIXTURE` — path to the fixture JSON file. Defaults per-test.
