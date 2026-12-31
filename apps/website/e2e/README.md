# Website browser coverage

## What runs where

Run the seven local suites with `CI=true npx nx run website:e2e-site` and the same command for `control-plane`, `agents`, `ag-ui`, `chat`, `chat-tools` and `render`. CI splits site three ways and control plane two ways. Set `WEBSITE_METRICS_PHASE=local-site-1` or the corresponding local suite and shard to reproduce CI request recording and browser network restrictions.

For the built checks, run these commands in order from the repository root on a Unix runner with Chromium installed.

```sh
CI=true GROWTH_FORM_POLICY=growth_v1 WEBSITE_METRICS_PHASE=public-copy npx nx run website:public-copy
CI=true npx nx run website:docs-audit
CI=true WEBSITE_METRICS_PHASE=built npx nx run website:e2e-built
CI=true WEBSITE_METRICS_PHASE=bfcache npx nx run website:e2e-bfcache
```

The last three commands reuse the first command's build. The docs audit retains its full route and viewport evidence under `dist/docs-audit/local`. The BFCache check also builds the Angular streaming app. Dev CI excludes `@built`. The built suite repeats the homepage and bundle checks intentionally.

The preview job verifies the PR aliases and the protected runtime. Deployment verification checks the immutable candidate and then the promoted domain. Both retain revision checks around their browser pass. The independent platform smoke and pre-promotion embedding tests cover cross-project policy.

## Check coverage before trimming

For the full spacing grid, run `CI=true WEBSITE_METRICS_PHASE=local-site-grid npx nx run website:e2e-site --grep='page families use grid spacing|library pages fit with readable media|Solutions pages fit the viewport|editorial pages remain readable|docs entry pages remain readable'`. The library, Solutions, editorial and docs entry specs check spacing during their existing responsive visits. The ownership test requires one grid step per route at each of the six widths, and the metrics reporter checks that every declared step ran.

The ownership test compares discovery with the pre-migration names in `src/fixtures/website-coverage.txt`. When sharing a page within the same file and describe block, keep each original title in the inventory. Pass the folded titles to `covers(...titles)` on the surviving test and run their assertions in matching top-level `test.step` calls. CI checks that each original title has one owner and that its step completed on the passing attempt. New cases are automatically included in the current inventory. Run `npx nx test website --testFile=src/e2e-ownership.spec.ts` to verify ownership.

The required PR and merge queue check compares the inventory with measured passes when both the inventory and browser jobs ran. To repeat that comparison for one run, download its artifacts into an empty directory. Keep the per-job directories so partial reruns can reuse successful shards.

```sh
gh run download "$RUN_ID" --pattern 'website-metrics-*' --dir "dist/ci-metrics-$RUN_ID"
node apps/website/scripts/check-website-metrics.mjs "dist/ci-metrics-$RUN_ID"
```

Add `--preview` to require the PR smoke evidence. Use the JSON files to compare flaky passes, retries and worker duration. Each attempt records browser requests and API calls by origin. Warm-up, revision and cookie probes are separate. Local browser counts can include blocked DNS lookups, intercepted resources, cached loads and cancellations. API counters count initial calls and omit redirect hops.

## Measure Vercel traffic

1. Use a successful first attempt. In each remote step summary, run the supplied Vercel command after ingestion and within its 12-hour window. It filters by the exact user agent including GitHub run, attempt and phase. For older runs, adjust the time window. Treat missing data as unknown.
2. Use the website project and the matching request hostname. Exclude the examples project. Add the website revision calls from the setup evidence for total verification traffic. Report retries and any additional attempts separately. Keep platform and embedding traffic separate when comparing the website-only change.
3. Two historical PR aliases saw 47,805 and 45,849 requests matching the previous browser user agent. These are estimates because that agent was shared. For the comparable preview count use `100 * (1 - requests / 46827)` percent. A 90% reduction means at most 4,682 requests. Compare several successful PRs before drawing a conclusion.
4. For production, collect a separate same-host baseline from earlier deployment windows. Compare the old public crawl and broad suite to the new production pass. Never apply the PR baseline to production. Other projects, visitors and server-side work can change the bill independently.
