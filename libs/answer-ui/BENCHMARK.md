# Long Answer UI conversations

Run the [Chromium benchmark](e2e/conversation/run.ts) from the workspace root with the repo dependencies, Playwright Chromium and a Unix `ps` that reports RSS in KiB. The runner bundles the renderer, compiler, worker and QuickJS locally. Playwright serves every request from memory. No server, credentials or model calls are needed.

```sh
npx nx run answer-ui:e2e-conversation
npx nx run answer-ui:benchmark-conversation
npx nx run answer-ui:benchmark-conversation --args="--counts=20 --trials=3"
```

The CI check `e2e-conversation` runs the default managed policy at 1, 5 and 20 answers in both frameworks. The full benchmark also runs `visible` and `always`. Choose any subset with `--counts=1,5,20` and add `--managed` to limit the policies. Repeated trials rotate the policy order and alternate which framework goes first. Keep the machine idle and compare like-for-like rows across several trials on the same Chromium build. Record the revision alongside the printed CPU, OS, architecture and browser version.

## Workload

Each trial opens a fresh 1280 × 850 browser. It first renders a prose-only assistant reply. The runner checks the requested files against the bundle inputs and package assets. Starting a worker or loading the Answer UI compiler, runtime, QuickJS or Effect here fails the trial. The first interactive reply must then load the compiler, engine and worker.

The [Angular](e2e/conversation/angular.ts) and [React](e2e/conversation/react.tsx) chat registrations receive parts projected from complete fenced Markdown replies. Each turn has a question and a calculator with two sliders, a total and a line chart. Prices vary by turn. One answer fits in the viewport.

The runner opens the history, scrolls to and edits every answer, scrolls past the conversation and returns to the first calculator. Changing the other slider must recalculate the total with the earlier edit intact. For each of 20 return edits the runner verifies that the worker was released and that a restore occurred. The `always` control keeps the workers and takes one return sample. Incorrect totals, unexpected worker counts, page errors or missing lifecycle events fail the run.

| Policy | Answers drawn on open | Workers after visiting every answer | Workers with all answers off screen |
| --- | --- | --- | --- |
| `visible` | One | One | Zero |
| `managed` | All | One | Zero |
| `always` | All | One per answer | One per answer |

The runner starts a guest clock, waits for its first visible tick, edits the chart and clears the transcript during the animation. It repeats this check with warm modules and unmounts the framework. Both operations must leave zero workers, active intervals and pending animation frames while the page is still open.

## Reading the two tables

| Measure | Interpretation |
| --- | --- |
| Workers | `startupPeak` is the highest simultaneous count Playwright observes while opening the cold history, including the short worker support probe. `active` is the settled count after visiting every answer, `hidden` is the count after scrolling past the conversation and `after` is the count after unmounting. |
| First control | `coldMs` and `warmMs` run from projecting the complete fenced history until the first enabled slider appears in the first row. The cold run includes lazy imports. The warm run reuses loaded modules after every guest has been disposed. |
| DOM update | `returnMs` runs from scrolling back and immediately editing to the first updated total. `medianMs` and `p95Ms` cover 40 further synthetic input events. |
| Paint opportunity | `paintP95` covers the 40 warm inputs. `restoreP95` includes scrolling back, restoring the guest and handling the immediate edit. Both end on the second animation frame callback after the expected DOM update, a conservative approximation that includes a rendering opportunity. The benchmark cannot observe physical presentation. |
| Memory in MiB | `prose` measures the Markdown-only page. `opened` is the initial settled view, `edited` has every answer drawn and edited, `cleared` has no rows and `unmounted` follows the second teardown. Each sample follows a request for main-page garbage collection. |

The [review targets](ROADMAP.md#proposed-scorecard) are under 100 ms for input and under 250 ms for restore at p95. The runner warns on slower percentiles. Hardware-dependent timings and memory do not gate CI. Investigate increases over 10% in median startup or peak memory across several comparable trials. The current workload includes Markdown projection, a clock and chart motion. Run the same workload on both revisions when comparing older results.

`RSS` sums Chromium renderer processes and includes workers, native allocations, shared pages and caches. `Heap` measures the main page's used JS heap and excludes worker heaps and Wasm. RSS can stay elevated after teardown. A single run cannot establish leak freedom.

This isolates the framework registrations and real guest execution. Angular compiles the static host template in the browser. Results exclude the enclosing chat UI, streaming transport and network latency. For full example chats and streamed fence arrival see [the transcript profiler](ROADMAP.md#reproduce-the-baseline). For a separate measure of Wasm buffer capacity see [the memory benchmark](experiments.md#initial-memory-benchmark).

## Startup peak on one desktop

One advisory run on 31 December 2026 used Chromium 145.0.7632.6, macOS arm64 on an Apple M1 Max and in-memory responses. It used the managed policy with one authorized block per answer on the benchmark changes based on `af3e678b4`. Times are milliseconds. Each row includes 40 warm inputs and 20 returns.

| Framework | Answers | Peak workers | Cold | Warm | Input p95 | Restore and edit p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Angular | 1 | 1 | 218.5 | 69.1 | 17.3 | 95.0 |
| React | 1 | 1 | 416.6 | 69.0 | 17.1 | 94.0 |
| Angular | 5 | 5 | 214.9 | 83.9 | 17.1 | 92.0 |
| React | 5 | 5 | 442.5 | 106.1 | 17.0 | 87.8 |
| Angular | 20 | 20 | 370.1 | 176.3 | 17.3 | 91.0 |
| React | 20 | 20 | 652.7 | 246.6 | 17.1 | 87.6 |

Each row settled to one worker in view and zero off screen. Both teardown checks found zero workers, intervals and pending animation frames. These observations cover a single desktop and workload.

With [managed workers](REFERENCE.md#choose-a-worker-policy), every authorized block draws when mounted. Each gets a dedicated worker, including those outside the viewport. The [client](src/client.ts) allows about 400 ms off screen before suspension. The four-block limit applies to each message. There is no transcript-wide limit on concurrent startup. For long histories that can show placeholders, choose `workers: 'visible'` to defer each start until the block enters view. Fast scrolling can still keep multiple workers alive during the grace period.
