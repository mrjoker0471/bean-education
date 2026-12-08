#!/usr/bin/env bash
# ─── II-1 real-browser verification walkthrough (uncommitted local tooling) ───
# Drives the production standalone server on an isolated disposable DB with
# clearly-labelled fixture accounts, capturing genuine screenshots of every
# charter-required surface at desktop/mobile widths. Nothing here is a real
# institution, member, consent or mastery fact — the DB is disposable.
#
# Engineered flow notes (verified 2026-12-08 against the built standalone app):
#   • The standalone server hardcodes NODE_ENV=production, so the session
#     cookie is Secure-only and this browser refuses it over plain http.
#     Sessions are therefore established via the login API (curl) and injected
#     into the browser context with `agent-browser cookies set`.
#   • sameOrigin() compares Origin host with the request-URL host, so the
#     walkthrough browses http://localhost:3100 (the injected cookie domain
#     must match).
#   • The auth view shows an audience gate (Student/Teacher/Institution) before
#     the email/password form — the walkthrough does not need the form at all
#     because sessions come from the API.
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/institution-intelligence-1"
DBPATH=/tmp/ii1-qa.db
mkdir -p "$SHOTS" /tmp/ii1-verify
LOG=/tmp/ii1-verify/ii1-browser.txt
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

become() { # become <email> — login via API + inject the session cookie
  local TOKEN
  TOKEN=$(curl -s -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$1\",\"password\":\"bean-ii1-demo\"}" -D - -o /dev/null | grep -o 'bean_session=[^;]*' | cut -d= -f2)
  agent-browser cookies clear >> "$LOG" 2>&1
  agent-browser cookies set bean_session "$TOKEN" --url "$BASE/" --path "/" --http-only --same-site Lax >> "$LOG" 2>&1
  agent-browser eval "location.href='#/institution'; location.reload()" >> "$LOG" 2>&1
  sleep 4
}

open_workspace() { # open_workspace — hub → QA II-1 Institute workspace
  agent-browser find text "QA II-1 Institute" click >> "$LOG" 2>&1
  sleep 3
  wait_text "You:" "org workspace header"
}

