#!/usr/bin/env bash
set -euo pipefail

# Builds the downloads of quest for every system into apps/local/bin/release/. Run "make build-local" first, because
# the browser app and web viewer are built into the program.
#
# Usage:
#   ./scripts/build-quest-release.sh <version>

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <version>" >&2
  exit 1
fi
version="$1"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

for built in apps/local/frontend/dist apps/web-viewer/dist-export; do
  if [[ ! -f "$built/index.html" ]]; then
    echo "error: $built is missing, so run \"make build-local\" first" >&2
    exit 1
  fi
done

out="$PWD/apps/local/bin/release"
rm -rf "$out"
mkdir -p "$out"
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT

for platform in linux-amd64 windows-amd64 darwin-amd64 darwin-arm64; do
  dir="$staging/$platform"
  mkdir "$dir"
  cp LICENSE README.md "$dir/"
  program=quest
  [[ "$platform" == windows-* ]] && program=quest.exe
  CGO_ENABLED=0 GOOS="${platform%-*}" GOARCH="${platform#*-}" \
    go build -trimpath -ldflags "-s -w -X main.release=$version" -o "$dir/$program" ./apps/local/cmd/quest
  if [[ "$platform" == windows-* ]]; then
    (cd "$dir" && zip -q "$out/quest-$platform.zip" ./*)
  else
    tar -czf "$out/quest-$platform.tar.gz" -C "$dir" .
  fi
done

(cd "$out" && sha256sum quest-* > SHA256SUMS.txt && cat SHA256SUMS.txt)
