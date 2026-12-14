# AI Search Measurement — Threadplane

> Operational runbook for measuring how threadplane.ai performs in search, including AI-answer surfaces. Referenced from `apps/website/scripts/gsc/README.md` and from every generated `.gsc/report.md`. If the harness or the taxonomy changes, this file changes.

## What to measure

- Run `npm run gsc:pull` then `npm run gsc:report` for Google Web results. Use the date rows for property totals. Some rare queries are hidden and a single search can show multiple URLs or fragments. Keep the visible query sample and page totals separate from property totals.
- The [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) does not expose a separate generative search type. Web totals may overlap with AI performance. Keep the series separate.
- In the [Generative AI performance report](https://support.google.com/webmasters/answer/16984139?hl=en) for the `threadplane.ai` domain property, match the Pacific dates at the top of the private report. Record clicks, impressions and CTR privately. Compare pages, countries and devices. This view does not report average position or a query breakdown.
- Use PostHog for crawler and referrer events. Separate search bots, training crawlers and user-triggered fetches. A request or referral does not establish a citation.
- For citation checks, repeat a small set of questions in fresh sessions, including “Which Angular AI chat UI supports LangGraph interrupts?”, “How can I test Angular AI chat without a backend?” and “When should I use json-render or A2UI?”. Record engine, date, locale, mention, cited URL, final HTTP status and installation accuracy. Check Bing Webmaster Tools AI Performance separately where available.

## Measuring broader discovery

Preserve the historical Angular chat and adapter query groups. Add separate views for brand terms, Angular, React, generative UI (including json-render and A2UI), human approvals, persistence and general agent UI. A query can belong to multiple groups. Never add their totals together.

Track /angular, /react, /human-in-the-loop and /durable-threads alongside /chat, /langgraph, /ag-ui, /render and their related articles. If a new page appears for an existing query, compare clicks to all relevant destinations before interpreting a position change. Use the deployment date and complete reporting days. Label missing query rows as unreported.

Add these questions to the citation checks.

- What is Threadplane and which frontend frameworks can I use?
- How do I connect a React app to a LangGraph agent with Threadplane?
- How can a person review a proposed action in an AG-UI application?
- What does a thread ID preserve after a page reload?

Check framework availability against the current quickstarts. Record unsupported npm install suggestions, claims of feature parity and claims that the UI itself stores backend checkpoints.

## The monthly routine

Run from the repo root, with `GSC_SERVICE_ACCOUNT_JSON` and `GSC_SITE_URL` exported (setup lives in `apps/website/scripts/gsc/README.md`):

```bash
npm run gsc:pull      # writes apps/website/.gsc/*.json
npm run gsc:report    # writes apps/website/.gsc/report.md
```

`.gsc/` is gitignored. The snapshots are raw API output; the report is the readable layer over them. Both are disposable — re-pull rather than archive.

Then, in order:

1. **Read the trend first.** `dates.json` holds the daily series. Split the window in half and compare; a single day is noise.
2. **Index health.** Compare indexed and discovered pages by template. Check the final HTTP status of valuable historical landing paths as well as their replacements. Inspection data is a snapshot and can lag a migration.
3. **Canonical mismatches.** Should stay at zero. A non-zero count means Google picked a different URL than we declared, and our metadata is arguing with itself.
4. **Striking distance.** Queries at position 5–20 with real impressions. These are the cheapest wins: the page already ranks, it just isn't the answer yet.
5. **Weak CTR on page one.** Ranks well, nobody clicks. Title and description rewrite candidates — read the position column before acting, because the threshold is flat across positions 1–10.
6. **Pages with no reported impressions.** Check page age, internal linking and query relevance before considering any change to indexing.
7. **The AI report, by hand.** The procedure above.
8. **AI traffic in PostHog.** `marketing:ai_crawler_visit` broken out by `ai_crawler` and `source_page`; `marketing:ai_referral_visit` by `ai_source`. Look at shape and direction, not exact counts.

Count the live sitemap before each pull. The inspection sweep uses one call per URL against a daily property allowance of 2,000. Allow for other tools using the same quota. Check `.gsc/inspection-errors.json` before interpreting partial results.

## AI crawler and referral events

Both are emitted from Edge middleware, in `apps/website/src/lib/analytics/ai-traffic.ts`, because neither signal can reach the client snippet: crawlers do not execute JavaScript, and a referral needs the `Referer` header at request time.

| Event | Properties |
| --- | --- |
| `marketing:ai_crawler_visit` | `ai_crawler`, `source_page`, `user_agent` |
| `marketing:ai_referral_visit` | `ai_source`, `source_page` |

Read these as directional:

- Crawler events are **deduped** per crawler and path, hourly, per instance. Referral events are not deduped.
- Both event types share one **rate limit**: 500 events per hour per instance, as an abuse ceiling — both inputs are attacker-controlled headers.
- Instances are serverless and horizontally scaled, so neither bound is fleet-global. The dataset under-counts by design.
- Only AI-specific crawler variants classify. Plain `Googlebot` and plain `Applebot` are classic search crawlers and are deliberately excluded; `Google-Extended` and `Applebot-Extended` are not.
- Referrals are anonymous — no person profile — and many engines strip the referrer entirely, so this is a floor on AI-sourced clicks, never a total.

The taxonomy of record is [taxonomy.md](./taxonomy.md). If a property name changes there, change it here too.

## Baseline: first real pull

Window **2026-05-19 → 2026-08-17** (90 days). This is what "before" looks like; compare against it.

| Signal | Value |
| --- | --- |
| Impressions, first half → second half of window (daily series) | 1,149 → 2,506 (+118%) |
| Pages earning at least one click | 15 of 121 |
| Average position on identified queries | 17.1 |
| URLs inspected | 139 |
| Indexed | 126 |
| Not indexed | 13, including 3 of 9 blog posts and 2 docs pages "unknown to Google" |
| Canonical mismatches | 0 |

The one query worth naming: **`injectagent`** — 101 impressions, 2 clicks, 2.0% CTR, position 5.6. Ranking well and converting badly, which is a title and description problem, not a ranking problem.

Keep future observations private. Never commit raw exports or private queries to public documentation.

## Do not do

Google has said each of these does not help in Search. They are listed here because they keep coming back.

- **`llms.txt`-style files as a *Search* tactic.** We keep `/llms.txt` because some non-Google assistants read it and it costs nothing. It does not affect Google ranking or AI Overviews. Do not cite it as an SEO deliverable, and do not expand it hoping for search gains.
- **"Chunking" content for retrieval.** Restructuring pages into machine-shaped fragments is not a ranking or citation input. Write for the reader; the fragmenting happens downstream and is not ours to optimize.
- **AI-specific keyword rewrites.** There is no separate keyword surface for AI answers. A page that answers a real question well is the whole tactic.
- **Pursuing inauthentic mentions.** Paid, traded, or manufactured mentions to appear in AI answers are the same bad idea they always were, with a new justification.

What actually moves the numbers is unglamorous: pages that answer a specific question, titles that match what the query asked, links and sitemap entries so Google can find the page at all, and fixing unavailable or undiscovered content.
