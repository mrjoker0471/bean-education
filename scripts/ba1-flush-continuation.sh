#!/usr/bin/env bash
# ─── BA-1 flush-phase continuation (deterministic re-drive) ───────────────────
# The first pass captured every offline phase but the flush click raced the
# CLI text search. This continuation drives the SAME live browser state with
# eval-based clicks and retries, and additionally exercises the LOAD-TIME
# reconciliation path (a connected runner load auto-carries out a retained
# pending submission).
set -u
BASE="http://localhost:3100"
SHOTS="docs/screenshots/bean-anywhere-1"
LOG=/tmp/ba1-verify/ba1-flush.txt
mkdir -p "$SHOTS"
: > "$LOG"
log() { echo "[$(date +%H:%M:%S)] $1" | tee -a "$LOG"; }
shot() { agent-browser screenshot "$SHOTS/$1.png" >> "$LOG" 2>&1 && log "shot: $1"; }
wait_text() {
  local needle="$1" desc="$2" i=0
  while [ $i -lt 40 ]; do
    if agent-browser get text main 2>>"$LOG" | grep -q "$needle"; then log "found: $desc"; return 0; fi
    i=$((i+1)); sleep 0.5
  done
  log "MISS: $desc (needle: $needle)"; return 1
}
click_btn() { # click_btn <text> — deterministic eval-based button click
  agent-browser eval "(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent && x.textContent.includes('$1')); if (b) { b.click(); return 'CLICKED'; } return 'NOT-FOUND'; })()" 2>>"$LOG" | tee -a "$LOG"
}

curl_ok() { curl -s -o /dev/null "http://127.0.0.1:3100"; }
for i in $(seq 1 30); do curl_ok && break; sleep 1; done
log "server reachable"

ATTEMPT2=$(agent-browser eval "location.hash" 2>/dev/null | tr -d '"#' | sed 's|/test/||')
log "current pending attempt (mobile phase): $ATTEMPT2"

# ── A. Mobile flush: Send now → server accepts → result (390px) ──────────────
for i in 1 2 3 4 5; do
  R=$(click_btn "Send now")
  [ "$R" = "CLICKED" ] && break
  sleep 2
done
log "Send now clicked (attempt: $ATTEMPT2)"
wait_text "of the maximum score" "mobile result after flush"
shot "10-mobile-flush-result-390"
log "route now: $(agent-browser eval 'location.hash' 2>>"$LOG")"

# Duplicate-safety evidence: re-entering the runner for a SUBMITTED attempt
# redirects to the result — no second attempt is possible from the client.
agent-browser eval "location.hash='#/home'" >> "$LOG" 2>&1; sleep 1
agent-browser eval "location.hash='#/test/$ATTEMPT2'" >> "$LOG" 2>&1; sleep 3
wait_text "of the maximum score" "submitted attempt redirects to result (idempotent re-entry)"
log "redirect evidence recorded"

# ── B. Desktop load-time reconciliation for the FIRST attempt ────────────────
# Attempt 1 still holds a pending submission locally. A connected runner load
# must carry it out immediately (server re-validates everything).
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser eval "localStorage.getItem('bean_attempt_drafts_v1_ba1-guest-0001') !== null ? 'DRAFTS-PRESENT' : 'NO-DRAFTS'" 2>>"$LOG" | tee -a "$LOG"
ATTEMPT1=$(agent-browser eval "(() => { const raw = localStorage.getItem('bean_attempt_drafts_v1_ba1-guest-0001'); if (!raw) return ''; const m = JSON.parse(raw); const k = Object.keys(m).find(x => x !== '$ATTEMPT2'); return k || ''; })()" 2>>"$LOG" | tr -d '"')
log "attempt1 (pending draft): $ATTEMPT1"
if [ -n "$ATTEMPT1" ]; then
  agent-browser eval "location.hash='#/home'" >> "$LOG" 2>&1; sleep 1
  agent-browser eval "location.hash='#/test/$ATTEMPT1'" >> "$LOG" 2>&1; sleep 4
  wait_text "of the maximum score" "load-time reconciliation carried the pending submission to the result"
  shot "11-loadtime-reconciliation-1440"
  log "final hash: $(agent-browser eval 'location.hash' 2>>"$LOG")"
  DRAFTS_AFTER=$(agent-browser eval "(() => { const raw = localStorage.getItem('bean_attempt_drafts_v1_ba1-guest-0001'); return raw || 'GONE'; })()" 2>>"$LOG")
  log "draft store after acceptance: $DRAFTS_AFTER"
fi
log "=== flush continuation complete ==="
