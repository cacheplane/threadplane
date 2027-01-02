# Answer UI productization roadmap

**Use the published preview for evaluation. Keep Answer UI experimental.** The stable SDK is `0.4.0`. The [`v0.5.0-rc.11` release](https://github.com/cacheplane/threadplane/releases/tag/v0.5.0-rc.11) is commit `10a6ac41b187371e9d16b7c133dfc5fe76840255`. Pin all SDK packages to `0.5.0-rc.11`. For control replay and recorded follow-ups, the [optional middleware previews](../../apps/website/content/docs/shared/middleware/guides/answer-ui.mdx#install-the-preview) are `@threadplane/middleware@0.2.0-rc.2` and `threadplane-middleware==0.4.0rc3`.

Start with the [Angular](../../apps/website/content/docs/angular/chat/migrations/upgrading.mdx#test-the-050-candidate-from-040) or [React](../../apps/website/content/docs/react/chat/migrations/upgrading.mdx#test-the-050-candidate-from-040) migration guide. Keep edits local. The [offline checks](DEVELOPMENT.md#evaluate-natural-questions) exercise scripted choices, rendering and request delivery. **There is no live quality score for the current agent integration.** Paid collection remains paused.

## What still blocks stable support?

Keep published results, local checkout tests and deployed observations separate. Repeat each applicable check on the exact candidate under review. Prior results cannot clear a new candidate.

| Milestone | Evidence available | Still needed |
| --- | --- | --- |
| M0 | The rc.6 review on 29 December 2026 covered both chat replays and Pancakes. | Freeze the [scorecard](#proposed-scorecard), reference phone and baseline revision. Repeat both scenarios. |
| M1 | Tests cover line endings, JSON depth, [bounded compilation](#m1--keep-failures-inside-the-affected-block), worker failures and recovery. | Review the execution boundary independently and measure slow inputs on the candidate. |
| M2 | CI has two [engine browser lanes](../../.github/workflows/ci.yml). The [starters](../../examples/answer-ui-starters/README.md#verify-a-conversation) replay six turns and three edits per language. The [open suite](src/trajectory.spec.ts) checks 36 scripted turns in 12 conversations with 25 edits. | Check [touch, speech and zoom on a physical phone](PHONE.md#check-the-actual-device). Observe outside developers completing the integrations. Evaluate live answers separately. |
| M3 | The published rc.11 [clean-app check](verify-install.mts) passed 76/76 checks across Angular and React. The [local upgrade matrix](../../scripts/react-parity/verify-upgrade.mjs) covers both LangGraph and AG-UI on React 19 and Angular 20, 21 and 22. | Repeat clean installs and upgrades for each candidate. Rehearse [rollback on the deployed origin](../../examples/answer-ui-integration/README.md#rehearse-a-deployed-rollback) with the real server and cached assets. |
| M4 | No independent pilot results recorded. | Complete [one independent pilot in each framework](#m4--decide-on-stable-support), including recovery and rollback. |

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

**Chat and runtime maintainers.** Pin the candidate commit. Run the [Angular](../../examples/chat/angular/e2e/generative-ui-coexistence.spec.ts) and [React](../../examples/chat/react/e2e/coexistence.spec.ts) conversation replays. These tests cover the three renderers together. Add the [Pancakes replay](DEVELOPMENT.md#try-it-without-a-key) to the comparison. Record browser, device, worker policy, network conditions and build revision.

**Pass when** both frameworks reproduce the two scenarios and reviewers agree on the comparison build, device and thresholds before measuring. Use the same candidate for the safety and usability checks below.

### M1 · Keep failures inside the affected block

**Runtime and content maintainers.** Track the [known risks](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md#13-open-risks) with regression tests.

1. **Protect plain chat first.** The [current parser](../content/package.json) uses `@cacheplane/partial-markdown@0.6.2`. [Projection tests](../content/src/messages/line-endings.spec.ts) cover LF, CR, CRLF and a stream split between CR and LF. The [JSON depth guard](../content/src/json/depth.ts) stops parsing before level 129. Recheck both chats with these inputs and long Markdown streams. Confirm ordinary text stays responsive.
2. **Keep compilation on the page, with bounded work.** This is decided. Limits hold the size of a message, the speculative parses, the text read ahead and the revisions. Cancel superseded work and discard results after replacement or disposal. Retain an independent hard stop for a stalled guest, which runs in a worker.
   - **Why.** On 18 recorded answers with a 6x CPU slowdown, the longest step was 21 ms for the first block and under 7 ms for later ones. Only text built to be slow, near the size limit, [takes longer](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md#72-where-compilation-runs). A second worker would add a file to load, messages to order and one more way to fail.
   - **Reopen this when** a real phone shows a compile step over 50 ms on an ordinary answer, reopening a long conversation is slow because of compiling, or a limit is raised.
3. **Keep managed, dedicated workers as the chat default.** Test suspension, restoration, eviction and cleanup. Exercise missing assets, blocked Wasm and worker termination. Keep pooling experimental while neighboring answers share a failure boundary.
4. **Review execution authority end to end.** Check provenance, parsing, compiler input, guest capabilities, frame validation and component overrides. Exercise quoted text, unauthorized history, interrupted streams and replaced answers.

**Pass when** independent review finds no unresolved execution-boundary failures, stale controls cannot act, and losing a block leaves its sibling and the surrounding text usable. Report performance against the baseline.

### M2 · Verify the full conversation and developer experience

**SDK, integrations and design.** Give a developer outside the team the packed guide and a clean app in their framework. Repeat in the other framework. Observe the [printing example](README.md#one-message-with-a-block) in stock chat, with a [typed slider override](README.md#your-own-slider) and in a [headless view](README.md#your-own-renderer). In each case, start at 30 copies ($60) and change to 35 ($70) with no extra turn. Record minutes to first result, each point of confusion and any help given. If a maintainer has to patch the app, fix the guide or API and repeat with a new reader.

Stream two calculators and edit both early. Interrupt, retry, replace under the same ID, fork and reopen. Check independent values, prose-only Copy, keyboard focus, screen-reader notices, touch, zoom and dark mode. Try a broken override and a browser where the runtime cannot start.

| Route | Evidence needed in both frameworks before claiming support |
| --- | --- |
| Native LangGraph.js and Python | Match instructions to compiler version. Verify stable IDs, cancellation, authorized history and replay with and without server validation. |
| AG-UI and the Python bridge | Inspect events with raw events disabled. Include a tool call, a changed final snapshot ID and a late failure after an earlier answer. |
| B4.run over AG-UI | Measure buffering in the validating after hook. Surface `RUN_ERROR` on an HTTP success. |
| B4.run native POST | Demonstrate early interaction, abort and final reconciliation. Document limits on tools and reattachment. |

The [CI workflow](../../.github/workflows/ci.yml) installs Chromium, Firefox and WebKit. Its interactions lane runs `e2e-view`, `e2e-browsers` and the Chromium conversation check. Its playground lane runs `e2e` and `visual`. Check both results for the candidate. Use the [phone checklist](PHONE.md) for physical evidence.

**Pass when** both lanes pass, at least one streaming route works in both frameworks, outside developers complete all three paths in each framework and the device checks pass. Keep unverified routes labeled as examples. Verify ownership, quotas, cancellation and server-side credential handling for hosted demos.

### M3 · Verify installation, upgrade and recovery

**Packaging and release maintainers.** The [package check](check-package.mts) installs a tarball and exercises the CLI. The [install check](verify-install.mts) builds a clean React app and a clean Angular app with no workspace links and uses them in a browser.

1. The [builder](build-package.mts) writes the package to `dist/libs/answer-ui`, where the [release verifier](../../scripts/verify-release-versions.mjs) looks for it. The playground builds to `dist/playground/answer-ui`, and a [test](src/build-folders.spec.ts) keeps the two apart.
2. Run `npx nx run answer-ui:verify-install` before publication. Verify declarations, optional peers, CLI, notices, licenses and the support matrix in the tarball. Serve both builds at their actual deployed paths, including iframe URLs without a trailing slash. Verify the framework that loaded, worker URLs, Wasm MIME type and worker content security policy. Keep unrelated pages under their existing policy.
3. After building the nine SDK packages, run `node scripts/react-parity/verify-upgrade.mjs` with a populated npm cache. It upgrades installed 0.4.0 apps and lockfiles to local tarballs in Angular 20–22 and React 19. Check both adapters, the JSON Render dependency, custom message rows and the A2UI 0.9 to 1.0 migration. The matrix uses local transports.
4. Run `npx nx run examples-answer-ui-integration:rollback` with Playwright Chromium. This uses the current build, recorded Markdown and a simulated incompatible worker. Check worker shutdown, inert history, unknown fences and recovery with matching assets. The [manual exercise](../../cockpit/render/answer-ui/README.md) also lets a reviewer stop and restart a block.
5. For a release approved for publication, follow the [release process](../../docs/RELEASE.md#phase-2-publish) for all nine packages. Once npm serves every tarball, set `v` to the exact published version and repeat the clean-app check with `npx nx run answer-ui:verify-install --registry "$v"`.
6. [Rehearse a deployed rollback](../../examples/answer-ui-integration/README.md#rehearse-a-deployed-rollback) on an isolated cohort. Record this separately from the offline rehearsal.

**Pass when** clean apps work from the tarball before publication and from the exact registry version afterward. Verify `next` and `latest` before changing public installation guidance. Confirm that Markdown and JSON Render still work, that migrated A2UI forms submit once and that none of those conversations downloads the Answer UI engine. Require a successful deployment rollback.

### M4 · Decide on stable support

**Product and maintainers.** Recruit one independent Angular app and one independent React app. Each app owner chooses a real task with a checkable result, a small opt-in group and an operator who can stop the rollout. Keep settings local. Use synthetic data for failure and privacy checks.

1. Save the tested build, lockfile, server configuration and asset versions. Record the task's expected answer, the app's normal text and form behavior and an agreed time limit for restoration.
2. Upgrade the app. Check an old conversation, a new streamed answer, an early edit, an explicit follow-up and a fresh reopen. Compare the initial and edited results with independent calculations. A local edit alone cannot supply a fact to a later agent turn.
3. Exercise worker failure, Retry and a [deployed rollback](../../examples/answer-ui-integration/README.md#rehearse-a-deployed-rollback). Record attempted and successful tasks, incorrect answers, lost edits, accessibility failures, support time and recovery time. Keep an owner and a reproducible case for every blocker.
4. Have each app owner report whether they could deploy, diagnose failure and recover without a maintainer operating the app. Keep the two verdicts separate. Internal demos and the outside guide walkthrough cannot substitute for these pilots.

**Pass when** both owners confirm the full exercise, older history remains readable, unsupported versions stay inert and the scorecard passes. Stop rollout immediately for unauthorized execution or sharing, data loss or broken ordinary chat. Keep the release experimental while any required check is failed or untested.

## Proposed scorecard

These are proposed stability thresholds. Agree on them at M0 before collecting results. In the release review, record the candidate SHA, package versions, date, route, device, environment and owner. For each row keep the observed counts or timings, evidence link and **pass**, **fail** or **untested**. Record skipped checks as untested. Report failures and missing samples in the denominator. Keep prompts, source, control values, identifiers and credentials out of telemetry.

| Check | Pass criterion |
| --- | --- |
| Offline agent integration | All four starter connections pass. Each language replays 6/6 turns and 3/3 edits. The open suite passes 36/36 turns across 12/12 conversations and 25/25 edits. Preparation adds zero model calls. |
| Live usefulness, pending approval | On the [14 questions](e2e/questions.ts), reviewers find at least 38/42 first answers useful and at least 2/3 per question. Verify assumptions, arithmetic, units and endpoints. Score repairs separately. |
| Blind agent comparison, pending approval | In two independent runs, at least 90% of turns (540/600) and 75% of whole conversations (176/234) pass both times. Keep the [two conflicting targets](src/matrix.spec.ts) in the denominator. Report missing examples and unwanted blocks separately for each agent configuration. |
| Execution and recovery | Zero unauthorized executions, stale actions, unintended transmissions or lost messages. A failed block leaves prose and its sibling usable. At most one explicitly authorized model correction per eligible failure. Report recoveries, latency and cost separately. |
| Responsiveness | On the agreed phone, p95 input to paint is below 100 ms and p95 restore and edit below 250 ms in each framework. Investigate any ordinary compile step over 50 ms and regressions over 10% in median startup or peak memory before sign-off. |
| Resource use | Zero guest workers, clocks or pending animation frames after teardown. No sustained memory growth over repeated cycles. Zero compiler, QuickJS or Effect downloads for Markdown-only chat. |
| Accessibility and setup | Touch, speech and zoom each pass on device in both frameworks. Outside developers finish 3/3 paths in each framework using only the guide. |
| Deployment and pilots | Both independent apps upgrade successfully. Each rolls back within its agreed recovery window and verifies intact history and ordinary chat in an open tab and a fresh session. Zero unresolved critical issues. |

For the [conversation benchmark](BENCHMARK.md), compare 1, 5 and 20 answers with the same worker policy across at least three trials per build. Separate startup peak from settled workers, and report JS heap, Wasm capacity and process memory separately. The desktop runner estimates a paint opportunity. Measure physical input, display and cold and warm streaming startup separately on the reference device. The [earlier measurements](experiments.md) used different workloads.

## Reproduce the baseline

Run from the workspace root with Playwright Chromium, Firefox and WebKit installed. The [gallery snapshots](e2e/gallery/README.md) also need Docker and the pinned Playwright image. Keep motion-sensitive checks serial. The [transcript profiler](e2e/transcript.ts) uses the built chat examples and recorded model responses.

```sh
npx nx run-many -t lint test check-package --projects=answer-ui --parallel=1 --skip-nx-cache
npx nx run-many -t e2e-view e2e-browsers e2e-conversation --projects=answer-ui --parallel=1 --skip-nx-cache
npx nx run-many -t e2e visual --projects=answer-ui --parallel=1 --skip-nx-cache
AIMOCK_MODE=replay npx nx e2e examples-chat-react
AIMOCK_MODE=replay npx nx e2e examples-chat-angular
npx nx build examples-chat-react
npx nx build examples-chat-angular --configuration=production
npx nx run answer-ui:profile-transcript
```

Follow the [starter setup](../../examples/answer-ui-starters/README.md#run-one-starter) and [offline evaluation](DEVELOPMENT.md#evaluate-natural-questions) to check the current agent. The following checks use scripted providers and recorded answers.

```sh
npx nx run examples-answer-ui-starters:test
npx nx run examples-answer-ui-starters:verify-trajectory
npx nx run answer-ui:verify-trajectories
```

A future approved comparison needs a frozen model, effort, instruction version, budget and independent samples.

## What ships and what stays deferred

**Available by explicit opt-in.** [Control sharing](README.md#sharing-controls-on-the-next-turn) can carry eligible settings on an explicit send, edit or regeneration. Moving a control alone makes no request. On ordinary sessions leave `answerUiControls` unset. Before declaring `{ version: 1, verified: true }`, verify consent, ingress, worker, storage, traces, cancellation and rollback on that route using the [receiver guide](../../packages/threadplane-middleware/RECEIVER.md). The JavaScript transport adapters in the [probe](../../examples/answer-ui-integration/README.md) are local fixtures. A successful probe cannot verify a deployed route. On a verified session, use `answerUi({ syncControls: false })` to keep edits local.

**Deferred.** Keep durable control snapshots, inline A2UI and JSON Render, a general plug-in system, app commands and workflow orchestration outside the first stable release. Exclude unrestricted JavaScript. Add new controls when real questions demonstrate a gap.

### Can the existing agent decide when interaction helps?

**Current decision.** The writer chooses the format in its ordinary answer call. Use core instructions with optional developer defaults when there is no planner. An existing planner or trusted server tool can request allowed capabilities for the next writer call. The earlier rules, subject mapping and hybrid policies exist only in the [benchmark](DEVELOPMENT.md#evaluate-natural-questions). The historical results below cannot score the current agent.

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
