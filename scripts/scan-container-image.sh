#!/usr/bin/env bash
# Scan a locally built Linux image. Never fall back to a similarly named remote image.
set -euo pipefail
image=${1:?image name required}
case "$(uname -m)" in
  x86_64) arch=64bit; sha=c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6 ;;
  aarch64) arch=ARM64; sha=fd74c0251b136a68532f1cdbe38c3a52c2da1b4f11b0b81f643babfbc36ca595 ;;
  *) echo 'Unsupported scanner architecture' >&2; exit 1 ;;
esac

version=0.77.0
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
curl -fsSL --retry 3 --proto '=https' \
  "https://github.com/aquasecurity/trivy/releases/download/v$version/trivy_${version}_Linux-${arch}.tar.gz" \
  -o "$dir/trivy.tar.gz"
echo "$sha  $dir/trivy.tar.gz" | sha256sum --check
tar -xzf "$dir/trivy.tar.gz" -C "$dir" trivy

# Report all high and critical findings. Block those with a published fix.
"$dir/trivy" image --image-src docker --scanners vuln --no-progress \
  --severity HIGH,CRITICAL --format json --output "$dir/report.json" "$image"
jq -r '.Results[] | .Vulnerabilities[]? |
  [.Severity, .VulnerabilityID, .PkgName, .InstalledVersion, (.FixedVersion // "unfixed")] | @tsv' "$dir/report.json"
jq -e '(.Results | length > 0) and
  ([.Results[] | .Vulnerabilities[]? | select((.FixedVersion // "") != "")] | length == 0)' "$dir/report.json"
