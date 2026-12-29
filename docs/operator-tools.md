# Manual operator tools

Run shell commands from the repository root after `npm ci`. Use the browser
console for the computed style snapshot.

## Compare website styles

When moving inline styles into CSS, first check for lost declarations. Then
check how the browser actually rendered the affected elements.

### Check declarations against a Git revision

After refreshing `origin/main`, run the [style checker](../apps/website/scripts/check-style-migration.mts).

```sh
npx tsx apps/website/scripts/check-style-migration.mts origin/main
```

The default base is `origin/main`. Use `HEAD` for uncommitted changes. The
checker compares the tracked working tree with the base, so stage new CSS
files before running it. It looks for property and value pairs removed from
website TSX and added under `apps/website/src/styles/*.css` or in
`apps/website/src/app/global.css`. It normalizes property names, common pixel
values, design tokens and CSS variables.

Review each `REMOVED, NO MATCHING CSS` line. The checker can pick up unrelated
object fields, and a shorthand or an existing rule may already supply the
value. One match anywhere can also hide a missing selector. The summary
counts distinct pairs. Findings are advisory by default. Append `--strict`
after the revision to exit with status 1 when any pair is unaccounted for.

### Compare computed styles

1. Open the affected page on the base revision. Record the browser, viewport,
   theme and page state. Wait for fonts and content to settle.
2. Run [computed-style-snapshot.js](../apps/website/scripts/computed-style-snapshot.js)
   in the browser's DevTools console with the `copy()` helper available.
   It replaces the clipboard with JSON. Save it as `before.json` outside the
   checkout.
3. Repeat on the proposed revision under the same conditions. Save the
   clipboard as `after.json` and compare the two files.

The snippet samples layout, typography and color properties on elements with
`data-ui`, `data-mdx`, `data-docs-navlink` or a class attribute. Keys can
change when DOM order or classes change. Inspect unexpected differences on
the page, including the winning CSS rule and any responsive states.

## Verify model integrations

Start with fixtures. These commands work without a provider key. Having a
key in the environment does not enable live mode.

| Command | What it checks |
| --- | --- |
| `npx nx run answer-ui:verify-fixtures` | Compiles [reference conversations](../libs/answer-ui/DEVELOPMENT.md#replay-the-references), checks the intended presentation and edits controls to observe changes to the answer. |
| `npx nx test middleware --testFile=src/generative-ui.spec.ts` | Runs the graph with normalized messages. The [shared cases](../packages/threadplane-middleware/tests/fixtures/generative-ui.json) include Anthropic text, unfinished tool use, thinking, refusal and truncation. The Python middleware tests consume the same cases. |
| `npx tsx scripts/provider-smoke.ts` | Validates the [sample responses](../scripts/fixtures/provider-smoke.json) for both providers. Fixture mode reports zero requests and zero tokens spent. |

The weekly Angular chat job replays committed examples. Production browser
checks load the deployed frontends and intercept chat and approval traffic
with [recorded examples](../apps/website/e2e/fixtures/production-replay.ts).
Unexpected sends fail the check. Deployment checks still inspect service
health, registered graphs and proxy responses to invalid requests.

These checks can catch a broken renderer or message contract. They cannot
detect a provider outage, an expired model key, a change in model behavior
or a regression in the model's selection of an answer format. Keep fixture
results separate from held-out model scores.

### Optional paid connectivity check

Only when a provider call is authorized, select **one** provider explicitly.
Set its key in the environment (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`).
For example, to check Anthropic, run
`npx tsx scripts/provider-smoke.ts --provider anthropic --live`.
For OpenAI, substitute `openai` as the provider.

Each invocation makes one direct request with the message `Reply only OK`,
an eight-token output limit and a 15-second timeout. Input and provider
overhead also count toward usage. No history, Answer UI instructions or
tools are sent. The command checks the completion status, exact reply and
reported usage. It never retries, follows redirects or switches providers.
On HTTP 429, stop and continue with fixtures. A successful reply verifies
access from the calling machine only. The product's deployed credentials
and agent path are independent.

## Check cockpit deployments and Angular environments

Use [deployment-urls.json](../deployment-urls.json) for capability keys.
Several keys can point to the same shared development deployment. Render
demos stay local or static.

### Verify a deployment

The [verifier](../scripts/verify-langgraph-deployments.ts) sends a health
request to `/ok` once per distinct active URL. Set `LANGSMITH_API_KEY` in
your shell if the deployment requires authentication. The verifier sends
the key as `x-api-key` to the selected URLs, so check their destinations first.

```sh
npx tsx scripts/verify-langgraph-deployments.ts --capability planning
```

Omit `--capability planning` to check every key. A healthy response needs
both a successful HTTP status and a JSON body with `ok` set to `true`.
The verifier skips empty URLs, `PENDING_DEPLOYMENT` and URLs containing
`placeholder`. An unknown key, a failed check
or a selection with no active deployments returns a nonzero exit status.
Check the skipped entries even when the command succeeds.

Add `--smoke` to read the graph for each selected assistant. It checks
the entry path without creating a thread or executing a run.

```sh
npx tsx scripts/verify-langgraph-deployments.ts --capability planning --smoke
```

The verifier maps the `planning` key to the `da-planning` assistant. For the
same checks as deployment CI, run `npx tsx scripts/verify-shared-deployment.ts`.
This also verifies the decision path from `choose_components` to `generate`.
Use `--dry-run` to check the local URL configuration without network access.

### Regenerate Angular production environments

Run the [environment writer](../scripts/update-angular-environments.ts)
when enabling a capability or changing an example's assistant mapping.
It **overwrites** each mapped active app's `src/environments/environment.ts`.
Save any local edits before running the writer. It has no single-app selector.

```sh
git status --short -- cockpit
npx tsx scripts/update-angular-environments.ts
git diff -- cockpit
git status --short -- cockpit
```

Review the listed files for `production: true`, the relative `/api` proxy
and the app's assistant ID. Upstream URLs and credentials stay server-side.
Chat examples use the `streaming` key to decide whether to generate their
individual assistant settings. Skipped entries leave existing files intact.
Changing only an active upstream URL can produce an empty diff.

To verify the mappings and failure cases locally, run the
[deployment tool tests](../scripts/langgraph-deployment-tools.spec.ts).
They mock network requests and write to temporary directories.

```sh
npx nx test scripts --testFile=langgraph-deployment-tools.spec.ts
```
