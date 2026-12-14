# Release Process

The seven publishable libraries (`@threadplane/core`, `@threadplane/content`, `@threadplane/angular`, `@threadplane/langgraph`, `@threadplane/ag-ui`, `@threadplane/a2ui`, `@threadplane/telemetry`) ship together at a synchronized version via Nx Release. A release with breaking changes bumps the **minor** (`0.2.0` → `0.3.0`); a release with only features and fixes bumps the **patch** (`0.3.0` → `0.3.1`). **Never cut `1.0.0` without explicit approval from the repository owner, every time.**

Nx updates internal dependency and peer ranges with the synchronized release. `preserveMatchingDependencyRanges` is disabled so a prior `^0.0.x` peer range cannot block the next patch or leave companion packages on incompatible versions. External dependency ranges remain unchanged.

## Standard release (second release onward)

> First release? See **[First `@threadplane` release](#first-threadplane-release)** below — the flow is different because there's no prior package under the new npm org yet.

> [!WARNING]
> **Do not use `nx release patch` or `nx release minor`.** The one-shot `nx release` command does not
> work in this repo. `nx.json` configures git options under
> `release.changelog.git`, and Nx rejects the top-level command whenever
> granular git config is present:
>
> `NX  The "release" top level command cannot be used with granular git configuration.`
>
> Use the subcommands below instead.

`main` is protected and only accepts pull requests, so a release is two phases:
a release PR that changes versions and docs, then a tag on the merged commit that publishes.

### Phase 1: the release PR

```bash
git fetch origin
git checkout -b release/X.Y.Z origin/main

# 0. In a worktree, install from the lockfile first. The version step runs a
#    pre-build, and stale node_modules fails it with errors that look like
#    real type errors (for example a missing `@ag-ui/core/schemas`).
npm ci

# 1. Version bump. Use --specifier=minor when the release has breaking
#    changes, --specifier=patch otherwise (see Versioning policy). Runs preVersionCommand (builds all seven projects), rewrites every
#    package.json and the internal peer ranges, updates package-lock.json, and stages the result.
npx nx release version --specifier=minor

# 2. Regenerate the public agent-context files. They embed the release
#    version, and the Website unit suite fails the release commit until
#    `apps/website/public/{AGENTS,CLAUDE}.md` say the new version.
npm run generate-agent-context

# 3. Bump the committed runtime version constants. The pre-build in step 1 runs
#    BEFORE the manifests change, so it cannot do this for you.
sed -i '' 's/"<old>"/"X.Y.Z"/' \
  libs/{langgraph,ag-ui}/src/runtime/package-version.ts \
  libs/angular/{chat,render}/src/lib/package-version.ts

# 4. Bump the private React package's exact peers. `@threadplane/react` is not
#    in the release group, so step 1 skips it, and it pins `@threadplane/core`
#    and `@threadplane/content` at an exact version. Edit both pins in
#    libs/react/package.json and the two matching lines under
#    "libs/react" > "peerDependencies" in package-lock.json by hand (do not
#    reinstall on macOS; see the lockfile check below). Left at the old
#    version, `verify-packages.mjs` fails the Website example builds and the
#    AG-UI e2e with "does not satisfy react peerDependencies range".
rg -n '"@threadplane/(core|content)": "<old>"' libs/react/package.json package-lock.json
# must print nothing once both files are edited

# 5. Preview the changelog. Do NOT run it for real: a real run tries to create a
#    GitHub Release for a tag that does not exist yet. Pass the BARE version.
npx nx release changelog X.Y.Z --git-commit=false --git-tag=false --dry-run

node scripts/verify-release-versions.mjs --tag vX.Y.Z
```

Then, by hand, before committing:

- **CHANGELOG.md.** Paste the previewed section at the top. If a hand-written
  `## Unreleased` section exists, fold it into the new section as
  `### ⚠️  Breaking Changes` and `### ✨ Highlights` ahead of the Nx list, and delete the
  `Unreleased` heading. Nx turns hex colours in commit bodies into issue links
  (`#181818`, `#0`, `#16`); delete those.
- **Docs peer tables.** Update the `@threadplane/*` versions on the installation pages for
  chat, langgraph, ag-ui and render (all under `apps/website/content/docs/angular`), the `@threadplane/angular@X.Y.Z` peer list, and the
  example range in `chat/guides/writing-an-adapter.mdx`:
  `rg -n '<old version>' apps/website/content/docs` should come back empty.
- **Docs changelog.** In `apps/website/content/docs/angular/chat/getting-started/changelog.mdx`,
  rename `## Unreleased` to the new version and update the "published package is at" line.
- **Website suite.** Generate the API docs first; they are no longer committed, and
  about fifty spec files fail without them. Then run the suite from the app directory.
  `npx nx test website` can fail without printing a vitest summary, which hides the
  real failure:
  `npx nx run website:generate-api-docs && cd apps/website && npx vitest run --config vite.config.mts`

Commit as `chore(release): X.Y.Z`. Then refresh the React-parity inventory, which hashes the
library manifests, version constants, lockfile and docs, so every release changes it. CI runs
`--check` in the Library job and fails the release PR without this. Run it on a clean tree so the
recorded provenance is the release commit, commit `scripts/react-parity/baseline.json`, and open a PR:

```bash
node scripts/react-parity/inventory.mjs --write-baseline
node scripts/react-parity/inventory.mjs --check
```

### Phase 2: publish

After the release PR merges:

1. Wait for the release commit's `CI` run on `main` to go green.
2. Dry-run the publish path: `gh workflow run publish.yml --ref main -f dry-run=true`, and watch it pass.
3. Tag the release commit itself, not a later one: `git tag -s vX.Y.Z -m vX.Y.Z <release-commit-sha>`.
4. `git push origin vX.Y.Z`. The tag push fires `publish.yml`, which publishes to npm with
   provenance via OIDC trusted publishing. This is the irreversible step.
5. `gh release create vX.Y.Z --title vX.Y.Z --notes-file <the CHANGELOG section>`
   (add `--prerelease` for a release candidate).
   Creating the release fires `release-provenance.yml`, which attaches the signed SLSA
   attestation and tarballs that OpenSSF Scorecard checks.
6. Verify the registry, not the workflow. npm serves the old version for about two
   minutes and the packages appear one at a time, so poll:

   ```bash
   v=X.Y.Z
   for p in core content angular a2ui telemetry ag-ui langgraph; do
     curl -s -H 'Cache-Control: no-cache' "https://registry.npmjs.org/-/package/@threadplane%2F$p/dist-tags"; echo " $p"
     curl -s -o /dev/null -w "%{http_code} $p-$v.tgz\n" "https://registry.npmjs.org/@threadplane/$p/-/$p-$v.tgz"
   done
   ```

   Every package should report `"latest":"X.Y.Z"`. A release candidate reports
   `"next":"X.Y.Z"` instead and leaves `latest` where it was; see
   [Release candidates](#release-candidates).

   Every tarball should report `200`. The tags are not enough: at `0.4.0-rc.3` they
   moved several minutes before the tarballs could be downloaded, and `npm install`
   failed with `E404` on the tarball URL until then. Announce the release, and start
   any test that installs it, only after all seven tarballs answer `200`.
7. Merge the announcement post, if there is one, only after step 6.

> [!WARNING]
> **Pass the bare version to `changelog`, not `vX.Y.Z`.** `releaseTagPattern` is
> `v{version}`, so Nx prepends the `v` itself. Passing `v0.0.57` produces a
> malformed **`vv0.0.57`** tag and a GitHub Release at
> `/releases/tag/vv0.0.57`. Pass `0.0.57`.

### What earlier releases forgot

Each of these shipped and had to be fixed afterwards. The steps above now cover them.

- **0.1.0 and 0.2.0:** the docs peer tables and the docs changelog stayed at `0.0.66`.
- **0.2.0:** the committed `package-version.ts` constants stayed at the old version (#1111),
  so source checkouts reported the wrong runtime version.
- **0.2.0:** a hand-written `## Unreleased` section was left below the new release heading,
  so its breaking changes never appeared under 0.2.0 in CHANGELOG.md.
- **0.3.0:** the React-parity inventory gate (`inventory.mjs --check`, added after 0.2.0) failed the
  release PR until `baseline.json` was regenerated.
- **0.4.0:** the private `@threadplane/react` package still pinned `core` and `content` at
  the old version, which failed four Website checks on the release PR (#1701). Changing
  the lockfile for that fix also meant refreshing the `lockHash` literal and the baseline again.
- **0.4.0-rc.1:** `core`, `content` and `angular`, first published by hand for rc.0, had no
  trusted publisher. The tag's publish run put `a2ui` and `telemetry` on npm and failed at
  `core`. See [Adding a package to the release group](#adding-a-package-to-the-release-group).
- **0.1.0:** the Python `threadplane-middleware` needed its own publish and pinned images
  (#1068). Check `git log v<previous>..origin/main -- packages/threadplane-middleware`; if it
  changed, publish it with `publish-middleware-python.yml` (dry run first).

If publishing locally instead of from the tag, first rebuild all seven packages
and Growth, then run `telemetry:test-install-pack` and
`telemetry:test-development-bundle` before `npx nx release publish --groups=publishable`.
The version command's pre-build embeds the old runtime version; a rebuild after
versioning is required to align collector payloads with the new package manifests.

For the local installed-Angular proof on macOS, use a fresh, short private
temporary directory. A crowded shared temporary parent can make esbuild spend
the production build deadline traversing directories. Long temporary paths can
also exceed Nx's socket-path limit. This changes fixture placement while keeping
production optimization, the 90-second child deadline, and every assertion:

```bash
(
  set -e
  release_fixture_tmp="$(mktemp -d /private/tmp/tpr.XXXXXX)"
  TMPDIR="$release_fixture_tmp" npx nx run telemetry:test-development-bundle --skip-nx-cache
  if ! rmdir "$release_fixture_tmp"; then
    printf 'Proof succeeded; retained private temporary directory: %s\n' "$release_fixture_tmp"
  fi
)
```

After the proof succeeds, cleanup removes only an empty private parent. Nx and
Node may leave expected compiler caches (`nx-native-file-cache-*` and
`node-compile-cache`); if the parent is nonempty, it is retained and its path is
printed without failing the successful proof. A failed proof still exits with
its nonzero status before cleanup.

### Check the lockfile before committing

Step 1 regenerates `package-lock.json`. On macOS that can drop the Linux
`@next/swc-*` bindings and break CI. The diff should be **only** the version
lines for the seven libs, plus the two React peer lines from step 4:

```bash
git diff --cached package-lock.json | grep -E '^-' | grep -icE 'linux|darwin|musl|gnu'
# must print 0
```

If it prints anything else, revert the lockfile and re-apply the version lines by hand.

The native AG-UI A2UI application proof pins the root lockfile's exact SHA-256
in `scripts/react-cockpit/ag-ui-a2ui-native-probe.mjs`. After reviewing the
lockfile diff, refresh that fixed `lockHash` literal for the release. Do this after
the React peer edit in step 4: any later lockfile change invalidates the hash. Keep the
graph pin and both runtime hash assertions intact. The lightweight binding check
must pass before the installed application proof runs:

```bash
node --test scripts/react-cockpit/ag-ui-a2ui-native-probe.spec.mjs
```

## Release candidates

Cut a release candidate when a release needs testing from the registry before it
becomes `latest`, for example a breaking minor or the first publish of a new package.
The flow is the standard release with three differences:

- **Version.** Pass the exact prerelease version in step 1:
  `npx nx release version 0.4.0-rc.0`. Internal ranges become `0.4.0-rc.0` and
  `^0.4.0-rc.0`, so the seven packages only resolve each other at the candidate.
  Use the same version everywhere the steps say `X.Y.Z`, including the CHANGELOG heading.
- **npm tag.** `publish.yml` asks `scripts/verify-release-versions.mjs --dist-tag` for the
  tag: a version with a prerelease suffix publishes under `next`, anything else under
  `latest`. A manual publish of a candidate must pass `--tag next` itself; npm refuses a
  prerelease with no tag. Install a candidate with `npm install @threadplane/angular@next`.
- **GitHub Release.** Create it with `--prerelease` so it is not shown as the latest release.

Verify the registry by the `next` tag for all seven packages with the loop in step 6 of
Phase 2, and confirm `latest` did not move.

A package whose first ever publish is a candidate is the exception: the registry gives a
new package a `latest` tag whatever `--tag` says. `core`, `content` and `angular` were
first published at `0.4.0-rc.0`, so their `latest` is that candidate until `0.4.0` ships,
while the other four stay on the last stable release. The first stable release moves all
seven to the same `latest`.

The full release that follows is a normal release PR from the candidate version to
`X.Y.Z`. Rename the candidate's CHANGELOG heading instead of adding a second section.

## First `@threadplane` release

The first publish under the `@threadplane` npm org is manual. The packages must exist on npm before trusted publishing can be configured package-by-package. Run this from a clean, merged `main` branch.

```bash
# 1. Install and build everything
npm ci
npx nx run-many -t lint,test,build --projects=core,content,angular,langgraph,ag-ui,a2ui,telemetry --skip-nx-cache

# 2. Verify release metadata
node scripts/verify-release-versions.mjs --tag v$(node -p "require('./libs/angular/package.json').version")
npx nx release publish --groups=publishable --dry-run

# 3. Publish manually.
npm publish dist/libs/telemetry --access public
npm publish dist/libs/a2ui --access public
npm publish dist/libs/core --access public
npm publish dist/libs/content --access public
npm publish dist/libs/angular --access public
npm publish dist/libs/ag-ui --access public
npm publish dist/libs/langgraph --access public

# 5. Verify all package pages resolve.
npm view @threadplane/telemetry version
npm view @threadplane/a2ui version
npm view @threadplane/core version
npm view @threadplane/content version
npm view @threadplane/angular version
npm view @threadplane/ag-ui version
npm view @threadplane/langgraph version
```

After the first `@threadplane` release, configure npm trusted publishing for all seven packages against `.github/workflows/publish.yml`. Subsequent patch bumps use the one-shot flow above.

## Verify React for 0.4.0

The guides use local packages while React is private.
Keep the current release group intact for candidates that omit React.
For the first release that includes React, coordinate these changes in the release PR.

1. Check the version, public access, exports, CSS files and exact core and content peers in the packed React manifest.
   Include React in the Nx release group, publish target, lockfile, package policy, version checks and both publish and provenance workflows.
   Retire the separate private-peer bump in step 4 for that release.
2. Build React and both adapters. In a clean Vite app outside the workspace, install the packed files together with normal npm peer resolution.
   Run the [React quickstart](../apps/website/content/docs/react/getting-started/quickstart.mdx) in Strict Mode and send two messages.
   Check the LangGraph and AG-UI factories separately. Load chat, debug, Markdown, Render and A2UI, including the CSS exports.
   Type-check and build the app.
3. Follow the first-publish and trusted-publisher instructions below.
   Check `npm view @threadplane/react@0.4.0 version peerDependencies exports` and `npm dist-tag ls @threadplane/react`.
   Repeat step 2 in a fresh app using the exact registry commands in `REACT_CANDIDATE_COMMANDS` in [installation.ts](../apps/website/src/lib/installation.ts).
4. After the registry checks pass, switch the installation pages, dialog and `REACT_INSTALL_GUIDE` to the verified commands.
   Run `npm run generate-agent-context` and build the website. Check the API status for all six React entry points, the README and both llms routes before deploying.

## Adding a package to the release group

A package that npm has never seen cannot publish from CI: trusted publishing is configured
per package, and only after the package exists. Do both steps before the next tag.

1. **First publish, by hand.** From the release tag, after `npm ci` and a fresh build of all
   seven projects: `npm publish dist/libs/<name> --access public` (add `--tag next` for a
   release candidate). Run `npm whoami` first. An expired login makes `npm publish` fail
   with `E404 Not Found - PUT https://registry.npmjs.org/@threadplane%2f<name>`, the same
   message a missing permission gives; `npm login` fixes it.
2. **Trusted publisher, straight after.** On npmjs.com open the package, then
   **Settings → Trusted Publisher → GitHub Actions**, and enter:

   | Field | Value |
   | --- | --- |
   | Organization or user | `cacheplane` |
   | Repository | `threadplane` |
   | Workflow filename | `publish.yml` |
   | Environment name | leave empty |
   | Allowed actions | tick **Allow `npm publish`**; leave `npm dist-tag` unticked |

   `publish.yml` runs `npm publish` directly, so the publisher needs that action; npm's
   staged-publishing default alone is not enough. Saving asks for a one-time code. The
   publisher shows **Pending validation** until the first publish from CI, which must
   happen within two days.

Check every package before tagging: each package's Settings page should list
`cacheplane/threadplane`, `publish.yml`, with permissions `npm publish` and `npm stage publish`.

**If a tag is already pushed and the publish run failed** with
`Not Found - PUT https://registry.npmjs.org/@threadplane%2f<name>`, the package has no
trusted publisher. The run publishes in dependency order and stops at the first failure, so
packages before it are already on npm and the rest never ran, which leaves the dist-tag
split across two versions. Configure the publisher, then rerun the same run:
`gh run rerun <run-id> --failed`. Versions already on npm are skipped. Do not move or
re-push the tag.

## Dry run

Always sanity-check before a real release. Dry-run each subcommand — the
one-shot `nx release patch --dry-run` fails the same way the real command does:

```bash
npx nx release version --specifier=minor --dry-run
npx nx release changelog 0.0.57 --dry-run   # bare version; check the printed tag URL
```

These print what would happen without modifying anything.

## Is a release actually needed?

Version bumps on `main` do **not** publish — only a pushed `vX.Y.Z` tag does. Main
routinely drifts ahead of npm, and the version on disk can match the version on
npm while the code differs. Check before assuming:

```bash
git rev-list --count "v$(npm view @threadplane/angular/chat version)"..origin/main
```

Anything above `0` means main has unpublished commits.

## Manual workflow trigger

`Publish` workflow accepts `workflow_dispatch` with a `dry-run` input (default `true`). Trigger from the GitHub Actions UI to verify CI's publish path without actually shipping.

## Versioning policy

A release that contains breaking changes bumps the **minor** component (`0.2.0` → `0.3.0`). A release with only additive features and fixes bumps the **patch** (`0.3.0` → `0.3.1`), so existing `^0.3.0` ranges still resolve it. Breaking changes still land in minors while the major is `0`, so consumers should lock to an exact version; the changelog names the breaking entries.

`1.0.0` is a deliberate gate, not something to infer from scope or stability: **ask the repository owner and wait for an explicit yes before cutting it.**

Through `v0.0.66` the project used patch-only bumps. That ended on 2026-09-08, when a backlog of breaking changes made the patch counter actively misleading.

## Internal peer dependencies

Caret-prefixed ranges (`^0.0.1`) do not include subsequent `0.0.x` patches. Nx updates internal peers during each synchronized release so a newly installed package resolves compatible companion APIs. Do not preserve stale narrow ranges or manually restore wildcard peers after versioning.
