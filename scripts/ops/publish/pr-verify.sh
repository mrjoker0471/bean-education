#!/usr/bin/env bash
# Open (or update) the PR for the current branch - kept OPEN and UNMERGED for
# owner approval - then verify the PR head and CI against the exact commit.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$DIR/lib.sh"

title=""
body_file=""
timeout_min=20
while [ $# -gt 0 ]; do
  case "$1" in
    --title) title="${2:?}"; shift 2 ;;
    --body-file) body_file="${2:?}"; shift 2 ;;
    --timeout-min) timeout_min="${2:?}"; shift 2 ;;
    *) die "usage: pr-verify.sh --title '<t>' [--body-file <f>] [--timeout-min N]" ;;
  esac
done
[ -n "$title" ] || die "--title is required"

branch="$(git branch --show-current)"
head_sha="$(git rev-parse HEAD)"
require_repo_identity
require_clean_worktree
require_not_main
require_auth

if gh pr view "$branch" --json state >/dev/null 2>&1; then
  args=(pr edit "$branch" --title "$title")
  [ -n "$body_file" ] && args+=(--body-file "$body_file")
  gh "${args[@]}"
  info "PR updated - stays OPEN and UNMERGED for owner approval"
else
  args=(pr create --base "$MAIN_BRANCH" --head "$branch" --title "$title")
  [ -n "$body_file" ] && args+=(--body-file "$body_file")
  gh "${args[@]}"
  info "PR created - OPEN and UNMERGED, awaiting owner approval (never merged without explicit owner authorization)"
fi

pr_head="$(gh pr view "$branch" --json headRefOid --jq .headRefOid)"
[ "$pr_head" = "$head_sha" ] || die "PR head $pr_head != expected $head_sha"
info "PR head verified: $pr_head"

info "waiting for CI on $head_sha (timeout ${timeout_min}m)"
deadline=$(( $(date +%s) + timeout_min * 60 ))
conclusion=""
while [ "$(date +%s)" -lt "$deadline" ]; do
  row="$(gh run list --branch "$branch" --limit 10 --json headSha,status,conclusion --jq ".[] | select(.headSha==\"$head_sha\") | \"\(.status) \(.conclusion // \"\")\"" | head -1)"
  case "$row" in
    "completed success") conclusion="success"; break ;;
    "completed "*) conclusion="$row"; break ;;
  esac
  sleep 20
done
[ -n "$conclusion" ] || die "CI did not report within ${timeout_min}m - check the Actions tab"
[ "$conclusion" = "success" ] || die "CI on $head_sha concluded: $conclusion"
info "CI VERIFIED on exact head $head_sha"
