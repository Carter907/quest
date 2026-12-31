#!/usr/bin/env bash
set -euo pipefail

# Copies the segment cases that the engine and packages/qst-ui share from the version of qst that go.mod requires.
# A go.work file is ignored, because CI doesn't have it.
#
# Usage:
#   ./scripts/sync-segments.sh [--check]

if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--check" ) ]]; then
  echo "Usage: $0 [--check]" >&2
  exit 1
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."

export GOWORK=off
go mod download github.com/Carter907/qst
src="$(go list -m -f '{{.Dir}}' github.com/Carter907/qst)/engine/graph/testdata/segments.json"
dst="packages/qst-ui/src/stores/testdata/segments.json"

if [[ ! -f "$src" ]]; then
  echo "error: the required version of qst has no engine/graph/testdata/segments.json" >&2
  exit 1
fi

if [[ "${1:-}" != "--check" ]]; then
  # Files in the module cache are read-only, so copy only the content.
  cat "$src" > "$dst"
  echo "Copied the segment cases from qst."
elif cmp -s "$src" "$dst"; then
  echo "Segment cases match qst."
else
  echo "error: $dst differs from the version of qst in go.mod. Run 'make sync-segments' to copy it." >&2
  exit 1
fi
