# examples/ag-ui — Python backend

The AG-UI server uses `ag-ui-langgraph`. In A2UI mode, the agent sends A2UI 1.0 envelopes to the Angular chat renderer. The schema prompt lives in [a2ui_v1.py](src/schemas/a2ui_v1.py).

```bash
cd examples/ag-ui/python
uv venv && uv sync
OPENAI_API_KEY=sk-... uv run uvicorn src.server:app --port 8000
```

From the repo root, export `OPENAI_API_KEY` and choose [React or Angular](../README.md).
Run `npx nx run examples-ag-ui:serve-react` for React on port 4303 or
`npx nx run examples-ag-ui:serve` for Angular on port 4201. Both start this server.

Don't export `AG_UI_INTERNAL_TOKEN` locally. Setting it turns on the server's
`x-internal-token` check, and the shared dev proxy doesn't send that header,
so every `/agent` call comes back 401.

`/ok` is the health route; the agent is mounted at `/agent`. The graph is
duplicated from `examples/chat/python` (copy, don't import — standalone
examples convention); it is transport-agnostic and unchanged.
