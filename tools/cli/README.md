# Deployment and publishing CLIs

Run `bash tools/cli/setup.sh TOOL` to print a temporary bin directory for
`GITHUB_PATH`. To run one local command, append it and its arguments, for
example `bash tools/cli/setup.sh npm npm --version`. The installer leaves the
global package manager and workspace lock alone. The release CLI workflow
checks these tools without deployment credentials.

## Railway

Use the [official release archives](https://github.com/railwayapp/cli/releases).
The npm installer depends on an old tar release. When changing the CLI version,
update the SHA-256 value for each supported target from the GitHub release
assets. Verify both `up --detach` and `config plan --detailed-exit-code`.

## Vercel

The CLI runs from a separate lock with scripts and optional native bundles
disabled. Keep the JS CLI, the estree pin and the dependency overrides together.
Some overrides cross major versions. Recheck the site build and the real
preview workflows before promoting a change. The container and language
runtime builders are outside the tested website and static deployment paths.

To refresh the lock, run these commands from the repository root.

```sh
npm install --prefix tools/cli/vercel --package-lock-only --ignore-scripts
npm audit --prefix tools/cli/vercel --package-lock-only
```

OSV can associate `sandbox@4.4.0` with advisories for the earlier gf3 package
of the same name. Check the [registry metadata](https://registry.npmjs.org/sandbox/4.4.0)
and the upstream repository before classifying a match.

## npm

Keep the [official npm CLI](https://registry.npmjs.org/npm/11.21.3) intact for
trusted publishing. The archive digest covers its bundled dependencies too.
The checksum verifies the download. Use isolated runners and trusted inputs
to limit exposure to vulnerabilities in the bundled code.

### Upstream npm advisories

On 2026-12-21, the npm 11.21.3 bundle used for publishing and Angular
consumer checks had **28 distinct advisories** (22 high, 6 moderate).
The [npm 12.2.3 bundle](https://registry.npmjs.org/npm/12.2.3) included
the same three affected versions and matched the same advisory IDs.
This audit covers the CLI on the runner. Audit the workspace lock and
container images separately.

| Bundled dependency                                                    | High | Moderate | Affected behavior                                                           |
| --------------------------------------------------------------------- | ---: | -------: | --------------------------------------------------------------------------- |
| [tar 7.5.22](https://github.com/advisories/GHSA-7c32-79xj-j3jp)       |   22 |        1 | Archive parsing, link containment and resource exhaustion during extraction |
| [glob 13.0.6](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)      |    0 |        3 | Cancellation, ignore patterns and expansion limits                          |
| [minimatch 10.2.5](https://github.com/advisories/GHSA-g3hv-75wg-m249) |    0 |        2 | Pattern amplification and escaping                                          |

`npm audit` counts affected packages, including parents that inherit risk.
It reported 2 high and 18 moderate entries for 11.21.3, and 2 high and
11 moderate for 12.2.3. Both had zero critical entries. The two high
entries were `tar` and its parent `npm`. Compare advisory IDs when reviewing
an upgrade. A lower package count can hide an unchanged set of advisories.

The [CLI smoke workflow](../../.github/workflows/test-release-clis.yml) runs
on pull requests that touch the CLI tools or selected workflows. Its npm
audit [fails on critical findings](https://docs.npmjs.com/cli/v11/commands/npm-audit/#description)
and reports lower severities. New high and moderate findings need manual review.

### Reproduce the bundle audit

Run from the repository root with Node 24 and `jq`. The pinned CLI builds
a temporary lockfile and prints the package counts and unique advisories.
To check another bundle with the same CLI, replace `$(npm --version)`
with the candidate version, such as `12.2.3`.

```sh
bash tools/cli/setup.sh npm bash -eu <<'SH'
audit_dir=$(mktemp -d)
trap 'rm -rf -- "$audit_dir"' EXIT
cd "$audit_dir"
printf '%s\n' '{"private":true}' > package.json
npm install --package-lock-only --ignore-scripts --no-audit "npm@$(npm --version)"
status=0
npm audit --audit-level=critical --json > audit.json || status=$?
jq '.metadata.vulnerabilities' audit.json
jq -r '[.vulnerabilities[].via[] | objects] | unique_by(.url)[] |
  [.name, .severity, .url] | @tsv' audit.json
exit "$status"
SH
```

### Update the npm pin

Track the [upstream tar migration](https://github.com/npm/cli/issues/10404).
Forcing tar 8 into npm 11.21.3 breaks `npm pack` and `npm install`.

1. Audit the candidate bundle and compare advisory IDs with the pinned version.
2. Verify the archive against the registry's `dist.integrity`. Update the URL
   and SHA-256 in [setup.sh](setup.sh), the CLI smoke workflow's version check
   and the [Angular consumer](../../examples/chat/smoke/) policy, template,
   tests and docs together.
3. Run all three Angular consumer lanes and the [library](../../.github/workflows/publish.yml)
   and [middleware](../../.github/workflows/publish-middleware-npm.yml) npm
   publish dry runs. Use unpublished versions to avoid duplicate-version errors.
