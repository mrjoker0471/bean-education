#!/usr/bin/env bash
# Durable git bundle checkpoint + append-only manifest entry.
# The new bundle is verified before the manifest entry is written; previous
# checkpoints are never deleted (preserved until replacement independently verified).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$DIR/lib.sh"

stage="${1:?usage: checkpoint.sh <stage-label> [note]}"
note="${2:-}"
head_sha="$(git rev-parse HEAD)"
branch="$(git branch --show-current)"
require_repo_identity

mkdir -p "$CHECKPOINT_DIR"
label="$(printf '%s' "$stage" | tr -c 'a-zA-Z0-9._-' '-' | sed 's/^-*//;s/-*$//')"
[ -n "$label" ] || die "empty checkpoint label"
name="${label}-${head_sha:0:7}.bundle"

# Resolve the main ref: prefer the local branch, fall back to the tracking ref.
main_ref="$MAIN_BRANCH"
git rev-parse --verify --quiet "$MAIN_BRANCH" >/dev/null || main_ref="origin/$MAIN_BRANCH"

info "creating bundle $name (refs: $main_ref + $branch)"
git bundle create "$CHECKPOINT_DIR/$name" "$main_ref" "$branch"
if ! git bundle verify "$CHECKPOINT_DIR/$name" >/dev/null; then
  rm -f "$CHECKPOINT_DIR/$name"
  die "bundle verify failed - bundle removed, previous checkpoints untouched"
fi
sha="$(sha256sum "$CHECKPOINT_DIR/$name" | awk '{print $1}')"
size="$(stat -c %s "$CHECKPOINT_DIR/$name")"
ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
parent="$(git rev-parse HEAD~1 2>/dev/null || echo '(root)')"
cp_count="$(grep -c '^## CP-' "$MANIFEST" 2>/dev/null || true)"
cp_count="${cp_count:-0}"
cp_id="CP-$((cp_count + 1))"

{
  printf '\n## %s - %s\n' "$cp_id" "$ts"
  printf -- '- stage: %s\n' "$stage"
  printf -- '- bundle_path: %s/%s\n' "$CHECKPOINT_DIR" "$name"
  printf -- '- bundle_sha256: %s\n' "$sha"
  printf -- '- bundle_bytes: %s\n' "$size"
  printf -- '- commit_sha: %s\n' "$head_sha"
  printf -- '- commit_parent: %s\n' "$parent"
  printf -- '- branch: %s\n' "$branch"
  printf -- '- bundle_verify: PASS ("git bundle verify" in this session)\n'
  [ -n "$note" ] && printf -- '- note: %s\n' "$note"
} >> "$MANIFEST"

info "CHECKPOINTED: $name sha256=$sha ($size bytes)"
info "manifest appended as $cp_id; all previous checkpoints preserved"
