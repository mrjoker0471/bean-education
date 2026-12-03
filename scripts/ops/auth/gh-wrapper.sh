#!/usr/bin/env bash
# gh wrapper: bridges the platform secret facility into gh via GH_TOKEN env for
# the gh process only. The token is never written to disk by gh, never printed.
# Model B (owner-approved 2026-12-02): when no user-token facility exists, a
# GitHub App installation token is minted on demand (1-hour expiry). If the
# App facility is present but broken, the wrapper proceeds fail-closed with an
# explanatory stderr note (gh will then fail unauthenticated rather than
# silently acting on a fallback identity).
set -u
REAL=/home/z/.local/bin/gh-real
if [ -z "${GH_TOKEN:-}" ] && [ -z "${GITHUB_TOKEN:-}" ]; then
  for f in \
    "${BEAN_GITHUB_TOKEN_FILE:-}" \
    /run/secrets/github_token \
    /run/secrets/gh_token
  do
    [ -n "$f" ] || continue
    [ -f "$f" ] && [ -r "$f" ] || continue
    t="$(tr -d '\r\n' < "$f")"
    [ -n "$t" ] || continue
    export GH_TOKEN="$t"
    break
  done
fi
if [ -z "${GH_TOKEN:-}" ] && [ -z "${GITHUB_TOKEN:-}" ]; then
  app_present=0
  for f in "${BEAN_GITHUB_APP_KEY_FILE:-}" /run/secrets/github_app_private_key /home/z/.config/bean-git/github_app_private_key; do
    [ -n "$f" ] || continue
    [ -e "$f" ] && { app_present=1; break; }
  done
  if [ "$app_present" -eq 1 ]; then
    mint_bin=""
    for c in "${BEAN_AUTH_MINT_BIN:-}" /home/z/.local/bin/bean-auth-mint-token; do
      [ -n "$c" ] || continue
      command -v "$c" >/dev/null 2>&1 && { mint_bin="$c"; break; }
    done
    [ -n "$mint_bin" ] || mint_bin="$(command -v bean-auth-mint-token 2>/dev/null || true)"
    if [ -n "$mint_bin" ]; then
      t="$("$mint_bin" 2>/dev/null || true)"
      if [ -n "$t" ]; then
        export GH_TOKEN="$t"
      else
        printf 'gh wrapper: App facility present but token mint failed - fail-closed (run: bean-auth-status)\n' >&2
      fi
    else
      printf 'gh wrapper: App facility present but bean-auth-mint-token not staged (run: bash /home/sync/bean-toolkit/STAGE.sh)\n' >&2
    fi
  fi
fi
exec "$REAL" "$@"
