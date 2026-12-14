# Search Console API harness

Part of [Growth architecture and operations](../../../../docs/growth/README.md).

## One-time setup

1. In Google Cloud console, create (or reuse) a project and enable the
   **Google Search Console API** (`searchconsole.googleapis.com`).
2. Create a service account. No project-level IAM roles are needed.
3. Create a JSON key for that service account and download it.
4. In Search Console, open the `threadplane.ai` **Domain property** →
   Settings → Users and permissions → Add user → paste the service
   account's `client_email` → permission **Full** (required: the URL
   Inspection API rejects "Restricted" users).
5. Export the key for local use — do NOT commit it:

   export GSC_SERVICE_ACCOUNT_JSON="$(cat ~/secrets/threadplane-gsc.json)"
   export GSC_SITE_URL="sc-domain:threadplane.ai"

## Usage

    npm run gsc:pull      # writes apps/website/.gsc/*.json
    npm run gsc:report    # writes apps/website/.gsc/report.md

`gsc:report` reads the snapshots `gsc:pull` wrote, so run the pull first.

Both scripts resolve their `.gsc` directory relative to the current working
directory (`<cwd>/apps/website/.gsc`), so the raw form must be invoked from the
repo root:

    npx tsx apps/website/scripts/gsc/pull.ts
    npx tsx apps/website/scripts/gsc/report.ts

If the URL Inspection sweep hits quota or transient errors, `pull.ts` also
writes `.gsc/inspection-errors.json` and the report labels its index-health
counts as lower bounds.

## Reporting limits

The report uses daily Web totals from `dates.json` over 90 inclusive Pacific
dates ending three days before the pull. Query rows omit rare searches.
Refresh older snapshots if they lack daily rows.

For separate AI Overview and AI Mode metrics, use the Generative AI performance
report in Search Console. See [AI search measurement](../../../../docs/gtm/ai-search-measurement.md)
for the comparison procedure.
