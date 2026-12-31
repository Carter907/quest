#!/usr/bin/env bash
set -euo pipefail

# Checks that a downloaded copy of quest starts, has its version, builds a website, and serves the browser app and its API.
#
# Usage:
#   ./scripts/test-quest-release.sh <path to quest> <version>

quest="$1"
version="$2"
library="$(dirname "${BASH_SOURCE[0]}")/../examples"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

found="$("$quest" version | tr -d '\r')"
if [[ "$found" != "$version" ]]; then
  echo "error: this is version '$found', not '$version'" >&2
  exit 1
fi

"$quest" build "$library/intro-graph" --out "$work/site" > /dev/null
[[ -f "$work/site/index.html" && -f "$work/site/data/manifest.json" ]]

# These set the config folder on Linux, macOS and Windows, to leave your own recent folders alone.
XDG_CONFIG_HOME="$work" HOME="$work" APPDATA="$work" "$quest" serve "$library" --port 0 > "$work/log" 2>&1 &
trap 'kill $! 2>/dev/null || true; rm -rf "$work"' EXIT
link=""
for _ in {1..50}; do
  link="$(grep -o 'http://127[^[:space:]]*' "$work/log" || true)"
  [[ -n "$link" ]] && break
  sleep 0.2
done
if [[ -z "$link" ]]; then
  echo "error: quest serve printed no link" >&2
  cat "$work/log" >&2
  exit 1
fi

# The link signs in with a cookie, then opens the app.
curl -fsSL -c "$work/cookies" "$link" | grep -q '<title>Quest</title>'
curl -fsS -b "$work/cookies" "${link%%/open*}/api/library" | grep -q '"name":"examples"'
echo "quest $version works"
