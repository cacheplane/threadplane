# Working on `@threadplane/answer-ui`

Notes for contributors. They are not shipped in the npm package. The consumer guide is the [README](README.md).

The [roadmap](ROADMAP.md) explains what still blocks an experimental release. The [research summary](experiments.md#what-the-evidence-supports) connects the design decisions to earlier measurements and their limits.

See the [public API guide](design/README.md) for the React and Angular walkthrough at three levels: ready-made, composable and headless. For an existing agent, start with [LangGraph, AG-UI and B4.run](design/agents.md). An assistant message can interleave Markdown with up to four `answer-ui-v1` blocks. Stock chat in both frameworks runs them with no configuration: new replies by themselves, older messages after a click. Both guides list the [prototype names this replaced](design/agents.md#migrating-from-the-prototype).

Run `npx nx serve answer-ui` from the workspace root and open [the playground](http://127.0.0.1:4328/). The default view runs saved OpenAI responses locally. The question, editable JSX and running answer are the same for Angular and React. Both draw with the package's default renderer (`src/view`), the one `<AnswerUiView>` and `<tp-answer-ui-view>` use; the playground keeps its own style sheet.

**The playground never spends on its own.** Loading the page, choosing a saved example, replaying, editing the source, switching renderers, moving a control, and hiding and showing the preview all run locally and make no model request. The same holds for the [hooks page](http://127.0.0.1:4328/hooks.html) and the recording lab. A paid request starts only when you press **Generate**, **Preview change**, **Repair once** or **Check with OpenAI**, and each press makes one request.

## Try it without a key

1. Move the top of the triangle. Its shape changes while the area stays fixed. Switch renderers with the same slider position.
2. Choose **Pancakes** and press **Replay**. Change People to 5 while the compiler waits after the first element. Press **Resume rendering**. You should see 300 g of flour and 2.5 eggs.
3. Change the flour amount in the editor. Valid edits restart the preview. An incomplete edit keeps the previous working preview. **Copy** returns plain JSX. The [compiler API](REFERENCE.md#model-authored-jsx) expects a region surrounded by `:::jsx` and `:::` lines.
4. Open **Runtime details** to see which components actually changed. Hide the preview for a second and show it again to test suspension and restoration. Use [dedicated mode](http://127.0.0.1:4328/?dedicated) to compare against the compact worker pool.

## Generate and review

The key stays on the server. Set `OPENAI_API_KEY` in the environment of the dev server process, or put it in the workspace `.env`. A worktree, which has no `.env` of its own, can point at one: `THREADPLANE_OPENAI_ENV_FILE=/absolute/path/to/.env npx nx serve answer-ui`. Never put the key in browser code, a URL or a committed file. Without a key the saved examples still work, and a paid button reports that the key is missing. Use the exact loopback address. The local endpoint checks the host, origin and remote address, admits one stream at a time and times out after 45 seconds. Keep it local.

**Generate** sends the question and [language instructions](server/profile.ts) to OpenAI. Each request incurs API usage. Generation uses `gpt-5.4-mini`, low reasoning effort, up to 4,000 output tokens and no SDK retries. **Pause after the first component** delays installing later revisions while text continues to arrive. **Stop** cancels the request.

### Continue an answer

Try **Pancakes**, adjust the number of people, then ask “How much milk do I need if the original recipe uses 300 ml?” under the preview. **Preview change** sends one paid request with the original question, up to four recent accepted follow-ups, your new question, the current source, displayed text and control values. Remove private data first. The snapshot reflects the moment you ask. You can still use the original while the proposal runs.

Try **Show original** and **Show change**. **Apply change** keeps the new answer at the settings you tried. **Keep original** discards the proposal and leaves your question available to edit. Only accepted follow-ups enter the history. **Undo last change** resumes the previous answer with its control values and question history. The playground holds one suspended answer in memory and releases its worker lease. When no checkpoint is available, **Restore previous source** reopens the previous draft instead. Editing the source clears the undo, and generating a new answer, choosing a saved example or reloading the page starts a new conversation. History is held in memory in this tab.

### Check and repair

Check the initial values, both ends of each range, units and totals. A working slider can still show an incorrect formula. The playground flags some displayed nonfinite results and expressions that look like source. These are review hints. Use **Give feedback** to describe a wrong result. Compiler and runtime failures also offer feedback when the draft is eligible. Repair and review requests include recent accepted questions.

**Repair once** sends the question, current source (up to 16,384 characters), diagnostic and any feedback in one additional request. Remove private data before sending. The original stays interactive while a separate QuickJS session prepares the repair. Stopping the request or a failed repair leaves the original in place.

Use **Show original** and **Show repair** to compare the source and try each preview. They have independent state. Clocks can keep running in both while the preview is visible. **Use original setting** copies one value into the proposal through its normal input handler. It's offered only for enabled ranges and checkboxes with a unique matching label, type and bounds. Check that the label still means the same thing. No clicks, hidden state or effects are copied.

**Keep original** discards the proposal. **Apply repair** keeps the proposed answer with the values you tried and suspends the old session for one undo. Editing starts a new local draft. No repair runs automatically in the playground. The static build has no model endpoint.

**Review answer** is optional. Expand it below the preview and select **Check with OpenAI** for one paid request. It sends the question, text results, button captions and input labels and values at the current setting. The reviewer receives neither the source nor the drawing. Pause any animation that changes the text first. When the question, source or displayed values change, the panel discards outdated findings. Cancellation may still incur usage.

A finding quotes an existing result and suggests a counterexample. Verify it independently. **Use as feedback** copies the finding into an editable field. It sends nothing until you choose **Repair once**. Check repaired answers again, especially at equality and the ends of sliders. The reviewer can miss mistakes, flag valid rounding and overlook visual errors.

## Programming model

Threadplane JSX 1 targets a **subset of ECMAScript 2020 plus JSX**. The [policy](src/hook-policy.ts) emits only recognized syntax and renamed identifiers. The [streaming compiler](src/jsx.ts) installs a revision for each complete direct child of the outer stack. Earlier pure functions can be called in calculations and components. Only `Answer` owns state and effects. Effect Atom tracks formula reads. A QuickJS guest in a worker evaluates the code. The host validates bounded display data before rendering. Keep the host free of dynamic code evaluation.

See the [package guide](README.md) and its [reference](REFERENCE.md) for the supported language, primitive props, lifecycle and renderer APIs. The [experiment archive](experiments.md) covers earlier controls, chat integrations, browser checks, benchmarks and [failure tests](e2e/pool.ts). The original [recording lab](http://127.0.0.1:4328/recordings.html) and [regression fixtures](http://127.0.0.1:4328/?fixtures) remain available separately.

## Evaluate natural questions

Run from the workspace root. First collection makes **42 paid requests** across the [original seven questions and seven additional questions](e2e/questions.ts), three rounds each. Use `pilot` instead of `current` for one round of the original seven. The legacy four-condition study uses a different request count, so set the profile explicitly.

```sh
export EXPERIMENT_PROFILE=current
EXPERIMENT_PHASE=first npx nx run answer-ui:experiment-contract
# Set this to the directory printed by collection.
export EXPERIMENT_DIR=/absolute/path/to/output/playwright/contract-XXXXXX
EXPERIMENT_PHASE=score npx nx run answer-ui:experiment-contract
# Optional paid phase, one request per eligible failure.
EXPERIMENT_PHASE=repair npx nx run answer-ui:experiment-contract
EXPERIMENT_PHASE=score npx nx run answer-ui:experiment-contract
```

Offline scoring replays the saved deltas in QuickJS. It checks compilation, installation and independent interactions from the initial checkpoint. It separately probes range endpoints, reports warnings and records each repair alongside the first answer. The repair phase uses complete source and offline diagnostics. Playground failures can have less context. Check `totals.json` and the individual `.score.json` files. A pass measures execution. Read the generated explanations and compare results with independent calculations before judging usefulness.

### Review an evaluation batch

For a single round across all 14 questions, use `EXPERIMENT_PROFILE=check`. This makes 14 paid generation requests during `first`. A review uses up to five saved output snapshots per answer including selected edits and range limits. Answers failing execution or lacking text are skipped. Each eligible answer costs one additional model request. No automatic model review occurs during offline scoring.

```sh
export EXPERIMENT_PROFILE=check
unset EXPERIMENT_DIR
EXPERIMENT_PHASE=first npx nx run answer-ui:experiment-contract
export EXPERIMENT_DIR=/absolute/path/printed/by/collection
EXPERIMENT_PHASE=score npx nx run answer-ui:experiment-contract
EXPERIMENT_PHASE=review npx nx run answer-ui:experiment-contract
EXPERIMENT_PHASE=score npx nx run answer-ui:experiment-contract
```

Inspect `review-summary.json` and the cited lines in each `.review.json`. A finding is advisory. A technical pass can still have a failed range check or a questionable result. Missing or stale reviews are never recorded as a clean verdict.

To target specific cases, pass a comma-separated list of exact identifiers in `REVIEW_IDS` on the review or repair command. Only `check` mode with an explicit selection will send an executable answer for a semantic repair. Without a selection the repair phase targets only ordinary execution failures. Use `REVIEW_REPAIRS=1` on a separate review to check repaired answers. Each selected repair or review costs one request. An attempt marker prevents resending a request on resume. The same model currently generates and reviews, so check the quoted claims yourself.

```sh
REVIEW_IDS=pace-1-current,probability-1-current EXPERIMENT_PHASE=repair npx nx run answer-ui:experiment-contract
REVIEW_REPAIRS=1 EXPERIMENT_PHASE=review npx nx run answer-ui:experiment-contract
EXPERIMENT_PHASE=score npx nx run answer-ui:experiment-contract
```

## Verification

```sh
npx nx test answer-ui --maxWorkers=1 --isolate=false
npx nx run-many -p answer-ui -t lint,build,check-package
npx nx run-many -p answer-ui -t e2e-view,e2e-browsers,e2e --parallel=1
```

The last line needs Chromium, Firefox and WebKit from Playwright. CI runs all of these when the engine or a library it uses changes. A failed browser check leaves a picture and the page's HTML in `output/playwright/answer-ui`.
