# Long Answer UI conversations

Run the [Chromium benchmark](e2e/conversation/run.ts) from the workspace root with the repo dependencies, Playwright Chromium and a Unix `ps` that reports RSS in KiB. The runner bundles the renderer, compiler, worker and QuickJS locally. Playwright serves every request from memory. No server, credentials or model calls are needed.

```sh
npx nx run answer-ui:benchmark-conversation
npx nx run answer-ui:benchmark-conversation --args="--counts=20 --trials=3"
```

The default runs one trial at 1, 5 and 20 answers for each framework and policy. Choose any subset with `--counts=1,5,20`. Repeated trials rotate the policy order and alternate which framework goes first. Keep the machine idle and compare like-for-like rows across several trials on the same Chromium build.

## Workload

Each trial opens a fresh 1280 × 850 browser. The [Angular](e2e/conversation/angular.ts) and [React](e2e/conversation/react.tsx) chat registrations receive the same complete message parts. Each turn has a question and a calculator with two sliders, a total and a chart. Prices vary by turn. One answer fits in the viewport.

The runner opens the history, scrolls to and edits every answer, scrolls past the conversation and returns to the first calculator. Changing the other slider must recalculate the total with the earlier edit intact. The runner clears all rows, reopens the history and unmounts the framework. Incorrect totals, unexpected worker counts, page errors or missing lifecycle events fail the run. Timings and memory have no pass thresholds.

| Policy | Answers drawn on open | Workers after visiting every answer | Workers with all answers off screen |
| --- | --- | --- | --- |
| `visible` | One | One | Zero |
| `managed` | All | One | Zero |
| `always` | All | One per answer | One per answer |

All policies must leave zero workers after clearing the rows and after unmounting, before the browser closes.

## Reading the two tables

| Measure | Interpretation |
| --- | --- |
| Workers | `startupPeak` is the highest simultaneous count Playwright observes while opening the cold history, including the short worker support probe. `active` is the settled count after visiting every answer, `hidden` is the count after scrolling past the conversation and `after` is the count after unmounting. |
| First frame | `coldMs` and `warmMs` run from handing the history to the framework until the first enabled slider appears in the first row. The cold run includes lazy imports. The warm run reuses loaded modules after every guest has been disposed. |
| Responsiveness | `returnMs` runs from scrolling back and immediately editing to the expected total appearing in the DOM. `medianMs` and `p95Ms` cover 40 further synthetic input events, one per animation frame at most. The clock stops at the DOM update, before browser paint. |
| Memory in MiB | `empty` is the loaded framework before opening the history, `opened` is the initial settled view, `edited` has every answer drawn and edited, and `cleared` has no rows. Each sample follows a request for main-page garbage collection. |

`RSS` sums Chromium renderer processes and includes workers, native allocations, shared pages and caches. `Heap` measures the main page's used JS heap and excludes worker heaps and Wasm. RSS can stay elevated after teardown. A single run cannot establish leak freedom.

This isolates the framework registrations and real guest execution. Angular compiles the static host template in the browser. Results exclude the enclosing chat UI, Markdown parsing, streaming transport and network latency. For full example chats see [the transcript profiler](ROADMAP.md#reproduce-the-baseline). For a separate measure of Wasm buffer capacity see [the memory benchmark](experiments.md#initial-memory-benchmark).
