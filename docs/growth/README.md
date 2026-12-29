# Growth architecture and operations

Inbound mail and Google retirement are covered in the [Resend receiving guide](./resend-receiving.md).
Turning on and operating the scheduled post queue is covered in the [marketing queue runbook](./marketing-queue-rollout.md).

Growth covers acquisition, publishing, developer progress, company research,
and founder follow-up. This is the current implementation map. `gtm.md` owns
positioning and audience strategy; historical plans describe decisions at the
time they were written, not which services or capabilities exist today.

## Ownership

| Location | Owns | Boundary |
| --- | --- | --- |
| `apps/website` | Landing pages, forms, collection HTTP routes, browser engagement | Accept requests and record evidence; do not send campaign email in a browser request |
| `libs/telemetry` | Public SDK capture and development install/runtime collection | Keep the explicit analytics API distinct from development-only Growth collection |
| `libs/growth` | Contacts, authorization, observations, activation, durable jobs, delivery state, reports | Authoritative operational state in Neon; no dependencies on application implementations or publishing tools |
| `libs/growth-capture` | Company page capture, SSRF controls, evidence extraction and diagnostics | Shared server-side capture library; no contacts, outreach policy, or model execution |
| `apps/lifecycle` | Dawn job execution, research orchestration, fulfillment, notifications and founder sequence | Vercel deployment; consumes shared Growth and capture libraries |
| `apps/growth-research` | Dawn company research execution and local evaluation | LangSmith deployment; shared company primitives live in `src/company`, local corpus tooling in `src/pilot` |
| `marketing/assets`, `marketing/channels`, `marketing/queue` | Branded images, X/LinkedIn/Dev.to adapters, and the scheduled post queue (`marketing_*` tables) with its dispatcher and CLI | Private operator packages; no contact data access; every post is reviewed by Brian in `/week` before it is scheduled |
| `tools/posthog` | Event contracts, dashboard definitions, quality checks and reporting | Engagement measurement, not authorization or delivery truth |
| `apps/website/scripts/gsc` | Search Console snapshots and search reports | Website-specific operator tooling; local output, no in-repo schedule |
| `scripts/growth-*`, `migrations` | Operational commands and Growth schema changes | Explicit operator entry points; migrations belong to Growth despite their root location |

Separate runtime deployments remain intentional. The lifecycle application uses
a small documented source bridge for Dawn's native Vercel bundler. Research's
standalone package contains registry dependencies only; the local evaluation
harness and its capture dependency do not enter that deployment.

One existing source-level exception remains: lifecycle imports research's wire
contracts, candidate validation, settlement-claim reader and trace transport.
These imports share protocol and cleanup behavior without loading research's
graph or model bootstrap. They are explicitly documented at their call sites;
this cleanup does not claim complete source independence between those apps.

## Data flow and vocabulary

Social posts may link to the website with campaign UTMs. Website collection
records sanitized campaign metadata. Forms and install/runtime signals enter
Growth's observation and contact flows. Lifecycle leases durable jobs, requests
company capture and Dawn research, and persists the resulting evidence.

Account intelligence comes from enrichment and observed signals. A submitted
company name or install email is evidence, not verified employment. Intelligence
and progress do not override authorization, reply stops or suppression.

The **founder sequence** is the once-per-contact three-email lifecycle flow.
A **publishing campaign** is a content brief and its social posts. They do not
share a scheduler: social and blog posts go through the marketing queue, which
lifecycle dispatches on its tick (see [publishing](../../marketing/README.md)).
Newsletter signup uses Growth; there is no generic newsletter broadcast engine,
autonomous drafting agent, or X/LinkedIn metrics ingestion in this repository.

The website whitepaper toast is an acquisition form. Development runtime
announcements are a separate collection surface; they do not send email inline.

Neon is authoritative for contact eligibility and lifecycle outcomes. PostHog
measures engagement. LangSmith traces explain research execution. None should
be treated as a substitute for the other two.

## Operator entry points

Run from the repository root with the relevant service configuration available.
Commands do not share a global credential loader: adapters load only their own
configuration, and deployed apps receive secrets through their hosting platforms.

