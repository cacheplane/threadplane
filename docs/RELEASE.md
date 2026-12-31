# Release Process

The nine publishable libraries (`@threadplane/core`, `@threadplane/content`, `@threadplane/angular`, `@threadplane/react`, `@threadplane/langgraph`, `@threadplane/ag-ui`, `@threadplane/a2ui`, `@threadplane/telemetry`, `@threadplane/answer-ui`) ship together at a synchronized version via Nx Release. A release with breaking changes bumps the **minor** (`0.2.0` → `0.3.0`); a release with only features and fixes bumps the **patch** (`0.3.0` → `0.3.1`). **Never cut `1.0.0` without explicit approval from the repository owner, every time.**

Nx updates internal dependency and peer ranges with the synchronized release. `preserveMatchingDependencyRanges` is disabled so a prior `^0.0.x` peer range cannot block the next patch or leave companion packages on incompatible versions. External dependency ranges remain unchanged.

## Standard release (second release onward)

> Publishing a new package for the first time? Read [Adding a package to the release group](#adding-a-package-to-the-release-group) before tagging.

> [!WARNING]
> **Do not use `nx release patch` or `nx release minor`.** The one-shot `nx release` command does not
> work in this repo. `nx.json` configures git options under
> `release.changelog.git`, and Nx rejects the top-level command whenever
> granular git config is present:
>
> `NX  The "release" top level command cannot be used with granular git configuration.`
>
> Use the subcommands below instead.

**Package READMEs ship with the package.** The website tells people what they can
install today. At rc.6, the React tarball still recommended rc.5 because we waited
until after publishing to update its README. A later docs PR can change the website,
but it cannot change a tarball already on npm.

### Phase 1: the release PR

Start from a clean checkout of `origin/main`. Check the merge queue, open release PRs,
tags and running Publish workflows first. Agree on one publisher. If someone else
has already started the release, use their release commit.

Set `v` to the bare version, for example `0.4.0-rc.7`. Use the same value throughout.
Nx adds the `v` prefix to the tag. Passing `v0.4.0-rc.7` to the changelog command
would produce a link to `vv0.4.0-rc.7`.

```bash
git fetch origin main --tags
v=0.4.0-rc.7
git switch -c "release/$v" origin/main
npm ci
npx nx release version "$v" --git-commit=false --git-tag=false
node scripts/verify-release-versions.mjs --sync-readmes --tag "v$v"
npx nx release changelog "$v" --git-commit=false --git-tag=false --dry-run
```

Nx stages the manifests, internal ranges and lockfile. The README command updates
Threadplane install commands and peer versions in the nine package guides and
the entry-point READMEs listed in each manifest's `files`. Review and stage
those edits too. Leave the website SDK versions, live installation guides,
repository README and generated public guides on the last verified npm version.

1. Review the [lockfile and native probe hash](#check-the-lockfile-before-committing).
   Update package evidence in `apps/website/scripts/whitepapers/evidence.json`
   and review the accompanying README against the manifests.
2. Add the previewed section to `CHANGELOG.md`. Fold in any `Unreleased` notes,
   check breaking changes and remove spurious issue links for hex colors.
   Keep the changelog command in dry-run mode. A real run tries to create the
   GitHub release before the tag exists.
3. **Build again.** Nx's pre-version build used the previous manifests and
   READMEs. The build regenerates the four tracked `package-version.ts` files in
   Angular chat, Angular render, LangGraph and AG-UI. Include them in the PR.

```bash
projects=core,content,angular,langgraph,ag-ui,a2ui,telemetry,react,answer-ui
npx nx run-many -t build --projects="$projects" --skip-nx-cache
node scripts/verify-release-versions.mjs --packed --tag "v$v"
npx nx test scripts --testFile=verify-release-versions.spec.mjs
npx nx run answer-ui:check-package --skip-nx-cache
npx nx run answer-ui:verify-install
npx nx run website:whitepaper-evidence
node scripts/react-parity/inventory.mjs --check --drift warn
npx nx release publish --groups=publishable --tag "$(node scripts/verify-release-versions.mjs --dist-tag)" --dry-run
```

The default verifier checks the fixed release group, internal dependency versions
and install commands. `--packed` also runs `npm pack` on each built package and reads
its manifest and all shipped READMEs from the archive. Library CI and Publish both run this
check. If it fails, fix the source, rebuild and check again. Never patch `dist`.

`verify-install` builds clean React and Angular apps from the packed library and
uses them in a browser. It takes about ten minutes, needs the npm registry, and no
workflow runs it. After publishing, run it again with `--registry <version>`.

For 0.5.0 releases, run `node scripts/react-parity/verify-upgrade.mjs` after
building the nine libraries. It upgrades installed 0.4.0 apps to the local
tarballs, compiles React 19 and Angular 20–22, and checks both session adapters
and A2UI forms without a backend. On a cold npm cache, add `--warm-cache` once
to let npm fetch missing packages, then repeat offline without that flag.
Append `react`, `20`, `21` or `22` to isolate a failing app.

CI reports parity inventory drift as a warning. Investigate unexpected changes.
A routine version bump does not require regenerating or committing
`scripts/react-parity/baseline.json`.

Review `git diff` and `git diff --cached`, including the new README pins and
runtime constants. Commit as `chore(release): X.Y.Z` and merge through the queue.

### Prepare the launch film

During release review, identify what an AI engineering team can now build and
choose a runnable example that demonstrates it. For releases with a video,
prepare the film in a separate launch branch or worktree so the package release
stays independent. A routine patch or candidate can skip the film.

In that checkout, use the same bare `v` as the release PR. Start from a fresh
shell so an earlier preview or mix cannot override this version.

```bash
npm ci
export LAUNCH_RELEASE="${v:?Set v to the release PR version}"
npx nx run launch-studio:init
npm ci --prefix marketing/launch/film
```

Run init once. For an existing project, set `LAUNCH_RELEASE` in each shell and
resume [the studio workflow](../marketing/launch/README.md#make-another-release).
Replace the reference script and scenes. Lead with what's new and why it helps
in the first five seconds. Aim for a conversational read under a minute.
Capture current UI, review the opening, check the selected mic and record.
Retime the picture and captions to the approved read, then mix and export.
Keep takes and local renders out of the package PR. Publishing npm packages
does not depend on recording or rendering.

### Phase 2: publish

1. Record the release PR's **merge SHA**. Wait for green CI on the merge group
   and the corresponding `main` deployment. Check [trusted publishing](#adding-a-package-to-the-release-group)
   for each package. Record the current `latest` tags before publishing a candidate.
2. Run `gh workflow run publish.yml --ref main -f dry-run=true` and verify the run's
   SHA and the **Publish to npm (dry run)** step. If `main` has moved, use a branch
   pointing at the release SHA for the dry run. Keep later work out of the tag.
3. Fetch that commit and confirm no one has created the tag or published the version.
   Set `sha` to the merge SHA from step 1. Sign that commit with
   `git tag -s "v$v" -m "v$v" "$sha"`.
   Check `git tag -v "v$v"`. **`git push origin "v$v"` starts publication to npm.**
4. Watch the tag's Publish run. Verify **Publish Answer UI to npm** and
   **Publish to npm** succeeded. Create the
   GitHub release from the matching changelog section with
   `gh release create "v$v" --verify-tag --title "v$v" --notes-file "$notes"`,
   where `notes` points to a file containing only that section.
   Add `--prerelease` for a candidate. Confirm the provenance workflow attaches
   all nine tarballs and the signed SLSA attestation.
5. Check the registry. A dist-tag can move before npm serves the tarball. Retry
   until every download returns 200 and the intended tag matches the version.

```bash
for p in core content angular react a2ui telemetry ag-ui langgraph answer-ui; do
  npm view "@threadplane/$p" dist-tags --json
  curl -sS -o /dev/null -w "%{http_code} $p-$v.tgz\n" \
    "https://registry.npmjs.org/@threadplane/$p/-/$p-$v.tgz"
done
```

Candidates move `next` and leave existing `latest` tags alone. Stable releases
move `latest`. Check the [React consumer](#verify-react-for-040) and test the
Angular quickstarts in clean apps before advancing the guides or announcing the release.

### Phase 3: update the public guides

Open a follow-up PR after registry verification. For each verified framework,
update its SDK version in `apps/website/src/lib/installation.ts`, the installation,
quickstart and upgrade pages, changelog and relevant install dialog tests.
Check the Angular peer tables, adapter guide, chat and render entry-point READMEs,
and getting-started prompt. Preserve historical examples, including the stable
0.3.7 chat pair. For a stable release, review the release candidate wording too.

Keep the optional middleware versions separate from the SDK. If a preview
ships alongside the candidate, include the verified npm and PyPI pins in the
[shared guide](../apps/website/content/docs/shared/middleware/guides/answer-ui.mdx).
Run the recorded examples against those packages and the published compiler.

```bash
npm run generate-agent-context
npx nx run website:generate-api-docs
npx nx test website --maxWorkers=2
GROWTH_FORM_POLICY=growth_v1 npx nx build website
```

Review the generated root README and public agent guides. Generated API files
stay out of Git. After deployment, check the mobile install dialog, installation
guides, every React entry point in the [API registry](../apps/website/scripts/api-reference/registry.ts),
`/llms.txt` and `/llms-full.txt`.

### Publish the release film

After the registry and clean-app checks in phase 2, include the launch post
in the public guides PR or a dedicated blog PR. Skip these steps for releases
without a film.

1. Watch the exported movie with captions. Check the poster, first and last
   spoken words, product names and demonstrated behavior against the shipped
   packages. Follow the [studio handoff](../marketing/launch/README.md#publish-the-approved-cut)
   to commit the editable project and the approved blog assets together.
2. Preview the post in the website build above. After deployment, open the
   live article and verify playback, poster, selectable captions and example
   links on desktop and mobile.
3. Hand the approved movie, poster, reviewed SRT and live URL to
   [Native video posts](../marketing/cowork/week/SKILL.md#native-video-posts).
   Confirm copy and timing before scheduling on X Media Studio and LinkedIn.
   Check both native schedules for duplicates. The npm workflow never posts
   to social channels.

### What earlier releases forgot

Each of these shipped and had to be fixed afterwards. The steps above now cover them.

- **0.1.0 and 0.2.0:** the docs peer tables and the docs changelog stayed at `0.0.66`.
- **0.2.0:** the committed `package-version.ts` constants stayed at the old version (#1111),
  so source checkouts reported the wrong runtime version.
- **0.2.0:** a hand-written `## Unreleased` section was left below the new release heading,
  so its breaking changes never appeared under 0.2.0 in CHANGELOG.md.
- **0.3.0:** the React-parity inventory gate (`inventory.mjs --check`, added after 0.2.0) failed the
  release PR until `baseline.json` was regenerated.
- **0.4.0:** `@threadplane/react`, then private and outside the release group, still pinned `core` and `content` at
  the old version, which failed four Website checks on the release PR (#1701). Changing
  the lockfile for that fix also meant refreshing the `lockHash` literal and the baseline again.
  React joined the release group for `0.4.0-rc.5`, so the version step now rewrites those pins.
- **0.4.0-rc.1:** `core`, `content` and `angular`, first published by hand for rc.0, had no
  trusted publisher. The tag's publish run put `a2ui` and `telemetry` on npm and failed at
  `core`. See [Adding a package to the release group](#adding-a-package-to-the-release-group).
- **0.1.0:** the Python `threadplane-middleware` needed its own publish and pinned images
  (#1068). Check `git log v<previous>..origin/main -- packages/threadplane-middleware`; if it
  changed, publish it with `publish-middleware-python.yml` (dry run first).

### Verify the installed collectors locally

After the Phase 1 rebuild, run `npx nx build growth`, `npx nx run telemetry:test-install-pack`
and `npx nx run telemetry:test-development-bundle`. This mirrors the Publish workflow.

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

The version step regenerates `package-lock.json`. On macOS that can drop the Linux
`@next/swc-*` bindings and break CI. The diff should be **only** the version
lines for the nine libs and their internal peer ranges:

```bash
git diff --cached package-lock.json | grep -E '^-' | grep -icE 'linux|darwin|musl|gnu'
# must print 0
```

If it prints anything else, revert the lockfile and re-apply the version lines by hand.

The native AG-UI A2UI application proof pins the root lockfile's exact SHA-256
in `scripts/react-cockpit/ag-ui-a2ui-native-probe.mjs`. After reviewing the
lockfile diff, refresh that fixed `lockHash` literal for the release. Do this last:
any later lockfile change invalidates the hash. Keep the
graph pin and both runtime hash assertions intact. The lightweight binding check
must pass before the installed application proof runs:

```bash
node --test scripts/react-cockpit/ag-ui-a2ui-native-probe.spec.mjs
```

## Release candidates

Use the exact prerelease version in Phase 1. Internal peers can be exact or
start a compatible range at the new version. The React peers on core, content
and optional A2UI must be exact.

`node scripts/verify-release-versions.mjs --dist-tag` prints `next` for a
prerelease and `latest` for a stable release. Publish uses this for both dry
runs and tag pushes. Mark the GitHub release as a prerelease too.

A package's first publication can also set `latest`. That happened for core,
content and Angular at rc.0, React at rc.5 and Answer UI at 0.5.0-rc.6. Use exact versions to test a
candidate. A bare `npm install` can mix different releases.

For the stable release, roll the candidate highlights into the stable changelog
section and verify the stable versions in fresh apps before updating the website.

## Publishing Answer UI and the middleware

All nine SDK packages have shipped. The tag workflow publishes
`@threadplane/answer-ui` first because React and Angular depend on it.
Check its trusted publisher before tagging, just as for the other eight.
For a new package, follow [Adding a package to the release group](#adding-a-package-to-the-release-group).

The tag does not publish either middleware. When releasing them, check the
individual package versions and publishers, then dispatch
`publish-middleware-npm.yml` and `publish-middleware-python.yml` from the
release revision with `dry_run=true`. Verify the commit and dry run for each
before dispatching that workflow with `dry_run=false`. Check the npm tag,
the PyPI wheel and source archive, and the provenance of each package.

## Verify React for 0.4.0

React first shipped in rc.5. For rc.6, npm verified the GitHub Actions publisher
and recorded provenance for the signed tag. Repeat these checks each release.

1. Before tagging, run `--packed` after the build. The installed package checks
   exercise the tarballs without relying on an unpublished optional peer.
   Keep peer checking enabled. When testing the three-package React install
   before publication, serve the whole release group from a local registry.
   npm can consult the optional A2UI peer metadata even when the app omits it.
   Installing three tarballs against a registry missing the matching A2UI
   version can produce `ERESOLVE`. Confirm the app still omits A2UI.
2. After publication, run the following from the release checkout.

   ```bash
   npm view "@threadplane/react@$v" version peerDependencies peerDependenciesMeta exports dist.attestations
   npm dist-tag ls @threadplane/react
   ```

   Confirm that core, content and A2UI match `$v`, that A2UI is optional, and
   that the npm provenance refers to the signed tag and the release commit.
3. In a fresh app with React and React DOM `^19.2.4`, run the first install command
   from the [package README](../libs/react/README.md). Confirm A2UI is absent.
   Follow the [quickstart](../apps/website/content/docs/react/getting-started/quickstart.mdx)
   in Strict Mode and send two messages. Type-check and build the app.
4. Install the matching LangGraph, AG-UI and A2UI packages. Exercise two turns
   with each adapter, then type-check and build again. Check the chat CSS and
   each JavaScript entry point in the published package's `exports`.
5. Render the [A2UI Basic 1.0 form](../libs/a2ui/README.md#a2ui-basic-10)
   with `A2uiV1Surface` from `@threadplane/react/a2ui/v1`. Pass the example's
   `runtime` and `surfaceId="booking"`. Enter **Ada** and click **Save guest**.
   In the runtime's `send` callback, check that `message.action.context.guest`
   is `"Ada"` on the outgoing action.
   Follow the [React A2UI 1.0 quickstart](../apps/website/content/docs/react/a2ui/getting-started/quickstart.mdx)
   with the same candidate versions and verify the Basic form action.
6. For stable 0.4.0, compare the commands with
   `REACT_CANDIDATE_COMMANDS` in [installation.ts](../apps/website/src/lib/installation.ts).

## Adding a package to the release group

A package that npm has never seen cannot publish from CI: trusted publishing is configured
per package, and only after the package exists. Do both steps before the next tag.

1. **First publish, by hand.** From the release commit, before its tag is pushed (the tag's
   publish run fails at a package npm has never seen), after `npm ci` and a fresh build of all
   nine projects: `npm publish dist/libs/<name> --access public` (add `--tag next` for a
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
   happen within two days. The first tag does not count: its run skips the version you
   published by hand. If the two days pass, the publisher expires and cannot be
   edited: delete it and create it again within two days of the next CI publish. Check
   the workflow and permissions with `npm trust list @threadplane/<name> --json`.
   The CLI can still list an expired publisher. For a package whose previous
   tag skipped a manual upload, check the validation status in npm settings
   before the first CI upload.

Before tagging, check `npm trust list @threadplane/react --json` and the other
packages. If the CLI returns 401, sign in to npm and check the package settings.
Look for `cacheplane/threadplane`, `publish.yml` and permission to run
`npm publish`. The dry run checks packaging but does not exercise npm write access.

If publication fails partway through, check which versions reached npm. Verify
the failing package's publisher, workflow and permissions before retrying.
After fixing the cause, rerun the failed jobs with
`gh run rerun <run-id> --failed`. Leave the signed tag in place. Check all nine
packages again before updating the site.

## Dry run

Always sanity-check before a real release. Dry-run each subcommand — the
one-shot `nx release patch --dry-run` fails the same way the real command does:

```bash
npx nx release version --specifier=minor --dry-run
npx nx release changelog 0.0.57 --dry-run   # bare version; check the printed tag URL
```

These print what would happen without modifying anything.

## Is a release actually needed?

Merging a release PR does not publish packages. Compare the right npm tag with
the commits on `main`. For example, to check changes since the latest candidate:

```bash
git fetch origin main --tags
git log --oneline "v$(npm view @threadplane/angular@next version)"..origin/main
```

Review the changes to publishable packages. Documentation-only commits can land
after the tag without requiring another package release.

## Manual workflow trigger

The `Publish` workflow accepts `workflow_dispatch` with a `dry-run` input.
Leave it set to `true` for verification. Setting it to `false` publishes to npm.

## Versioning policy

A release that contains breaking changes bumps the **minor** component (`0.2.0` → `0.3.0`). A release with only additive features and fixes bumps the **patch** (`0.3.0` → `0.3.1`), so existing `^0.3.0` ranges still resolve it. Breaking changes still land in minors while the major is `0`, so consumers should lock to an exact version; the changelog names the breaking entries.

`1.0.0` is a deliberate gate, not something to infer from scope or stability: **ask the repository owner and wait for an explicit yes before cutting it.**

Through `v0.0.66` the project used patch-only bumps. That ended on 2026-09-08, when a backlog of breaking changes made the patch counter actively misleading.

## Internal peer dependencies

Caret-prefixed ranges (`^0.0.1`) do not include subsequent `0.0.x` patches. Nx updates internal peers during each synchronized release so a newly installed package resolves compatible companion APIs. Do not preserve stale narrow ranges or manually restore wildcard peers after versioning.
