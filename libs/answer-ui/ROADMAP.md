# Answer UI productization roadmap

**Decision for 0.5.0-rc.10 preparation.** Keep Answer UI experimental. The stable SDK is `0.4.0`. The [published SDK preview](https://github.com/cacheplane/threadplane/releases/tag/v0.5.0-rc.8) is `0.5.0-rc.8`. The [optional middleware previews](../../apps/website/content/docs/shared/middleware/guides/answer-ui.mdx#install-the-preview) ship separately as `@threadplane/middleware@0.2.0-rc.0` and `threadplane-middleware==0.4.0rc1`. The next middleware previews, `0.2.0-rc.1` and `0.4.0rc2`, pair with SDK `0.5.0-rc.10` for local verification. Keep the public installation guides on the published versions until all three releases are verified.

Start with the [Angular](../../apps/website/content/docs/angular/chat/migrations/upgrading.mdx#test-the-050-candidate-from-040) or [React](../../apps/website/content/docs/react/chat/migrations/upgrading.mdx#test-the-050-candidate-from-040) migration guide to try the published preview. The [offline checks](DEVELOPMENT.md#evaluate-natural-questions) exercise scripted choices, rendering and request delivery. The current agent integration has no fresh live quality score. Keep control sharing off on unverified deployments.

## What still blocks stable support?

The renderer results below come from the rc.6 review on 29 December 2026. Repeat checks against the exact candidate under review. Keep its commit, package versions, environment, owner, result and remaining risks together.

| Milestone | Earlier evidence | Still needed |
| --- | --- | --- |
| M0 | Both chat replays and the Pancakes replay ran on one candidate. | Agree on thresholds and a reference device for the [scorecard](#proposed-scorecard). |
| M1 | Tests covered parser limits, [bounded compilation](#m1--keep-failures-inside-the-affected-block), missing assets, stalled engines, Retry and reload. | Recheck slow Markdown inputs and review execution boundaries on the candidate. |
| M2 | Both frameworks exercised three integration paths. The earlier live runs used native LangGraph, AG-UI and B4.run. | Record a [physical phone run](PHONE.md#check-the-actual-device) separately from emulation. Check touch, speech and zoom. Have an outside developer complete the three paths. |
| M3 | All 74 [clean-app checks](verify-install.mts) passed in Angular and React with packed and published rc.6 packages. | Check upgrades and new installs separately. Rehearse a staged rollout and rollback with the actual application, server and cached assets. |
| M4 | No independent pilot results recorded. | Complete independent Angular and React pilots, including recovery and rollback. |

## What the preview must deliver

> My pancake recipe uses 240 g of flour and two eggs for four people. How much do I need for a crowd?

Change the servings to five while the answer streams. The first totals should show **300 g and 2.5 eggs**. Focus stays on the slider. Scrolling away and back preserves the choice while the answer remains mounted. Reopening saved history starts at four. Moving the slider makes no model request. If execution fails, the recipe remains readable.

Use the [recorded airline conversation](../../examples/chat/angular/e2e/fixtures/generative-ui.json) to check the three renderers. Use the [shared message fixtures](../../fixtures/generative-ui/turns.json) to check plain Markdown and how each message is classified.

| Traveler's request | Format | What to verify |
| --- | --- | --- |
| Explain the connection rules | Markdown | Prose loads without downloading the interactive engine. |
| Set up a flight alert | A2UI | The app authorizes the form action. One submission sends one turn. |
| Filter the operations dashboard | JSON Render | An app-owned store updates the existing table. |
| Try different arrival delays | Answer UI | The calculation runs locally. Earlier replies remain usable. |

The [shared projection](../content/src/messages/create-message-content.ts) supports up to four `answer-ui-v1` blocks in a Markdown message. Chat runs the blocks of a reply it saw arrive and waits for the reader in any other message. An app can decide instead with `accepts`. A successful compile alone grants no authority. Markdown remains the durable record. See the [agent contract](design/agents.md) and [research summary](experiments.md#what-the-evidence-supports).

## Release decisions

M1 and M2 can run in parallel after M0. Both must pass before marking M3 complete. Publishing a preview leaves any outstanding safety and usability checks open. Require evidence for all five milestones before recommending stable support.

### M0 · Select a candidate and record the baseline

**Chat and runtime maintainers.** Start from main and run the [Angular](../../examples/chat/angular/e2e/generative-ui-coexistence.spec.ts) and [React](../../examples/chat/react/e2e/coexistence.spec.ts) conversation replays. These tests already cover the three renderers together. Add the [Pancakes replay](DEVELOPMENT.md#try-it-without-a-key) to the comparison. Record browser, device, worker policy, network conditions and build revision.

Review the experimental branches by change. Their shared history includes the control settings work at `b905e2ea0` and tests at `4c3e08769`.

| Source | Candidate decision |
| --- | --- |
| `blove/live-conversation-polish` and `blove/intelligent-ui-round-two` | Review the shared work once. Keep edits local by default. Defer sending settings to an agent. |
| `blove/intelligent-ui-round-two` through `5f17e09fa` | Evaluate work-based limits, rollback notices and keyboard fixes first. Separate new drawing features and model-assisted correction. |

**Pass when** both frameworks reproduce the two scenarios and each proposed change has a recorded decision. Use the same candidate for the safety and usability checks below.

### M1 · Keep failures inside the affected block

**Runtime and content maintainers.** Track the [known risks](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md#13-open-risks) with regression tests.

1. **Protect plain chat first.** Recheck the CRLF fence failure reported with `@cacheplane/partial-markdown@0.6.1` against the [current dependency](../content/package.json). Test LF, CRLF and a stream split between CR and LF in both chats. Recheck the reported deeply nested JSON slowdown and limit depth and work before expensive parsing.
2. **Keep compilation on the page, with bounded work.** This is decided. Limits hold the size of a message, the speculative parses, the text read ahead and the revisions. Cancel superseded work and discard results after replacement or disposal. Retain an independent hard stop for a stalled guest, which runs in a worker.
   - **Why.** On 18 recorded answers with a 6x CPU slowdown, the longest step was 21 ms for the first block and under 7 ms for later ones. Only text built to be slow, near the size limit, [takes longer](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md#72-where-compilation-runs). A second worker would add a file to load, messages to order and one more way to fail.
   - **Reopen this when** a real phone shows a compile step over 50 ms on an ordinary answer, reopening a long conversation is slow because of compiling, or a limit is raised.
3. **Keep managed, dedicated workers as the chat default.** Test suspension, restoration, eviction and cleanup. Exercise missing assets, blocked Wasm and worker termination. Keep pooling experimental while neighboring answers share a failure boundary.
4. **Review execution authority end to end.** Check provenance, parsing, compiler input, guest capabilities, frame validation and component overrides. Exercise quoted text, unauthorized history, interrupted streams and replaced answers.

**Pass when** independent review finds no unresolved execution-boundary failures, stale controls cannot act, and losing a block leaves its sibling and the surrounding text usable. Report performance against the baseline.

### M2 · Verify the full conversation and developer experience

**SDK, integrations and design.** Try the same message in stock chat, with a typed range override and through a headless view. Ask a developer outside the team to complete all three paths from the packed guide.

Stream two calculators and edit both early. Interrupt, retry, replace under the same ID, fork and reopen. Check independent values, prose-only Copy, keyboard focus, screen-reader notices, touch, zoom and dark mode. Try a broken override and a browser where the runtime cannot start.

| Route | Evidence needed in both frameworks before claiming support |
| --- | --- |
| Native LangGraph.js and Python | Match instructions to compiler version. Verify stable IDs, cancellation, authorized history and replay with and without server validation. |
| AG-UI and the Python bridge | Inspect events with raw events disabled. Include a tool call, a changed final snapshot ID and a late failure after an earlier answer. |
| B4.run over AG-UI | Measure buffering in the validating after hook. Surface `RUN_ERROR` on an HTTP success. |
| B4.run native POST | Demonstrate early interaction, abort and final reconciliation. Document limits on tools and reattachment. |

**Pass when** at least one streaming route works in both frameworks, the outside developer completes the integrations and the engine's own recorded browser suites run in CI. The [current workflow](../../.github/workflows/ci.yml) checks engine lint, tests and packaging and runs the chat example suites. Keep unverified routes labeled as examples. Verify ownership, quotas, cancellation and server-side credential handling for hosted demos.

### M3 · Verify independent installation and publish an experimental candidate

**Packaging and release maintainers.** The [package check](check-package.mts) installs a tarball and exercises the CLI. The [install check](verify-install.mts) builds a clean React app and a clean Angular app with no workspace links and uses them in a browser.

1. The [builder](build-package.mts) writes the package to `dist/libs/answer-ui`, where the [release verifier](../../scripts/verify-release-versions.mjs) looks for it. The playground builds to `dist/playground/answer-ui`, and a [test](src/build-folders.spec.ts) keeps the two apart.
2. Verify declarations, optional peers, CLI, notices, licenses and the support matrix in the tarball. Serve both builds at their actual deployed paths, including iframe URLs without a trailing slash. Verify the framework that loaded, worker URLs, Wasm MIME type and worker content security policy. Keep unrelated pages under their existing policy.
3. After building the nine SDK packages, run `node scripts/react-parity/verify-upgrade.mjs` with a populated npm cache. It upgrades installed 0.4.0 apps and lockfiles to local tarballs in Angular 20–22 and React 19. Check both adapters, the JSON Render dependency, custom message rows and the A2UI 0.9 to 1.0 migration. The matrix uses local transports.
4. Run `npx nx run examples-answer-ui-integration:rollback` with Playwright Chromium. This uses the current build, recorded Markdown and a simulated incompatible worker. Check worker shutdown, inert history, unknown fences and recovery with matching assets. The [manual exercise](../../cockpit/render/answer-ui/README.md) also lets a reviewer stop and restart a block.
5. For a release approved for publication, follow the [release process](../../docs/RELEASE.md#phase-2-publish) for all nine packages. Once npm serves every tarball, set `v` to the exact published version and repeat the clean-app check with `npx nx run answer-ui:verify-install --registry "$v"`.
6. Follow the [rollback guide](REFERENCE.md#roll-back-an-integration) on the deployment. Limit access to a small group. Restore the actual previous build, lockfile, server configuration and assets. Check open tabs, fresh sessions, saved threads and normal text sends before expanding access. Record this separately from the offline rehearsal.

**Pass when** clean apps work from the tarball before publication and from the exact registry version afterward. Verify `next` and `latest` before changing public installation guidance. Confirm that Markdown and JSON Render still work, that migrated A2UI forms submit once and that none of those conversations downloads the Answer UI engine. Require a successful deployment rollback.

### M4 · Decide on stable support

**Product and maintainers.** Recruit an independent app in each framework. Review setup time, misleading answers, failed turns, recovery, accessibility and support burden. Document compatibility between source language, compiler, runtime, saved Markdown and assets.

**Pass when** both pilots upgrade and roll back, older history remains readable, unsupported versions stay inert and no critical safety or data-loss issue remains. Keep the release experimental if those conditions are unmet.

## Proposed scorecard

Agree on thresholds and a reference device at M0. These are targets for review. Use the [conversation benchmark](BENCHMARK.md) to compare 1, 5 and 20 answers under the same worker policy. Record the peak worker count during startup separately from the count after scrolling settles. Desktop timings are advisory. Measure streaming and touch on the reference device. The [earlier measurements](experiments.md) used different workloads.

| Question | Evidence to collect |
| --- | --- |
| Does the answer work? | Run the [14 questions](e2e/questions.ts) three times each. Aim for 38 useful first answers out of 42 and at least two per question. Check assumptions, arithmetic, units and endpoints. Score the choice of format separately in chat. |
| Can people use it while it streams? | Compare 1, 5 and 20 answers. Record cold and warm time from fence to first control. Target p95 input-to-paint below 100 ms and p95 restore below 250 ms. Investigate regressions over 10% in median startup or peak memory. |
| Does it release resources? | Measure JS heap, Wasm allocation, process memory and workers separately. Require zero active guest workers and clocks after teardown, no sustained growth over repeated cycles and no compiler, QuickJS or Effect downloads for Markdown-only chat. |
| Is recovery worth its cost? | Retain originals in the evaluation set. Count eligible failures, repairs, successful recoveries, latency and cost separately. Allow at most one explicitly authorized model correction per eligible failure. |
| Can an operator disable it? | Turn off the agent format and set `answerUi` to `false`, cancel active work and replay inert history. Record failure category, version, route and timing. Omit prompts, source and control values by default. |

## Reproduce the baseline

Run from the workspace root. The [transcript profiler](e2e/transcript.ts) uses the built chat examples and recorded model responses.

```sh
npx nx run-many -t lint test check-package --projects=answer-ui --parallel=1 --skip-nx-cache
npx nx run answer-ui:e2e
npx nx run answer-ui:e2e-view
npx nx e2e examples-chat-react
npx nx e2e examples-chat-angular
npx nx build examples-chat-react
npx nx build examples-chat-angular --configuration=production
npx nx run answer-ui:profile-transcript
```

Use [offline evaluation](DEVELOPMENT.md#evaluate-natural-questions) to verify the current integration. Paid collection remains paused. A future approved comparison needs a frozen model, effort, instruction version, budget and independent samples.

## Deferred decisions

Keep durable control snapshots, inline A2UI and JSON Render, a general plug-in system, app commands and workflow orchestration outside the first release. Exclude unrestricted JavaScript. Add new controls when real questions demonstrate a gap.

Keep [control sharing](REFERENCE.md#tell-the-model-where-people-left-the-controls) off on unverified endpoints. An explicitly configured session can send eligible settings on a later user turn. Moving a control alone makes no request. Before activation, verify the [receiver](../../packages/threadplane-middleware/RECEIVER.md) on that deployment, including storage, traces, cancellation and rollback. The JavaScript transport adapters in the [probe](../../examples/answer-ui-integration/README.md) are local fixtures.

### Can the existing agent decide when interaction helps?

**Current decision.** The writer chooses the format in its ordinary answer call. Use core instructions with optional developer defaults when there is no planner. An existing planner or server tool can request allowed capabilities for the next writer call. Keep the earlier rule, subject-mapping and hybrid policies in the [benchmark](DEVELOPMENT.md#evaluate-natural-questions). The preview has no fresh model-quality score.

#### Historical policy results recorded 29 December 2026

The following results were recorded at `68ad1b692`. Rules were then the default. In two runs with `gpt-5.4-mini` at low effort, model-led guidance passed 39 of 60 transfer turns both times, compared with 35 for rules. Across 54 open turns the counts were 38 and 37. Nine standalone tools in the transfer suite received extra prose in both model-led runs. In the open set, four explanations lacked an interactive example on both runs. These automated checks cover two panels. They do not establish a gain on the entire held-out matrix.

At `990f862cb`, 484 of 600 held-out turns passed twice. Of the 116 that missed, 112 had a format error on at least one run. In the Python decorator example, switching between two wrappers helped explain a missing return value. The follow-up “`print(load_prices.__name__)` says wrapper, is that a problem?” needed a verdict and a small fix. The historical follow-up rules encouraged a second demonstration.

The [fixed-history experiment](DEVELOPMENT.md#isolate-selection-and-generation) now separates the effect of format guidance from the effect of suggesting components. With `gpt-6.2-sol` at medium effort on 62 open programming turns, 26 passed twice with the original model policy. Giving the intended format raised that to 62. Adding component names and their catalog groups gave 61. The remaining miss was a static note where a reader needed to try a change. The supplied format is diagnostic information unavailable in normal chat.

The effect depends on the questions and generator. On 54 mixed-topic turns, replay, target format and target format with components scored 51, 53 and 54 with the chat model. An earlier experiment on those questions with `gpt-5.4-mini` at low effort scored 40, 43 and 39. The smaller model sometimes returned a static diagram with nothing a reader could change. Each experiment fixed its own prior replies. These figures compare the interventions within each experiment.

We compared the earlier policies on the same 600 held turns in 234 conversations with two fresh collections per policy, using `gpt-6.2-sol` at medium effort. The revised opt-in reused existing hints for worked examples and measurements. The policies shared a catalog and made one request per turn.

| Policy | Turns passing twice | Conversations passing twice | Repeated missing examples | Repeated unwanted blocks |
| --- | ---: | ---: | ---: | ---: |
| Default rules | 479 | 146 | 40 | 39 |
| Previous model opt-in | 383 | 113 | 157 | 10 |
| Revised model opt-in | 464 | 139 | 54 | 42 |

The last two columns count prose alone on a mixed target and any block on a prose target, respectively. They omit other errors and decisions that varied between runs. On a separate panel of 32 fresh turns the rules passed 29 twice and the revised opt-in passed 27. A broader exception for simple checks passed all 62 calibration turns twice but only 400 of 600 held turns. We kept that exception out of the revised catalog.

**Next decision.** The [held inventory](src/matrix.spec.ts) includes two conflicting prose and interaction targets, giving an automated ceiling of 598/600. Preserve the denominator and review any rubric changes separately. When a new blind comparison is authorized, compare agents with and without an existing planner separately. Measure whole-thread success, both error directions, instruction size, latency and cost. Keep assisted results separate from end-to-end results.
