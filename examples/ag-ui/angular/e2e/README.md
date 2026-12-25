# examples-ag-ui-angular e2e

Cross-stack E2E harness for the AG-UI example. A repository-owned fixture server provides deterministic OpenAI-compatible responses; the Python AG-UI backend (`uvicorn src.server:app`) is launched with `OPENAI_BASE_URL` pointed at it; Playwright drives the Angular `/embed` route in real Chromium.

The chat and AG-UI suites share a fixture server that mocks the LLM provider. The AG-UI suite runs uvicorn on `:8000` and the Angular dev server on `:4201`.

## Run the suite

```
npx nx e2e examples-ag-ui-angular
```

Replay-only. No `OPENAI_API_KEY` needed. Reads this suite’s committed fixtures from `fixtures/`.

## Layout

- `aimock-runner.ts` — programmatic boot of the mock server.
- `fixtures/` — committed JSON fixtures keyed by scenario name.
- `playwright.config.ts` — Playwright config with globalSetup that boots aimock + the AG-UI uvicorn backend + the Angular dev server.
- `global-setup.ts` — boots aimock (`:0`), uvicorn AG-UI backend (`:8000`, `OPENAI_BASE_URL` → aimock), and `nx serve examples-ag-ui-angular` (`:4201`); waits on `/ok` and `/` respectively.
- `global-teardown.ts` — SIGTERMs the angular + backend children and stops aimock.
- `test-helpers.ts` — resets demo storage, tracks browser errors and sends prompts. It also re-exports `openChatDevtools` and `closeChatDevtools` for shells that include `chat-debug`. The default AG-UI shell omits that panel.

## Env vars

- `AIMOCK_FIXTURE` — path to a single fixture JSON file (relative to `e2e/`). Defaults to the whole `fixtures/` directory.
