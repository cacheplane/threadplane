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
For an update, check the downloaded archive against the registry's
`dist.integrity` and record its SHA-256 in `setup.sh`. Update the Angular
consumer's toolchain policy, template and tests in the same change.

npm 11.21.3 still bundles affected versions of tar, glob and minimatch.
[Upstream is migrating the tar API](https://github.com/npm/cli/issues/10404).
Forcing tar 8 into the existing bundle breaks packing and installation.
Re-audit the complete bundle at each upgrade, then run all three Angular
consumer lanes and both publish dry runs with unpublished versions. The
registry rejects a duplicate version even during a dry run.
