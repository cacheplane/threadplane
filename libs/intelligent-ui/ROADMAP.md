# Intelligent UI productization roadmap

**Status at `e931e4d7e` · Private preview.** Angular and React can already render an interactive calculation inside a streaming Markdown reply. The next decision is whether an app outside this repository can install the package, authorize a reply and keep the interaction reliable when the stream or runtime fails. No release date or version is set.

**First priority** is to protect the conversation. Fix the reproducible Markdown fence failure, bound parsing and move browser compilation off the UI thread. In parallel, prove that a developer can use the same answer through all [three integration paths](design/README.md). Keep the package private until both efforts pass on the same build.

## What the preview must deliver

> My pancake recipe uses 240 g of flour and two eggs for four people. How much do I need for a crowd?

Change the servings to five while the answer streams. The first totals should show **300 g and 2.5 eggs**. Focus stays on the slider. Scrolling away and back preserves the choice while the answer remains mounted. Reopening saved history starts at four. Moving the slider makes no model request. If execution fails, the recipe remains readable.

Use the [recorded airline conversation](../../examples/chat/angular/e2e/fixtures/generative-ui.json) to check the three renderers. Use the [shared message fixtures](../../fixtures/generative-ui/turns.json) to check plain Markdown and how each message is classified.

| Traveler's request | Format | What to verify |
| --- | --- | --- |
| Explain the connection rules | Markdown | Prose loads without downloading the interactive engine. |
| Set up a flight alert | A2UI | The app authorizes the form action. One submission sends one turn. |
| Filter the operations dashboard | JSON Render | An app-owned store updates the existing table. |
| Try different arrival delays | Intelligent UI | The calculation runs locally. Earlier replies remain usable. |

