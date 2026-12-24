#!/usr/bin/env bash
# Print a private bin directory for GITHUB_PATH, or run a local command with it.
set -euo pipefail
tool=${1:?expected npm, vercel or railway}
shift
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/threadplane-cli.XXXXXXXX")
mkdir "$dir/bin"

fetch() {
  curl --fail --silent --show-error --location --retry 3 --proto '=https' "$1" -o "$dir/release.tgz"
  printf '%s  %s\n' "$2" "$dir/release.tgz" | shasum -a 256 --check >&2
}

case "$tool" in
  railway)
    version=5.91.2
    case "$(uname -s)-$(uname -m)" in
      Linux-x86_64)
        target=x86_64-unknown-linux-gnu
        sha=925961d6f8231cd9351165f8c7eb842675f971456fe4a062305555a231025e28 ;;
      Darwin-arm64)
        target=aarch64-apple-darwin
        sha=c6ee6c823796161a8a8bb21fc9b576245780254dbcdfd1f8f39f1212639f6cb0 ;;
      Darwin-x86_64)
        target=x86_64-apple-darwin
        sha=f42fa5944c9f9298196a994ce6e611879dd619dd32a3c5c59c191db67e0eb8bf ;;
      *) echo "Unsupported Railway platform: $(uname -sm)" >&2; exit 1 ;;
    esac
    fetch "https://github.com/railwayapp/cli/releases/download/v$version/railway-v$version-$target.tar.gz" "$sha"
    tar -xzf "$dir/release.tgz" -C "$dir/bin" railway
    ;;
  vercel)
    # Keep the JS CLI on the audited dependency tree, without native bundles.
    cp "$here/vercel/package.json" "$here/vercel/package-lock.json" "$dir/"
    (cd -P "$dir" && npm ci --ignore-scripts --omit=optional --no-fund --no-audit) >&2
    ln -s ../node_modules/.bin/vercel "$dir/bin/vercel"
    ;;
  npm)
    # Keep npm's official bundle intact. Its packer still requires the tar 7 API.
    fetch https://registry.npmjs.org/npm/-/npm-11.21.3.tgz ee5fc68e724c4bdba38db9d96d9c661d4e736e4be7001ae44d2fbbaa52159514
    tar -xzf "$dir/release.tgz" -C "$dir"
    ln -s ../package/bin/npm-cli.js "$dir/bin/npm"
    ln -s ../package/bin/npx-cli.js "$dir/bin/npx"
    ;;
  *) echo "Unknown CLI: $tool" >&2; exit 1 ;;
esac

if (( $# )); then
  trap 'rm -rf -- "$dir"' EXIT
  PATH="$dir/bin:$PATH" "$@"
else
  echo "$dir/bin"
fi
