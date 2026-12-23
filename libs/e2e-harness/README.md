# e2e-harness

Internal-only library with a repository-owned OpenAI-compatible fixture server for deterministic cockpit and example E2E suites.

NOT published. This lib is tightly coupled to repo-specific orchestration (langgraph + Angular dev server boot) and shouldn't appear in consumer-facing API surfaces.

> The `examples/chat/angular/e2e/` suite currently maintains its own inline harness copy and does not consume this lib. Cockpit per-example e2e suites are the only consumers.

## API

```typescript
// Cockpit consumers import via repo-root-relative path (no published package):
import { createGlobalSetup, submitAndWaitForResponse } from '../../../../../libs/e2e-harness/src';
```

- `createGlobalSetup(opts)` — returns a Playwright globalSetup function that boots aimock + langgraph + the named Angular dev server.
- `startAimock(opts)` also serves System One decisions at `POST /v1/systemone`. Replay reads `<fixtures>/decisions/*.json` (`{ "decisions": [{ match: { questionIds, state }, response: { status, requestId?, body } }] }`) and answers 404 on a miss; record forwards to `https://api.typesafe.ai` and writes `<recordDir>/decisions/recorded.json` without the Authorization header. Spawned backends get `TYPESAFE_BASE_URL` (the mock root) and `TYPESAFE_API_KEY`.
- `submitAndWaitForResponse(page, prompt, opts?)` — Playwright helper. Goes to a path (default `/`), sends the prompt, waits for `chat-message[data-role="assistant"][data-streaming="false"]` to attach, returns the bubble locator. Preferred over polling the "Stop generating" button for aimock-backed e2es where SSE chunks arrive in <100ms.
- `sendPromptAndWaitForInterrupt(page, prompt, opts?)` — Playwright helper for interrupt-flow specs. Sends the prompt and waits for `chat-interrupt-panel` to appear rather than waiting for the agent to go fully idle.
- `clickInterruptActionAndWaitFinal(page, label)` — Clicks an action button on the visible interrupt panel and waits for the resume continuation to finalize.

## Per-example consumer shape

```
cockpit/<product>/<example>/angular/e2e/
├── playwright.config.ts         // imports createGlobalSetup, passes app-specific opts
├── global-setup-impl.ts         // re-exports createGlobalSetup({...}) as default
├── fixtures/<example>.json
├── scripts/record-<example>.py
└── <example>.spec.ts
```

See `cockpit/langgraph/streaming/angular/e2e/` for a working example.