| Command | Purpose and side effects |
| --- | --- |
| `npm run growth:report -- funnel --from <UTC> --to <UTC>` | Read observation/activation cohorts; range must be positive and at most 31 days |
| `npm run growth:report -- journey --contact <UUID>` | Read one contact's recorded journey |
| `npm run growth:control -- status --email <address>` | Read contact controls; `approve`, `stop` and `delete` are separate explicit mutations |
| `npm run growth:research -- synthetic --output <absolute-directory>` | Write a local synthetic evaluation corpus; `acquire` and `run` can call providers |
| `npm run growth:analytics:plan` | Read-only PostHog configuration comparison |
| Founder install digest (lifecycle tick, `GROWTH_INSTALL_DIGEST_ENABLED`) | Daily plain-text list of install-only work-email identities with one-click approve links; read-only unless a link is clicked |
| `npm run growth:linkedin -- leads --status new --target=production` | Read new LinkedIn engagement leads; `decide`, `deny-*`, `delete-lead` and `ingest` are separate explicit mutations |
| `npm run growth:analytics:report` | Fetch dashboard results and write a local report for review |
| `npm run growth:analytics:quality -- --days 7` | Read recent event samples and validate the analytics contract |
| `npm run growth:search:pull` / `growth:search:report` | Pull Search Console data, then render local snapshots |

Existing `growth:observability`, `posthog:*` and `gsc:*` commands remain available.
Publishing/authentication commands and dry-run instructions live in
[the channel guide](../../marketing/channels/README.md). Live publishing is an
explicit operator action; a smoke command without `DRY_RUN=1` can publish.
Scheduled posts are managed with `npm run marketing:queue -- <command> --target=preview|production`,
normally through the [`/week` skill](../../marketing/cowork/week/SKILL.md).

## Schedules and measurement limits

The website Vercel cron invokes lifecycle every 30 minutes, at UTC minutes
00 and 30. This reduces scheduled Dawn executions from 1,440 to 48 per
day and allows idle computes to suspend between ticks when no other activity
keeps them awake. Forms still nudge lifecycle immediately after their durable
submission; the cron is the fallback when that nudge fails. Background retries,
projection and research reconciliation can wait up to 30 minutes plus execution
time. Due times live in Growth jobs. The founder sequence starts the next
business morning at 07:00 Pacific; later steps are three and five business days
after the preceding accepted send.
The send window is 07:00–08:00 Pacific, weekdays, with daylight-saving handling.
Requested fulfillment and internal notifications use their own execution rules.
See [lifecycle operations](../../apps/lifecycle/README.md).

GitHub runs PostHog quality checks daily. Weekly GTM reports are operator-run;
the repository does not install a workstation scheduler. Scheduled social and
blog posts are dispatched by the same lifecycle tick, behind
`MARKETING_POSTING_ENABLED` (exact `true`), so a post can go out up to about 30
minutes after its scheduled time. Search reporting has no in-repo recurring worker.

