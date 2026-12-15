# examples/ag-ui — Python backend

The (duplicated) chat a2ui graph served over AG-UI via `ag-ui-langgraph`.

```bash
cd examples/ag-ui/python
uv venv && uv sync
OPENAI_API_KEY=sk-... uv run uvicorn src.server:app --port 8000
```

From the repo root, `npx nx run examples-ag-ui:serve` starts this server and
the Angular app (on :4201) together. Export `OPENAI_API_KEY` first.

Don't export `AG_UI_INTERNAL_TOKEN` locally. Setting it turns on the server's
`x-internal-token` check, and the Angular dev proxy doesn't send that header,
so every `/agent` call comes back 401.

`/ok` is the health route; the agent is mounted at `/agent`. The graph is
duplicated from `examples/chat/python` (copy, don't import — standalone
examples convention); it is transport-agnostic and unchanged.
