#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BRAND_DIR="${ROOT_DIR}/packages/qst-ui/assets/brand"

CHECK_ONLY=0
if [[ "${1:-}" == "--check" ]]; then
  CHECK_ONLY=1
elif [[ $# -gt 0 ]]; then
  echo "Usage: $0 [--check]" >&2
  exit 1
fi

PAIRS=(
  "quest-appicon.svg:apps/studio/build/appicon.svg"
  "quest-favicon.svg:apps/site/public/favicon.svg"
  "quest-favicon.svg:apps/web-viewer/public/assets/favicon.svg"
  "quest-favicon.svg:apps/studio/frontend/public/favicon.svg"
  "quest-favicon.svg:apps/local/frontend/public/assets/favicon.svg"
  "quest-mark.svg:apps/site/public/quest-mark.svg"
)

DRIFT=0
for pair in "${PAIRS[@]}"; do
  src="${BRAND_DIR}/${pair%%:*}"
  dst="${ROOT_DIR}/${pair#*:}"

  if [[ ! -f "${src}" ]]; then
    echo "error: missing canonical brand asset: ${src}" >&2
    exit 1
  fi

  if [[ "${CHECK_ONLY}" -eq 1 ]]; then
    if [[ ! -f "${dst}" ]] || ! cmp -s "${src}" "${dst}"; then
      echo "drift: ${dst} differs from ${src}" >&2
      DRIFT=1
    fi
  else
    mkdir -p "$(dirname "${dst}")"
    cp "${src}" "${dst}"
  fi
done

if [[ "${CHECK_ONLY}" -eq 1 ]]; then
  if [[ "${DRIFT}" -ne 0 ]]; then
    echo "Run 'make sync-brand' to synchronize brand assets." >&2
    exit 1
  fi
  echo "Brand assets are in sync."
else
  echo "Synchronized brand assets from packages/qst-ui/assets/brand/."
fi
