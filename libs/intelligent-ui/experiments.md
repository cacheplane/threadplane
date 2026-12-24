# Earlier experiments and regression fixtures

## What the evidence supports

**Can someone use a control before the model finishes writing the answer?** The [Pancakes replay](README.md#try-it-without-a-key) makes the question testable. Pause after the first control, change four servings to five and resume. The first ingredient totals should already show 300 g of flour and 2.5 eggs. Watch the focus and the first visible values. A final screenshot can hide a reset followed by a correction.

The [architecture review](design/generative-ui.md) explains why this belongs alongside A2UI and JSON Render. The [roadmap](ROADMAP.md) defines the evidence still needed for release. The experiments below used different builds and workloads. Compare policies within a run and repeat the measurements on the candidate.

### Why the compiler and runtime have separate jobs

The December 2026 feasibility study used Node 24.20.0 on macOS arm64 with dependencies from a local Hashbrown checkout. These were in-memory probes with no model calls.

- **Wait for complete expressions.** Babel parser 7.29.19 rejected all 74 incomplete prefixes of a 75-character JSX example, even with error recovery enabled. Adding a temporary closing tag for the outer container exposed three valid prefixes, including a complete slider at character 49. This single example motivates the [streaming compiler](src/compiler.ts). A partial callback must remain inert.
- **Keep the value and refresh the binding.** In QuickJS 0.32.0 a later calculation saw an edit from 3 to 7 and returned 21. Replaying the declaration raised a redeclaration error. A callback that captured 9 still returned 10 after the value became 14. A fresh binding returned 15. The regression to guard against is a live slider driving a stale formula. See [hook reactivity](#hook-reactivity).
- **Measure startup separately from edits.** First module instantiation took about 40 and 97 ms in two processes. In two 1,000-call runs, recalculating 100 rows and transferring the result through JSON took 0.91–2.30 ms at p95. Those timings exclude worker startup, network, rendering and paint. They cannot predict browser responsiveness.

### What changed in the browser

| Observation | Design consequence |
| --- | --- |
| In the [early slider benchmark](#early-slider-benchmark), the first revision for 20 answers took 70.0 ms with early controls and 72.0 ms with standard controls. Full startup rose from 82.0 to 94.1 ms. All programs were already available. | Measure time to useful interaction and the cost of handing off to the complete program separately. These numbers exclude the wait for model tokens. |
| In [three live examples](#live-generation-checks), the first frame arrived before the end of the stream. The print quote rendered at 725 ms and finished at 1,251 ms. | Early interaction is feasible. Three observations cannot establish model reliability or a latency target. |
| The [stock chat comparison](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md) recorded 21 workers with the always-on policy and 2 with managed workers for 20 answers. Managed mode still started each worker briefly on reload. | Keep managed workers as the chat default. Measure peak startup and steady state separately. [Pooling](#isolation-and-failures) changes which answers share a failure. |

### Tests that distinguish a useful answer from a successful render

1. Split the same source at different boundaries. Change a control while the stream pauses. Deliver a stale reply after the edit. The new formula must use the latest accepted input on its first paint, with the same control focused.
2. Interrupt, replace and reopen the answer. Verify that a late event cannot change its replacement. Scrolling back to the same mounted answer should preserve the edit. Reloading saved Markdown should restore the authored default.
3. Reject a malformed frame, terminate a worker and block Wasm loading. Check that prose and neighboring answers survive. A timeout on a busy thread cannot interrupt synchronous work on that thread. Verify termination from outside the guest and check that timers stop.
4. Compare the same unfamiliar rule with an app-defined form or dashboard. Check the arithmetic and units independently. Prefer the existing declarative option when it handles the task equally well. Record first attempts and repairs separately.

The [regression fixtures](#legacy-regression-fixtures) exercise earlier designs, including optional pooling and effects. The [API guide](design/README.md) describes the current preview surface.

## Legacy regression fixtures

Run `npx nx serve intelligent-ui` and open [the playground](http://127.0.0.1:4328/?fixtures). Switch between Angular and React in the header. Both use the same worker protocol. Add `&dedicated` to [the React URL](http://127.0.0.1:4328/hooks.html?renderer=react) to compare a dedicated worker with the default compact pool.

1. Start the [local stopwatch](demo/stopwatch.txt) and record a lap. The runtime panel shows which components changed by reference. A normal tick updates only the elapsed metric.
2. Hide the preview for a second. Wait for **suspended** and zero active clocks. Show it again. The lap list and elapsed state return, and the clock starts a fresh interval without counting hidden time.
3. Edit the source. A successful local compilation starts a fresh answer. An invalid draft leaves the last working preview available.
4. With `OPENAI_API_KEY` set on the server or in the workspace `.env`, select **Pause after the first component** and click **Generate**. You can also point `THREADPLANE_OPENAI_ENV_FILE` at a local env file before starting the server. Generate sends the prompt to OpenAI and incurs usage. Edit the controls, then resume rendering. Source keeps streaming while later component installations wait.

Choose **Savings** for a [saved OpenAI response](demo/savings.txt). Drag the deposit slider. Five of six components should retain their references. Press **Add** to update just the saved amount and chart. The unchanged button reads the current deposit on every press.

The inspector uses one-based component positions and reports the latest worker operation. Try these examples to see when a calculation runs and which components actually change.

- [Projection](demo/projection.txt) has a conditional formula. With future deposits disabled, dragging the slider evaluates zero of two formulas. Turn deposits on, drag again and both the forecast and the chart follow the slider. Turn them off to drop that dependency.
- [Scoreboard](demo/score.txt) stores a bounded point history. Score twice for Home. On the second point the buttons check their disabled expressions again. The score and the history are the only outputs that change. Undo, hide, restore and undo again.
- [Early controls](demo/controls.txt) pauses the local source after the three inputs. Set Copies to 40, choose Gloss and enable Rush. Select **Resume rendering** to see $178. Switch off Rush for $160. This works offline.

Run `npx nx run intelligent-ui:e2e` for offline browser checks. With the dev server running, `npx nx run intelligent-ui:verify-hooks` makes three paid streaming requests in Chromium for a stopwatch, counter and savings tracker. Set `HOOKS_PORT` if the server uses a different port. The live checks assert the requested controls and behaviors, so changes in model output can fail them.

### Model-authored JSX

Select a JSX preset to load an editable example and its generation prompt. **Generate** requests new component functions from OpenAI. It sends the prompt and language instructions, excluding your local edits. For the first three examples use **Replay** to compare a hand-written preset with a saved model response. The replay stops feeding source to the compiler after the first component. Try it before pressing **Resume rendering**. The [Stepper](demo/openai-stepper.txt), [Bars](demo/openai-bars.txt) and [Bounce](demo/openai-bounce.txt) recordings are gpt-5.4-mini outputs with server framing. They run offline.

- [Stepper](http://127.0.0.1:4328/hooks.html?example=stepper) composes two buttons and a count. Press **+** twice to reach five seats. The [pricing formula](demo/stepper.txt) gives a $24 discount and the same $96 total as four seats.
- [Interactive bars](http://127.0.0.1:4328/hooks.html?example=bars&renderer=react) maps [five values](demo/bars.txt) to SVG rectangles. Tab to Thursday and press Enter. Its event closure selects index 3, the caption shows 132 trips, and the comparison is +32.8.
- [Bounce](http://127.0.0.1:4328/hooks.html?example=bounce) uses a [50 ms clock and an equation](demo/bounce.txt) to move a circle. The ball reaches 4.9 m after 20 steps and returns to the ground after 40. Pause, hide and restore the preview, then reset. Each delivered tick advances one fixed step. Throttling or suspension can slow simulated time.

The [source contract](package/README.md#model-authored-jsx) lets the author define behavior in JavaScript. None of these interactions has a dedicated host component or control hook. The [streaming compiler](src/jsx.ts) lowers JSX into QuickJS functions. Each direct child of the outer stack becomes one Effect Atom update boundary. Dependencies inside a helper belong to its enclosing child. A chart update rebuilds the chart's item list. The [shared renderer](src/view/dom.ts) retains DOM elements while tags and depths remain stable and updates changed items.

A complete first child can run while the rest of `Answer` is streaming. It still needs all earlier functions and declarations. Put interactive elements first and close each child on its own line. The first revision initializes effects. The playground's pause option holds later installations while the model keeps generating. Live JSX requests let the server add the opening and closing markers so a typo in the marker cannot break otherwise valid source. The fixture editor includes these markers. The main editor hides them.

Run `npx nx run intelligent-ui:verify-jsx` against the running dev server for three paid requests. Use `HOOKS_PORT` to override 4328. The test edits the first revision, resumes rendering, checks the resulting output, and recompiles the source. The chart runs in React and the other two in Angular. The offline browser suite exercises all three in both renderers.

In one passing Chromium run with gpt-5.4-mini, first frame / completed stream took 2328 / 2367 ms for Stepper, 1707 / 1781 ms for Bars and 2041 / 2233 ms for Bounce. This is one sample per prompt. Earlier trials included a render-time state write and malformed region markers. Even valid source sometimes rescaled the data or failed to reset the tick count. We added a bar geometry check and made the reset behavior explicit in the prompt. The current prompt asks for derived height and the server supplies framing. These checks establish interactive behavior on sampled responses. They give no estimate of generation reliability.

### Testing natural prompts

Run `npx nx run intelligent-ui:experiment-natural` with the development server and OpenAI key configured. Set `HOOKS_PORT` to change the default port of 4328. This opt-in experiment makes **21 paid requests** in three rounds of [seven prompts](e2e/natural.ts). The prompts contain no implementation hints. Each opens a fresh Chromium page, leaves rendering unpaused and uses the existing server instructions. The second round uses React and the others use Angular. Different responses make this unsuitable for comparing frameworks.

The command prints a unique directory under `output/playwright`. Each request saves the editor source and a JSON record. A completed answer also gets a preview screenshot. On failure the source may be only a prefix. The diagnostic comes from compiling the captured source locally, so a truncation error may be secondary to the worker failure shown in the message. The target measures collection and accepts failed generations as data.

Review each complete answer separately. Remove the outer `:::jsx` and `:::` marker lines, then paste the source into the local editor to exercise the controls without another generation. Check whether the explanation, numbers and actual drawing still agree after edits. In particular, compare the sum of the shares with rent, check triangle height after moving the apex, inspect the visible paint after changing colors and check a known point on a curve. Keep the original scores separate from repaired answers.

### Comparing JavaScript, primitive instructions and one repair

The [controlled experiment](e2e/experiment.mts) uses the same questions as the browser experiment. It calls the playground's OpenAI adapter directly. Set `OPENAI_API_KEY` or `THREADPLANE_OPENAI_ENV_FILE` as for local generation. Run the following from the workspace root. First collection makes **84 paid requests**, three concurrently. Each repair is another paid request, at most one per failed first answer. Neither step is part of a normal build or playground session.

```sh
EXPERIMENT_PHASE=first npx nx run intelligent-ui:experiment-contract
# Set this to the absolute results directory printed by the first command.
export EXPERIMENT_DIR=/path/to/output/playwright/contract-XXXXXX
EXPERIMENT_PHASE=score npx nx run intelligent-ui:experiment-contract
EXPERIMENT_PHASE=repair npx nx run intelligent-ui:experiment-contract
EXPERIMENT_PHASE=score npx nx run intelligent-ui:experiment-contract
```

Each question runs three times in each condition, rotating the order. The original and expanded compiler each pair with example-based props or [type signatures](server/contract.ts). Both expanded conditions advertise the same extra JavaScript. The same hook rules and component example apply to all four. The current playground uses a separate [versioned profile](server/profile.ts).

[Scoring](e2e/experiment-score.ts) is offline. It replays saved deltas through the streaming compiler, installs each revision in QuickJS, and tests up to 16 individual control inputs from the initial checkpoint plus up to five ticks per starting clock. It also evaluates the same source with the other compiler. The probes count frame changes, not semantic quality. Review the captured initial and changed frames against the user's question. The collector retains complete output even when the compiler would normally end a live request early.

Repair sends the original prompt, diagnostic and prior generated source under the same contract for compilation, installation or interaction errors. A valid but misleading answer receives no repair. The target stores the two attempts separately, never feeds a repair into another repair and skips existing results. A `.started` file without a response signals an interrupted request. Resuming counts interrupted requests as failed without resending them. Scoring writes `totals.json` and never calls the model.

### Direct manipulation

The **Drag** row contains [three prompts](demo/direct.ts) and the saved gpt-5.4-mini responses. The model defines the hit targets, snapping, constraints and calculations. In **Replay**, drag or use the keyboard while the compiler has only the drawing. Resume to see the new values in the rest of the answer. The drawings also work offline in both renderers.

- [XY pad](http://127.0.0.1:4328/hooks.html?example=pad) · Press the background, then drag beyond the edge. The [pad](demo/openai-pad.txt) snaps each axis to a 20-unit grid and clamps the cursor to the inner rectangle. Arrow keys move it one grid step. Home centers it.
- [Clip trimmer](http://127.0.0.1:4328/hooks.html?example=trim&renderer=react) · Drag either endpoint of the [selection](demo/openai-trim.txt) or focus it and use Left or Right. The handlers enforce a minimum two-second gap. This is a timeline demonstration without media playback.
- [Triangle lab](http://127.0.0.1:4328/hooks.html?example=triangle) · Drag any vertex. The [answer](demo/openai-triangle.txt) updates its two coordinate arrays, polygon and absolute area. Move the top vertex through the base or adjust it with the arrows.

The [host adapter](src/view/direct-input.ts) captures a single primary pointer per view and converts viewport pixels using the inverse SVG screen transform. It keeps the focused handle when the drawing updates in place. The [host contract](package/README.md#direct-manipulation) accepts a bounded set of key strings and absolute coordinates. Only an integer event code crosses the worker boundary. The [guest](src/primitives.ts) calls the corresponding closure in the answer's QuickJS runtime. Adjacent moves to the same target can coalesce. A press, key or different target separates them. Keep labels stable throughout the drag.

Use `npx nx run intelligent-ui:verify-direct` with the development server and a configured key for three paid streams. Set `HOOKS_PORT` if the server is on a different port. `JSX_EXAMPLE=triangle` selects one case. [Browser checks](e2e/direct.ts) cover movement, keyboard focus, constraints and derived output. A passing live run took 3200 / 3624 ms for the pad, 3632 / 4101 ms for the trimmer and 4109 / 4507 ms for the triangle from request to first frame / stream end. Later installations were held for interaction while the provider kept streaming. The saved recordings are separate selected responses.

Early generations included a disconnected keyboard handler and a Left key that changed both axes. The prompts now describe the pointer and key arguments separately and give examples of the expected movement. Passing these checks with guided prompts does not establish reliability on arbitrary requests.

#### Direct input benchmark

Run `npx nx run intelligent-ui:profile-direct` to profile the saved responses. Six fresh Chromium 145.0.7632.6 pages per row, one runtime per answer in up to two pooled compact workers. First and Startup measure the time through installation of the drawing and through all three revisions respectively. Restore replays the last accepted checkpoints on warm workers. Heap is the aggregate worker JS heap after restore and forced GC. Initial Wasm capacity adds 8 MiB per worker.

Times are milliseconds for the entire group. Each move and key column gives p50 / p95 over 240 rounds after five warmups per input type per trial. Other columns are medians. The [probe](e2e/atom-probe.ts) moves the same target one step back and forth, first with pointer samples and then with arrow keys. Each round waits for every answer and verifies the expected coordinates and the two changed children. The static hint stays unchanged.

| Recording | Answers | First | Startup | Move p50 / p95 | Key p50 / p95 | Restore | Heap KiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| pad | 1 | 59.8 | 61.2 | 0.8 / 1.8 | 0.6 / 1.3 | 3.8 | 2456 |
| pad | 5 | 80.1 | 83.0 | 2.0 / 3.3 | 1.8 / 2.9 | 8.8 | 5211 |
| pad | 20 | 94.6 | 99.4 | 6.3 / 8.4 | 5.5 / 7.5 | 24.4 | 5756 |
| trim | 1 | 58.0 | 59.1 | 0.4 / 0.9 | 0.3 / 0.7 | 4.7 | 2432 |
| trim | 5 | 68.6 | 71.6 | 1.1 / 2.1 | 0.9 / 1.4 | 7.8 | 5229 |
| trim | 20 | 99.9 | 106.9 | 3.6 / 5.7 | 3.1 / 4.9 | 22.2 | 5773 |
| triangle | 1 | 73.4 | 74.8 | 0.6 / 1.3 | 0.4 / 1.0 | 3.8 | 2504 |
| triangle | 5 | 95.1 | 98.8 | 1.5 / 3.3 | 1.3 / 2.4 | 9.6 | 5438 |
| triangle | 20 | 146.3 | 157.4 | 5.0 / 7.8 | 4.3 / 6.7 | 32.7 | 6027 |

These are worker round trips for precompiled programs. They exclude model latency, compilation, pointer sampling, queue coalescing, DOM updates and paint. The host was under substantial CPU load. Interpret timings as local observations. Pointer moves ran before keyboard events in every trial, so differences between them may include warmup effects.

### Composing inputs and drawings

The **OpenAI** row contains three editable, saved gpt-5.4-mini responses. **Replay** feeds the original source to the compiler through the first usable child. Interact, then choose **Resume rendering** to finish that same answer. **Generate** submits a [fresh prompt](demo/studies.ts) to OpenAI on the development server and incurs usage. Only the prompt and language instructions are sent. The examples run locally in Angular and React.

- [Curve editor](http://127.0.0.1:4328/hooks.html?example=curve) · Select Day 4 by clicking the point or pressing Enter. Set Level to 50 and check that the sum falls to 375. The [model's handler](demo/openai-curve.txt) replaces only the selected element of the seven-value array. Turn Target off to remove the reference line.
- [Rhythm grid](http://127.0.0.1:4328/hooks.html?example=rhythm&renderer=react) · Toggle Step 2 and play. Four pads light up, and the marker advances every 250 ms. [The generated source](demo/openai-rhythm.txt) composes eight toggle buttons, a clock and an SVG strip. The sequencer is visual only. Clear pauses playback and resets the pads and playhead.
- [Kite designer](http://127.0.0.1:4328/hooks.html?example=kite) · Set Span to 200 and Drop to 120. [Both polygons](demo/openai-kite.txt) now reach y = 170 and the area is 16,000. Toggle the diagonals, hide and restore the preview, then reset.

The compiler and worker support one generic `input` with two types, `grid`, `polygon`, `polyline` and a `pressed` state on buttons. See the [source and host contract](package/README.md#model-authored-jsx). Change handlers receive primitive values in QuickJS. Consecutive edits to one range can coalesce. A press, a checkbox change or a different input preserves the order between interactions. The renderer reapplies the committed value even when the model ignores an edit.

Run `npx nx run intelligent-ui:verify-studies` against the dev server for three paid Chromium checks. Use `HOOKS_PORT` for a different port or `JSX_EXAMPLE=curve` for just one. The [checks](e2e/studies.ts) exercise the first revision before installing the remainder and verify rendered values, geometry, input, clocks and restoration. In one passing run first frame / stream end were 3770 / 4158 ms for Curve, 4897 / 5388 ms for Rhythm and 3397 / 3830 ms for Kite. The pause holds installation while generation continues. It does not establish that a person can finish an edit before the last token.

Earlier responses omitted the target line, drew truncated triangles while computing the correct area, or nested markup in buttons. The prompts now specify geometry and event semantics explicitly. These recordings are selected passing outputs. They demonstrate composition under guidance and do not measure success rates on open-ended requests.

#### Worker measurements for the three recordings

Run `npx nx run intelligent-ui:profile-studies`. Chromium 145.0.7632.6, six fresh pages per row, one isolated QuickJS runtime per answer in a pool of up to two compact workers. Times in ms cover the whole group. First includes worker startup and installation of the initial child. Startup includes all children. Restore uses fresh leases on warm workers. The [probe](e2e/atom-probe.ts) edits the selected curve point, advances the sequencer one step or alternates Span and Drop. It checks state and changed indices on each update, then validates checkpoint replay, clock count and frame length.

| Recording | Answers | First | Startup | Update p50 | Update p95 | Restore | Heap KiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| curve | 1 | 53.2 | 54.6 | 0.6 | 1.0 | 5.4 | 2547 |
| curve | 5 | 63.2 | 65.9 | 1.4 | 2.2 | 8.3 | 5373 |
| curve | 20 | 83.3 | 89.1 | 4.3 | 6.0 | 20.8 | 5996 |
| rhythm | 1 | 51.6 | 53.9 | 0.7 | 1.0 | 4.1 | 2429 |
| rhythm | 5 | 63.0 | 67.7 | 1.5 | 2.2 | 8.2 | 5243 |
| rhythm | 20 | 82.3 | 93.0 | 4.8 | 6.5 | 22.2 | 5856 |
| kite | 1 | 54.6 | 56.6 | 0.6 | 0.9 | 3.4 | 2491 |
| kite | 5 | 64.5 | 67.5 | 1.2 | 1.9 | 8.0 | 5279 |
| kite | 20 | 83.5 | 90.9 | 3.5 | 4.9 | 19.9 | 5894 |

Each row pools 240 measured group updates after five warmups per trial. Other columns show medians. Heap measures aggregate worker JS heap after restore and forced GC. Initial Wasm capacity is an additional 8 MiB per physical worker. The benchmark uses precompiled recordings and deterministic ticks. It excludes source compilation, generation, timer scheduling, DOM work and paint. At 20 answers the sequencer had the highest p95 at 6.5 ms. Each tick changed only the strip and status in the worker patch. A component can still be evaluated and produce unchanged output.

### JSX benchmark

`npx nx run intelligent-ui:profile-jsx` uses Chromium 145.0.7632.6, six fresh pages per row in alternating source order and a compact pool with at most two physical workers. Each answer has its own QuickJS runtime. Programs are precompiled. First measures through installation of the first child across all answers. Startup includes the remaining revisions. Restore replays checkpoints on warm workers. These columns and aggregate worker JS heap after forced GC are medians. All timings are milliseconds for the entire group. Update statistics cover 240 group operations after five warmups per trial. Heap excludes Wasm linear memory. The measurements exclude generation, parsing, DOM rendering and wall-clock timer scheduling.

| Example | Source | Answers | First | Startup | Update p50 | Update p95 | Restore | Heap KiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| stepper | preset | 1 | 61.1 | 63.2 | 0.5 | 1.4 | 3.6 | 2302 |
| stepper | OpenAI | 1 | 63.2 | 65.4 | 0.4 | 1.3 | 3.8 | 2281 |
| stepper | preset | 5 | 68.3 | 71.6 | 1.1 | 2.0 | 7.8 | 5008 |
| stepper | OpenAI | 5 | 73.5 | 76.0 | 1.1 | 2.5 | 6.9 | 4861 |
| stepper | preset | 20 | 85.7 | 92.3 | 3.0 | 4.4 | 20.1 | 5609 |
| stepper | OpenAI | 20 | 82.2 | 84.9 | 2.5 | 3.9 | 16.0 | 5487 |
| bars | preset | 1 | 55.9 | 57.6 | 0.6 | 1.1 | 3.7 | 2373 |
| bars | OpenAI | 1 | 52.7 | 53.3 | 0.4 | 0.7 | 3.0 | 2298 |
| bars | preset | 5 | 66.2 | 69.8 | 1.3 | 2.3 | 8.4 | 5035 |
| bars | OpenAI | 5 | 68.7 | 70.2 | 1.1 | 1.7 | 6.9 | 4824 |
| bars | preset | 20 | 93.4 | 101.0 | 4.0 | 7.1 | 21.7 | 5630 |
| bars | OpenAI | 20 | 90.5 | 93.3 | 3.2 | 5.2 | 19.6 | 5422 |
| bounce | preset | 1 | 57.9 | 60.3 | 0.6 | 1.0 | 4.1 | 2376 |
| bounce | OpenAI | 1 | 55.6 | 57.4 | 0.5 | 0.9 | 3.0 | 2338 |
| bounce | preset | 5 | 66.3 | 72.7 | 1.4 | 2.1 | 8.3 | 5056 |
| bounce | OpenAI | 5 | 66.7 | 69.6 | 1.1 | 1.6 | 7.3 | 5027 |
| bounce | preset | 20 | 79.9 | 90.9 | 3.5 | 4.8 | 19.6 | 5646 |
| bounce | OpenAI | 20 | 81.0 | 86.5 | 2.8 | 3.9 | 16.6 | 5648 |

The [probe](e2e/atom-probe.ts) alternates increment and decrement, cycles through bars or injects a clock tick. It checks state and changed child indices each time and verifies restored state, clocks and node count. At 20 answers the recorded responses took 2.5–3.2 ms per update at the median and 3.9–5.2 ms at p95. They have fewer elements and revisions than the presets, so differences in cost reflect different UI content. This measures worker round trips. Rendering 20 visible animations also involves the main thread and browser paint.

### Hook reactivity

The [streaming compiler](src/compiler.ts) marks new `:::hooks` initializations with `atoms: true`. A worker creates an independent [AtomRegistry](src/atom-runtime.ts) per answer. Effect 4.2.1 is bundled in the worker. The hook source stays framework-independent. Old hook streams without the flag still use the previous runtime. Upgrade the worker alongside the compiler because older decoders reject the new flag. The separate `:::logic` calculator path is unchanged.

1. [QuickJS](src/hook-runtime.ts) owns the generated functions, closures and pending state writes. One input or tick commits its validated slot values to writable atoms in an `Atom.batch`.
2. The preamble reruns to preserve JavaScript closure semantics. The [compiler](src/hook-policy.ts) lowers eligible local `const` expressions to individual readable atoms. QuickJS compares captured inputs with `Object.is` and skips the bridge if all are unchanged. Otherwise the registry invalidates the formula only if an input it actually read changed. The worker receives a numeric read mask and the value stays in QuickJS. Each declaration and occurrence has its own cache. Handlers and effects capture the value at the original declaration site.
3. Each exported binding has a separate identity version. Components and older deferred `:::logic` formulas track their own reads. A component subscription sends a patch only if its serialized output differs. Buttons resolve their current handler at dispatch.
4. The worker validates the candidate frame. On a recoverable control conflict it discards the guest and registry and replays the last accepted state. Only validated replies start host clocks. Suspension closes the lease and restores fresh atoms from the accepted program prefix and state. No registry, pending callback or function crosses the worker boundary.

The registry uses the installed `effect/reactivity` API, currently marked unstable. It is internal to the worker. The optional Effect workflow adapter measured below is a separate experiment.

Write `const quarter = preview ? monthly * 3 : 0` and `const year = quarter * 4` inside a hook. No second code block is required. Scalar calculations can be compiled at the top level or directly inside a named `useX` function or block-bodied arrow. The compiler leaves calls to user functions, fresh lists, closures, handler bodies and expressions with more than 30 distinct captured bindings eager. The registry allows 512 local and deferred formulas combined. Cached results are rebuilt on restore.

The five original playground presets use a single `:::hooks` block. With ordinary `useState`, the compiler needs the complete hook and first component to know the control type, bounds, label and handler. Older deferred `:::logic` blocks remain supported.

### Incremental initialization

In [the print quote](demo/controls.txt), the model describes values and their domains. The [compiler](src/early-control.ts) maps them to existing catalog nodes. Developers can choose their presentation on the renderer side. For example, a two-option choice can use radio buttons while retaining the select node's numeric input contract.

```txt
:::hooks
function usePrintShop() {
  const [copies, setCopies] = useControl({label: "Copies", value: 10, min: 1, max: 100})
  const [paper, setPaper] = useControl({label: "Paper", value: "Matte", options: ["Matte", "Gloss"]})
  const [rush, setRush] = useControl({label: "Rush", value: false})
```

Each complete declaration emits its own revision. The [worker](src/runtime.ts) handles these literal descriptors as data. It validates numeric events and checkpoints actual values such as `[40, "Gloss", true]`. The worker still loads the shared Wasm module, but the answer has no QuickJS guest, pending effects or atom registry during this phase. The inspector shows **Early controls**.

The first stack element carries the completed hook as a `continuation` with a matching `controlCount`. QuickJS initializes once from the saved slots. The worker rechecks every visible node and edited value before publishing the new node and any clocks. After this transition the inspector shows **Effect Atom**. The host keeps the original controls. Suspension can occur between any two revisions. The decoder rejects an incomplete prefix at stream completion.

Use consecutive literal declarations at the top of a parameterless named hook. Call the hook once immediately after defining it. Dynamic ranges, custom event handlers and buttons use regular state and tags after the hook closes. [Source rules and example](package/README.md#controls-before-the-hook-finishes-streaming).

### Control benchmark

Run `npx nx run intelligent-ui:profile-controls`. The [fixtures](e2e/local-workloads.ts) render identical six-component print quotes. The [probe](e2e/atom-probe.ts) installs each control and immediately edits it to 40 copies, Gloss and Rush. It verifies $178 after installation, rotates edits across all three controls, checks every changed index and total, then replays the checkpoint. [Tests](src/controls.spec.ts) also compare the frames, patches and state between modes.

Chromium 145.0.7632.6, up to two pooled compact workers, six fresh browser contexts per configuration in rotating order. All programs were available at the start. Times in milliseconds cover the whole group. First ends after the first component installs. Controls ends after all three control edits are acknowledged. Startup includes the entire quote. Edit statistics pool 240 rounds after five warmups per trial. Other timings and worker heap are medians. Restore uses warm workers. Heap is aggregate worker JavaScript heap after restore and forced GC, excluding Wasm memory. These measurements exclude rendering, generation and compilation.

| Answers | Mode | First | Controls | Startup | Edit | Edit p95 | Restore | Heap KiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | `useState` | 47.4 | 50.3 | 51.6 | 0.3 | 0.4 | 3.5 | 2334 |
| 1 | `useSlider` | 47.1 | 52.9 | 54.3 | 0.3 | 0.5 | 3.4 | 2337 |
| 1 | `useControl` | 36.8 | 37.8 | 51.1 | 0.3 | 0.5 | 3.7 | 2321 |
| 5 | `useState` | 57.0 | 62.8 | 64.9 | 0.7 | 1.0 | 7.2 | 4886 |
| 5 | `useSlider` | 55.9 | 67.3 | 69.9 | 0.7 | 0.9 | 7.4 | 4944 |
| 5 | `useControl` | 39.6 | 41.1 | 62.2 | 0.7 | 1.0 | 8.1 | 4893 |
| 20 | `useState` | 70.1 | 82.8 | 87.7 | 1.7 | 2.2 | 17.9 | 5603 |
| 20 | `useSlider` | 66.1 | 92.4 | 97.7 | 1.8 | 2.2 | 17.9 | 5636 |
| 20 | `useControl` | 40.4 | 43.5 | 81.2 | 1.7 | 2.4 | 19.3 | 5616 |

With 20 answers, all three edits finished in 43.5 ms versus 92.4 ms for the previous early slider and 82.8 ms for regular state. The improvement comes primarily before the full hook runs. Median edits after startup matched regular state. Warm restore took 1.4 ms longer than both baselines. The 13 KiB difference in heap versus regular state is small relative to variation between runs.

### Early slider benchmark

Run `npx nx run intelligent-ui:profile-early`. This uses the same Chromium setup as the local formula benchmark below. The [two quote variants](e2e/local-workloads.ts) have identical UI, state and formulas. First measures elapsed time through revision one. Startup includes an edit to 40 copies at revision one and installation of the remaining three nodes. The probe checks the $120 result. Times in ms cover the whole group, with all programs already available. Worker heap is measured after warm restore and GC. These numbers isolate worker costs and exclude waiting for model tokens.

| Answers | Slider | First | Startup | Edit | Edit p95 | Restore | Worker heap KiB |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | standard | 48.5 | 51.4 | 0.3 | 0.5 | 2.5 | 2202 |
| 1 | early | 46.9 | 52.8 | 0.3 | 0.5 | 2.6 | 2237 |
| 5 | standard | 58.6 | 63.4 | 0.7 | 1.1 | 5.8 | 4715 |
| 5 | early | 57.5 | 68.0 | 0.7 | 1.0 | 5.6 | 4795 |
| 20 | standard | 72.0 | 82.0 | 1.7 | 2.4 | 15.4 | 5325 |
| 20 | early | 70.0 | 94.1 | 1.9 | 3.2 | 14.4 | 5367 |

At 20 answers the extra guest during handoff added 12.1 ms to startup. The initial implementation built that guest again on restore, taking 23.2 ms. Replaying the completed hook directly brought restore to 14.4 ms in the next run, close to the 15.4 ms baseline. The advantage comes from overlapping interaction with generation. Use ordinary controls when the source is already available or when the handler needs code that has yet to arrive.

### Local formula benchmark

Run `npx nx run intelligent-ui:profile-locals`. The [fixtures](e2e/local-workloads.ts) exercise three compilation strategies with the same worker, QuickJS build and Effect registry. **Eager** runs every local initializer on render, matching the previous hook implementation. **Deferred** moves those expressions into a separate `:::logic` block after the controls. **Lowered** uses the production compiler on the same source as eager. [Parity tests](src/lowering.spec.ts) compare rendered values, edits and checkpoints across the three modes.

The [browser probe](e2e/atom-probe.ts) ran Chromium 145.0.7632.6 with a pool of up to two compact workers, each using the 8 MiB Wasm build. Each answer gets a separate QuickJS runtime. Six fresh browser contexts per configuration rotate the order of the three modes. Each trial warms up with five edits and measures 40 more. Times are milliseconds for **all answers together**, through the last worker reply. First and startup cover installation of the first and all components respectively. Restore replays accepted checkpoints in warm workers after releasing all leases. Worker JS heap is the sum after restore and forced GC. It excludes Wasm linear memory and the page. The harness excludes model generation, source compilation, rendering, network time and the suspension delay.

- Projection edits the monthly amount 20 times with the preview off and 20 with it on. The disabled branch skips both formulas.
- Scoreboard adds Home points. Each edit changes the history and the score. After eight points the visible history stops changing.
- Samples filters 200 values by threshold. The mean and variance need two additional passes in eager mode. The other two modes can skip those passes.

The table reports medians except for edit p95. Edit statistics pool 240 samples per row. Sub-millisecond differences should be treated cautiously.

| Example | Answers | Mode | First | Startup | Edit | Edit p95 | Restore | Worker heap KiB |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Projection | 1 | eager | 49.6 | 51.7 | 0.2 | 0.4 | 2.9 | 2148 |
| Projection | 1 | deferred | 48.4 | 50.4 | 0.2 | 0.4 | 2.9 | 2164 |
| Projection | 1 | lowered | 48.8 | 50.5 | 0.2 | 0.4 | 3.0 | 2177 |
| Projection | 5 | eager | 57.3 | 60.9 | 0.6 | 0.9 | 6.3 | 4560 |
| Projection | 5 | deferred | 58.0 | 62.1 | 0.6 | 0.9 | 6.1 | 4602 |
| Projection | 5 | lowered | 58.9 | 62.5 | 0.6 | 1.0 | 6.3 | 4628 |
| Projection | 20 | eager | 69.2 | 75.6 | 1.5 | 2.1 | 15.7 | 5111 |
| Projection | 20 | deferred | 68.6 | 75.8 | 1.5 | 2.4 | 15.6 | 5140 |
| Projection | 20 | lowered | 71.2 | 77.8 | 1.6 | 2.3 | 15.6 | 5229 |
| Scoreboard | 1 | eager | 48.5 | 50.8 | 0.4 | 0.6 | 3.8 | 2210 |
| Scoreboard | 1 | deferred | 48.4 | 51.2 | 0.4 | 0.6 | 3.8 | 2253 |
| Scoreboard | 1 | lowered | 49.3 | 51.7 | 0.4 | 0.6 | 4.3 | 2269 |
| Scoreboard | 5 | eager | 59.6 | 64.7 | 0.8 | 1.2 | 7.5 | 4630 |
| Scoreboard | 5 | deferred | 58.3 | 64.0 | 0.9 | 1.4 | 7.3 | 4667 |
| Scoreboard | 5 | lowered | 61.3 | 66.2 | 0.9 | 1.4 | 8.4 | 4724 |
| Scoreboard | 20 | eager | 71.4 | 82.7 | 2.1 | 2.5 | 17.8 | 5245 |
| Scoreboard | 20 | deferred | 67.9 | 80.0 | 2.3 | 3.2 | 17.9 | 5288 |
| Scoreboard | 20 | lowered | 70.7 | 81.5 | 2.3 | 3.2 | 17.8 | 5396 |
| Samples | 1 | eager | 48.4 | 50.4 | 0.4 | 0.7 | 5.0 | 2145 |
| Samples | 1 | deferred | 49.0 | 53.9 | 0.7 | 1.6 | 4.9 | 2248 |
| Samples | 1 | lowered | 51.3 | 53.1 | 0.4 | 0.7 | 3.7 | 2166 |
| Samples | 5 | eager | 59.6 | 62.4 | 0.9 | 1.2 | 7.9 | 4573 |
| Samples | 5 | deferred | 58.6 | 69.9 | 2.0 | 3.5 | 10.8 | 4921 |
| Samples | 5 | lowered | 61.5 | 64.0 | 0.9 | 1.2 | 7.4 | 4639 |
| Samples | 20 | eager | 75.4 | 81.3 | 2.7 | 3.6 | 19.0 | 5139 |
| Samples | 20 | deferred | 72.5 | 99.1 | 6.1 | 8.3 | 28.9 | 5424 |
| Samples | 20 | lowered | 77.7 | 83.6 | 2.6 | 3.4 | 19.3 | 5278 |

At 20 answers the local form stayed within 0.2 ms of eager median edit time on all three workloads. Compared with deferred formulas, it matched Scoreboard, added 0.1 ms on Projection and reduced Samples from 6.1 to 2.6 ms. A deferred filter reads the exported threshold through the worker bridge for each element. The local version records the same read inside QuickJS. Lowering added 118–151 KiB of worker JS heap over eager at 20 answers. These measurements support a simpler authoring format. They do not establish a general speedup over eager JavaScript or measure how moving formulas before the first control affects time to interact with live streams.

### Effect Atom benchmark

Run `npx nx run intelligent-ui:profile-atoms` from the workspace root. The [harness](e2e/atoms.ts) bundles two workers from the same sources. The baseline omits the Atom module and removes the new flag from the initial program to exercise the previous selective implementation. The [browser probe](e2e/atom-probe.ts) uses the production pool, a shared compiled module, up to two compact workers and a separate QuickJS runtime per answer. No model calls, rendering, inspector messages or network service times are included.

Chromium 145.0.7632.6 on localhost. Five fresh browser contexts per configuration with alternating engine order, 5 warmup edits and 40 measured edits each. Times are milliseconds for the **whole group**, measured through the last worker reply. First measures installation of the initial component across the group. Startup includes all remaining streamed revisions. Savings presses Add. Stopwatch starts the clock and dispatches deterministic tick messages without waiting for real intervals. Each response is checked for the expected component indices and checkpoint state. Restore recreates all answers in warm workers from saved checkpoints and programs. The eviction delay and time to close old leases are excluded.

| Answer | Count | Engine | First | Startup | Edit | Edit p95 | Restore | Worker heap KiB |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Savings | 1 | Previous | 34.1 | 38.0 | 0.2 | 0.3 | 2.3 | 1578 |
| Savings | 1 | Atom | 49.5 | 52.8 | 0.2 | 0.4 | 2.4 | 2168 |
| Savings | 5 | Previous | 43.2 | 47.9 | 0.4 | 0.6 | 5.9 | 3261 |
| Savings | 5 | Atom | 58.7 | 64.2 | 0.6 | 0.9 | 5.8 | 4531 |
| Savings | 20 | Previous | 55.0 | 64.2 | 1.2 | 1.6 | 13.5 | 3633 |
| Savings | 20 | Atom | 70.8 | 81.5 | 1.5 | 2.0 | 14.0 | 5175 |
| Stopwatch | 1 | Previous | 32.4 | 34.9 | 0.2 | 0.3 | 2.8 | 1569 |
| Stopwatch | 1 | Atom | 49.2 | 51.6 | 0.2 | 0.4 | 3.0 | 2163 |
| Stopwatch | 5 | Previous | 42.9 | 46.8 | 0.4 | 0.7 | 6.4 | 3258 |
| Stopwatch | 5 | Atom | 60.5 | 64.7 | 0.6 | 0.8 | 6.2 | 4538 |
| Stopwatch | 20 | Previous | 56.4 | 64.0 | 1.2 | 1.6 | 14.2 | 3573 |
| Stopwatch | 20 | Atom | 73.0 | 81.6 | 1.4 | 2.0 | 16.4 | 5101 |

Medians except edit p95. Each edit distribution includes 200 group samples. Worker heap sums the active workers' V8 used heap after warm restore and forced GC. It excludes page allocations, Wasm linear memory and native process memory. Initial Wasm capacity totals 8 MiB for one answer or 16 MiB for five and twenty. The memory figures cannot establish leak freedom.

The packaged worker grew from 48,535 bytes gzip in the baseline bundle to 102,906 bytes with Atom. Both variants include common protocol and runtime code. At 20 answers, Atom added about 17–18 ms to startup and 1.5 MiB of worker JS heap. The median group edit penalty was 0.2–0.3 ms. These examples favor the old engine on raw cost. Atom buys dependency management, observable evaluations and output equality filtering. The next performance question is how much of the worker code can be deferred for non-hook answers.

### Live generation checks

A local GPT-5.4-mini run exercised the Angular stopwatch, React counter and React savings examples. The savings test pressed Add at revision 1, resumed the stream, changed the deposit and restored the answer before the last press. The saved values were 10, 45 and 80. Model output varies between runs.

Run `npx nx run intelligent-ui:verify-locals` with the same server and `HOOKS_PORT` setting for [three paid requests](e2e/live-locals.ts). In a GPT-5.4-mini run, Angular rental and React savings both acknowledged the first edit before the hook closed. The print quote started with Paper, followed by Rush and Copies. Editing all three before resuming gave $178, then switching to Matte gave $138 and disabling Rush gave $120.

| Generated example | First frame (ms) | Hook closed (ms) | Stream ended (ms) |
| --- | ---: | ---: | ---: |
| Angular rental | 792 | 1065 | 1273 |
| React savings | 1383 | 1556 | 1647 |
| React print quote | 725 | 1167 | 1251 |

These are single observations with variable model and network latency. An earlier prompt produced duplicate tags for the same inputs. The instructions now count each declaration as a rendered component, and the tests verify the expected component count. The React forecast starts at 10 per month for 3 years. Changing Monthly to 15 gives 540, changing Years to 4 gives 720, and changing Years to 2 after restore gives 360. Only the total runs on each Years edit.

For the Angular branch check, try this prompt in the playground.

> Build a gear rental estimate in four components. First a Days slider from 1 to 10, initially 2. Then an Include camera toggle initially off, then a Total metric and a bar chart of base versus camera costs. The base is $120 flat. The camera costs $25 per day only if enabled. Declare cameraCost and total inside useRental and return both with the controls. Use a ternary that reads days only when enabled.

Set Days to 4 while the camera is off. Only the slider should run. Enable the camera for a total of $220, then move to 6 days for $270. Disable it again. Changing Days now skips both formulas. This tests adding and dropping the same dependency in a generated program.

To let the model choose the formulas, try this in the React playground.

> Make me a compact print shop quote. First give me a slider for copies, 1 to 100, initially 10. Each copy costs $3. A rush toggle adds a flat $18 fee. Show the total price in a metric and a bar chart of printing versus rush. Keep it to four components and use whole dollars.

In a live GPT-5.4-mini run the model wrote these three lines inside `useQuote`.

```js
const printCost = copies * 3
const rushCost = rush ? 18 : 0
const total = printCost + rushCost
```

At 40 copies the total was $120. Switching on rush changed it to $138. Moving back to 10 copies gave $48. Every edit ran two of the three formulas and updated the edited control, metric and chart. The model may choose different expressions on another run.

## Architecture and scope

[OpenAI's description](https://openai.com/index/how-we-built-intelligent-ui/) separates a server compiler, an isolated client runtime and native views. This experiment reproduces that division and the ability to edit controls before the answer finishes. It defines its own language and wire protocol. There is no assumption about which engine OpenAI uses.

| Stage   | Threadplane implementation                                                                   | Boundary                                                                                        |
| ------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Server  | Parse each complete component line and emit a numbered factory.                              | One explicit region. No mixed Markdown, implicit closing tags or asynchronous asset resolution. |
| Browser | Run factories in QuickJS, checkpoint state, track dependencies and emit validated changes. | Append-only siblings. No arbitrary host actions, HTML or network bridge.                        |
| Views   | Render the same data with Angular signals and React memoized components.                     | Web only. No native mobile adapter.                                                             |

An earlier open-source generative UI runtime informed the runtime limits and interrupt strategy. This implementation uses synchronous QuickJS inside a worker so the browser can also enforce a wall-clock watchdog. The host sends typed inputs and receives component data. It never exposes JavaScript callbacks or application objects to generated code.

## Build and review

For React 19, start with [useAnswer](src/react.ts). For Angular, use [injectAnswer](src/angular.ts) in an injection context. Both adapters observe the same [answer store](src/binding.ts). The [package guide](package/README.md) shows how to connect them to a URL or a custom request. The compiler and the browser entry work independently of the optional framework peers.

From the workspace root, install with `npm ci` and use the repository's Node version.

```sh
npx nx run intelligent-ui:package
node dist/packages/intelligent-ui/cli.js check libs/intelligent-ui/demo/studio.txt
npx nx run intelligent-ui:check-package --args="--browser"
npx nx run-many -p cockpit-render-intelligent-ui-angular cockpit-render-intelligent-ui-react -t smoke
```

The [consumer guide](package/README.md) covers the language, browser assets, server transport and failure handling. `dist/packages/intelligent-ui` contains a private ESM package, declarations, browser worker, both Wasm variants, Node compiler and CLI. The package check packs the directory, installs the tarball offline, verifies strict NodeNext types and passes CLI output through the browser decoder. `nx build intelligent-ui` also builds the independent Vite lab at `dist/libs/intelligent-ui`. Avoid serving the repository or Node package directory as a web root.

Both [cockpit examples](../../cockpit/render/intelligent-ui) load the built browser package and static programs. Start `npx nx serve cockpit-render-intelligent-ui-angular` on port 4407 or `npx nx serve cockpit-render-intelligent-ui-react` on port 4650. Restart the stream, set Copies to 31 and press Play. Check the $92 total and both charts. The React preview serves a static build, so restart it after source changes. Neither example needs a backend or model key.

Choose **Room planner** in either cockpit. Press Home on People while Rooms is 3. The answer keeps 4 people and the $300 total. Lower Rooms to 2, then retry. The new limit is 2 and the total is $200. The worker rebuilds the rejected guest from its validated slots and accepted factories, checking replay against the committed frame. Successful edits still use selective updates.

The optional `--browser` check runs the installed tarball under a nested URL in Chromium using both `threadplane-ui assets` and a Vite production build. It mounts Angular and React Strict Mode against a single pooled worker and edits their totals independently. It also verifies the compact Wasm request, worker disposal, recovery after a rejected edit and the lazy fallback when Wasm fetch fails. For the website journey, build both examples first, then run `WEBSITE_E2E_REACT_TOPIC=render-intelligent-ui npx playwright test --config apps/website/playwright.config.ts`.

## Canonical chat workflow

The [Angular trip planner](../../examples/chat/README.md#angular-trip-planner) shows A2UI, JSON Render and Intelligent UI in a single conversation. Run `npx nx run intelligent-ui:profile-transcript` after building [both chat examples](ROADMAP.md#reproduce-the-baseline) to measure rendered conversations. The smaller cockpit experiment below isolates the interpreter from framework rendering.

## Reactive Room planner

Use **Room planner** in either cockpit. The default uses browser timers and promises. Add `?effects=effect` to the preview URL to load Effect when the resource appears. Try holding two rooms, then changing the search. The receipt stays attached to the original selection. **Restart** clears the simulated hold.

The [recording](demo/rooms.txt) includes a resource that depends on both control values, a command bound to that resource and a timer bound to the command. The [host](demo/room-service.ts) checks the committed search after 150 ms of quiet time, simulates 120 ms of I/O and polls after 15 seconds. Only **Hold for 30s** initiates a write. The inventory has four rooms with space for four people each. No reservation leaves the browser.

The [workflow](src/effects.ts) owns read cancellation, stale result suppression, a single pending command and receipt expiry. Both [interpreters](src/effect.ts) run the same policy. The optional adapter uses Effect fibers, interruptible promise conversion, timeouts and sleep. The browser owns the service and the receipt. QuickJS evaluates the declarations and never gets a service handle. The [package guide](package/README.md#reactive-resources-and-commands) includes a typed host example.

### Interpreter measurements

Run `npx nx run intelligent-ui:profile-effects`. The [Chromium harness](e2e/effects.ts) uses the built Vite lab and the same restricted compiler, Room planner and service as the cockpit. Each trial runs 1, 5 or 20 active QuickJS answers with at most two pooled workers. The harness skips DOM rendering. It shortens the debounce to 10 ms, simulated I/O to 5 ms and the hold to 1.25 seconds. It verifies five edits, a hold per answer, a countdown tick, a fresh search at expiry, seven total reads per answer and worker teardown.

Chromium 145.0.7632.6 on localhost, five fresh contexts per cell, alternating order. Values are medians except for the edit p95. Each edit sample measures the entire group from dispatch to fresh availability, with 25 samples per cell. Startup begins after the common harness loads and includes interpreter selection, worker startup and initial availability. Command latency ends at the last receipt. Expiry latency runs from the last deadline to fresh availability across the group.

| Answers | Interpreter | Load ms | Startup ms | Edit ms | Edit p95 ms | Command ms | Expiry ms | Active KiB | Disposed KiB |
| ------: | :---------- | ------: | ---------: | ------: | ----------: | ---------: | --------: | ---------: | -----------: |
|       1 | Lightweight |     0.0 |       85.7 |    17.4 |        18.9 |        5.7 |         7 |        400 |          405 |
|       1 | Effect      |     8.5 |       76.3 |    17.7 |        18.9 |        6.0 |         7 |        615 |          621 |
|       5 | Lightweight |     0.0 |       80.0 |    17.8 |        21.3 |        5.9 |         6 |        538 |          528 |
|       5 | Effect      |     8.6 |       82.9 |    18.1 |        19.8 |        5.8 |         8 |        796 |          772 |
|      20 | Lightweight |     0.1 |      104.9 |    20.2 |        22.6 |        6.1 |         8 |        708 |          639 |
|      20 | Effect      |     8.5 |      115.2 |    21.0 |        22.9 |        6.3 |         7 |       1005 |          891 |

Memory is the increase in main-page JS heap over the loaded harness after forced GC. This excludes worker heaps, Wasm, native memory and rendering. Disposed samples include resident modules and runtime caches. Small increases after disposal are possible. These measurements cannot establish leak freedom. The separate lazy chunk for Effect 4.2.1 was 37,907 bytes (13,340 gzip). The baseline fetched none of it.

Keep the lightweight path as the default. Effect added 215–298 KiB of active page heap and 0.3–0.8 ms to median edit time here. A separate sample of 500 sequential immediate operations after 50 warmups took 1.0–1.1 ms with the baseline and 4.7–5.9 ms with Effect. That dispatch overhead matters more for frequent local work than for the simulated requests. The single-answer startup ordering reversed across runs, so avoid inferring a startup advantage from this sample. Use the optional entry when integrating Effect-based services. This experiment does not measure a shared application-wide Effect runtime.

## Try a live response

Set `OPENAI_API_KEY` in the dev server environment or the workspace root `.env` and run `npx nx serve intelligent-ui`. From a worktree you can point at an existing file without copying credentials.

```sh
THREADPLANE_OPENAI_ENV_FILE=/absolute/path/to/.env npx nx serve intelligent-ui
```

1. Open [live Angular](http://127.0.0.1:4328/recordings.html?mode=live&renderer=angular) or [live React](http://127.0.0.1:4328/recordings.html?mode=live&renderer=react). Use the exact loopback address. Opening the page is free. **Generate** sends the prompt and fixed instructions to OpenAI and can incur API costs.
2. Keep the pasta prompt, check **Pause rendering after the first control** and select **Generate**. Move the first slider to 7. Source continues to arrive while later programs wait in the browser. **Stop** discards the answer and aborts any pending request.
3. Select **Resume rendering**. Check for 700 g of pasta, 560 g of tomatoes, 70 g of cheese and 1,330 g total. Slider edits run locally. Generated formulas and wording can vary, so verify the arithmetic.
4. Compare **Source** (all text received), **Program** (the JavaScript sent for each installed revision) and **Frame** (the validated data for the host). In **Program**, choose a revision to inspect it while the stream continues. **Follow latest** tracks new arrivals. The byte counts measure UTF-8 JavaScript before transport encoding. Timings start at generation and measure the first worker frame and the server's completion event. Deltas count text chunks.

## See selective updates

Open [Print studio in Angular](http://127.0.0.1:4328/recordings.html?example=studio&renderer=angular) or [Print studio in React](http://127.0.0.1:4328/recordings.html?example=studio&renderer=react) after starting the demo. These recordings need no API key. Select **Continue stream** and wait for both charts.

1. Move **Copies** to 100. The inspector should show **3 of 7 updated**. The slider, total and bar chart change. The line chart samples five fixed quantities, so it keeps its existing points and DOM.
2. Choose **Gloss**. Both charts depend on paper price. The inspector should now show **4 of 7 updated** and the total should be $330.
3. Choose **Frame** to see the whole answer. The update count compares object identities across displayed frames. During rapid edits, the client may combine several worker replies into one displayed frame.

## Test several controls and charts

Run `npx nx serve intelligent-ui` and open the [recorded team retreat](http://127.0.0.1:4328/recordings.html?example=retreat) without a key. Set **People** to 24 and continue the stream. Choose **Coach** and clear **Include lunch**. Expect $7,056 for three days, with $6,480 for rooms and $576 for transport. Expand **View 5 values** and check that the day-three point matches the metric. Add lunch and both should become $8,208.

For live generation use the [team retreat](http://127.0.0.1:4328/recordings.html?example=retreat&mode=live&renderer=angular) or [print studio](http://127.0.0.1:4328/recordings.html?example=studio&mode=live&renderer=react) prompt. For the studio, try 100 copies, five designs, gloss paper and rush delivery. The total should be $400, including $300 for paper, $75 for setup and $25 for rush delivery. The line chart varies copies at fixed sample sizes. Changing the copies slider alone should leave that curve unchanged.

### Component catalog

In the classic `:::logic` calculator, controls have a string `label`, integer `value` and matching `onChange` state setter. This mode has at most four state slots. The [hook answers](package/README.md#hook-answers) support buttons and richer state. Edits and checkpoints stay in the current tab.

| Element  | Contract                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------- |
| `slider` | Inclusive integer `min` and `max` between -10,000 and 10,000                                            |
| `select` | `options` contains 2–12 unique strings. The value is a zero-based index.                                |
| `toggle` | The value is 0 or 1.                                                                                    |
| `metric` | Short string `label` and formatted string `value`                                                       |
| `chart`  | `kind` is `bar` or `line`. Provide a `title`, `unit` and 2–24 `points` of the form `["label", number]`. |
| `table`  | `rows` of two strings each                                                                              |
| `text`   | String `value`                                                                                          |

Both frameworks use the same [chart renderer](demo/chart.ts). It constructs the DOM and SVG from validated data. Each chart has one series and a scale that includes zero. Line charts space categories equally and expose exact values in an expandable table. The model supplies no markup, style or drawing commands for the chart.

## Replay the sourdough recording without a key

From the workspace root, run `npx nx serve intelligent-ui`. Open [Angular](http://127.0.0.1:4328/recordings.html?renderer=angular) or [React](http://127.0.0.1:4328/recordings.html?renderer=react).

1. Set **Servings** to 7 before continuing the stream.
2. Select **Continue stream**. The first table should show 525 g of flour. A later revision adds the total.
3. Move the slider to 8. Expect 600 g of flour and 1116 g of dough. Switch between **Source**, **Program** and **Frame** to inspect the current revision.
4. Select **Restart** for a new answer. Dedicated mode starts a new worker and can require network access to load its modules. Pool mode can reuse a warm worker. An active worker can keep calculating offline. Restoring a suspended worker can also require network access to its modules.

## How the experiment works

- The [development endpoint](server/endpoint.ts) accepts a same-origin loopback POST with a prompt of up to 800 characters. It allows one active generation, with a 45-second timeout. The [server](server/openai.ts) calls the [Responses API](https://developers.openai.com/api/docs/guides/streaming-responses) with `gpt-5.4-mini`, `store: false`, a 1,500 output token limit and no automatic retries. The SDK and key stay on the server.
- The [stream adapter](server/stream.ts) feeds each text delta into the compiler. The browser [decodes](src/live.ts) newline-delimited JSON carrying source, compiled revisions and a terminal event. A complete UI and provider completion are both required for success. Refusals, truncated output and unsupported syntax stop the run. The live path goes directly to the worker.

- [The Node-side recording step](vite.config.mts) feeds each fixture to the [compiler](src/compiler.ts) seven characters at a time during build or server startup. [Retreat](demo/retreat.txt) and [Print studio](demo/studio.txt) use the live compiler policy. [Sourdough](demo/recipe.txt) uses the trusted recording policy. The browser receives all revisions up front and replays them through `createFakeAgentSession` custom events.
- The compiler accepts one explicitly designated UI region. An optional `:::logic` preamble contains JavaScript `const` declarations and ends with `:::`. One `<stack>` contains up to 32 self-closing catalog elements, each on a separate line. Input is capped at 65,536 UTF-16 code units. This format is independent of OpenAI's internal format.
- The live prompt puts state declarations first, followed by controls, then a second `:::logic` block for formulas inside the stack. The compiler also accepts the original single preamble. Later blocks can define new computed constants only. They run with the next component and whenever one of their inputs changes. This lets a user change a control before the model has written the calculations.
- The first live revision (`init`) initializes the state, calculation scope and first component in QuickJS. Each subsequent revision (`append`) contains a function that computes one more component from that scope. The worker evaluates only that function on arrival and returns a single validated node. The [client](src/client.ts) extends the existing frame and preserves earlier node identities. Handlers stay in QuickJS.
- The [dependency tracker](src/selective.ts) records reads while each calculation or component runs. It clears those dependencies before reevaluation, so a conditional tracks only the active branch. A state setter marks its cell with the current edit number. The guest scans calculations in declaration order, then components. It evaluates only entries with a changed dependency. `Object.is` stops propagation when a derived value stays equal. A newly allocated array has a new identity. The scan still visits the dependency lists and a chart that depends on the edited value recomputes its whole series.
- Input replies carry a revision, ordered indices and changed nodes. The worker and host independently validate this data and reject invalid targets. Each side reconstructs its frame using existing objects for unchanged nodes. Angular `OnPush` and React `memo` use these identities to skip unrelated child views. The parent still iterates over the list and the inspector can serialize the entire frame when its **Frame** tab is active.
- By default each visible answer gets [one dedicated worker](src/worker.ts). The client coalesces pending inputs per control and checks their meaning before forwarding an edit across a revision. The [runtime](src/runtime.ts) keeps one live context and discards it on a rejected append. A direct runtime caller can retry from validated numeric state and accepted programs. The browser demo ends a failed run and requires a new generation. The trusted sourdough fixture still uses independent `full` programs. Live transport rejects that format.
- Limits apply to the entire live program (98,304 UTF-16 code units) and serialized guest snapshot (65,536 code units), including all appends. The client and worker independently check sequence and data shapes. These checks do not authenticate the producer.
- State depends on an unchanged order of `useState` calls. Keep them unconditional and in the preamble. Element identity is positional because the only supported change is appending siblings. Reordering and arbitrary source edits require a new answer. Restart resets state. Custom events have no history replay.
- The interpreter uses a 4 MiB heap limit, a 256 KiB stack limit and monotonic deadlines. The client terminates a stalled worker. These limits do not bound total browser memory. The Angular demo uses JIT for its static host template only.

## Verification

Run `npx nx run-many -p intelligent-ui -t lint test e2e --skip-nx-cache`. These checks make no OpenAI requests. Unit tests simulate provider events, fragmented UTF-8, concurrent requests, disconnects and edits between revisions. The browser target builds the recording with a TypeScript check and runs Chromium, Firefox and WebKit using the workspace Playwright installation. Its preview server uses a temporary local port. Install the matching browser binaries if needed.

The tests cover chunking, malformed input, interrupted evaluation, invalid frames, state isolation, late edits, first table values, slider focus and DOM identity, offline updates, restart and missing-worker fallback.

The [catalog tests](src/catalog.spec.ts) check all 126 retreat configurations in one session. [Incremental tests](src/incremental.spec.ts) compare frames with an independent full program at each revision and check rollback, state binding and cumulative limits.

### Runtime and worker benchmarks

Use `npx nx run intelligent-ui:stress` for the [Node benchmark](e2e/stress.ts) and `npx nx run intelligent-ui:profile-worker` for the [Chromium worker benchmark](e2e/worker.ts). Both run without model requests. The [workloads](e2e/workloads.ts) have four controls and 28 charts of 24 points each. One slider affects 1, 7 or 28 charts. These inputs exceed the generation token budget so the runtime can be tested at its component limit.

The baseline (`live-all`) is the previous incremental compiler and persistent QuickJS context. It reevaluates the whole answer on input. The selective compiler (`live`) uses the same limits. The separate `live-full` comparison measures the older strategy of replacing entire programs during installation.

| Affected charts | Node median, baseline → selective | Chromium worker median, baseline → selective | Worker reply bytes, baseline → selective |
| --------------- | --------------------------------- | -------------------------------------------- | ---------------------------------------- |
| 1               | 0.805 → 0.055 ms                  | 1.1 → 0.1 ms                                 | 10,327 → 472                             |
| 7               | 0.763 → 0.221 ms                  | 1.0 → 0.4 ms                                 | 10,409 → 2,718                           |
| 28              | 0.755 → 0.802 ms                  | 1.1 → 1.1 ms                                 | 10,683 → 10,619                          |

These are observations from one local run. For each row and mode the Node benchmark alternates four trials of 20 warmup and 100 measured edits. It times input through worker-side validation and frame assembly. Each reported reply size is the average UTF-8 JSON equivalent, an estimate of how much data changes. Browsers use structured cloning. Chromium times 300 edits per cell across three new workers after 20 warmup edits each. Its round trip includes posting the request and receiving the reply. It excludes main-thread validation, framework rendering and paint. Browser clock resolution limits precision. Both commands report p95 as well as median time.

### Worker footprint

The 32-component workload increased QuickJS's reported `memory_used_size` from about 200 KB to 215 KB with tracking. This is a point sample after the edits. The WebAssembly linear memory buffer was 16 MiB per instantiated module, separate from the QuickJS heap limit. Neither measurement gives resident process memory. In the original inline build the four worker assets measured 825 KB in total, about 301 KB gzipped. The inline Emscripten module accounted for 262 KB gzipped. Median time from constructing a fresh worker through the first installed control was 64–68 ms for selective mode on local Chromium. Engine caches and network delivery affect startup.

### Offscreen answers

Open **Worker lab** in the demo or visit [five orders](http://127.0.0.1:4328/workers.html?count=5). Each order has independent controls, a metric and two charts. Choose 1, 5 or 20 orders. Change a few controls and scroll to the next order. Scroll past the last order to hide all answers. **Keep alive** leaves every visited worker running. Switching policies reloads the page and resets edits.

The [client](src/client.ts) observes each answer and listens for document visibility changes. Both modes defer the first worker until the answer enters view. Without IntersectionObserver, the document visibility check still applies. In managed mode, leaving view starts a 400 ms grace period. A quick return cancels suspension. Several workers can run while scrolling or when multiple answers are visible. Background tabs may throttle timers.

- The worker finishes in-flight work and queued edits, then sends a versioned checkpoint containing the accepted revision and up to 16 state slots. The host validates it, stops the clocks, terminates the worker and retains the programs, frame and mounted view in memory. Later stream revisions wait in order.
- Re-entry or a valid edit starts a fresh worker. The [runtime](src/runtime.ts) replays the accepted prefix with the saved slots, reconstructing handlers and dependencies. The client verifies the resulting frame against the retained one before forwarding queued edits and buffered programs. Matching frames leave existing DOM nodes untouched. Stale replies are ignored. Invalid checkpoints, replay drift and timeouts end the session.
- This relies on deterministic programs and stable state slots. No guest heap or functions are serialized. The checkpoint is local to this answer and disappears on disposal or reload.

### Pooled workers

Open [20 pooled answers](http://127.0.0.1:4328/workers.html?count=20&pool=2) or [keep all 20 answers active](http://127.0.0.1:4328/workers.html?count=20&pool=2&policy=always). Select **Dedicated** or **Pool of 2** to compare the policies. The header counts physical workers separately from active answers. The linear memory reading belongs to the worker and may appear on several cards. Add `pool=2` to an Angular, React or live demo URL to use the same implementation. The default remains dedicated.

Create a [pool](src/pool.ts) per page or trust boundary. Pass it to each [answer](src/client.ts) and dispose it when the owner is destroyed. The pool owns the loader choice.

```ts
import { createAnswer, createWorkerPool } from '@threadplane/intelligent-ui';

const pool = createWorkerPool({ size: 2, idleMs: 10_000 });
const answer = createAnswer({
  target: card,
  pool,
  onFrame: render,
  onError: onFailure,
});
// When removing the card
answer.dispose();
// When tearing down the whole group
pool.dispose();
```

Workers start on demand. Assignments prefer the least populated worker, creating another when every worker has clients and the pool has spare capacity. A new lease gets a unique ID. Each worker processes one request at a time in FIFO order, with a sequence number checked on every reply. Each answer can have one request pending and the client coalesces new edits per control. The host watchdog starts on dispatch, so queue time adds to latency.

Each pooled reply includes a state checkpoint. The client retains it only after validating the reply and matching its revision. After 400 ms offscreen it releases the lease once pending edits settle. The worker disposes that guest. An empty worker retains the engine for 10 seconds after its final release, then terminates. Restoring creates a fresh runtime from the saved state and accepted programs even when the engine is warm. After eviction it must also recreate the worker. Browser timers may be throttled in background tabs.

#### Isolation and failures

- Each [guest](src/guests.ts) owns a QuickJS runtime, context, globals, handlers, dependency graph, 4 MiB guest heap limit, stack limit and interrupt handler. The worker owns the Emscripten instance, Wasm linear memory, allocator and event loop. A pool limits thread count. Aggregate guest memory still scales with active answers.
- A rejected program, ordinary guest exception, heap rejection or interrupted evaluation ends that answer. Guest error details stay in the worker. The [unit tests](src/pool.spec.ts) verify independent globals and edits, guest cleanup, FIFO dispatch, idle expiry, stale messages and invalid routing.
- A Wasm trap, invalid reply envelope, wrong ID or sequence, worker error or host timeout retires the worker. The first request on a lease gets 10 seconds, subsequent operations get 1.5 seconds. A silent exit is detected on the next request. The answer with the in-flight request fails. Neighbors get one recovery attempt from their last acknowledged frame, preserving queued revisions and the latest edit per control. Restored state and frame must match before processing queued work. A repeated failure before the next accepted edit or append ends that session. Explicit pool disposal never starts recovery. Other workers and suspended answers survive worker loss.
- The [Chromium fault test](e2e/pool.ts) injects an infinite loop into one guest, then edits an answer on the same worker and another on a different worker. In two local checks the sibling waited 101–102 ms and the independent edit took 2–4 ms. Both succeeded. The test then closes a physical worker without a reply, checks that the stalled client stops and its edited neighbor recovers, edits a client on the surviving worker and starts a new answer.
- Pool only answers allowed to share a failure and scheduling boundary. Keep dedicated workers for independent termination or stronger separation. Separate QuickJS runtimes inside a shared Wasm instance do not protect one answer against a compromised engine or bound aggregate memory growth.

#### Pool benchmark

Run `npx nx run intelligent-ui:profile-pool` with Playwright Chromium and a compatible `ps`. Both configurations use the same shared 16 MiB Wasm build. The [benchmark](e2e/lifecycle.ts) alternates order over four trials per count, 40 fresh local browser sessions in total. Each trial verifies the selected loader, physical worker count, active answer count, single Wasm request, buffer sizes and distinct edited totals. It uses the recording and makes no model requests.

Median times in milliseconds. **First** and **Later** run from acquiring a worker through the first validated control. Later samples include starting the second pool worker. **Restore** measures scroll through verified replay of seven revisions, including visibility detection. **Return edit** dispatches input immediately on a separate return and ends at the updated metric DOM. Returns happen before the idle deadline.

| Answers | Workers   | First | Later | Restore | Return edit | Warm median / p95 |
| ------: | --------- | ----: | ----: | ------: | ----------: | ----------------: |
|       1 | Dedicated | 53.45 |   '-' |    31.8 |       28.15 |         0.4 / 1.1 |
|       1 | Pool      |  53.6 |   '-' |     3.5 |        3.45 |         0.4 / 1.1 |
|       5 | Dedicated | 41.25 | 20.85 |    31.6 |        27.9 |         0.4 / 1.3 |
|       5 | Pool      |  60.9 |  1.65 |    2.85 |         3.1 |         0.4 / 1.3 |
|      20 | Dedicated | 55.65 |  18.9 |      23 |        22.2 |         0.3 / 1.6 |
|      20 | Pool      | 38.55 |   1.2 |     3.3 |         2.8 |         0.3 / 1.3 |

Median Chromium renderer RSS in MiB after visiting and editing every answer. **All active** keeps every guest running. **One active** suspends offscreen guests. **Hidden** suspends every guest with pool workers still warm. Readings include the mounted DOM, caches and allocator retention. At five and 20 answers the all-active sample uses a separate browser.

| Answers | Workers   | Physical workers when all active | All active | One active | Hidden |
| ------: | --------- | -------------------------------: | ---------: | ---------: | -----: |
|       1 | Dedicated |                                1 |      129.5 |      129.5 | 130.38 |
|       1 | Pool      |                                1 |     130.41 |     130.41 | 128.84 |
|       5 | Dedicated |                                5 |     165.84 |     163.98 | 165.54 |
|       5 | Pool      |                                2 |     154.34 |      160.2 | 155.13 |
|      20 | Dedicated |                               20 |     271.36 |     223.56 | 221.78 |
|      20 | Pool      |                                2 |     178.56 |     193.77 | 177.07 |

With recovery enabled, the warm pool saved 92.80 MiB (34%) at 20 active answers and 29.79 MiB (13%) with one active. Median scroll-to-ready time fell by 86%. Cold startup showed no consistent gain. With five answers the first pooled startup was slower. These figures come from four local trials per configuration. Separate browser sessions and allocator retention can make the one-active reading exceed the all-active reading. Compare policies within this run. The Chromium lifecycle test separately verifies that both workers retire after the 10-second idle limit and the edited answer restores on a fresh worker.

### Lifecycle benchmark with the inline loader

Run `npx nx run intelligent-ui:profile-lifecycle` on a host with Playwright Chromium and a compatible `ps` command. The [benchmark](e2e/lifecycle.ts) uses the built React lab with recorded programs and makes no model requests. Each trial starts a fresh browser at 1280 × 850, visits every order and edits each to a distinct quantity. It checks the actual worker count after settling, requests garbage collection and sums RSS for the browser's renderer processes. Both policies keep the same orders mounted.

Local medians across three trials per configuration with policy order alternated and no other test jobs running. One order is visible at the first measurement. All orders are offscreen at the second.

| Orders | Policy     | Workers visible / hidden | Renderer MiB visible / hidden | Scroll to ready (ms) | Immediate return edit (ms) | Warm edit median / p95 (ms) |
| -----: | ---------- | -----------------------: | ----------------------------: | -------------------: | -------------------------: | --------------------------: |
|      1 | Keep alive |                    1 / 1 |                 170.3 / 170.4 |       Already active |                        0.9 |                   0.3 / 1.2 |
|      1 | Suspend    |                    1 / 0 |                 169.5 / 167.9 |                 39.8 |                       39.7 |                   0.3 / 0.9 |
|      5 | Keep alive |                    5 / 5 |                 223.7 / 223.8 |       Already active |                        1.6 |                   0.3 / 1.1 |
|      5 | Suspend    |                    1 / 0 |                 219.3 / 216.5 |                 39.3 |                       40.5 |                   0.3 / 0.8 |
|     20 | Keep alive |                  20 / 20 |                 356.4 / 356.4 |       Already active |                        1.9 |                   0.3 / 0.7 |
|     20 | Suspend    |                    1 / 0 |                 244.6 / 241.2 |                 40.7 |                       40.9 |                   0.3 / 0.7 |

With 20 orders and one visible, suspension saved about 112 MiB (31%) at the median. Observed readings spanned 354–357 MiB with all workers retained and 244–246 MiB with suspension. A separate run that overlapped with test work showed similar savings at 20 orders (111 MiB), but a much larger difference at five (39 MiB vs 4 MiB). Treat the benefit for short threads as uncertain.

RSS includes rendered views, caches, shared pages and memory the allocator may retain. Termination releases the worker even when RSS stays high. The 16 MiB Wasm buffer capacity per worker cannot be counted as resident savings.

Scroll to ready measures viewport re-entry through validated replay. A separate return dispatches an input immediately, before the visibility callback. Edit timings end at the metric DOM mutation and exclude paint. Warm samples pool 60 edits per trial after five warmups. The ~40 ms restoration cost can overlap with reading the answer. An immediate edit waits for it.

### Sharing compiled WebAssembly

Both the recorded and live answer clients default to **Shared 16 MiB**. The [worker lab](http://127.0.0.1:4328/workers.html?count=20&wasm=shared) lets you switch loaders and shows each worker's latest startup or replay time. Switching reloads the page.

- **Inline** uses the original single-file QuickJS variant in each worker.
- **Per worker** fetches the external Wasm asset and calls the compiler inside each worker, including after suspension. Browsers may reuse cached responses or native code.
- **Shared 16 MiB** and **Shared 8 MiB** each start a single lazy [compilation](src/wasm.ts) in the page alongside the first worker. Concurrent starts await the same promise. The host sends the [compiled module](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Module) by structured clone with each worker's first install or restore. The [worker](src/worker.ts) uses QuickJS's `newVariant` to instantiate it with private linear memory, a separate runtime and its own interrupt limits. Only the module stays cached when the last worker terminates. A failed fetch or compilation clears the cache for retry. That start and unsupported module clones fall back to inline loading.

The external modes use `@jitl/quickjs-wasmfile-release-sync` pinned to the same 0.32.0 release as the inline loader. Vite emits a hashed 503,134-byte Wasm asset. Use `application/wasm` for streaming compilation. The loader can also compile a complete buffer. The built demo includes both external assets and the inline fallback. Each shared page fetches only the selected Wasm asset. The shared path requires the page to be able to fetch and compile Wasm. Test deployment CSP and caching separately.

### Module benchmark

Run `npx nx run intelligent-ui:profile-modules` with the same prerequisites as the lifecycle benchmark. The [harness](e2e/lifecycle.ts) rotates loader order over three trials per count in fresh local Chromium instances. It rejects fallback, checks worker counts and verifies one Wasm request per shared page, one per external worker in per-worker mode and none for inline. Request counts include cache hits.

- **First** and **later** measure worker creation through the first validated control. The first answer pays for asset loading. Later samples pool results from subsequent answers on the same page.
- **Restore** starts at scrolling back and includes visibility detection, a fresh worker and verified replay of all seven revisions. **Return edit** is a separate trial within the same page that dispatches an edit immediately on returning and measures through DOM update.
- **One** is renderer RSS after visiting and editing every answer and letting offscreen workers terminate. **All** keeps every visited worker alive in a separate browser for 5 and 20 answers. At one answer the measurements coincide. These are settled process measurements with the same mounted DOM. They do not isolate guest heaps.

The following medians come from 45 local Chromium sessions. Timings are milliseconds. RSS is in MiB. **Hidden** is the managed page after all workers terminate. There is no later startup sample for a single answer.

| Orders | Loader     | First | Later | Restore | Return edit |   One |   All | Hidden |
| -----: | ---------- | ----: | ----: | ------: | ----------: | ----: | ----: | -----: |
|      1 | Inline     |  72.8 |     — |    40.9 |        40.2 | 171.5 | 171.5 |  169.9 |
|      1 | Per worker |  39.1 |     — |    30.5 |        31.3 | 169.0 | 169.0 |  168.4 |
|      1 | Shared     |  35.1 |     — |    22.3 |        20.4 | 169.1 | 169.1 |  169.2 |
|      5 | Inline     |  68.9 |  28.8 |    42.9 |        42.2 | 218.2 | 222.0 |  215.8 |
|      5 | Per worker |  35.0 |  19.1 |    31.6 |        31.4 | 216.3 | 213.2 |  214.5 |
|      5 | Shared     |  31.5 |  16.6 |    21.9 |        21.1 | 204.1 | 207.3 |  203.3 |
|     20 | Inline     |  60.6 |  27.1 |    42.1 |        47.7 | 238.7 | 352.1 |  236.4 |
|     20 | Per worker |  33.9 |  17.9 |    30.5 |        37.8 | 252.9 | 337.0 |  250.6 |
|     20 | Shared     |  29.7 |  15.8 |    20.3 |        21.9 | 248.7 | 305.2 |  247.6 |

At 20 answers, moving from inline to external Wasm accounted for most of the first-start improvement. Sharing the same external module saved a further 4.2 ms on the first answer and 2.1 ms on later starts. The shared fetch overlaps worker startup. The per-worker fetch starts inside the worker. On restore, sharing saved a further 10.2 ms (33%) over the per-worker loader. Warm edit medians were 0.2–0.3 ms across the matrix. A managed 20-answer page made one Wasm request in shared mode versus 22 in per-worker mode, including two restores. No measured trial used the fallback.

Sharing reduced RSS at 20 resident workers by 46.9 MiB versus inline and 31.8 MiB versus per-worker loading. With just one active worker after 20 visits, shared RSS was 10.0 MiB higher than inline. The managed results include allocation and reclamation during the 400 ms grace period. Use sharing for faster starts and restores, and keep suspension for long conversations. Three trials per cell give directional results. Browser caches, network conditions and allocator behavior can change them.

### QuickJS with 8 MiB of initial linear memory

Try the [8 MiB worker lab](http://127.0.0.1:4328/workers.html?count=20&wasm=compact) or [8 MiB print studio](http://127.0.0.1:4328/recordings.html?renderer=angular&example=studio&wasm=compact). Add `wasm=compact` to the query string for either renderer, including live mode. Worker lab displays the last measured capacity for each answer. Suspended answers keep the measurement on screen after termination.

Run `npx nx run intelligent-ui:build-wasm` to generate `libs/intelligent-ui/dist/quickjs-8m.wasm`. The Nx build, test and serve targets also generate it. Keep the output untracked. The [build script](build-wasm.mts) specializes the linked 0.32.0 Wasm binary. It checks the upstream SHA-256 digest, locates the unique memory import and lowers its minimum from 256 to 128 pages of 64 KiB. This changes one byte. Executable code, data segments, stack layout and the maximum are identical. A different upstream build requires review before changing the digest.

The stock import rejects an 8 MiB memory. The smaller import also needs a matching allocation, since the stock JavaScript glue defaults to 16 MiB. The [runtime](src/runtime.ts) creates private growable memory for the smaller variant, passes it to QuickJS and verifies that the engine uses it. The 4 MiB guest heap limit, 256 KiB guest stack limit and deadlines remain in place. Both binaries are 503,134 bytes. This experiment changes initial capacity without changing download size.

The [variant tests](src/compact.spec.ts) compare every revision, edits and replay with the stock engine for both the print studio and the 32-component workload. Both fit in 8 MiB. A separate 3 MiB guest allocation exercises growth while a second instance stays at 8 MiB. The 5 MiB allocation exceeds the guest limit and fails.

### Initial memory benchmark

Run `npx nx run intelligent-ui:profile-memory`. Both modes share a compiled module across isolated workers. The [harness](e2e/lifecycle.ts) alternates loader order over four trials per count, using fresh Chromium instances and the same visit, edit, suspend and restore sequence as the module benchmark. It checks the selected mode, absence of fallback, single Wasm request, active worker count and reported buffer lengths. RSS is sampled after settling and requesting garbage collection. Each measurement includes mounted views and renderer allocations. All-worker samples use a separate browser at five and 20 answers.

Medians from 40 Chromium sessions, with timing in milliseconds and memory in MiB. Linear capacity is the sum of the reported buffer lengths with every worker active. **One**, **All** and **Hidden** refer to renderer RSS under the same conditions as the module benchmark.

| Orders | Initial MiB | Linear capacity | First | Later | Restore | Return edit |    One |    All | Hidden |
| -----: | ----------: | --------------: | ----: | ----: | ------: | ----------: | -----: | -----: | -----: |
|      1 |          16 |              16 | 37.35 |     — |   19.65 |       21.70 | 169.16 | 169.16 | 169.21 |
|      1 |           8 |               8 | 34.90 |     — |   19.95 |       20.45 | 169.84 | 169.84 | 169.88 |
|      5 |          16 |              80 | 35.60 | 17.35 |   20.65 |       21.65 | 205.91 | 206.46 | 205.13 |
|      5 |           8 |              40 | 37.55 | 17.55 |   20.75 |       19.85 | 204.89 | 209.54 | 204.32 |
|     20 |          16 |             320 | 37.50 | 17.35 |   21.10 |       20.65 | 241.55 | 306.68 | 240.74 |
|     20 |           8 |             160 | 35.85 | 17.05 |   20.95 |       21.20 | 239.38 | 281.61 | 222.37 |

Both variants retained their initial buffer sizes on this workload. Warm edits took 0.2–0.3 ms at the median. The first-start differences changed direction with the number of answers. Restore medians differed by at most 0.30 ms. The smaller initial buffer halved capacity while the change in resident memory was much less predictable. At 20 active workers, individual renderer RSS samples ranged from 243.5 to 306.9 MiB with the stock module and 235.4 to 307.1 MiB with the smaller one.

To repeat the 20-worker RSS comparison separately, run `npx nx run intelligent-ui:profile-memory --args="--resident-only"`. Six additional pairs of fresh browsers alternated which variant ran first and kept all 20 workers alive. Median renderer RSS was **308.07 MiB for stock and 307.77 MiB for compact**. The 25 MiB gap in the original run did not reproduce. One compact run measured 241.86 MiB while the other five ranged from 305.83 to 309.08 MiB.

Keep 16 MiB as the default. The smaller variant reliably halves initial buffer capacity, but this workload showed no consistent improvement in renderer RSS, startup or replay. Buffer length includes pages that the workload may never touch. With suspension enabled and only one answer visible, the capacity difference falls to 8 MiB for the whole page. The smaller variant also has less space before the first growth and needs a reviewed build step on each QuickJS upgrade.

### Live verification

**Paid live verification** requires the local dev server and a configured key. Run `npx nx run intelligent-ui:verify-live` in another terminal. This [Chromium check](e2e/live.ts) sends one team retreat and one print studio request. It reads each completed source from the inspector, replays it through both compiler paths, compares intermediate edits, then verifies the browser's metric and both charts. It also reports whether the first edit preceded the formula block. Timing and model output can vary. This target is separate from the offline tests.

## Limits

Live generation is a local development feature. The [live compiler policy](src/live-policy.ts) emits code from recognized syntax for state, numeric calculations, formatting, arrays and paired control setters. Unsupported expressions fail closed. Recording mode permits broader guest JavaScript and is for trusted fixtures only. Never execute generated source in the application realm or infer executable content from ordinary chat text.

Keep the dev server private. Local origin checks do not authenticate users. The static build includes only recording mode. Before deployment, review engine and compiler resource limits, isolate the origin, evaluate CSP, authenticate program delivery, bind each stream to an answer and enforce per-user spending limits.
