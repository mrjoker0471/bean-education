#!/usr/bin/env bash
# Normal push of the current feature branch + independent remote SHA verification.
# Enforces test-before-publish. Never force, never main. Non-fast-forward rejected
# by git defaults (no force flag exists in this script by design).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$DIR/lib.sh"

tests_cmd=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tests) tests_cmd="${2:?}"; shift 2 ;;
    *) die "usage: push-verify.sh [--tests '<command>']" ;;
  esac
done

branch="$(git branch --show-current)"
require_repo_identity
require_clean_worktree
require_not_main
require_auth

local_sha="$(git rev-parse HEAD)"

# Test-before-publish enforcement: a test command MUST be provided and pass.
[ -n "$tests_cmd" ] || die "refusing to push without tests - pass --tests '<command>'"
info "pre-publish tests: $tests_cmd"
bash -c "$tests_cmd"

info "pushing $branch @ ${local_sha:0:12} (normal push)"
GIT_TERMINAL_PROMPT=0 git push origin "$branch"

remote_sha="$(git ls-remote origin "refs/heads/$branch" | awk '{print $1}')"
case "$remote_sha" in
  "$local_sha") info "REMOTE SHA VERIFIED: $branch = $remote_sha" ;;
  "") die "remote branch $branch not found after push" ;;
  *) die "remote SHA mismatch: local=$local_sha remote=$remote_sha" ;;
esac
