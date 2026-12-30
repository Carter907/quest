#!/usr/bin/env bash
set -euo pipefail

# Checks that a tag follows https://github.com/Carter907/qst/blob/main/docs/versioning.md before it is
# released: a valid name, on main, and higher than every other version. Needs the full history and all
# tags. qst has a copy of this script, so change both together.
#
# Usage:
#   ./scripts/check-release-tag.sh <tag>

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <tag>" >&2
  exit 1
fi
tag="$1"

number='(0|[1-9][0-9]*)'
if [[ ! "$tag" =~ ^v$number\.$number\.$number(-rc\.[1-9][0-9]*)?$ ]]; then
  echo "error: '$tag' is not a release tag. Expected vX.Y.Z or vX.Y.Z-rc.N, such as v0.2.0 or v0.2.0-rc.1" >&2
  exit 1
fi

if ! commit="$(git rev-parse --verify --quiet "refs/tags/$tag^{commit}")"; then
  echo "error: there is no tag '$tag'" >&2
  exit 1
fi

if ! git merge-base --is-ancestor "$commit" refs/remotes/origin/main; then
  echo "error: '$tag' is not on origin/main" >&2
  exit 1
fi

# The suffix setting sorts release candidates before their release.
highest="$(git -c versionsort.suffix=-rc for-each-ref --count=1 --sort=-version:refname --format='%(refname:strip=2)' 'refs/tags/v*')"
if [[ "$highest" != "$tag" ]]; then
  echo "error: '$tag' is lower than '$highest'" >&2
  exit 1
fi

echo "$tag can be released"
