# examples/chat/python

The Angular and React examples share this LangGraph backend. The same graph
handles streaming replies, tools, Answer UI and thread titles on either provider.

## Setup

```bash
uv sync --locked
```

## Verify without a key

After installing the workspace dependencies, run the following from the
repository root. The Python smoke target includes the same check.

```sh
npx nx run examples-chat-python:verify-providers
```

The runner starts a local aimock server for each provider. The graph streams
two calculators, receives a follow-up after a slider edit and answers a
separate question using document search. The test checks the stream, history,
control value, tool results, citations and all four requests per provider.
The replies come from [committed fixtures](../angular/e2e/fixtures). This
checks the integration. It cannot measure a model's reasoning or availability.

The Angular and React browser suites default to OpenAI replay. To exercise
the Anthropic Messages API locally, run either command from the repository
root with the development servers stopped.

```sh
THREADPLANE_CHAT_PROVIDER=anthropic AIMOCK_MODE=replay npx nx run examples-chat-angular:e2e
THREADPLANE_CHAT_PROVIDER=anthropic AIMOCK_MODE=replay npx nx run examples-chat-react:e2e
```

Both suites load the same graph without the live `.env` file. They use
placeholder credentials and local URLs. Anthropic recording is disabled.

## Run live chat

Copy [.env.example](.env.example) to `.env` in this directory. Set the key
for the selected provider only. Keep credentials on the server.

| `THREADPLANE_CHAT_PROVIDER` | Key | Model selection |
| --- | --- | --- |
| `openai` (default) | `OPENAI_API_KEY` | The client can submit an OpenAI model and reasoning effort. |
| `anthropic` | `ANTHROPIC_API_KEY` | The server selects `THREADPLANE_ANTHROPIC_MODEL`, defaulting to `claude-haiku-5-5`. Browser model and effort preferences have no effect. |

Restart the server after changing providers. An invalid provider or missing
key fails the request. The graph never switches providers on error. For a
custom Anthropic endpoint, set `ANTHROPIC_BASE_URL` to the trusted server
origin without `/v1`. The SDK appends `/v1/messages`.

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

By default, Answer UI uses rules to choose instructions for the latest question.
Up to three recent user messages supply the topic, with at most the last
8,192 characters of each used for matching. Selection happens before the
app adds control settings. For follow-ups, the graph checks for a complete
block in the preceding assistant reply. When the client reports enabled
controls for that same Answer UI message, their kinds and a recent change
can distinguish a question about a displayed value from a request to
extend the example. The system instructions contain no control values,
labels or text from the reply. The graph appends only fixed text from
`src/prompts/answer_ui_message_instructions.json`. It reads the catalog
once per process and needs no Node process for selection. If the catalog
is missing or invalid, or the retained part of the latest question is
blank, the graph uses the full `answer_ui_message_instructions.txt` file.

Set `ANSWER_UI_INTENT=agent` on the server to skip phrase matching and let
the existing chat model choose the format while answering. This needs the
current catalog. It uses the same tool bindings and stream and adds no
classifier request. The older `model` setting retains some language rules.
Unset the variable to return to the rules benchmark.

If a trusted step already identifies what the user needs, pass a
version 2 proposal for one answer invocation. For example, a planner
can describe a request to debug two loops by comparing their iterations.

```python
from src.graph import answer_ui_run, graph

def propose(invocation_id):
    return {
        "version": 2, "turnId": prior.turn_id, "invocationId": invocation_id,
        "goals": ["debug", "compare"], "subjects": ["code"],
        "interaction": "step", "constraints": ["brief"],
    }

with answer_ui_run(proposal=propose) as plans:
    result = await graph.ainvoke(state)
```

