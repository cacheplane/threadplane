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
`answer-ui`. A missing or unknown value means `a2ui`. A regenerated or
edited turn restarts from the checkpoint before its prompt and sends no input
state, so a client sends the same value as that run's metadata
(`metadata.gen_ui_mode`), and a run that carries one uses it. The graph binds the
A2UI tool or the json-render tool for those two formats. For `answer-ui`
it binds neither, appends the engine's message instructions to the system
prompt, and marks the answer with
`additional_kwargs["generative_ui_format"] = "answer-ui"` so a client can
tell, after a reload, which answers it asked for in that format. The other
tools stay bound in every format.

A run stopped while the model writes saves nothing of its answer, so the client
saves the text it showed, without a mark. For that case a step of its own,
`mark_question`, puts the same mark on the question before `generate` starts.
An answer counts as marked when it is, or when its question is.

The instructions are a committed text file,
`src/prompts/answer_ui_message_instructions.txt`, because the engine is a
TypeScript package. Regenerate it after the engine's language changes:

```bash
npx nx run examples-chat-python:answer-ui-instructions
```

The target replaces the file only after the engine has printed the
instructions, so a failed run leaves it as it was.
`tests/test_generative_ui_routing.py` fails when the file and the engine's
`instructions --message` output differ. That test and the helper's shared
case table are smoke tests, so CI runs them.

### Correcting a block

Now and then a model writes an interactive block that the engine's compiler
refuses, or one that fails when it first runs, and that block is lost. After
an Answer UI answer the `correct_answer_ui_block` node compiles its
blocks and runs each up to its first frame. When one is refused it asks a
model once for the smallest correction of that block and writes the message
again under the same id, with only the program inside that fence changed.
This happens inside the run the person started. The browser never asks for
it, and an answer whose blocks all work costs no model call. With two refused
blocks, the first is corrected. A block the engine stops for time is left
alone, since a busy server does that to a sound one.

The check is the engine's `answer-ui correct-message` command, which
needs Node. `engine_command()` in `src/answer_ui_correction.py` looks for it
in this order:

1. `node` on the `PATH`. Without it the step is skipped.
2. `ANSWER_UI_CLI`, the path of the `cli.js` in a built
   `@threadplane/answer-ui` package (`npx nx run answer-ui:build`
   writes `dist/libs/answer-ui/cli.js`). A path with no file there
   skips the step.
3. The engine's source, in a checkout of this repository with its
   `node_modules` installed. This is what local development uses.

A deployment of this directory alone has none of these and skips the step, so
a refused block stays unavailable there. To turn it on, add Node and the
package to the image and set the variable.

The message also stays as the model wrote it when the correction is refused
too or is not a small one (a control, a label or a state is gone, or many
lines changed), when the step takes more than 20 seconds or fails, and when
the person stops the run. The command gets the message on stdin and no
environment but `PATH`.

A client sees the message replaced after it streamed, while the run is still
going. React chat draws the new text. So does a production build of Angular
chat; a development build throws unless the application provides
`STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY` as `'rebuild'`, as the Angular
example does. In both, the other blocks keep their state, and the keyboard
focus stays in the corrected block if it was there.

`src/generative_ui.py` holds a local copy of `select_generative_ui_format`.
The pinned `threadplane-middleware` release does not have the helper yet;
switch to `threadplane.middleware.langgraph.select_generative_ui_format` when
a release with it is the minimum.

## Test

```bash
uv run pytest -q          # all tests
uv run pytest -q -m smoke # smoke only
```
