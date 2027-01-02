# Working on `@threadplane/answer-ui`

Notes for contributors. They are not shipped in the npm package. The consumer guide is the [README](README.md).

The [roadmap](ROADMAP.md) explains what still blocks stable support. The [research summary](experiments.md#what-the-evidence-supports) connects the design decisions to earlier measurements and their limits.

See the [public API guide](design/README.md) for the React and Angular walkthrough at three levels: ready-made, composable and headless. For an existing agent, start with [LangGraph, AG-UI and B4.run](design/agents.md). An assistant message can interleave Markdown with up to four `answer-ui-v1` blocks. Stock chat in both frameworks runs them with no configuration: new replies by themselves, older messages after a click. Both guides list the [prototype names this replaced](design/agents.md#migrating-from-the-prototype).

Run `npx nx serve answer-ui` from the workspace root and open [the playground](http://127.0.0.1:4328/). The default view runs saved OpenAI responses locally. The question, editable JSX and running answer are the same for Angular and React. Both draw with the package's default renderer (`src/view`), the one `<AnswerUiView>` and `<tp-answer-ui-view>` use; the playground keeps its own style sheet.

**The playground never spends on its own.** Loading the page, choosing a saved example, replaying, editing the source, switching renderers, moving a control, and hiding and showing the preview all run locally and make no model request. The same holds for the [hooks page](http://127.0.0.1:4328/hooks.html) and the recording lab. A paid request starts only when you press **Generate**, **Preview change**, **Repair once** or **Check with OpenAI**, and each press makes one request.

## Try it without a key

1. Move the top of the triangle. Its shape changes while the area stays fixed. Switch renderers with the same slider position.
2. Choose **Pancakes** and press **Replay**. Change People to 5 while the compiler waits after the first element. Press **Resume rendering**. You should see 300 g of flour and 2.5 eggs.
3. Change the flour amount in the editor. Valid edits restart the preview. An incomplete edit keeps the previous working preview. **Copy** returns plain JSX. The [compiler API](REFERENCE.md#model-authored-jsx) expects a region surrounded by `:::jsx` and `:::` lines.
4. Open **Runtime details** to see which components actually changed. Hide the preview for a second and show it again to test suspension and restoration. Use [dedicated mode](http://127.0.0.1:4328/?dedicated) to compare against the compact worker pool.

### Inspect replies and compare policies

Open [DevTools](http://127.0.0.1:4328/devtools.html) in the local playground. Pick a turn and press **Replay** to compile its Markdown in the browser. The examples use simulated timing. A saved collection uses its recorded stream marks when present. Pause while a control appears, change it and resume. Choose the next turn to inspect how the historical benchmark policies interpret the locally rendered controls. Switching turns disposes the prior workers. The original reply stays unchanged.

Open a JSON answer collection from an open run to inspect final and intermediate agent decisions, original text, timing and any recorded usage or instructions. The page keeps files in memory and makes no model requests. Only open trusted recordings. The comparison reconstructs instructions using the benchmark catalog and local replay evidence. A missing final invocation contributes no proposal. A local edit cannot predict what a model would have generated.

Open one or two JSON score reports from `eval/golden.mts` or `eval/proposals.mts` for a side-by-side comparison. Only aggregate counts are displayed. Deltas require matching panel fingerprints, diagnostic conditions, run counts and denominators. Mapped groups measure agreement with labeled subjects. The edit count measures visible output changes, not factual correctness. Keep held collections out of the inspector.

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

### Composing a linked answer

For a hands-on check, run the [phone exercise](PHONE.md) with touch emulation or a real device on a private network.

Open the [reference gallery](http://127.0.0.1:4328/gallery.html) to compare the same source in Angular and React. Each pane runs independently. Filter by element or example name and share the selected example using its URL. Choose light or dark mode and use **Playback** to inspect a complete answer or a stream. **Partial** holds the first revision for inspection. **Loading** delays the first frame. **Interrupted** shows an unfinished message. **Failed** offers a local retry. **Reset** starts both panes over. All examples run locally.

When adding a tag, include a working example in [the gallery catalog](demo/gallery-data.ts). The [gallery tests](src/gallery.spec.ts) check coverage and compile all examples in the restricted runtime. Run `npx nx run answer-ui:visual` to [compare the gallery snapshots](e2e/gallery/README.md) and check keyboard navigation, touch selection and recovery in both frameworks.

Paste one of these hand-written files into the playground editor. Each uses a single block, so its controls can update several views together.

| Example | Try this |
| --- | --- |
| [Sheared pyramid](demo/answer-solid.txt) | Move the apex sideways, then rotate the solid. At height 1 the cut stays square with area 9. At height 4 it shrinks to a point. |
| [Damped spring](demo/answer-simulation.txt) | Set the decay rate to zero and scrub the displacement graph. The mass and curve use the same solution of the damped oscillator equation. |
| [Call stack](demo/answer-frames.txt) | At the base case select a waiting caller. The highlighted source line and local variables change, while the player stays on the same step. |
| [Growth rules](demo/answer-comparison.txt) | Move the shared mark between days 1 and 2 to find where the two rules diverge. Both meters use the same scale. |
| [Publishing workflow](demo/answer-diagram.txt) | Select a state to see who can read the document. Each available action follows an outgoing edge. |
| [Tide cycle](demo/answer-playback.txt) | Press Play or scrub the timeline. Each step is 15 simulated minutes. With reduced motion, Play moves one step per press. |

Run `npx nx test answer-ui --testFile=src/view/compositions.spec.ts` to compile each file as a chat message and exercise its controls in the default renderer.

## Evaluate natural questions

**Preview verification is offline.** The [existing agent](design/agents.md#keep-the-existing-tool-loop) gets core instructions and developer defaults, or selected groups from its own planner or server tools. Preparation makes no model request. The [TypeScript benchmark](eval/legacy/cli.ts) and [Python benchmark](../../examples/chat/python/scripts/answer_ui_benchmarks.py) preserve earlier policies for comparison. Keep their prompts, fixtures and flags out of application code and deployments.

Run these checks from the workspace root after [setting up the loopback workers](../../examples/answer-ui-integration/README.md). The first two verify the shared catalog and normalized TypeScript and Python preparation. The next two exercise scripted replies and the public Chat clients. Provider checks use local aimock fixtures.

```sh
npx nx run answer-ui:check-agent-catalog
node scripts/react-parity/verify-answer-ui-preparation.mjs
npx nx run answer-ui:verify-trajectories
npx nx run examples-answer-ui-integration:probe
AIMOCK_MODE=replay npx nx run examples-chat-python:verify-providers
AIMOCK_MODE=replay npx nx run examples-answer-ui-integration:verify-providers
```

`verify-trajectories` runs the same 36 open turns twice. The `node` path takes supplied decisions. The `agent` path calls the application planner once via the control agent without a receiver. Both use scripted replies, one writer per turn, zero extra selection requests and 25 checked edits. Read `plannerCalls` and writer `calls` separately. Report each path against 36 turns. This checks wiring and behavior with fixed inputs. It cannot measure inference quality.

The Python chat replay makes four fixture requests per provider. A private settings note supplies 450 miles without changing the user's words, then a Markdown search checks the tool round trip. The separate planner replay makes six fixture requests per provider and language. It checks a valid selection, malformed optional data and an Answer UI search, each with an answer. A pass checks request construction and recorded behavior. It cannot establish live model quality or authorize a deployment to share controls.

For visual review, run `ANSWER_UI_SCREENSHOTS="$PWD/output/playwright/answer-ui" npx nx run answer-ui:e2e-view`. The browser check saves the two inspectors at 320 and 720 pixels in each theme and framework. It also checks keyboard navigation, disabled controls, readout changes, contrast and overflow without requiring screenshots.

For historical comparisons in `eval/generate.mts`, freeze one catalog and one question export. Use separate outputs for each policy. `--catalog` runs the earlier rules, `--catalog --agent-intent` delegates to the answering model and `--catalog --model-intent` runs the hybrid. These are evaluator flags. The packaged CLI rejects dynamic selection. Use [the benchmark export](#replay-the-references) only with matching historical recordings.

### Follow an edit through chat

The [panel fixture](../../fixtures/generative-ui/answer-ui-trajectory.json) changes a slider before or after a typed width. The last question asks about three panels, while the UI displays two. Check that changing the order changes the answer only when the message supplied a different width.

1. Run the [shared client scenarios](demo/panel-trajectory.ts) with `npx nx test examples-chat-react --testFile=src/answer-ui-trajectory.spec.tsx` and `npx nx test examples-chat-angular --testFile=src/app/shell/demo-shell.component.spec.ts`. These demos keep edits local. Check that submissions preserve the requested mode and omit control data.
2. Run `npx nx run examples-answer-ui-integration:test --case=panel-width`. Only these local test sessions declare a verified receiver. A slider edit to 731 followed by a typed 320 gives `saidSince: 1` and 960 pixels. Reversing the order gives `saidSince: 0` and 2193 pixels. A comment about units leaves the width unchanged.
3. Run `npx nx run examples-answer-ui-integration:test --case=cube-window` to check planner delivery separately. The user types 2.25. The one-digit reply must be exactly `3`. Moving the camera or the cut stays local.

### Control evaluation costs

**Paid collection is paused.** Use the [offline checks](#evaluate-natural-questions) for this preview. The paid procedures below describe earlier experiments. Before resuming, obtain separate approval and verify the stage limits and rates against the provider’s current pricing.

Use one journal and budget for all workers in a stage. A payment-required response or explicit quota denial closes that journal to new reservations, including retries and new samples. Completed recordings still replay and existing reservations can finish. A transient rate limit alone does not close the journal. After a quota stop, reconcile the previous spend and obtain approval for a new journal with the remaining budget. Never rotate journals automatically.

Use the [offline reference check](#run-the-everyday-conversations) for rendering and interaction changes. Reuse saved answer files for scorer changes. A recorded reply cannot measure a change to the instructions the model saw.

Start offline. The Python collectors default to a dry run. Pass `--dry-run` to `eval/generate.mts` or `eval/revise.mts` for the same request count. The four collectors use the same [SQLite journal](eval/journal.mts) with Node 24. Keep it, the budget file, outputs and screenshots in a private directory outside the repository. Use absolute paths for `$JOURNAL` and `$BUDGET` across commands.

| Stage | Scope |
| --- | --- |
| `--stage local --recordings "$JOURNAL"` | Strict read-only replay without a key. Missing or interrupted requests stop the export. |
| `--stage dev` | Up to 12 open conversations. Select complete examples with `matrix.mts questions --part open --ids …` or `--area … --limit 12`. |
| `--stage candidate` | Up to 48 open conversations. Use [reach](eval/reach.mts) to identify changed selections, then expand to the affected panels. |
| `--stage release --approve-release` | Larger batches or held questions, only after explicit approval of the frozen release run. Keep held output private and use aggregate scores only. |

Every paid collection requires `--live --max-calls N --budget "$BUDGET" --recordings "$JOURNAL"` and a key. The TypeScript collectors use `OPENAI_API_KEY`. The Python collectors also support `THREADPLANE_CHAT_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` and an optional `THREADPLANE_ANTHROPIC_MODEL`. The planner uses the selected provider too.

The per-command preflight counts all turns and possible tool rounds even if some will be replayed. SDK retries are disabled. The shared ledger charges each new attempt, including manual retries, before sending. Point **every** provider, policy, stage and replicate at the same journal. The first paid command pins the budget. A new journal starts a separate budget.

| Collector | Maximum model calls per turn |
| --- | ---: |
| Direct TypeScript generation | 1 |
| TypeScript revision with a screenshot | 1 per saved reply |
| Python chat without a planner | 5 |
| Python chat with a planner | 6 |
| Python frozen comparison including the anchor and four samples | 10 |

Supply a JSON budget with positive integer fields. The following numbers illustrate the format only. Set the rates to conservative upper bounds for every model in the experiment, including the planner. One million microdollars is one US dollar.

```json
{
  "maxCalls": 30,
  "maxTokens": 300000,
  "maxCostMicros": 1000000,
  "maxOutputTokens": 1500,
  "inputMicrosPerMillion": 5000000,
  "outputMicrosPerMillion": 20000000,
  "extraInputTokens": 4096
}
```

Before each new request the collector reserves one call, the UTF-8 byte count of the request plus `extraInputTokens` for framing and image processing, and the full output limit enforced on the model. It prices both amounts at the configured rates, rounding up. Afterward it reconciles to reported tokens, counting cached inputs at the full rate. Missing, zero or inconsistent counts and interrupted attempts retain the full reservation. Set adequate headroom for provider overhead and screenshots. These are local token and cost estimates. Actual billing depends on provider accounting and current prices.

Reuse a sample ID (default `1`) and rerun with the original inputs to resume. Completed requests replay automatically across runs. A changed model, effort, endpoint, selected instructions, message history, tools or screenshot changes the key. Use a distinct `--sample` only for an independent replicate. A recorded failure replays unless you request `--retry-errors`. After confirming that an interrupted collector has stopped, `--retry-interrupted` permits another charged attempt for an unresolved request. An interrupted provider call may already have been billed. The ledger retains both attempts. See the [Python collector guide](../../examples/chat/python/README.md) for selective API recovery.

Choose a fresh output path. The exported `replies` include request keys and original usage. A replay preserves the original evidence, so use ledger totals for actual attempts across exports. A turn's `usage.estimated` marks a retained reservation. The Python timer sums recorded model latencies. Frozen samples report their own calls, and shared anchors count once in ledger totals. Use `--capture-instructions` only for open examples with reviewed system text. It includes the exact final instructions in each answer for local inspection.

Screenshot revisions record the reviewer’s model and any captured instructions alongside `reviseMs` and `revisionUsage`. The elapsed time, request keys and usage cover both passes. When a legacy draft has no usage, the combined usage is omitted. Compare revised answers separately from drafts. The revision fingerprint covers the source policy and the reviewer. Stream marks and agent plans belong to the draft.

In a frozen comparison, the turn’s `interaction`, `subjects` and `ruleMode` describe the common observation or rule when available. Check `plans` for the actual instructions selected in each arm. For example, the omitted arm can retain `interaction: "step"` for comparing pairs while its plan says `"unspecified"`.

### Score agent proposals

Use the [Python chat collector](../../examples/chat/python/scripts/answer_ui_eval.py) to compare `rules`, `semantic-tool` and `semantic`. It runs before repair and supplies no client edits. The [chat guide](../../examples/chat/python/README.md) covers the paid calls and limits. Each policy builds its own transcript from the same user messages. The two semantic policies use the same search schema. Only `semantic` calls the router before answering. For an explicit format proposal use `tool` or `planned` instead.

For the semantic comparison, export the 12 open threads with `node eval/matrix.mts questions "$OUT/questions.json" --suite everyday --part open --area semantic-intent`. They cover all three formats in each subject, follow-up changes and local searches. The [intent labels](eval/semantic-labels.json) stay with the scorer. Freeze the policy before exporting the full held set with `--part held` and no suite or area filter.

For explicit format proposals use `--suite everyday --part open --area agent-proposals`. For a smaller development panel, add `--ids signal-badge,interop-dial,template-banner,standalone-imports,gallery-grid,workshop-rotation,ribbon-kits,spinner-chances`. The other eight threads cover science and writing. After collecting two runs per policy, run the offline comparison from `libs/answer-ui`.

```sh
for policy in rules semantic-tool semantic
do
  for run in 1 2
  do
    node --import tsx eval/describe.mts "$OUT/$policy-$run.json" "$OUT/$policy-$run-desc.json"
  done
  node --import tsx eval/proposals.mts "$OUT/questions.json" \
    "$OUT/$policy-1.json" "$OUT/$policy-1-desc.json" \
    "$OUT/$policy-2.json" "$OUT/$policy-2-desc.json" > "$OUT/$policy-scores.json"
done
```

Read `golden.passedEveryRun` for the number of distinct turns passing twice. The `total` and `bySource` sections count each attempt separately. Only a proposal bound to the final answer invocation counts toward accuracy.

- **Intent.** `semantic.observed` counts answers with accepted facts. On the open panels, divide `primaryGoal`, `subjects` and `interaction` by `labeled`. Any listed primary goal is acceptable. The subjects must match as a set. The test expects one interaction even when two descriptions might be reasonable. In `inferredInteraction`, the outer keys are expected actions and the inner keys are predictions. Compare `constraints` against `constraintsLabeled` for turns with an expected set of output constraints. The held suite has no independent intent labels.
- **Capabilities.** The scorer replays each observation through the TypeScript host and checks the Python group selection. `mappedGroups` compares those groups with the groups implied by the labeled subjects. This checks agreement with that mapping. It cannot tell you which components were necessary. `changedGroups` counts planner-to-tool handoffs where the offered groups changed.
- **Presentation.** A semantic proposal leaves presentation open. Read `golden.formatConsistency` and `golden.outcomes` for the delivered result. For explicit format proposals only, adherence compares the observed format with the accepted proposal. A wrong proposal followed faithfully can fail selection alone. A correct proposal followed by a broken block fails generation. A valid answer that overrides a wrong proposal counts as rescued.

When a text field maps several unknown values to one fallback, the standard probes may miss a change. For open replies, use `await probeText(block.source, fieldLabel, values)` from [describe.mts](eval/describe.mts). Each value runs from the initial state. Record these supplemental observations separately so the baseline comparisons stay reproducible.

The `handoff` counts compare the initial planner choice and the final tool choice when both exist. The tool-using model has already seen the planner's guidance, so agreement is not independent confirmation. Check `collection` for planner errors, stopped tool calls and searches without a usable proposal. Missing or conflicting suggestions have no scorable decision. The rules benchmark has no explicit proposal. Compare its delivered format and final outcomes under `golden`.

### Measure the interaction phrase

Use `--suite everyday --part open --area interaction-evidence` for twelve three-turn conversations. Each includes an explicit request for a static answer, a request to manipulate something and a turn that leaves interaction unspecified. The six orders each occur twice. Some unspecified turns need a single result and others benefit from a working example. The [independent labels](eval/interaction-labels.json) stay with the scorer.

To test **inference**, collect normal conversations with `rules`, `semantic` and `semantic-explicit`. Compare the labels and the delivered answers separately. Only the two semantic policies report observations. Their planning and search schemas differ, so their conversations may diverge.

To test **presentation**, run the following from the repository root. The first invocation of the Python script validates the open export and prints the maximum request count. The second replays recorded calls. For an approved collection, replace `--stage local` with `--stage dev --live --max-calls 360 --budget "$BUDGET"`.

```sh
OUT=$(mktemp -d)
node libs/answer-ui/eval/matrix.mts questions "$OUT/questions.json" \
  --part open --suite everyday --area interaction-evidence
uv run --directory examples/chat/python \
  python -m scripts.answer_ui_interaction "$OUT/questions.json" "$OUT/replay"
uv run --directory examples/chat/python \
  python -m scripts.answer_ui_interaction "$OUT/questions.json" "$OUT/replay" --stage local --recordings "$JOURNAL"
node --import tsx libs/answer-ui/eval/interaction.mts "$OUT/questions.json" \
  "$OUT/replay/kept1.json" "$OUT/replay/omitted1.json" \
  "$OUT/replay/kept2.json" "$OUT/replay/omitted2.json"
```

An ordinary `semantic` conversation establishes the history. Each final invocation gets two fresh pairs of answers with the same messages, search results, goals, subjects, constraints and component instructions. The second pair reverses the call order. One condition sets the inferred action to `unspecified`, which emits no phrase. For already unspecified or absent observations the two prompts are identical. Those pairs measure variation between samples.

Both the collector and the scorer reject held questions. The scorer verifies the context digest and capabilities for each pair across repeats. A new tool request stops only that sample. Missing contexts and stopped samples count as failures. Only pairs with two usable answers enter the format comparison. Use `paired.passedEveryRun` for repeated success and `attempts.byInteraction` for per-pair comparisons. These results describe the final call given the saved history. They cannot measure effects on earlier tool decisions or whole conversations.

### Compare specialist groups

Use the same frozen conversation to test which component instructions to offer. The planner and local search establish the transcript and the original observation. One condition keeps the inferred subjects. The other maps the [independent subject labels](eval/capability-labels.json) to groups. Subjects select catalog sections without entering the prose sent to the model. Both conditions retain the original goal, interaction, constraints and presentation policy. A missing observation stays absent, even when the labeled condition offers specialist groups.

From the repository root, use all three areas below or just `capability-evidence` for 36 turns balanced across prose, examples with explanations and standalone tools. The example replays recordings. An approved collection of all three areas needs the candidate stage and up to 1,080 calls.

```sh
OUT=$(mktemp -d)
node libs/answer-ui/eval/matrix.mts questions "$OUT/questions.json" \
  --part open --suite everyday --area semantic-intent,interaction-evidence,capability-evidence
uv run --directory examples/chat/python \
  python -m scripts.answer_ui_interaction "$OUT/questions.json" "$OUT/replay" --groups --stage local --recordings "$JOURNAL"
node --import tsx libs/answer-ui/eval/groups.mts "$OUT/questions.json" \
  "$OUT/replay/inferred1.json" "$OUT/replay/labeled1.json" \
  "$OUT/replay/inferred2.json" "$OUT/replay/labeled2.json"
```

Read `byChange.same` as a check on sampling variation. Different subject keys can select identical sections. `changedExamples` counts changed offers on turns expecting a block. Its subset `addedExamples` requires a newly offered group with observable components. A pair with a missing reply counts against strict passes. Only pairs with two usable replies enter the format and component comparison.

Within each condition, `offeredTarget` and `usedTarget` count replies with at least one observable group from the labels offered or rendered, respectively. `usedAdded` counts replies displaying any newly offered group. The [component check](eval/group-usage.mts) reads successful initial frames. It cannot observe guidance alone, such as color formatting, or components revealed only by later actions. Core controls may fully answer a question. Specialist use is a diagnostic and has no weight in the golden score.

### Compare presentation guidance

The `presentation-choice` panel has 12 open conversations and 36 turns. It covers developer questions, science, math and writing. The user can ask for an explanation with an example, a standalone control or plain text, including an exact reply. For sentence completions with `completionPrefix`, the word limit applies to the new words after that opening. A reply that repeats only the opening fails.

To isolate the final instruction, replay the following from the repository root. An approved collection needs the dev stage and up to 360 calls.

```sh
OUT=$(mktemp -d)
node libs/answer-ui/eval/matrix.mts questions "$OUT/questions.json" \
  --part open --suite everyday --area presentation-choice
uv run --directory examples/chat/python \
  python -m scripts.answer_ui_interaction "$OUT/questions.json" "$OUT/replay" --presentation --stage local --recordings "$JOURNAL"
node --import tsx libs/answer-ui/eval/presentation.mts "$OUT/questions.json" \
  "$OUT/replay/free1.json" "$OUT/replay/routed1.json" \
  "$OUT/replay/free2.json" "$OUT/replay/routed2.json"
```

An ordinary `semantic` run supplies the history, local search results, intent and available component groups. The free condition lets the model choose the format. The routed condition substitutes the host's presentation instruction. Even plain mode retains the core component instructions. Some modes leave the model a choice. The scorer checks the recorded `ruleMode` against the conversation and `previousBlock`, then grades the actual answer.

Each final call gets two pairs in opposite order. No experimental answer advances the conversation. The replay simulates no control edits and stops a sample if it requests another tool. Read `total.passedEveryRun` for strict turn counts including interrupted samples. Only pairs with two usable answers contribute to `total.correctFormat`. Check each condition's repeated omissions and unwanted blocks separately.

To measure the effect across a conversation, use the [agent proposal comparison](#score-agent-proposals) with `rules`, `semantic` and `semantic-routed`. Each policy now carries its own replies and searches forward. The two semantic policies have the same planner and search schema. The routed variant applies host guidance at each answer invocation. The scorer checks the recorded modes on every invocation and counts final answers by mode in `ruleModes`.

### Run the everyday conversations

The [continuity labels](eval/continuity-labels.json) cover 31 open turns in 11 conversations. Select `--suite everyday --part open --ids callback-order,utf-count,shelf-width,sheet-yield-chat,motion-distance,chat-sound-echo,revision-length,workshop-agenda,grove-05,science-shadow-scale,science-spring-graph`. The scorer accepts multiple relationships for a request that both asks why and changes the example. Among accepted semantic observations, compare `followUpsMatched` to `followUpsObserved` for agreement and `followUpsObserved` to `followUpsLabeled` for coverage. Existing version 2 collections lack this field. No relationship is inferred from the target format.

Run `node libs/answer-ui/eval/expectations.mts open` from the workspace root before comparing policies. Conflicts include a prose target that requires an edit. Ambiguous cases include controls without an edit check and identical user histories with different targets. Review these separately. Keep the original scores and denominators. The `held` option prints totals only. The [shared follow-ups](../../fixtures/generative-ui/answer-ui-intent.json) exercise the host contract with fixed proposals and edited or unchanged controls in the Python graph. They check transport and prompt parity without measuring a model's inference accuracy.

Use `--suite everyday --part open --area intent-continuity` for eight three-turn conversations moving between explanations, controls and plain answers. A turn with `exactText` requires that value after trimming outer whitespace. Expectations stay out of the exported questions.

The [everyday suite](eval/matrix) adds 319 original conversations with 826 turns. Of these, 280 conversations have follow-ups. Each turn records what a reader needs, which earlier turns matter, the ideal format and layout, starting values, interactions and facts to verify. The model sees the user's words and the conversation so far. Keep `--suite everyday` on the export to select only the screened additions. The full matrix includes separate specialist collections.

We started with code reading, tests, UI state and data transformations. Writing and debugging code, testing, documentation and review all feature in the [Stack Overflow developer survey](https://survey.stackoverflow.co/2026/knowledge/data). For the remaining questions we sampled everyday guidance, information seeking and writing, which together account for nearly 80% of conversations in [OpenAI's usage study](https://openai.com/index/how-people-are-using-chatgpt/). These are use cases. The specific subjects below are a selection for this renderer, without a claim that they rank highest worldwide.

- In math and science, [frequent learning use](https://openai.com/index/new-ways-to-learn-math-and-science-in-chatgpt/) gives us questions that benefit from diagrams, comparisons and live controls. Test a fraction as a distance on a [number line](https://ies.ed.gov/ncee/rel/fractions-grade-6) and as pieces of equal wholes. For [distributions](https://www.amstat.org/docs/default-source/amstat-documents/gaiseiiprek-12_full.pdf), keep the observations fixed when a learner changes bin width. Check the counts independently.
- For astronomy, weather, measurements, light, sound and motion, use classroom observations and explanatory models. A change should reveal its consequence at the point of interest, following [PhET's interview findings](https://phet.colorado.edu/publications/PhET_Interviews_I.pdf). Test the same controls by keyboard using the [WAI slider pattern](https://www.w3.org/WAI/ARIA/apg/patterns/slider/).
- For writing, [transforming supplied text is common](https://cdn.openai.com/pdf/a253471f-8260-40c6-a2cc-aa93fe9f142e/economic-research-chatgpt-usage-paper.pdf). Include edits and summaries that should stay plain text alongside requests for a working checklist. Check that an owner, deadline or condition survives each rewrite.

Keep new examples appropriate for work and low risk. Use fictional inputs, ordinary local code and observations. Exclude sensitive personal information, dangerous procedures, high-stakes advice and offensive security tasks. Review the full conversation, including what a follow-up could imply in context.

### Choose a composition

The 826 turns include 420 that ask for an interaction. Three conversations pair a question about a setting the reader changed with a request for a new control. These combinations cover the needs named in the suite. The counts in `matrix.mts stats` are mentions in the authored ideals. Several elements can belong to one answer.

| Reader’s task | Compose the answer with | Check after editing |
| --- | --- | --- |
| Trace code or explain a failure | `player`, `code` with `mark` and `notes`, and `cells` or `facts` for state | A repeated line can have a different value each time. Stepping back restores it. Copy omits notes. |
| Inspect how text is encoded | `unicode` with the original string and an optional UTF-8 byte limit | Compare composed and decomposed accents. Check joined emoji as graphemes, code points and UTF-16 units. |
| Compare data transformations or handlers | A `choice` and linked tables with highlighted rows | Check empty cells separately from zero. Switch back to the original handler and compare both final values. |
| Locate a point or test a boundary | A `numberline` with named ticks, interval ends and a movable mark | Keep endpoints fixed. Test both directions from a point between steps. |
| Understand equal shares or a sum | A `strip` with equal wholes and a shared denominator, or a `numberline` for the distance from zero | Equivalent shares align. An improper fraction extends beyond one whole. |
| Explore the spread of observations | `distribution` with the original values and a bin width input, or its box plot | The count and sample stay fixed when bins change. Verify quartiles and outliers independently. |
| Relate time, motion and measurement | `motion` for position or velocity samples, linked `plot` or `svg` views for other measurements | Move through zero, the turning points and both extremes. Check signed changes and units. |
| Reuse the result | Plain copyable prose or code for a rewrite, `steps` for a working checklist | Preserve deadlines and earlier edits. Toggling one item leaves the others alone. |
| Investigate records | `lineage` for an inner join or `traces` for two recorded runs | Check for an omitted row even when totals agree. Match retries by operation, attempt and field. |
| Test a step or a rule | `equation` for linear equations in x or `counterexample` for filtering before or after taking or dropping records | Try a different valid step. Increase the maximum list length until the rules diverge. |
| Inspect a revision | `edits` for independent text changes or `regions` for host-provided images | Check the copied whitespace and repeated words. Compare different viewport sizes separately. |
| Explore a constraint | `balance` for a fixed sum or `slice` for a plane through a unit cube | Change the unknown and check that other values stay fixed. Compare the six side lengths off center. |

### Replay the references

From the workspace root on Node 24 with dependencies installed, run `npx nx run answer-ui:verify-fixtures`. It builds the local QuickJS variant and scores the [hand-written reference answers](eval/reference.mts) in memory. It needs no API key, model, registry access or private recordings.

The command reports conversations, areas, turns, blocks and edit probes. It applies `golden.mts --strict`, requires coverage of every everyday area and fails on any missing element flagged for review. Each turn that calls for interaction needs at least one edit that changes a result beyond the control itself. Several probes can exercise one turn. See the [reference tests](src/reference.spec.ts) for multi-step checks and the [local controls tests](src/local-reference.spec.ts) for examples such as changing a skip count while keeping the same list.

For the ten [local interactions](eval/reference/local.mts) and their plain-answer counterparts, export `--suite everyday --part open --area run-checks,practice,lab-checks,revision-review,text-encoding,linked-motion`. The 22 conversations contain 52 turns. The offline probes use [synthetic newsletter captures](eval/local-sources.ts) for the screenshot comparison. The first two have matching dimensions. The third tests a narrower viewport.

To save the intermediate files and render desktop and phone pictures, run these commands from `libs/answer-ui` after the fixture check.

```sh
OUT=$(mktemp -d)
node --import tsx eval/reference.mts "$OUT/open.json" "$OUT/reference.json"
node --import tsx eval/describe.mts "$OUT/reference.json" "$OUT/ref-desc.json"
node --import tsx eval/golden.mts "$OUT/open.json" "$OUT/ref-desc.json" --strict
node --import tsx eval/gallery.mts "$OUT/reference.json" "$OUT/reference-gallery"
```

To compare a model, export a small, repeatable open sample. Inspect the turn count before generating.

```sh
OUT=$(mktemp -d)
node eval/matrix.mts stats --suite everyday
node eval/matrix.mts questions "$OUT/questions.json" --suite everyday --part open \
  --ids code-reading-02,testing-07,fractions-ratios-03,data-probability-04,science-cloud-cover,editing-clarity-01
node --import tsx eval/legacy/cli.ts --catalog > "$OUT/catalog.json"
```

The [capability selection conversations](eval/matrix/programming/capability-selection.json) pair a request to explore a problem with requests for a single value, code or a standalone view. Export them separately with `--suite everyday --part open --area capability-selection`. The [paired follow-ups](eval/matrix/programming/conversation-routing.json) repeat the same final question after two different requests. Use `--suite everyday --part open --area conversation-routing` to compare each pair. The first question may ask for a test value, a demonstration, or a standalone tool.

For a change of format within the same task, export `--ids followup-empty-tags,followup-wave-spacing,followup-card-layers,followup-patch-sizes`. These four open conversations cover all six switches between prose, a standalone block and a block with an explanation. In the wave comparison, check that doubling the adjustable frequency halves its crest spacing while the 2 Hz reference stays fixed.

Freeze the catalog before collecting any answers. The generator uses up to three user turns. For a catalog with rendered rules it runs the preceding reply's complete blocks in the isolated guest and checks the enabled controls on their initial frames. Failed blocks provide no controls. Scoring edits never feed back into generation. The saved conversations measure untouched frames. The renderer tests exercise changes between messages. Ordinary generation never reads the target format or interaction rubric. When comparing catalogs, rerun the entire conversation if a selection changes. The generator records the length of the selected instructions for each turn as `instructionUnits` in UTF-16 code units. For the historical static baseline, write `node --import tsx eval/legacy/cli.ts --message` to a text file, pass that file instead and omit `--catalog`.

The loop below replays two independent samples. For an approved collection of the six open examples, replace `--stage local` with `--stage dev --live --max-calls 17 --budget "$BUDGET"` after [checking the budget](#control-evaluation-costs). It uses the playground model and effort. For the chat example's default model, use `EVAL_MODEL=gpt-6.2-sol` and omit `--effort low`. This measures first replies before the chat server's optional correction pass.

```sh
for run in 1 2
do
  EVAL_MODEL=gpt-5.4-mini node --import tsx eval/generate.mts "$OUT/questions.json" "$OUT/catalog.json" "$OUT/$run.json" --catalog --effort low --stage local --recordings "$JOURNAL" --sample "$run"
  node --import tsx eval/describe.mts "$OUT/$run.json" "$OUT/$run-desc.json"
done
node --import tsx eval/golden.mts "$OUT/questions.json" "$OUT/1-desc.json" "$OUT/2-desc.json"
node --import tsx eval/score.mts "$OUT/1.json" --quiet
node --import tsx eval/gallery.mts "$OUT/1.json" "$OUT/gallery"
node --import tsx eval/pack.mts pack "$OUT/1-desc.json" "$OUT/review"
```

Before paying for another open run, compare two frozen catalogs against saved conversations.

```sh
node --import tsx eval/reach.mts "$OUT/catalog.json" "$OUT/candidate.json" "$OUT/1.json" "$OUT/2.json"
```

The command compares the actual instructions selected at each turn using the same saved history for both catalogs. `direct` counts changes on either run. `downstreamOnly` counts later turns where the instructions match but the conversation could have changed. `replayThreads` counts whole conversations to rerun. With two matching open matrix runs, `recurring` shows how many repeated omissions and unwanted blocks the change could affect. Omit the second run to check selection alone. The counts measure which turns a change reaches. Use fresh generations and `golden.mts` to measure quality.

`passedEveryRun` counts turns meeting the format, length, execution and interaction checks in every run. For short plain-text deliverables, `maxWords` counts whitespace-separated words containing letters or digits and `maxCharacters` counts Unicode code points. Both use the trimmed reply. Missing replies count as failures. Add `--strict` to return a failing exit status on any miss. Use `kindsToReview` to find unusual compositions. A different component can meet the same need. Check each open pack against `mustBeTrue`, the initial values, every requested edit and the narrow-screen rendering. For code traces, check repeated visits to the same line and that Copy returns only the source.

The probe budget covers up to 24 edits per block. A range also gets a middle step when there is room, because a cycle can look identical at its ends. If no single edit changes a result, the remaining budget can cover successive field edits and one unambiguous submit action after typing. A changed field value or row highlight alone does not count.

To check particular programming outcomes, export `--ids code-reading-08,data-shaping-06,testing-03,ui-state-05` in an open run. After generation run `node --import tsx eval/scenarios.mts "$OUT/1.json" "$OUT/2.json"`. This exercises negative and positive offsets, label versus position, the timing of two assertions and a computed list size after mutation or replacement. It reads the selected state and the resulting values. Unrecognized layouts need manual review. These checks supplement the score and accept open runs only.

The hash of each conversation ID assigns it to the open or held set. After freezing a candidate, export with `--part held` and use only the aggregate comparator. Skip the gallery and individual review for held runs. Keep all turns of a conversation together when sampling. For the full 600 turns in 234 conversations, export with `--part held` and omit `--suite`. Two passes cost 1,200 model requests.

Four independent suites cover programming, math, science and writing. Each conversation ID hashes into the held group and stays out of the open export. Freeze the instructions before exporting each suite separately.

| Suite | Conversations | Turns |
| --- | ---: | ---: |
| `challenge` | 25 | 61 |
| `validation` | 27 | 65 |
| `acceptance` | 30 | 73 |
| `transfer` | 24 | 60 |

The transfer suite has 20 turns per format and includes all six ways a follow-up can change format. Half the conversations are about programming.

```sh
node --import tsx eval/matrix.mts questions "$OUT/held.json" --suite everyday --part held
node --import tsx eval/matrix.mts questions "$OUT/challenge.json" --suite challenge --part held
node --import tsx eval/matrix.mts questions "$OUT/validation.json" --suite validation --part held
node --import tsx eval/matrix.mts questions "$OUT/acceptance.json" --suite acceptance --part held
node --import tsx eval/matrix.mts questions "$OUT/transfer.json" --suite transfer --part held
```

Use the same generation and description commands for each export, saving each run separately. For two passes over the challenge suite, budget for 122 model requests. Compare both descriptions in one `golden.mts` invocation. A run with even one held conversation omits per-turn diagnostics. Read `coverage` for missing or rejected answers, `stages` for first turns and follow-ups and `formatMisses` for expected versus received formats. Under `interactions`, `noBlock` counts replies that omitted a required example and `unchangedBlock` counts examples where no accepted edit visibly changed the result. A missing example can also fail the format check. Use `passedEveryRun` to count successes without counting a turn twice.

For repeated runs, `formatConsistency` counts each turn once. Check `repeatedMisses` for the same wrong selection every time and `varied` for changes in either direction. An empty, missing or rejected answer in any run puts the turn in `unavailable`. A consistently correct format can still fail another check.

For turns targeting prose and a block, `mixedOmissions` counts turns where every run returned only prose. For prose-only targets, `unwantedBlocks` counts turns where every run included a block, even if the surrounding prose varied. Both group comparable turns by domain, stage, interaction requirement and previous format. Only follow-ups have a previous format.

Use `formatHistory` to compare first turns with follow-ups where the desired format stayed the same or changed. Within each group, `matchedPrevious` counts recurring misses where every run repeated its own previous answer format. It does not establish why the model made that choice.

In the output of `eval/score.mts`, keep `showedBrokenText` for comparisons across runs. For triage, `textWarnings.literalOnly` counts warnings explained by quoted strings under a second replay. A programming lesson can intentionally show `undefined`. Check `textWarnings.unresolved` for anything the replay could not explain. A literal can still be incorrect for the question.

`withIdleControl` retains the original count. `idleWarnings.tableResultsOnly` counts cases where the result changes inside the table. `idleWarnings.deferredTextResults` counts blocks where submitting two different drafts confirms the remaining flagged fields. Each draft must appear in the same separate text or metric after submission. The check replays up to two flagged text fields and three buttons outside the original 80 random edits. Check `idleWarnings.unresolved` for anything still unexplained.

### Isolate selection and generation

For the agent policy, first collect an ordinary open run with `--catalog --agent-intent`. Repeat that command twice using new output names and the same saved run. Add `--history "$OUT/1.json" --diagnose replay` on one run and `--history "$OUT/1.json" --diagnose routed` on the other. This costs two additional requests per turn plus provider retries. Each condition sees the same earlier messages and core component instructions, even on prose turns. Only the final directive changes. The routed version uses the rules benchmark's choice, including any initial control evidence. Neither version sees the expected format. Describe and score each output separately. These scores measure individual answers given a fixed history.

#### Older hybrid policy

Start with two ordinary open collections made with `--catalog --model-intent` in the loop above. Keep the catalog, model and reasoning effort fixed. For a mix of changed requirements and short readouts use `--suite everyday --part open --area control-revisions,answer-transitions`. These 24 conversations cover 62 turns, including 35 required interactions.

The following experiment replays six samples per turn. For an approved new collection, use the candidate stage with a maximum of 62 calls per invocation. For each turn, all three conditions receive the same earlier replies from the corresponding ordinary run. This prevents an earlier assisted answer from changing the context of a later comparison.

```sh
for arm in replay format capabilities
do
  for run in 1 2
  do
    EVAL_MODEL=gpt-5.4-mini node --import tsx eval/generate.mts \
      "$OUT/questions.json" "$OUT/catalog.json" "$OUT/$arm-$run.json" \
      --catalog --model-intent --effort low --diagnose "$arm" --history "$OUT/$run.json" \
      --stage local --recordings "$JOURNAL" --sample "$run"
    node --import tsx eval/describe.mts "$OUT/$arm-$run.json" "$OUT/$arm-$run-desc.json"
  done
  node --import tsx eval/golden.mts "$OUT/questions.json" "$OUT/$arm-1-desc.json" "$OUT/$arm-2-desc.json"
done
```

- `replay` repeats the ordinary decision with the saved history.
- `format` replaces just the final format guidance with the target. The original component instructions stay fixed, including when a plain reply had no JSX instructions.
- `capabilities` also names supported components from the target and enables their catalog groups. Neither condition supplies example answers, starting values or scoring criteria.

Use only complete open histories from ordinary model requests. The [diagnostic checks](eval/diagnose.ts) reject held conversations, mismatched turns and assisted histories before collection. New collections record the requested model, effort and a digest of the policy and frozen instruction file. Diagnostics check these fields when present. The scorer rejects runs with different recorded digests. Score each condition separately. Use ordinary runs for whole-thread results. A gain with supplied format estimates how much better guidance could help on that sample. An incorrect format alone cannot tell us what the model intended. For example, `answersInCode` flags likely interactive answers that arrived as text.

In `outcomes`, each turn counts once across all runs. `formatOnly` includes a missing control when the whole block was omitted. `generationOnly` includes failed execution, length violations and controls with no observable effect. `both` requires evidence of each. `unavailable` covers unusable or missing replies. `conflictingTarget` flags an interaction required on a prose-only turn. The original pass criteria and denominator still apply. Two such targets in the full held matrix currently cap the automated score at 598/600.

### Check the open follow-ups

Export the [paired questions](eval/open-language.mts) with `node --import tsx eval/open-language.mts --questions > "$OUT/pairs.json"`. Generate answers as above (eight requests per run) and score them with `node --import tsx eval/open-language.mts "$OUT/pairs-1.json" "$OUT/pairs-2.json" --strict`. Each run checks both opening schedules and four follow-ups. Review unfamiliar wording manually. The pairs distinguish a bare number from a number with units and a valid step from the name of the operation.

For camera tests, export `--suite everyday --part open --area spatial-reasoning`. Check that rotating the solid leaves the true section unchanged and that moving the plane by 0.2 in offset changes the perpendicular distance by 0.2/√3. The comparator checks format and visible interaction. To check explicitly marked decimal approximations for the keyboard question, use `node --import tsx eval/open-language.mts --travel --strict "$OUT/spatial-answers.json"`. Review symbolic answers manually.

For mixed replies, `proseOrder.afterOnly` counts required explanations that appear only after the first block. `proseOrder.checked` excludes older descriptions without order information. `proseWithInteraction` counts conflicting targets in older collections that require both plain prose and an observable block change. These diagnostics leave the established pass criteria intact.

### Run the original contract study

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
npx nx test answer-ui --maxWorkers=2
npx nx run-many -p answer-ui -t lint,build,check-package
npx nx run-many -p answer-ui -t e2e-view,e2e-browsers,e2e --parallel=1
```

Keep Vitest's file isolation enabled. The lifecycle, worker and lazy-loading tests install different module mocks. The last line needs Chromium, Firefox and WebKit from Playwright. CI runs all of these when the engine or a library it uses changes. A failed browser check leaves a picture and the page's HTML in `output/playwright/answer-ui`.
