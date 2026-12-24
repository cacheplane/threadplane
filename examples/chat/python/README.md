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

## Generative UI format

Each run reads `gen_ui_mode` from its input state: `a2ui`, `json-render` or
`intelligent-ui`. A missing or unknown value means `a2ui`. A regenerated or
edited turn restarts from the checkpoint before its prompt and sends no input
state, so a client sends the same value as that run's metadata
(`metadata.gen_ui_mode`), and a run that carries one uses it. The graph binds the
A2UI tool or the json-render tool for those two formats. For `intelligent-ui`
it binds neither, appends the engine's message instructions to the system
prompt, and marks the answer with
`additional_kwargs["generative_ui_format"] = "intelligent-ui"` so a client can
tell, after a reload, which answers it asked for in that format. The other
tools stay bound in every format.

The instructions are a committed text file,
`src/prompts/intelligent_ui_message_instructions.txt`, because the engine is a
TypeScript package. Regenerate it after the engine's language changes:

```bash
npx nx run examples-chat-python:intelligent-ui-instructions
```

The target replaces the file only after the engine has printed the
instructions, so a failed run leaves it as it was.
`tests/test_generative_ui_routing.py` fails when the file and the engine's
`instructions --message` output differ. That test and the helper's shared
case table are smoke tests, so CI runs them.

`src/generative_ui.py` holds a local copy of `select_generative_ui_format`.
The pinned `threadplane-middleware` release does not have the helper yet;
switch to `threadplane.middleware.langgraph.select_generative_ui_format` when
a release with it is the minimum.

## Test

```bash
uv run pytest -q          # all tests
uv run pytest -q -m smoke # smoke only
```