The Growth funnel is an observation/activation report, not a complete sequential
anonymous conversion funnel. A UTM is not a proven link from a social post to a
developer identity. PostHog's Quick overview separates acquisition, docs, demo
and public runtime signals; install copy attempts do not measure npm installs.
The runtime dashboard includes demo usage and historical malformed events.
The weekly report separates additive daily series and marks funnels, unique
counts, breakdowns and missing results `Unavailable`. An analytics contract
failure does not itself prove a lifecycle delivery failure. See the
[dashboard inventory and measurement limits](../../tools/posthog/README.md#current-growth-dashboards).

## Website analytics configuration

To exclude your own visits, open [analytics preferences](https://threadplane.ai/privacy/analytics)
in each browser profile you use and opt out. Reload any open site tabs.
The `site_analytics_opt_out=1` cookie lasts up to 400 days and also stops
the Growth website collector. Choose **Remove exclusion** on the same page
or clear just that cookie to undo it. Other opt-outs still apply, and
historical events remain unchanged.

The website SDK, early exit beacon and AI middleware accept only
`threadplane.ai` and `www.threadplane.ai`. Set
`NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL=true` to test on loopback. Preview hosts
stay excluded. Browser capture honors Do Not Track, Global Privacy Control
and stored opt-outs. The AI middleware and public ingest route honor the
corresponding DNT and Sec-GPC request headers.

The website uses identified-only person profiles, masked autocapture text and
attributes, no session recording and no surveys. The final SDK hook strips URL
queries and fragments, click IDs and sensitive fields. Only short campaign
labels in `utm_source`, `utm_medium` and `utm_campaign` pass the UTM filter.
The separate Growth records and framework runtime contracts have their own
policies. See the [event taxonomy](../gtm/taxonomy.md) for copy semantics.

Leave `advanced_disable_flags` enabled. Flag evaluation can transmit entry URLs
outside the event hook. Autocapture and Web Vitals are enabled explicitly on
the client. Keep `anonymize_ips` enabled in project settings. Dashboard sync
does not manage IP discard and the browser SDK's deprecated `ip` option has
no effect.

The client half is pinned by `apps/website/instrumentation-client.spec.ts`,
which asserts literal values — `capture_pageview` must equal the string
`'history_change'`, because `true` is truthy and is exactly the bug that spec
exists to prevent.

### Bounce rate baseline, pre-cutover

PostHog decides a bounce with
`NOT (page_screen_count >= 2 OR has_autocapture OR session_duration >= 10s)`.
Only the duration branch works today, so the figures below mean
"share of sessions that ended within 10 seconds". Entry pathname `/`.
`$is_bounce` is NULL for sessions with no pageview, and PostHog excludes those
from the bounce denominator — so **Sessions** and **Sessions scored** count
different populations. Dividing the bounce count by **Sessions** instead of
**Sessions scored** understates the rate: 55.6% instead of 65.4% for 2026-08.

| Month | Sessions | Sessions scored | Bounce | ±95% CI | Zero-duration | Median duration |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-05 | 186 | 171 | 82.5% | ±5.70pp | 43.0% | 1.0s |
| 2026-06 | 160 | 158 | 79.1% | ±6.34pp | 37.5% | 2.0s |
| 2026-07 | 176 | 168 | 86.9% | ±5.10pp | 44.9% | 2.0s |
| 2026-08 | 180 | 153 | 65.4% | ±7.54pp | 25.6% | 3.0s |
| 2026-09 | 161 | 144 | 50.0% | ±8.17pp | 18.0% | 6.0s |

Window pinned 2026-05-01 to 2026-09-18; September is a partial month.

**The series broke at 2026-09-19T02:05Z.** Both preconditions landed together:
the pageview fix deployed (PR #1110) and `autocapture_opt_out` was set to
`false` via the Projects API. All three `$is_bounce` branches are now
reachable, which lowers the rate on unchanged traffic. Verified at the time:
`$autocapture` events arriving, and a soft navigation producing a `$pageview`
for the new path. **Do not compare across that instant.** Note the table above
is pinned to 2026-09-19T00:00Z, so sessions in the ~2 hours before the cutover
fall outside it.

**A second break follows** when `marketing:engaged_time` reaches production.
It emits a passive event at 10s and 30s of visible time, which raises recorded
session duration for readers who click nothing — see below.

**The volume does not support fine comparisons.** At ~160 homepage sessions per
month a ±8.17pp interval cannot separate 50.0% from 59%. Judging a homepage
change on this metric needs a much longer accumulation window, or more traffic.

Two limits this baseline exposed, one of which now has an established cause.

**Zero-duration sessions were a missing engagement signal, not a delivery
failure.** posthog-js fires `$pageleave` only from its `pagehide`/`unload`
handler — never on `visibilitychange`. PostHog derives `session_duration` from
`max(timestamp) - min(timestamp)` across a session's events. So a visitor who
lands, reads, clicks nothing and leaves the tab open emits exactly one
`$pageview`, records zero seconds, and is scored as a bounce. When the tab is
finally closed hours later the session id has long since rotated, so the
`$pageleave` lands in a *new* session: 67 such orphan sessions, all with a
prior session from the same person, median gap 221 minutes and p75 1486
minutes. (Orphan = a session with at least one `$pageleave` and zero
`$pageview`, over `now() - INTERVAL 30 DAY` as at 2026-09-18; a sliding window
will not reproduce the count exactly.) That long-gap signature is what rules out an ad blocker or a browser
quirk, and it is why the rate looked uniform across browsers.

The distortion concentrated where no passive event could fire:

| Device | Sessions | Zero-duration | Had `stage_progress` | Had any `marketing:*` | Median duration |
| --- | --- | --- | --- | --- | --- |
| Desktop | 176 | 13.6% | 11.9% | 44.3% | 11.0s |
| Mobile | 45 | 17.8% | 0.0% | 8.9% | 3.0s |

`marketing:stage_progress` is gated to viewports of at least 1024x720 *and*
suppressed under `prefers-reduced-motion: reduce`, so it fired on **0.0%** of
mobile sessions and 91% of mobile sessions emitted nothing
but the pageview. `marketing:engaged_time` is the fix and deliberately has no
viewport gate. Until it shipped, mobile engagement was not measurable at all —
which also means mobile changes made before it are not measurable retroactively.

**Channel composition remains the larger caveat.** 89% of homepage entries are
Direct (143 of the 161 September sessions, 54.3% bounce) against 15 Organic
Search sessions at 13.3% bounce, so the headline figure is mostly a statement
about untagged traffic.

## Contributor checks

Use project-scoped Nx tests, lint and builds. Changes to company primitives must
also pass the standalone LangSmith packaging check. Changes to lifecycle's
shared imports must pass the native Vercel artifact check. Keep graph identifiers
and deployment configuration stable during source-only refactors.

Relevant guides: [Growth records and reports](../../libs/growth/README.md),
[research](../../apps/growth-research/README.md),
[publishing](../../marketing/README.md),
[analytics](../../tools/posthog/README.md),
[search](../../apps/website/scripts/gsc/README.md).

## LinkedIn engagement leads

Notification mail from LinkedIn is routed to a dedicated ingest address, turned into leads, and summarised in a daily heads-up email. Drafting and approval happen in the `/week` session; the system never sends anything to a lead. Switches and the digest are described in the [lifecycle README](../../apps/lifecycle/README.md). The operator CLI is `npm run growth:linkedin -- <verb> --target=preview|production`, with the database URLs in `GROWTH_DATABASE_URL_PREVIEW` and `GROWTH_DATABASE_URL_PRODUCTION`.

The parser is a stub until redacted fixtures exist, so every trusted LinkedIn receipt is `unparsed` with reason `no_fixtures_yet`. Until the real parser lands, every receipt is stored headers-only (no raw subject or body, so a sign-in code never sits in Neon) and forwarded. Only a recognized engagement notification that is `parsed`, `unsupported_kind` or `no_actor` keeps its raw subject and body, and those are scrubbed after 30 days.

Backfill for engagement email cannot reach is a manual procedure, not a build: while Brian watches, the operator reads the post page in the browser pane and feeds the extracted actors through `ingest --file <eml> --source manual`, using a hand-built `.eml` when no notification exists.

Rollout order:

1. Migrate.
2. Deploy with `GROWTH_LINKEDIN_INGEST_ENABLED` off.
3. Seed the deny list in production with `deny-import`.
4. Enable ingest with `GROWTH_LINKEDIN_FORWARD_NOTIFICATIONS=true`. Turn `GROWTH_LINKEDIN_FORWARD_NOTIFICATIONS` off after the first 30 days; unparsed and untrusted mail is forwarded regardless.
5. Send a controlled non-LinkedIn email to the ingest address and confirm it is forwarded with headers only retained.
6. Change the LinkedIn primary email and confirm the verification email is forwarded and the change completes.
7. Waiting on the real parser (plan Task 14); with the stub nothing parses. Trigger a controlled comment from a known account and verify the lead, the heads-up email, each link, one deny-forever drop, and a session draft and `decide` round-trip.
