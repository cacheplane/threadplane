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

Railway [stops reading legacy configuration on January 1, 2027](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code).
The December audit found that dev and demo read `railway.json`. MAF and Mastra
had no Railway health check and allowed ten retries. We want all four services
to pass `GET /ok` within 60 seconds and restart on failure up to three times.
Each keeps one replica in `us-west2`. Railway continues to manage service variables
and generated domains.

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

## Migrate one project at a time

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

Use the pinned CLI throughout. Older releases can combine file generation and
cutover. Sign in with `railway_cli login` if needed after defining the function.
Linking sets the local CLI target for this directory. Keep the snapshots private.

```sh
railway_cli() { npx --yes @railway/cli@5.91.1 "$@"; }
railway_cli link --project "$project_id" --environment production
railway_cli status
railway_cli config partials list
railway_cli config migrate status
snapshot=$(mktemp -d)
(cd "$snapshot" && railway_cli config pull --project "$project_id" --environment production --pin --variables unmanaged)
```

Compare the pulled file with `.railway/railway.ts`. Check the project ID,
environment, services, mounts and any pending dashboard edits. Stop if the
inventory has changed or a named partial owns resources. A whole-project apply
can delete anything omitted. Never include variable values in the export.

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
railway_cli config plan --environment production --out "$snapshot/plan.json"
```

If a stored **Config File** path blocks planning, coordinate approval for
cutover first. Record the paths, then run `railway_cli config migrate cutover`
once for the verified project. This clears the paths without redeploying.
Keep `.railway/.cac-migration.json` for undo. Re-run the plan. Services that
auto-detect a root file have no stored path to clear. Skip cutover for them.

The December 19 plans showed two updates for the demo and six for the shared
project. Neither project had a stored Config File path. Check again before
applying. Expect only Dockerfile, health check and restart policy differences.
Stop for any destructive warning, even if the resource count is zero, or for
any create, delete, replacement, source, variable, domain, volume, region,
replica or sleep change. Resolve unexpected differences and review a fresh plan.

### Apply and verify

Only after approval, apply the exact reviewed plan from the same directory.
If the configuration or the live environment changed, start with a fresh plan.

```sh
railway_cli config apply --environment production --plan "$snapshot/plan.json"
railway_cli config plan --environment production --detailed-exit-code
```

Expect exit code 0 on the second command. Watch any resulting deployments
and verify the active image and effective settings in Railway. On the next
app deployment, confirm the same settings again. An accepted upload alone
doesn't prove the new image started.

- Check `/ok` on each affected production domain.
- From the repo root, run `npx tsx scripts/verify-ag-ui-runtime.ts` for the
  Python cockpit routes. It doesn't cover Mastra or the standalone demo.
- Verify Mastra still uses the same volume and can resume a suspended thread.

Once both projects pass, remove the four `railway.json` files in a follow-up
PR, along with the legacy comparison in the test, workflow path filters and
stale service documentation. Keep the inventory and policy assertions.
Verify both plans and the next deployments again. A root file can still
override settings until it is removed or the cutoff arrives.

### Roll back

Pause deployments. If only the path cutover ran, use
`railway_cli config migrate undo` from the original directory and verify
`railway_cli config migrate status`. Undo restores paths only. Make sure the
files still exist in the upload before restoring paths. After an apply,
review a new plan against the saved pre-change configuration and restore the
previous settings with approval. Restore a known-good image if needed, keeping
the original volume attached. After the cutoff, use IaC for recovery.
