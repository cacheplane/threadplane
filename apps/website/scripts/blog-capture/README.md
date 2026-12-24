# Blog captures

Records real runs of the example servers for a post's figures. A figure shows
what a server sent and what the Threadplane session made of it, so neither is
written by hand.

- `graphs.py` loads a graph from `cockpit/` and swaps the OpenAI model for one
  that replies with fixed text. Nodes, checkpointers and prompts are the
  example's own.
- `langgraph.json` and `langgraph_graphs.py` serve the LangGraph examples with
  `langgraph dev`. `ag_ui_server.py` serves an AG-UI example's own
  `src/server.py`.
- `capture.mts` drives the servers with the real `createSession()` from
  `@threadplane/langgraph` and `@threadplane/ag-ui`, and writes `capture.json`
  into each post's figure folder.

Each post's `scenario.spec.ts` replays its `capture.json` through the session
and compares every value the figure shows. Nothing here runs in CI.

## Record again

From the repository root, install the examples' locked packages outside it:

```bash
export VENVS=/tmp/blog-capture-venvs
UV_PROJECT_ENVIRONMENT=$VENVS/langgraph uv sync --frozen --project cockpit/langgraph/interrupts/python
UV_PROJECT_ENVIRONMENT=$VENVS/streaming uv sync --frozen --project cockpit/ag-ui/streaming/python
UV_PROJECT_ENVIRONMENT=$VENVS/interrupts uv sync --frozen --project cockpit/ag-ui/interrupts/python
```

Start each server in its own terminal, from this folder. Each terminal needs
`export VENVS=/tmp/blog-capture-venvs` too:

```bash
LANGSMITH_TRACING=false $VENVS/langgraph/bin/langgraph dev --no-browser --no-reload --port 2126
$VENVS/streaming/bin/python ag_ui_server.py streaming 8301
$VENVS/interrupts/bin/python ag_ui_server.py interrupts 8302
```

Then record, from the repository root:

```bash
npx tsx --tsconfig tsconfig.base.json apps/website/scripts/blog-capture/capture.mts
```

IDs and times change with every recording. Pass a folder to write there
instead and compare first. `langgraph dev` leaves a `.langgraph_api/` folder
here; delete it.

## The refund placement counts

`capture-placement.py` in `figures/langgraph-approvals/` builds the refund graph
three ways and counts the refunds each one issues. It needs no server:

```bash
$VENVS/langgraph/bin/python apps/website/src/components/blog/figures/langgraph-approvals/capture-placement.py
```