Here `prior` belongs to this request. The server maps `code` to
`execution`, intersects the result with any host limits and adds a
short description of the user's needs. The answering model chooses
how to present the result. Inspect `plans` for the facts, the offered
groups and the deferred format decision. See the [shared contract](../../../libs/answer-ui/REFERENCE.md#pass-intent-to-the-answering-model)
for the supported keys and the older version 1 format preference.

If that same step observed a [follow-up about a previous example](../../../libs/answer-ui/REFERENCE.md#describe-a-follow-up-about-an-existing-example),
return version 3 with the same four semantic fields plus `"previousMessage": prior.reply_id`
and `"followUp": "inspect"` for a reading. Use `explain`, `modify` or `replace` for
other relationships. The graph checks the preceding marked, complete reply on
the active branch. It accepts a matching browser inventory separately and
records only the enabled control kinds and edit flag in `plans`. The graph
does not call a planner to obtain these facts.

Keep the scope open throughout
`graph.astream(...)` when streaming. The callback runs at most once.
Later tool rounds can still use groups configured with
`answer_ui_run(capabilities=[...])`. Inspect `plans` for decisions and
fallback reasons. No proposal fields are taken from the client or saved
to the conversation.

For optional local presentation guidance, set `ANSWER_UI_INTENT=agent`
and use `answer_ui_run(proposal=propose, rule_presentation=True)`.
The server replaces the deferred format instruction with a conversation
rule and keeps the selected component groups. An explicit version 1
format still wins. This option runs no classifier or planner. The example
graph can still call tools, generate a thread title or correct a failed block.

The [trajectory tests](tests/test_answer_ui_agent.py) use the same
control edits as Angular and React. Normal tests use a fake model.
For eight paid requests using the selected provider, run
`ANSWER_UI_LIVE_TRAJECTORIES=1 uv run pytest -q tests/test_answer_ui_agent.py -k live_panel_followup`
from this directory. Each policy gets identical synthetic histories.
The last question asks for a calculation absent from the display.

To compare policies on whole conversations, use the [question export](../../../libs/answer-ui/DEVELOPMENT.md#run-the-everyday-conversations).
From this directory, validate a file first. Use absolute paths for the
export and a new output file.

```sh
uv run python -m scripts.answer_ui_eval "$OUT/questions.json" "$OUT/agent-1.json" --policy agent
```

The preview counts up to five answer calls per turn for tool rounds, plus
a planner call for each planned turn. Both collectors use Node 24 for the
[shared journal, stages and budget](../../../libs/answer-ui/DEVELOPMENT.md#control-evaluation-costs).
Add `--stage local --recordings "$JOURNAL"` for strict offline replay.
Select the original provider, model and endpoint even for offline runs.
Recordings from one provider cannot satisfy requests for the other.
The evaluation scripts read exported environment variables from the shell.
For an approved experiment of up to 12 open conversations, add
`--stage dev --live --max-calls N --recordings "$JOURNAL" --budget "$BUDGET"`.
SDK retries are disabled. Use the same absolute journal path across policies
and tools. Change `--sample` for an independent repeat, and keep one export per run.

| `--policy` | How the agent answers |
| --- | --- |
| `rules` | The default question and conversation rules. |
| `agent` | The answering model chooses as it writes. |
| `tool` | An existing document search call can propose the next answer format. Otherwise the model chooses. |
| `planned` | The cockpit delegation router proposes the initial format. Subsequent searches use the same path as `tool`. |
| `semantic-tool` | Search can supply purpose, subjects, interaction and constraints. The model chooses presentation. |
| `semantic` | The router supplies those facts on the first call. Later calls can use fresh facts from search. |
| `semantic-routed` | The same planner and search steps supply facts. At each answer call the host uses the conversation rules for the presentation instruction and keeps the semantic component selection. |
| `semantic-explicit` | The same router and search steps report a nullable action. They use `static_only` for an explicit restriction on the output and `null` when the user leaves the action open. |

The [planner experiment](scripts/answer_ui_plans.py) extends the
[cockpit router](../../../cockpit/langgraph/subgraphs/python/src/delegation.py)
with a presentation field for `planned` or an intent field for `semantic`,
`semantic-routed` and `semantic-explicit`. The explicit variant maps `static_only` to
`read` and `null` to `unspecified` before submitting the same version 2
proposal to the host.
Its normal delegation decision and this field share one call. Ordinary
chat has no router, so these four experiments **add one paid request per
started turn** there. The benchmark uses only the extra field and skips
the research subgraph. Neither `tool` nor `semantic-tool` adds a planning
request or forces a search.

The collector runs the existing `generate` node with its own conversation
history. It executes only local document search. It strips intent and
presentation arguments before running search and retaining the message. Parallel
proposals must agree. Each proposal expires after one invocation.
An unsupported tool, five answer calls without a final answer, or a
reported cutoff stops that thread. Answers are recorded before correction,
citations or title generation. The [offline scoring guide](../../../libs/answer-ui/DEVELOPMENT.md#score-agent-proposals)
explains how to distinguish wrong choices from generation failures.

If an answer request failed at the API, first resolve the cause. Validate
the original export, policy, model settings and instruction snapshot
against the saved run. The dry run reports how many conversations would
be collected again.

```sh
uv run python -m scripts.answer_ui_eval "$OUT/questions.json" "$OUT/agent-1-retry.json" \
  --policy agent --retry-api-errors-from "$OUT/agent-1.json"
```

Use the same journal, sample ID, endpoint and instruction capture setting.
Before a selective retry the collector replays the whole export read-only,
including retained conversations. Missing recordings or any difference stop
the run before it can spend. A changed or superseded export cannot be merged.
To resume after interruption use the original collection command with
the same journal and a fresh output path. Only failed calls and missing
requests need new attempts during a selective retry. The other
conversations carry over unchanged, including tool stops and incomplete
answers. Keep the original scores and report any recovery separately.
Use `--retry-interrupted` only after checking
that the previous process stopped and reviewing the extra reservation.

To isolate one change in the final call, compare the
[interaction phrase](../../../libs/answer-ui/DEVELOPMENT.md#measure-the-interaction-phrase),
[offered specialist groups](../../../libs/answer-ui/DEVELOPMENT.md#compare-specialist-groups)
or [presentation guidance](../../../libs/answer-ui/DEVELOPMENT.md#compare-presentation-guidance).
Each requires Node 24 to validate the open question export. The replay
collector uses a separate output directory and never advances the
conversation with an experimental answer.

Regenerate both committed files after the engine's language changes.

```bash
npx nx run examples-chat-python:answer-ui-instructions
```

The target checks the output of `instructions --message` and
`instructions --catalog` before replacing either file. The smoke tests in
`tests/test_generative_ui_routing.py` check both files against the engine
and compare Python selection with `instructions --turns -`.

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
uv run pytest -q -m "smoke and not live_model" # offline Python smoke
```
