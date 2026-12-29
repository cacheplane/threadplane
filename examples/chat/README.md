# LangGraph chat in React and Angular

For a side-by-side comparison, use [native conversations](native). Both clients
can reopen the same saved trip and stream a follow-up from the same Python graph.

## React quick start

Use Node 22, npm 10 and uv on macOS or Linux. From the repository root,
run `npm ci` and [configure OpenAI or Anthropic](python/README.md#run-live-chat)
in `examples/chat/python/.env`. Then run

```sh
npx nx run examples-chat:serve-react
```

Open [React](http://127.0.0.1:4301/) and choose **New**. Ask for a day in
Paris, then send a follow-up with **Send** or Ctrl/⌘+Enter. Reload to
restore the conversation. The first start builds the local packages.
Use the [side navigation layout](http://127.0.0.1:4301/?presentation=sidenav)
on a small screen to leave more room for messages.

The command also starts LangGraph on port 2024. To add Angular, follow
the [native Angular setup](native#setup-and-commands) in a second terminal
using that same backend. For a [browser check without a key](../README.md#verify-react-locally),
stop both servers first.

## React generative UI

[`react`](react) is a small stock `<Chat>` app on the same graph. One
conversation holds an A2UI form, a JSON Render dashboard and an Answer
UI simulator, chosen per turn with the same preference the Angular planner
sends.

## Angular trip planner

Full-stack demo of `@threadplane/angular/chat` against a LangGraph backend.
It's a trip planner with three chat compositions (embed, popup, sidebar),
all in one page and switchable from a floating control palette.

Here's what it exercises:

- Streaming markdown, reasoning, regenerate and stop
- Server tools with citations, and client tools that run in the browser
- Interrupts with an approval panel
- Generative UI in three formats, chosen per turn: A2UI 1.0 chat surfaces,
  json-render specs and Answer UI blocks
- A research subagent
- Thread history and projects
- A model picker, a reasoning effort picker, themes and the debug panel

This example serves two audiences:

- **External users** learning the framework — clone, run, see the
  major surfaces work end-to-end in five minutes.
- **Internal release validators** — run the smoke generator after a
  publish to confirm the published packages still behave correctly in
  a clean consumer.

## Quick start (5 minutes)

```bash
# 1. Clone & install workspace deps
git clone https://github.com/cacheplane/threadplane.git
cd threadplane
npm ci

# 2. Configure the backend
cp examples/chat/python/.env.example examples/chat/python/.env
# In .env, set THREADPLANE_CHAT_PROVIDER and the key for that provider.

# 3. Sync python deps
(cd examples/chat/python && uv sync)

# 4. Start everything (Angular on :4200, Python on :2024)
npx nx run examples-chat:serve
```

Open http://localhost:4200, click a welcome suggestion, and watch the
response stream in. Use the floating palette top-right to switch between
embed / popup / sidebar modes and pick the generative UI mode. The model
and reasoning effort controls apply only to OpenAI. The
[Python server](python/README.md#run-live-chat) selects the Anthropic model.

App mode renders a Google Map, which needs a key.
Add `GOOGLE_MAPS_API_KEY` (and optionally `GOOGLE_MAPS_MAP_ID`) to the
repo-root `.env`; `angular/scripts/inject-env.mjs` reads it before the app
builds. Without a key the map stays off and the rest of the demo still works.

### Generative UI formats

The palette's **Gen UI** control sets the format for the next turn. The shell
sends it as `gen_ui_mode` in the run's input state, with one of `a2ui`,
`json-render` or `answer-ui`, and the graph binds the tool or adds the
instructions for that format only. Earlier answers keep the format they were
produced in, so one conversation can hold all three. Regenerating an answer
or editing a prompt sends no input state, so the shell sends the preference
as that run's metadata and the answer comes back in the format chosen now.

With **Answer UI** selected, the model writes small interactive blocks
inside its Markdown answer. Stock chat needs no setup for them and asks before
it runs a block of a reopened conversation. This demo passes its own `accepts`
instead, so that such blocks run with no click. It accepts an answer by where it
came from: the turn it sent in that mode, or the mark the graph puts on such an
answer and on its question (`additional_kwargs.generative_ui_format`), which is
what a reload reads. The question is marked before the model starts, so the finished blocks
of an answer you stopped are still there after a reload. A fenced block in any
other answer stays inert code. The rule and its limits
are in `angular/src/app/shell/answer-ui-provenance.ts`. Rendering,
reloading and editing a block never ask the model anything.

`nx build` and `nx serve` build the engine from this workspace, and the application's own bundler carries its worker and its engine.

## Architecture

```
examples/chat/
├── angular/   # Workspace-linked dev demo (Angular 21)
├── python/    # LangGraph backend (uv + langgraph dev)
├── native/    # Private React and Angular examples on the native runtime
└── smoke/     # Interactive CLI: scaffolds an npm-installed consumer
```

The Angular app (`angular/`) consumes `@threadplane/*` via workspace TS paths
(fast iteration: edit a lib, demo reloads). The Python graph (`python/`)
loops `generate → tools → generate` until the model stops calling tools,
then attaches citations and generates a thread title. The demo
sets `state.model` and `state.reasoning_effort` on every submit so the
pickers take effect without reconnecting. The app provides its agents with `provideAgent` from
`@threadplane/angular`, over sessions created by `createSession` from
`@threadplane/langgraph` (`angular/src/app/shell/demo-session.ts`). The smoke generator (`smoke/cli.mjs`) creates a
**second** consumer at `~/tmp/threadplane` (default) with `@threadplane/*` resolved
from npm — used to validate the published packages match the workspace
behavior.

Two more routes, `/hero` and `/stage`, replay recorded runs from
`angular/public/`, so they need no backend. The website's hero embeds `/hero`.

`native/` is a separate pair of contributor examples. See
[native/README.md](native/README.md).

## Working on the demo

```bash
npx nx run examples-chat:serve         # both backend + frontend
npx nx run examples-chat-angular:test  # vitest specs
npx nx run examples-chat-angular:lint
npx nx run examples-chat-python:test
```

Edit `examples/chat/angular/src/app/`. The Angular dev server reloads
on save. The Python graph reloads when `langgraph dev` notices file
changes.

To add a new welcome suggestion: edit
`examples/chat/angular/src/app/modes/welcome-suggestions.ts`. All three
modes pick it up.

## Release smoke

After publishing a new `@threadplane/*` version, validate it in a fresh
consumer:

```bash
npx nx run examples-chat-smoke:run
# Default target: ~/tmp/threadplane
# Then in another terminal:
cd examples/chat/python && uv run langgraph dev --port 2024 --no-browser
# In a third:
cd ~/tmp/threadplane && npm start
# Open http://localhost:4200, walk through CHECKLIST.md
```

The CLI captures `SMOKE_RUN.md` in the generated dir — versions, git
SHA, node/npm — so a failure can be reported with one paste.
