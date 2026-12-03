#!/usr/bin/env bash
# BEAN publishing workflow - shared helpers (docs/OPS-PUBLISHING.md).
# Security: never prints or stores secrets; fails closed without auth.
set -euo pipefail

REPO_SLUG="mrjoker0471/bean-education"
MAIN_BRANCH="main"
AUTH_PROBE="/home/z/.local/bin/bean-auth-status"
CHECKPOINT_DIR="/home/sync/bean-education-checkpoints"
MANIFEST="$CHECKPOINT_DIR/MANIFEST.txt"

die() { printf 'publish: ERROR: %s\n' "$*" >&2; exit 1; }
info() { printf 'publish: %s\n' "$*"; }

require_repo_identity() {
  local url
  url="$(git remote get-url origin 2>/dev/null || true)"
  case "$url" in
    *"github.com/$REPO_SLUG"*) ;;
    *) die "origin is not github.com/$REPO_SLUG (got: ${url:-none})" ;;
  esac
}

require_clean_worktree() {
  [ -z "$(git status --porcelain)" ] || die "uncommitted changes present - commit or stash first (never publish dirty work)"
}

require_not_main() {
  local b
  b="$(git branch --show-current)"
  [ -n "$b" ] || die "detached HEAD - publish only from a feature branch"
  [ "$b" != "$MAIN_BRANCH" ] || die "refusing to operate directly on $MAIN_BRANCH (advances only via owner-approved PRs)"
}

require_auth() {
  [ -x "$AUTH_PROBE" ] || die "auth probe missing: $AUTH_PROBE (run: bash /home/sync/bean-toolkit/STAGE.sh)"
  "$AUTH_PROBE" >/dev/null 2>&1 || die "authentication facility unavailable - fail-closed, no publish (run: bean-auth-status)"
}

require_ancestor_base() {
  # usage: require_ancestor_base <base-ref> - HEAD must be correctly stacked on base
  local base="$1"
  git merge-base --is-ancestor "$base" HEAD 2>/dev/null || die "HEAD is not stacked on $base - wrong base for this branch"
}
