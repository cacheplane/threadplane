# Company scraper

This packages Firecrawl's standalone [Playwright service](https://github.com/firecrawl/firecrawl/tree/eceb0b1a8a5782f5e4cfacf88a01c9732977d941/apps/playwright-service-ts) at commit `eceb0b1a8a5782f5e4cfacf88a01c9732977d941`. The build retains upstream source and root license (`UPSTREAM-LICENSE`). The upstream component package lists Jeff Pereira and ISC. Review upstream licensing for your distribution. `upstream.patch` narrows the HTTP interface while retaining upstream browser setup, navigation, extraction, request interception and SSRF proxy checks. `company-handler.cjs` owns admission, authentication and cancellation policy.

Build from this directory: `docker build -t threadplane-company-scraper .`

Run with a securely supplied `COMPANY_SCRAPER_SECRET` environment variable, `--cpus=2 --memory=2g --cap-drop=ALL --security-opt=no-new-privileges --init -p 127.0.0.1:3003:3003`. The image runs as the existing nonroot `node` user. Publish behind HTTPS; never expose the local port publicly. The upstream Chromium launch uses `--no-sandbox`, so keep the container isolated from internal services and apply platform egress restrictions where supported.

`GET /health` is unauthenticated and reports browser connection readiness. `POST /scrape` requires `Authorization: Bearer <secret>` and exactly `{ "url": "https://example.com/" }`. Inputs must be HTTPS homepages without credentials, nonstandard ports, paths, queries or fragments. Public DNS checks apply at input, navigation/subresource interception, proxy connection and final URL. The local proxy pins its socket lookup to the public addresses it approved for that connection. Each navigation or subresource can involve a fresh lookup, so keep the service authenticated and isolated.

Success returns `{ content, pageStatusCode, sourceURL, url }`, with the requested source and actual final browser URL. One active request is accepted; additional requests fail immediately with 503. Work has a ten-second deadline covering DNS, context creation/setup, navigation and extraction. Deadline or client disconnect initiates context closure, including contexts allocated late. The serialized response cap is 2 MiB. The user agent is fixed to `ThreadplaneCompanyResearch/1.0`; headers, cookies, TLS overrides and other caller options are rejected. Error responses and service logs omit raw URLs, headers and exception values. Startup requires the secret.

Context cleanup retains the admission slot until closure completes. If browser allocation or closure never settles, subsequent requests fail closed with 503; restart the container. Health reports browser connection only, not capacity or a probe capture.

Capture reads the document after `DOMContentLoaded`, without waiting for every page asset to finish loading. Content added asynchronously after that point may be absent.

Run the handler tests from the repository root with `npx nx test company-scraper`. The scraper PR workflow also builds the image, audits the imported lock, runs upstream tests and checks Chromium readiness and authentication without external network access during runtime tests.

When updating Firecrawl, review its `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` together. Rebase `upstream.patch` and check the pnpm release separately for advisories. The Dockerfile sets the service's `packageManager` before Corepack runs so the upstream pin cannot select an older pnpm. Keep the install frozen.

Run the audit and source checks in the build stage. The runtime ships without package managers and development dependencies. The security check exercises the patched navigation, subresource and proxy guards with controlled DNS answers.

```sh
docker build --target build -t threadplane-company-scraper:build .
docker run --rm threadplane-company-scraper:build pnpm audit
docker run --rm --network none threadplane-company-scraper:build pnpm test
docker run --rm --network none -v "$PWD/check-upstream-security.cjs:/tmp/check.cjs:ro" threadplane-company-scraper:build node /tmp/check.cjs
```