# ── 0. disposable DB + seed + standalone server on :3100 ─────────────────────
log "=== II-1 walkthrough start ==="
rm -f "$DBPATH"
DATABASE_URL="file:$DBPATH" bunx prisma migrate deploy >> "$LOG" 2>&1 || { log "FATAL: migrate deploy"; exit 1; }
DATABASE_URL="file:$DBPATH" bun scripts/seed-institution-intelligence-qa.ts >> "$LOG" 2>&1 || { log "FATAL: seed"; exit 1; }
log "fixtures seeded"
pkill -f "standalone/server.js" 2>/dev/null; sleep 1
(cd .next/standalone && DATABASE_URL="file:$DBPATH" NODE_ENV=production PORT=3100 HOSTNAME=127.0.0.1 bun server.js >> /tmp/ii1-verify/server.log 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null "$API" && break; sleep 1; done
log "server up on :3100 (disposable DB)"

# ── 1. Owner: hub, workspace overview, the personal consent control ──────────
become "ii1-owner@bean.test"
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
wait_text "QA II-1 Institute" "institution hub lists the fixture org"
shot "01-institution-hub-1440"
open_workspace
sleep 1
shot "02-org-overview-with-consent-card-1440"
REF=$(agent-browser snapshot -i 2>/dev/null | grep -oE 'ref=[a-z0-9-]+[^"]*name="[^"]*Contribute my evidence[^"]*"' | head -1 | sed 's/ref=\([a-z0-9-]*\).*/\1/')
if [ -n "$REF" ]; then
  agent-browser click "$REF" >> "$LOG" 2>&1; sleep 2
  wait_text "Institution evidence contribution is ON" "owner consent granted"
fi
shot "03-owner-consent-granted-1440"

# ── 2. Intelligence tab: the institution-level aggregate view ────────────────
REF=$(agent-browser snapshot -i 2>/dev/null | grep -E 'tab "Intelligence"' | grep -oE 'ref=[a-z0-9-]+' | head -1 | sed 's/ref=//')
agent-browser click "$REF" >> "$LOG" 2>&1
sleep 4
wait_text "Institution intelligence" "intelligence panel"
wait_text "Consenting contributors" "member stats"
shot "04-intelligence-top-1440"
agent-browser press End >> "$LOG" 2>&1; sleep 1
shot "05-intelligence-cohorts-trend-1440"
# cohort drill-down: the qualifying cohort
agent-browser press Home >> "$LOG" 2>&1; sleep 1
REF=$(agent-browser snapshot -i 2>/dev/null | grep -oE 'ref=[a-z0-9-]+[^"]*name="[^"]*Open cohort intelligence for QA Cohort A[^"]*"' | head -1 | sed 's/ref=\([a-z0-9-]*\).*/\1/')
if [ -n "$REF" ]; then
  agent-browser click "$REF" >> "$LOG" 2>&1; sleep 4
  wait_text "Cohort: QA Cohort A" "cohort drill-down"
  agent-browser eval "document.querySelector('[data-testid=ii-group-panel]').scrollIntoView()" >> "$LOG" 2>&1; sleep 1
  shot "06-cohort-detail-1440"
  REF=$(agent-browser snapshot -i 2>/dev/null | grep -oE 'ref=[a-z0-9-]+[^"]*name="[^"]*Back to institution view[^"]*"' | head -1 | sed 's/ref=\([a-z0-9-]*\).*/\1/')
  [ -n "$REF" ] && agent-browser click "$REF" >> "$LOG" 2>&1; sleep 2
fi
# below-the-floor cohort: honest counts-only disclosure
REF=$(agent-browser snapshot -i 2>/dev/null | grep -oE 'ref=[a-z0-9-]+[^"]*name="[^"]*Open cohort intelligence for QA Cohort B[^"]*"' | head -1 | sed 's/ref=\([a-z0-9-]*\).*/\1/')
if [ -n "$REF" ]; then
  agent-browser click "$REF" >> "$LOG" 2>&1; sleep 4
  wait_text "Counts only" "below-floor cohort counts-only"
  agent-browser eval "document.querySelector('[data-testid=ii-group-panel]').scrollIntoView()" >> "$LOG" 2>&1; sleep 1
  shot "07-cohort-below-floor-counts-only-1440"
fi

# ── 3. mobile widths ──────────────────────────────────────────────────────────
agent-browser press Home >> "$LOG" 2>&1; sleep 1
agent-browser set viewport 390 844 >> "$LOG" 2>&1; sleep 2
shot "08-intelligence-mobile-390"
REF=$(agent-browser snapshot -i 2>/dev/null | grep -oE 'ref=[a-z0-9-]+[^"]*name="[^"]*Open cohort intelligence for QA Cohort A[^"]*"' | head -1 | sed 's/ref=\([a-z0-9-]*\).*/\1/')
[ -n "$REF" ] && agent-browser click "$REF" >> "$LOG" 2>&1; sleep 3
shot "09-cohort-detail-mobile-390"

# ── 4. keyboard accessibility: tab through the panel controls ────────────────
agent-browser set viewport 1440 900 >> "$LOG" 2>&1; sleep 1
agent-browser press Home >> "$LOG" 2>&1
for i in $(seq 1 30); do agent-browser press Tab >> "$LOG" 2>&1; done; sleep 1
shot "10-keyboard-focus-through-intelligence"

# ── 5. learner: consent card visible, NO Intelligence tab (staff-only) ───────
become "ii1-l1@bean.test"
open_workspace
wait_text "Institution evidence contribution is ON" "learner sees their seeded consent state"
shot "11-learner-overview-consent-on-1440"
if agent-browser get text main 2>>"$LOG" | grep -q "^Institution intelligence$"; then log "FAIL: learner sees intelligence"; else log "OK: no intelligence surface for learner"; fi
shot "12-learner-no-intelligence-tab-1440"

# ── 6. draft org: honest gate — no intelligence before verification ─────────
become "ii1-draft@bean.test"
agent-browser find text "QA II-1 Draft Institute" click >> "$LOG" 2>&1; sleep 3
wait_text "Workspace is gated" "draft org honest gate"
shot "13-draft-org-gated-no-intelligence-1440"

log "=== II-1 walkthrough complete — screenshots in $SHOTS ==="
pkill -f "standalone/server.js" 2>/dev/null || true
