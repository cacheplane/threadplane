# PostHog dashboards-as-code

Part of [Growth architecture and operations](../../docs/growth/README.md).

> Spec: [analytics-foundation-1a-dashboards-as-code](../../docs/superpowers/specs/gtm/2026-05-14-analytics-foundation-1a-dashboards-as-code-design.md).

PostHog is configured via a Public-API-driven sync script — not through the PostHog UI. Every dashboard, insight, and cohort the GTM motion depends on is a JSON file in this directory. The sync tool reconciles JSON ↔ PostHog. Git is the source of truth.

## Current Growth dashboards

| Dashboard | Answers |
| --- | --- |
| [Growth · Website overview](https://us.posthog.com/project/406826/dashboard/2577157) | Which production paths and sources lead to engagement? |
| [Growth · Website health](https://us.posthog.com/project/406826/dashboard/2577161) | Is browser collection healthy and how do the Web Vitals compare week to week? |
| [Growth · Quick overview](https://us.posthog.com/project/406826/dashboard/2073577) | Which acquisition, docs, demo and public runtime signals are present? Are runtime events missing transport? |
| [Growth · Acquisition and demo engagement](https://us.posthog.com/project/406826/dashboard/1582272) | Which paths, install-dialog actions, forms, docs capabilities and independent demo milestones receive activity? |
| [Growth · Runtime diagnostics](https://us.posthog.com/project/406826/dashboard/1592941) | Which transports produce runtime instances, requests, stream starts, ends and errors? |
| [Growth · Traffic quality](https://us.posthog.com/project/406826/dashboard/2576147) | How much traffic do the filters exclude, which paths are affected and are host or session fields missing? |

These are event counts, not a joined developer conversion funnel. Install command
copy attempts are recorded before the clipboard operation; they are not completed
npm installs. Form acceptance is observed by the browser, not proof of a unique,
qualified or email-authorized contact. Runtime counts include the canonical demo
and public, unauthenticated SDK telemetry. Missing and `unknown` transport are not
real adapters. Historical malformed events remain visible.

Install observations, development announcements, activation, enrichment, email
eligibility and delivery outcomes remain authoritative in Neon. Use
`npm run growth:report -- funnel --from <UTC> --to <UTC>` and
`npm run growth:report -- journey --contact <UUID>` through the
[Growth operations guide](../../docs/growth/README.md). No Neon export is added
by these dashboards. The untracked legacy package dashboard uses the retired
`tplane:postinstall` event and does not measure the current install flow.

## Website dashboards and monitoring

[Website overview](https://us.posthog.com/project/406826/dashboard/2577157) shows production pageviews,
daily sessions, referrers, paths, visible time, CTA clicks and successful clipboard
writes. Audience series use the same automation rules as
[Traffic quality](https://us.posthog.com/project/406826/dashboard/2576147) and require a production host.
Copy successes require production schema v2 labels. A copy is an intent signal.
A page may reach both visible-time milestones. Compare each series separately.

[Website health](https://us.posthog.com/project/406826/dashboard/2577161) shows unfiltered production volume,
valid v2 coverage, metadata issues, page leaves and weekly p75 LCP, INP and CLS.
Check sample sizes first. An empty week gives no evidence about performance.
Unlabeled history stays outside the invalid-context count. If v2 volume drops
while production views continue, check deployment and browser configuration.

Use [Runtime diagnostics](https://us.posthog.com/project/406826/dashboard/1592941) for per-transport failures and [Acquisition and demo engagement](https://us.posthog.com/project/406826/dashboard/1582272) for install attempts and demo milestones. Keep the legacy package dashboard available for historical analysis.

PostHog evaluates [three alerts](alerts.json) after each complete UTC day.
Check these alongside the scheduled seven-day event contract sample.

| Trigger | Investigation |
| --- | --- |
| Zero filtered production views | Compare production volume with raw and excluded counts. Check the SDK, consent behavior and ingestion if volume also fell. |
| Any partially or incorrectly labeled production pageview | Check project, environment and schema version together against the deployed build. |
| Five or more pageviews missing a session | Check browser persistence and the capture path. Keep raw events available for diagnosis. |

Run the read-only check from the repo root with `POSTHOG_PROJECT_ID` and
`POSTHOG_PERSONAL_API_KEY_READONLY` in the local environment file. Use a key with
dashboard, insight and alert read access to this US project.

```sh
node --env-file=.env --import tsx tools/posthog/verify-monitoring.ts
```

The check verifies managed tile membership and queries, alert bindings, thresholds,
subscribers and a healthy evaluation within 48 hours. A firing alert fails the
check. Investigate the signal before changing a threshold. Native alerts run
independently of dashboard sync. If a rule changes, update the saved PostHog
alert and its local record together. Subscriber identities stay in PostHog.

Normal sync reconciles memberships only when both the dashboard and the insight
are managed here. Manual insights can coexist with managed ones. Avoid orphan
deletion during routine sync because it can remove independent dashboards.

## Reading filtered traffic

[Traffic rules](traffic.ts) apply to managed website trend series at query time.
Raw events, AI discovery, cockpit and runtime reports remain available. The path
chart counts all pageviews after filtering, including client-side navigation.
Use the quality dashboard to compare raw and filtered counts on the same dates.

For sessions observed since October 1, 2026 UTC, both rules require exactly one
pageview on a production host. Only passive docs page and workspace status events
may accompany it. A second view, click, engagement signal, Web Vitals event or
page leave keeps the session. Missing session IDs stay in the totals.

- **Google referral burst** requires the observed US Linux Chrome profile with
  a 1920 × 1080 screen, New York time zone, missing city and a reported Google
  referrer. Matching views must cover at least 100 distinct paths in one UTC hour.
- **Direct browser profile** requires direct traffic from Chrome on Windows or
  macOS with the observed six major versions and `zh-CN` browser language.

These estimates can miss automation and exclude real readers. Recheck browser
versions and thresholds against search clicks and request logs when patterns
change. The current hour can change as more events arrive. Compare completed
days and calculate the period share as total exclusions divided by raw views.
Avoid summing the daily percentages. Set a trend series to `"traffic": "raw"`
to bypass filtering for comparison. To reproduce a check, compare raw views
with the sum of filtered views and both rule counts on each day.

## Directory layout

```
tools/posthog/
├── project.json                    # Nx project (posthog-tools)
├── env.ts                          # zod-validated env parsing
├── client.ts                       # openapi-fetch wrapper
├── schema.ts                       # zod schemas for local JSON
├── sync.ts                         # CLI: plan / apply / writeback
├── traffic.ts                      # website session rules and diagnostic selectors
├── report.ts                       # CLI: pull insights → markdown
├── live-quality.ts                 # CLI: sample recent events and validate payload quality
├── *.spec.ts                       # tests
├── types/posthog-api.gen.ts        # generated from PostHog OpenAPI spec
├── scripts/generate-types.ts       # regenerate the above
├── dashboards/*.json               # one JSON per dashboard
├── insights/*.json                 # reusable insight specs
└── cohorts/                        # currently empty; populated post-1A
```

## CLI

All commands wrap `nx run posthog-tools:*`. Root-package aliases:

```bash
npm run posthog:sync       # → nx run posthog-tools:sync:plan
npm run posthog:apply      # → nx run posthog-tools:sync:apply
npm run posthog:report     # → nx run posthog-tools:report
npm run posthog:quality    # → nx run posthog-tools:quality:live
npm run posthog:generate-types  # → regenerate types/posthog-api.gen.ts
```

Direct Nx invocations work too:

```bash
nx run posthog-tools:sync:plan
nx run posthog-tools:sync:apply
nx run posthog-tools:sync:apply --args="--delete-orphans"
nx run posthog-tools:quality:live -- --days 7 --limit-per-event 25
nx run posthog-tools:test
nx run posthog-tools:lint
```

## Auth

Requires a **Personal API Key** with `dashboard:write`, `insight:write`, `cohort:write`, `project:read` scopes. Create one at https://us.posthog.com/me/settings#personal-api-keys.

Env vars (see `.env.example` at repo root):

| Variable                            | Purpose                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `POSTHOG_PERSONAL_API_KEY`          | Write-scoped Personal API Key for local `--apply` and `--report`   |
| `POSTHOG_PERSONAL_API_KEY_READONLY` | Read-only Personal API Key for CI `--plan` and live quality checks |
| `POSTHOG_HOST`                      | `https://us.i.posthog.com` (default) or your region                |
| `POSTHOG_PROJECT_ID`                | Numeric project id (visible in PostHog URL)                        |

**CI** maps `POSTHOG_PERSONAL_API_KEY_READONLY` into the tool's `POSTHOG_PERSONAL_API_KEY` environment variable for read-only `--plan` and live quality checks. Local development continues using the write-scoped `POSTHOG_PERSONAL_API_KEY` for `--apply` and `--report`.

## JSON contract

```jsonc
// tools/posthog/dashboards/developer-funnel.json
{
  "slug": "developer-funnel", // local id, stable across syncs
  "posthog_id": null, // assigned on first sync; do not edit
  "name": "Growth · Acquisition and demo engagement",
  "description": "Independent acquisition and demo signals; lifecycle outcomes live in Neon.",
  "tags": ["gtm", "growth", "acquisition"],
  "tiles": [
    { "insight": "pageviews-by-landing" },
    { "insight": "growth-install-intent" }
  ]
}
```

```jsonc
// Example trend definition
{
  "slug": "install-command-clicks",
  "posthog_id": null,
  "name": "Install command copy attempts",
  "kind": "trends",
  "interval": "day",
  "events": [
    { "event": "marketing:cta_click", "math": "total",
      "properties": [{ "key": "cta_id", "value": "hero_install" }] }
  ]
}
```

Event names must match [`docs/gtm/taxonomy.md`](../../docs/gtm/taxonomy.md). The `taxonomy.spec.ts` test enforces this on every CI run.

## Data quality checks

`telemetry-contract.ts` is the machine-readable event/property contract used by tests and live checks.

- `taxonomy.spec.ts` and `telemetry-contract.spec.ts` guard committed dashboard JSON against undocumented events, unsupported breakdowns, unsupported filters, runtime dashboard coverage drift, and forbidden sensitive runtime fields.
- `npm run posthog:quality -- --days 7 --limit-per-event 25` samples recent live PostHog events and validates observed payloads against the same contract. It exits non-zero for missing required properties or forbidden sensitive properties, and prints warnings for non-contract fields.
- `npm run posthog:quality -- --days 7 --limit-per-event 100 --require-critical-coverage` also requires recent samples for critical browser and runtime events. The scheduled `PostHog telemetry quality` workflow runs this thresholded seven-day check daily and supports manual dispatch.
- The live workflow requires Actions secrets named `POSTHOG_PERSONAL_API_KEY_READONLY` and `POSTHOG_PROJECT_ID`.
- Counts are bounded samples per event name, not a traffic census. A zero count does not establish healthy collection. Use `--days 1` for a current-day comparison without replacing the seven-day audit. Historical malformed events can continue to fail that audit after a fix ships; do not delete them or infer a lifecycle outage from this alone.
- Public SDK admission uses `libs/telemetry/src/shared/ingest.ts` at Node capture and website ingest: known events, required runtime transport/browser-chat surface, bounded primitive metadata, and a 16 KiB HTTP body limit. Unknown properties are dropped and malformed known values rejected. This validates shape, not caller identity. Legacy Node stream helpers report `unknown` when transport is omitted.

## Sync semantics

- **`--plan`** — diff against PostHog, no writes. Outputs `[create] [update] [orphan]` per artifact. CI runs this on every PR that affects `posthog-tools`.
- **`--apply`** — upsert via PATCH. Re-running preserves object IDs but still writes managed metadata. Membership reconciliation only detaches stale associations between managed insights and managed dashboards. Wiring failures make the command fail.
- **`--apply --delete-orphans`** — explicit deletion of remote artifacts that have no local JSON. Never automatic.
- **`posthog_id` writeback** — first successful create writes the assigned PostHog id back into the JSON. Include these IDs with the finished dashboard change.

The weekly report fetches details for repository-managed dashboards and separates
additive daily trend series over the last 28 complete
UTC days, excluding today's partial bucket. Funnels, unique counts,
breakdowns and missing/stale/incomplete results render as `Unavailable` with a reason;
they are never silently converted to zero. Inspect those insights in PostHog.

## Renaming an artifact

To rename without losing the PostHog id:

1. Edit the `slug` field in the JSON, keeping `posthog_id` unchanged.
2. **Do not move the file** — the file path is the slug source.
3. `npm run posthog:sync` will detect this as an update, not a create + orphan.

## Regenerating types

PostHog publishes their full Public API as OpenAPI 3 at `https://us.posthog.com/api/schema/`. We commit the generated TypeScript types to avoid network calls at build time. Refresh quarterly:

```bash
npm run posthog:generate-types
```

Review the diff carefully — field renames in PostHog's API will surface here.

## Why dashboards-as-code

- `git blame` answers "who changed this metric and why."
- No clicking through the PostHog UI ("api/cli-first" actually delivers).
- Reproducible on a fresh PostHog project for staging/test envs.
- Reviewable in PRs like any other change.
- `taxonomy.spec.ts` prevents dashboards from referencing events the taxonomy doesn't document.

## See also

- [gtm.md](../../gtm.md) — durable strategy
- [docs/gtm/taxonomy.md](../../docs/gtm/taxonomy.md) — event names
- [cowork/gtm/SKILL.md](../../cowork/gtm/SKILL.md) — operates this CLI weekly
