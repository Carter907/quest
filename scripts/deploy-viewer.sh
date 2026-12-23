#!/usr/bin/env bash
set -euo pipefail

# Builds the React viewer, uploads apps/web-viewer/dist/* to Cloudflare R2 under
# viewer/<version>/, and optionally promotes viewer:latest via Publish API.
#
# Usage:
#   ./scripts/deploy-viewer.sh <version> [r2-bucket-name]
#
# Optional environment variables to promote viewer:latest automatically:
#   QST_WEB_API_URL   (e.g. https://api.graphs.example.com)
#   QST_WEB_API_KEY   (Publisher API key)

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <version> [r2-bucket-name]" >&2
  echo "Example: $0 v0.5.0 qst-web-graphs" >&2
  exit 1
fi

VERSION="$1"
BUCKET="${2:-qst-web-graphs}"

if [[ ! "$VERSION" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$ ]] || [[ "$VERSION" == "latest" ]]; then
  echo "error: version must be a concrete release tag (e.g. v0.5.0), got '$VERSION'" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VIEWER_DIR="$REPO_ROOT/apps/web-viewer"
DIST_DIR="$VIEWER_DIR/dist"

# Load defaults from repo-root .env without overriding already-exported shell vars.
load_dotenv() {
  local env_file="$1"
  [[ -f "$env_file" ]] || return 0
  local line key val
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*($|#) ]] && continue
    line="${line#export }"
    [[ "$line" == *"="* ]] || continue
    key="${line%%=*}"
    val="${line#*=}"
    key="$(printf '%s' "$key" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    val="$(printf '%s' "$val" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ ${#val} -ge 2 ]]; then
      if [[ "${val:0:1}" == '"' && "${val: -1}" == '"' ]]; then
        val="${val:1:${#val}-2}"
      elif [[ "${val:0:1}" == "'" && "${val: -1}" == "'" ]]; then
        val="${val:1:${#val}-2}"
      fi
    fi
    if [[ -z "${!key+x}" ]]; then
      export "$key=$val"
    fi
  done < "$env_file"
}

load_dotenv "$REPO_ROOT/.env"

echo "==> Building React viewer..."
(cd "$REPO_ROOT" && pnpm --filter @qst/web-viewer run check && pnpm --filter @qst/web-viewer run build)

if [[ ! -f "$DIST_DIR/index.html" ]]; then
  echo "error: expected $DIST_DIR/index.html after build" >&2
  exit 1
fi

content_type_for() {
  case "${1,,}" in
    *.html) echo "text/html; charset=utf-8" ;;
    *.js|*.mjs) echo "application/javascript; charset=utf-8" ;;
    *.css) echo "text/css; charset=utf-8" ;;
    *.json) echo "application/json; charset=utf-8" ;;
    *.svg) echo "image/svg+xml" ;;
    *.png) echo "image/png" ;;
    *.jpg|*.jpeg) echo "image/jpeg" ;;
    *.webp) echo "image/webp" ;;
    *.woff2) echo "font/woff2" ;;
    *.woff) echo "font/woff" ;;
    *.ttf) echo "font/ttf" ;;
    *) echo "application/octet-stream" ;;
  esac
}

echo "==> Uploading viewer/$VERSION/* to R2 bucket '$BUCKET'..."
while IFS= read -r -d '' file; do
  rel="${file#$DIST_DIR/}"
  key="viewer/$VERSION/$rel"
  ctype="$(content_type_for "$rel")"
  pnpm --dir "$REPO_ROOT/apps/workers" exec wrangler r2 object put \
    "$BUCKET/$key" \
    --file "$file" \
    --content-type "$ctype" \
    --remote
done < <(find "$DIST_DIR" -type f -print0 | sort -z)

echo "==> Uploaded viewer/$VERSION/ to R2."

if [[ -n "${QST_WEB_API_URL:-}" && -n "${QST_WEB_API_KEY:-}" ]]; then
  echo "==> Promoting viewer:latest -> $VERSION via $QST_WEB_API_URL..."
  curl -fsS -X PUT "${QST_WEB_API_URL%/}/v1/viewer/latest" \
    -H "Authorization: Bearer $QST_WEB_API_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"version\":\"$VERSION\"}"
  echo ""
else
  echo "Note: Set QST_WEB_API_URL and QST_WEB_API_KEY to automatically promote viewer:latest."
fi
