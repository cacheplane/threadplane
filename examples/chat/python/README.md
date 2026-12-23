# examples/chat/python

Tiny LangGraph backend for the canonical `@threadplane/angular/chat` demo. Single-node
graph that streams from a `ChatOpenAI` model selected by the client.

## Setup

```bash
cp .env.example .env
# Edit .env to add your OPENAI_API_KEY

uv sync
```

## Run

```bash
uv run langgraph dev --port 2024 --no-browser
```

Or from the repo root: `npx nx run examples-chat-python:serve`.

## A2UI catalogs

The graph defaults to A2UI 1.0 Basic. The hero registers the experimental
Foundation catalog with `experimentalFoundation()` and passes its renderer
capabilities to the LangGraph session. When the current input advertises the
Foundation catalog in `a2ui_renderer_capabilities["1.0"].supportedCatalogIds`,
the graph prompts for Foundation and checks the catalog before publishing.
This preference belongs to the current renderer and expires at the end of the run.

## Test

```bash
uv run pytest -q          # all tests
uv run pytest -q -m smoke # smoke only
```
