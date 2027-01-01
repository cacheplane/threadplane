# AG-UI on Railway

We deploy four Docker services to two Railway projects. Each project has its own
`.railway/railway.ts`. The app workflows run `railway up` from each directory
below. That's why the Dockerfile path is always `Dockerfile`.

| Production project                                           | Service      | Upload directory           |
| ------------------------------------------------------------ | ------------ | -------------------------- |
| [threadplane-ag-ui](./threadplane-ag-ui/.railway/railway.ts) | ag-ui-dev    | `deployments/ag-ui-dev`    |
| threadplane-ag-ui                                            | ag-ui-maf    | `deployments/ag-ui-maf`    |
| threadplane-ag-ui                                            | ag-ui-mastra | `deployments/ag-ui-mastra` |
| [ag-ui-demo](./ag-ui-demo/.railway/railway.ts)               | ag-ui-demo   | `examples/ag-ui/python`    |

Edit the linked project file to change a service's settings. Each service
uses one replica in `us-west2`, checks `GET /ok` within 60 seconds and restarts
up to three times on failure. Railway manages variables and generated domains.
An application deployment uploads the Docker build context. Apply configuration
changes separately from the project directory.

The project file enables [Railway Serverless](https://docs.railway.com/deployments/serverless)
for `ag-ui-mastra` and `ag-ui-maf`.
The first request after an idle period wakes the service and may take longer.
Mastra stores conversation history and pending approvals in `/data/mastra.db`
on the mounted volume.

## Check a change

From the repo root with Node 22.13+ and npm, run the same checks as the PR job.

```sh
npm ci --prefix deployments/railway --ignore-scripts
npm test --prefix deployments/railway
```

The tests evaluate both definitions offline. To compare with live settings,
run **Railway configuration** manually on `main`. Each plan uses the existing
project token for its environment. Exit code 2 means drift. Exit code 1 means
the plan failed. The workflow never applies changes.

## Change one project at a time

Coordinate a quiet window with anyone deploying the services. Start with the
standalone demo. Use a clean checkout of the reviewed commit. From the repo
root, choose **one** directory and its project ID below.

```sh
cd deployments/railway/ag-ui-demo
project_id=99c253cd-1ecf-4ebe-b048-70169ed10f55
```

```sh
cd deployments/railway/threadplane-ag-ui
project_id=5d9f70b9-895c-4319-b1e2-9a433d68b57c
```

Use the pinned CLI throughout. Sign in with `railway_cli login` if needed
after defining the function. Linking sets the local CLI target for this
directory. Keep the plan private.

```sh
railway_bin=$(bash ../../../tools/cli/setup.sh railway)
railway_cli() { "$railway_bin/railway" "$@"; }
railway_cli link --project "$project_id" --environment production
railway_cli status
railway_cli config partials list
plan_dir=$(mktemp -d)
```

Compare the service list with `.railway/railway.ts`. Check the project ID,
environment, mounts and any pending dashboard edits. Stop if the inventory
has changed or a named partial owns resources. A whole-project apply can
delete anything omitted.

These services run demos. We can recreate the demo data. Keep the existing
Mastra volume attached so conversations survive routine deployments.

Confirm that `ag-ui-mastra-volume` still has 5000 MB in `us-west2`, is mounted
at `/data` and `AG_UI_MASTRA_DB_PATH` points to `/data/mastra.db`. Omitting
the region and size makes Railway plan a destructive reset of both fields,
even when the summary reports zero resources to destroy.

### Review the plan

Run this in the chosen project directory. Keep that directory and its
`.railway` files unchanged through apply.

```sh
railway_cli config plan --project "$project_id" --environment production --verbose --out "$plan_dir/plan.json"
```

Expect zero changes when the live project matches the file. Otherwise, review
each difference against the intended change. Stop for any destructive warning,
even when the destroy count is zero. Check sources, variables, domains,
volumes, regions, replicas and sleep settings. Resolve unexpected differences
and review a fresh plan before continuing.

### Apply and verify

Only after approval, apply the exact reviewed plan from the same directory.
If the configuration or the live environment changed, start with a fresh plan.

```sh
railway_cli config apply --environment production --plan "$plan_dir/plan.json"
railway_cli config plan --project "$project_id" --environment production --detailed-exit-code
```

Expect exit code 0 on the second command. Watch any resulting deployments
and verify the active image and effective settings in Railway. On the next
app deployment, confirm the same settings again. An accepted upload alone
doesn't prove the new image started.

- Check `/ok` on each affected production domain.
- From the repo root, run `npx tsx scripts/verify-ag-ui-runtime.ts` for the
  Python cockpit routes. It doesn't cover Mastra or the standalone demo.
- Verify Mastra still uses the same volume and can resume a suspended thread.

With the workspace dependencies and Playwright Chromium installed, run the
following from the repo root. The Mastra tests replay the approval and
cancellation streams in the deployed UI. The standalone demo tests check
the page and its origin policy. No provider key is needed.

```sh
PRODUCTION_SMOKE=true BASE_URL=https://threadplane.ai \
  WEBSITE_URL=https://threadplane.ai EXAMPLES_URL=https://examples.threadplane.ai \
  npx playwright test apps/website/e2e/platform-production-smoke.spec.ts \
  --config apps/website/playwright.config.ts --workers=1 --reporter=list \
  --grep 'mastra: (Approve|Cancel)|AG-UI demo \(ag-ui.threadplane.ai'
```

### Verify Mastra after sleep

The replay does not exercise storage across sleep. The following separate
manual check can incur model charges. When live testing is authorized,
open the [Mastra demo](https://examples.threadplane.ai/runtimes/mastra/)
in separate tabs with fresh threads.

1. Give the trip a unique name in one conversation. In another, choose
   **Reserve the campsite** and leave the approval open.
2. Wait for Railway to report `SLEEPING`. Use the deployment status to check
   this. Calling `/ok` wakes the service.
3. Approve the reservation as the first request after sleep. Check that the
   reply streams and confirms the reservation once. Ask for the trip name in
   the original conversation.
4. Repeat with a fresh reservation and choose **Cancel** after the next sleep.
   Verify that nothing was booked.

### Verify Microsoft Agent Framework after sleep

Before enabling sleep for `ag-ui-maf`, check that the deployed bridge can
resume an expense approval after a process restart. The default approval
store in `agent-framework-ag-ui` 1.8.2 keeps pending decisions in memory.
An HTTP 200 can still carry a `RUN_ERROR` with `APPROVAL_RESUME_NOT_FOUND`.

1. Open the [expense demo](https://examples.threadplane.ai/runtimes/microsoft-agent-framework/)
   and choose **File a team dinner expense**. Check that the approval card
   and the shared state both show $220 for Blue Finch Bistro.
2. Wait for Railway to report `SLEEPING`. Choose **Approve** as the first
   request after sleep. Verify that the original tool call completes once,
   the confirmation streams and the run ends with `RUN_FINISHED`.
3. Repeat in a new thread. After another sleep cycle, choose **Cancel**.
   Verify that the expense stays unsubmitted and the approval card closes.

### Roll back

Pause deployments. Revert the affected settings in the project file and
review a fresh plan against production. Check for changes from other work
before applying the approved rollback. If needed, restore a known-good image
with the original volume attached. Repeat the drift and application checks.