The [shared projection](../content/src/messages/create-message-content.ts) supports up to four `threadplane-ui-v1` blocks in a Markdown message. The app decides which messages may execute. A successful compile alone grants no authority. Markdown remains the durable record. See the [agent contract](design/agents.md) and [research summary](experiments.md#what-the-evidence-supports).

## Release decisions

Record the owner, candidate commit, evidence and unresolved risks for each milestone. M1 and M2 can run in parallel after M0. Both must pass before M3. M4 needs evidence from independent users of the experimental package.

### M0 · Select a candidate and record the baseline

**Chat and runtime maintainers.** Start from main and run the [Angular](../../examples/chat/angular/e2e/generative-ui-coexistence.spec.ts) and [React](../../examples/chat/react/e2e/coexistence.spec.ts) conversation replays. These tests already cover the three renderers together. Add the [Pancakes replay](README.md#try-it-without-a-key) to the comparison. Record browser, device, worker policy, network conditions and build revision.

Review the experimental branches by change. Their shared history includes the control settings work at `b905e2ea0` and tests at `4c3e08769`.

| Source | Candidate decision |
| --- | --- |
| `blove/live-conversation-polish` and `blove/intelligent-ui-round-two` | Review the shared work once. Keep edits local by default. Defer sending settings to an agent. |
| `blove/intelligent-ui-round-two` through `5f17e09fa` | Evaluate work-based limits, rollback notices and keyboard fixes first. Separate new drawing features and model-assisted correction. |

**Pass when** both frameworks reproduce the two scenarios and each proposed change has a recorded decision. Use the same candidate for the safety and usability checks below.

### M1 · Keep failures inside the affected block

**Runtime and content maintainers.** Track the [known risks](../../docs/superpowers/specs/2026-12-22-generative-ui-design.md#13-open-risks) with regression tests.

1. **Protect plain chat first.** The installed `@cacheplane/partial-markdown@0.6.1` throws on a fenced code example with CRLF line endings. Test LF, CRLF and a stream split between CR and LF in both chats. Recheck the reported deeply nested JSON slowdown and limit depth and work before expensive parsing.
2. **Move compilation off the UI thread.** Bound input, pending revisions, memory and output. Cancel superseded work and discard results after replacement or disposal. Compare work-based limits on fast and throttled devices. Retain an independent hard stop for a stalled guest.
3. **Keep managed, dedicated workers as the chat default.** Test suspension, restoration, eviction and cleanup. Exercise missing assets, blocked Wasm and worker termination. Keep pooling experimental while neighboring answers share a failure boundary.
4. **Review execution authority end to end.** Check provenance, parsing, compiler input, guest capabilities, frame validation and component overrides. Exercise quoted text, unauthorized history, interrupted streams and replaced answers.

**Pass when** independent review finds no unresolved execution-boundary failures, stale controls cannot act, and losing a block leaves its sibling and the surrounding text usable. Report performance against the baseline.

### M2 · Verify the full conversation and developer experience

**SDK, integrations and design.** Try the same message in stock chat, with a typed range override and through a headless view. Use `intelligentUi({ accepts })` in React and `intelligentUiRenderer({ accepts })` in Angular. Ask a developer outside the team to complete all three paths from the packed guide.

Stream two calculators and edit both early. Interrupt, retry, replace under the same ID, fork and reopen. Check independent values, prose-only Copy, keyboard focus, screen-reader notices, touch, zoom and dark mode. Try a broken override and a browser where the runtime cannot start.

| Route | Evidence needed in both frameworks before claiming support |
| --- | --- |
| Native LangGraph.js and Python | Match instructions to compiler version. Verify stable IDs, cancellation, authorized history and replay with and without server validation. |
| AG-UI and the Python bridge | Inspect events with raw events disabled. Include a tool call, a changed final snapshot ID and a late failure after an earlier answer. |
| B4.run over AG-UI | Measure buffering in the validating after hook. Surface `RUN_ERROR` on an HTTP success. |
| B4.run native POST | Demonstrate early interaction, abort and final reconciliation. Document limits on tools and reattachment. |

**Pass when** at least one streaming route works in both frameworks, the outside developer completes the integrations and the engine's own recorded browser suites run in CI. The [current workflow](../../.github/workflows/ci.yml) checks engine lint, tests and packaging and runs the chat example suites. Keep unverified routes labeled as examples. Verify ownership, quotas, cancellation and server-side credential handling for hosted demos.

### M3 · Verify independent installation and publish an experimental candidate

**Packaging and release maintainers.** The [package check](check-package.mts) already installs a tarball and exercises the CLI. Its adapter checks link workspace peers. The remaining proof is a clean React app and a clean Angular app with no workspace links.

1. Move the playground away from `dist/libs/intelligent-ui`. The [builder](build-package.mts) currently writes the package to `dist/packages/intelligent-ui`, while the [release verifier](../../scripts/verify-release-versions.mjs) requires `dist/{projectRoot}`. Update consumers, asset copying and CI together. Confirm that building the playground cannot overwrite the package.
2. Verify declarations, optional peers, CLI, notices, licenses and the support matrix in the tarball. Serve both builds at their actual deployed paths, including iframe URLs without a trailing slash. Verify the framework that loaded, worker URLs, Wasm MIME type and worker content security policy. Keep unrelated pages under their existing policy.
3. Prepare both private flags, the [release group](../../nx.json), build list, publish target, peer ranges, lockfile and version checks together. Follow the [first publication process](../../docs/RELEASE.md#adding-a-package-to-the-release-group) for dry runs, approval, trusted publishing and tag verification.

**Pass when** clean apps work from the tarball before publication and from the exact registry version afterward. Verify `next` and `latest` before changing public installation guidance. Rehearse rollback and confirm that existing Markdown, A2UI and JSON Render apps can upgrade without installing Intelligent UI.

### M4 · Decide on stable support

**Product and maintainers.** Recruit an independent app in each framework. Review setup time, misleading answers, failed turns, recovery, accessibility and support burden. Document compatibility between source language, compiler, runtime, saved Markdown and assets.

**Pass when** both pilots upgrade and roll back, older history remains readable, unsupported versions stay inert and no critical safety or data-loss issue remains. Keep the release experimental if those conditions are unmet.

## Proposed scorecard

Agree on thresholds and a reference device at M0. These are targets for review. The [earlier measurements](experiments.md) used different workloads.

| Question | Evidence to collect |
| --- | --- |
| Does the answer work? | Run the [14 questions](e2e/questions.ts) three times each. Aim for 38 useful first answers out of 42 and at least two per question. Check assumptions, arithmetic, units and endpoints. Score the choice of format separately in chat. |
| Can people use it while it streams? | Compare 1, 5 and 20 answers. Record cold and warm time from fence to first control. Target p95 input-to-paint below 100 ms and p95 restore below 250 ms. Investigate regressions over 10% in median startup or peak memory. |
| Does it release resources? | Measure JS heap, Wasm allocation, process memory and workers separately. Require zero active guest workers and clocks after teardown, no sustained growth over repeated cycles and no compiler, QuickJS or Effect downloads for Markdown-only chat. |
| Is recovery worth its cost? | Retain originals in the evaluation set. Count eligible failures, repairs, successful recoveries, latency and cost separately. Allow at most one explicitly authorized model correction per eligible failure. |
| Can an operator disable it? | Turn off the agent format and renderer, cancel active work and replay inert history. Record failure category, version, route and timing. Omit prompts, source and control values by default. |

## Reproduce the baseline

Run from the workspace root. The [transcript profiler](e2e/transcript.ts) uses the built chat examples and recorded model responses.

```sh
npx nx run-many -t lint test check-package --projects=intelligent-ui --parallel=1 --skip-nx-cache
npx nx run intelligent-ui:e2e
npx nx run intelligent-ui:e2e-view
npx nx e2e examples-chat-react
npx nx e2e examples-chat-angular
npx nx build examples-chat-react
npx nx build examples-chat-angular --configuration=production
npx nx run intelligent-ui:profile-transcript
```

Keep [paid collection and offline scoring](README.md#evaluate-natural-questions) separate from replay. Repeat the questions on the [live chat route](design/agents.md#try-a-live-request) to assess format choice, mixed Markdown and transport. Record model, settings, instruction version and request count. Compare behavior across runs.

## Deferred decisions

Keep durable control snapshots, inline A2UI and JSON Render, a general plug-in system, app commands and workflow orchestration outside the first release. Exclude unrestricted JavaScript. Add new controls when real questions demonstrate a gap.

If pilots need a follow-up such as “What if I double that?”, evaluate an explicit opt-in for sending a bounded selection of settings. Treat the submitted values as untrusted. Review privacy and test stale, forked and cross-thread state before enabling it. Moving a control alone must never send the values.
