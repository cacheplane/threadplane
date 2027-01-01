# Installed control agents

Run from the repository root on Unix with the workspace npm dependencies
installed and the npm and uv caches populated. Python 3.11 or newer and
Hatchling must be available to uv offline.

```sh
npx nx run-many -t build --projects=answer-ui,middleware --parallel=1
node scripts/react-parity/verify-control-agent-packages.mjs
```

The second command runs offline. It installs the two built npm tarballs and a
fresh Python wheel in a temporary directory outside the workspace. It compiles
the TypeScript consumer in strict NodeNext mode, then exercises both agents
with scripted planner and writer callbacks. The server replay and the installed
CLI must agree on the edited slider, reject an out-of-range edit and produce
the same reply. Both clients also replay two recorded turns through the
installed CLI and check values, ranges, defaults and elapsed time after
edits. The check requires no provider credentials.

On a clean runner, add `--warm-cache` to allow npm and uv to fetch missing
build dependencies. The Threadplane packages still come from this checkout
and the provider callbacks still run locally.
