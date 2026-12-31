#!/usr/bin/env bash
set -euo pipefail

# Pin Chromium and Linux fonts on developer machines and CI.
case "$(uname -m)" in
  arm64|aarch64) digest=68f1c3dca663d0e8331e8af4681b0b315eca7de1bd7fa934aac0accbeb9f8323 ;;
  *) digest=65cefd09a5e943921ecd3a6e5414c603db2eb161e9eb48f2e2ccc63486dc7dc0 ;;
esac
image=mcr.microsoft.com/playwright:v1.58.2-noble@sha256:$digest
gallery="$PWD/libs/answer-ui/e2e/gallery"
results="$PWD/output/playwright/answer-ui"
mount=ro
update=none
if [[ ${1:-} == update ]]; then
  mount=rw
  # Keep passing images intact across minute ARM and x86 color differences.
  update=changed
fi
mkdir -p "$gallery/baselines" "$results"
exec docker run --rm --init --network none \
  --cpus=2 --memory=2g --shm-size=1g \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -w /work \
  -v "$PWD/node_modules:/work/node_modules:ro" \
  -v "$PWD/dist/playground/answer-ui:/work/app:ro" \
  -v "$gallery:/work/gallery:ro" \
  -v "$gallery/baselines:/work/gallery/baselines:$mount" \
  -v "$results:/work/results" \
  "$image" node node_modules/@playwright/test/cli.js test \
  --config gallery/playwright.config.ts --update-snapshots="$update"
