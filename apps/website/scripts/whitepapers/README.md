# Maintaining the whitepapers

The four papers are authored in `apps/website/content/whitepapers`. Their HTML and PDF downloads are built deterministically; generating them does not perform research or refresh dates.

## Review evidence

`evidence.json` records the **14 December 2026** external review for the overview and the **7 November 2026** review for the other three papers. The 0.4.0 installation commands and example versions were checked against `8f912379e` on **18 December 2026**.
Each paper record lists the source URLs and the hash of the current Markdown.

On **31 December 2026** we checked the package manifests and lockfile for the `0.5.0-rc.9` candidate.
All nine packages in the release group use `0.5.0-rc.9`. React requires that exact version of core and content and declares A2UI as an optional peer at the same version. React and Angular both depend on Answer UI at that version.
The independently versioned `@threadplane/middleware` package is at `0.2.0-rc.0`.
The React examples use locally built packages. The ledger checks versions in the checkout. It doesn't verify availability on npm.
This package review leaves the external research dates unchanged.

On **19 December 2026** we checked A2UI and json-render in the Angular and render papers against `c1149d58b`, the A2UI v0.9.1 and 1.0 specifications, and the json-render changelog. On **21 December 2026** we checked the local claims against `41c7bd981`. The workspace uses `@json-render/core@0.24.0`. Angular and React use A2UI 1.0 in Chat and standalone surfaces. This targeted check leaves the original research dates and review deadlines unchanged.

Run from the repository root:

```sh
npx nx run website:whitepaper-evidence
```

On **20 December 2026** we checked the Angular and render papers against the local A2UI changes based on `2b5a288fa`. The packed renderer tests covered wire version `1.0`, Basic by default and experimental Foundation by opt-in on Angular 20–22 and React 19. We retained the full papers’ external review dates.

The offline report exits with status 1 when a review is due, authored content changed, recorded package facts changed, or the ledger is malformed. It never updates the ledger and cannot certify that an external claim is still true. Ordinary website tests check coverage and consistency without making the passage of time fail unrelated CI.

Review at least every three months, and before publishing a change to package availability, supported APIs, model tables, or protocol claims. Prioritize volatile model IDs, modalities, context limits, licenses, protocol editions and framework compatibility. Read primary provider/specification sources; distinguish upstream capability from versions actually tested here. Never infer support merely because a provider added it.

## Update a paper

1. Review its cited sources and current repository implementations. Preserve the distinction between documented, compiled, deployed and benchmarked evidence.
2. Update authored claims and relevant checked examples. Record the actual review date and repository revision; do not advance dates just to silence a warning.
3. Update the affected ledger record's source URLs, SHA-256 and next review date. Change package baselines only after assessing the affected claims. `shasum -a 256 apps/website/content/whitepapers/<paper>.md` prints the authored-content hash.
4. Run `npm run generate-whitepaper -- --paper <paper>` (`overview`, `angular`, `render`, or `chat`), then the website publication tests and production build. Keep the legacy download URLs stable.
5. Render and inspect every changed PDF page. Check code/diagram clipping, links, page counts, and mobile HTML previews. Update field-report page/chapter metadata if the overview changes.
6. After deployment, verify public PDF bytes before testing attachments. Provider acceptance, recipient-server delivery, and actual inbox appearance are separate evidence.

Changing just this ledger does not change PDFs. If a research date printed inside a paper changes, update its authored appendix and the renderer's shared edition text as appropriate, regenerate all affected outputs, and review them. There is no scheduled research job or automatic date advancement.
