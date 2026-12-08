#!/usr/bin/env bash
# ─── BA-1 real-browser verification walkthrough (uncommitted local tooling) ───
# Drives the production standalone server on an isolated disposable DB with
# clearly-labelled QA fixtures, capturing genuine screenshots of the
# network-resilient practice loop: connected answering, offline restore from
# the identity-bound local mirror, honest pending-submission state, and the
# reconnect flush that lets the SERVER accept the work. Nothing here is real
# learner data — the DB is disposable and every fixture is labelled QA.
#
# Engineered flow notes:
#   • Guest learners need NO session cookie — the runner honours the
#     localStorage guest identity (`bean_guest_id`), which the walkthrough
#     pins to a fixed QA value before any navigation.
#   • Offline simulation = stopping the standalone server process. The SPA is
#     already loaded, so hash navigation keeps working while every fetch
#     fails — exactly the "connection lost mid-session" condition. Reloads
#     are avoided while the server is down (no service worker in BA-1 — an
#     honest, disclosed scope boundary).
#   • The draft mirror is verified directly in localStorage via eval before
#     the offline phase (proves the "prepare" moment happened while connected).
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/bean-anywhere-1"
DBPATH=/tmp/ba1-qa.db
GUEST="ba1-guest-0001"
mkdir -p "$SHOTS" /tmp/ba1-verify
LOG=/tmp/ba1-verify/ba1-browser.txt
SRVLOG=/tmp/ba1-verify/server.log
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
start_server() {
  (cd .next/standalone && DATABASE_URL="file:$DBPATH" NODE_ENV=production PORT=3100 HOSTNAME=127.0.0.1 bun server.js >> "$SRVLOG" 2>&1 &)
  for i in $(seq 1 30); do curl -s -o /dev/null "$API" && break; sleep 1; done
}
goto() { agent-browser eval "location.hash='$1'" >> "$LOG" 2>&1; sleep 2; }

log "=== BA-1 walkthrough start ==="
rm -f "$DBPATH"
DATABASE_URL="file:$DBPATH" bunx prisma migrate deploy >> "$LOG" 2>&1 || { log "FATAL: migrate deploy"; exit 1; }
DATABASE_URL="file:$DBPATH" bun scripts/seed-bean-anywhere-qa.ts >> "$LOG" 2>&1 || { log "FATAL: seed"; exit 1; }
log "fixtures seeded (6 VERIFIED fixture questions)"

pkill -f "bun server.js" 2>/dev/null; sleep 1
start_server
log "server up on :3100 (disposable DB)"

TOPIC_ID=$(DATABASE_URL="file:$DBPATH" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
db.topic.findFirst({ where: { canonicalSlug: 'qa-anywhere:anywhere-topic' }, select: { id: true } }).then(t => { console.log(t.id); return db.\$disconnect() });
" 2>>"$LOG")
log "topic: $TOPIC_ID"

# ── 1. Connected phase: guest identity, runner loads, mirror prepared ────────
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser open "$BASE/" >> "$LOG" 2>&1; sleep 4
agent-browser eval "localStorage.setItem('bean_guest_id','$GUEST'); location.reload()" >> "$LOG" 2>&1; sleep 4

ATTEMPT=$(curl -s -X POST "$API/api/tests/start" -H 'content-type: application/json' \
  -d "{\"guestId\":\"$GUEST\",\"topicId\":\"$TOPIC_ID\",\"type\":\"TOPIC\",\"durationMin\":30}" | sed -n 's/.*"attemptId":"\([^"]*\)".*/\1/p')
log "attempt: $ATTEMPT"
[ -n "$ATTEMPT" ] || { log "FATAL: could not start attempt"; exit 1; }

goto "#/test/$ATTEMPT"
wait_text "Question" "runner loaded (connected)"
shot "01-connected-runner-1440"

# Answer two questions (autosave + identity-bound mirror are exercised)
agent-browser eval "document.querySelectorAll('input[type=radio]')[0].click()" >> "$LOG" 2>&1; sleep 1.5
agent-browser find text "Next" click >> "$LOG" 2>&1; sleep 1
agent-browser eval "document.querySelectorAll('input[type=radio]')[1].click()" >> "$LOG" 2>&1; sleep 2.5
DRAFT_CHECK=$(agent-browser eval "(() => { const k = Object.keys(localStorage).filter(x => x.startsWith('bean_attempt_drafts')); if (!k.length) return 'NO-DRAFT-KEY'; const raw = localStorage.getItem(k[0]); return raw && raw.includes('$ATTEMPT') && raw.includes('draftAnswers') ? 'DRAFT-OK' : 'DRAFT-UNEXPECTED'; })()" 2>>"$LOG")
log "mirror evidence: $DRAFT_CHECK"
shot "02-answers-answered-1440"

# ── 2. Connection lost mid-session: server process stopped, SPA stays alive ──
pkill -f "bun server.js" 2>/dev/null; sleep 2
log "server stopped — offline phase begins"
goto "#/home"; sleep 1
goto "#/test/$ATTEMPT"
wait_text "You're offline" "offline restore banner appears"
agent-browser get text main 2>>"$LOG" | grep -o "restored from the copy saved on this device" >> "$LOG" 2>&1
shot "03-offline-restored-1440"

# Continue answering offline — chip must say honestly: not yet synced
agent-browser eval "document.querySelectorAll('input[type=radio]')[2].click()" >> "$LOG" 2>&1; sleep 2
wait_text "Saved on this device" "honest local-only chip"
shot "04-offline-answering-1440"

# Submit offline → retained as PENDING, never accepted
agent-browser find text "Submit test" click >> "$LOG" 2>&1; sleep 1
agent-browser find text "Submit final answers" click >> "$LOG" 2>&1; sleep 2.5
wait_text "not yet a recorded result" "honest pending-submission banner"
shot "05-pending-submission-1440"

# ── 3. Reconnect: single-flight flush, SERVER accepts and scores ─────────────
start_server
log "server restored — flushing pending submission"
agent-browser find text "Send now" click >> "$LOG" 2>&1; sleep 4
wait_text "of the maximum score" "result page rendered from server truth"
shot "06-result-after-flush-1440"
RESULT_URL=$(agent-browser eval "location.hash" 2>>"$LOG")
log "final route: $RESULT_URL"

# ── 4. Mobile 390×844: connected runner + offline banner ─────────────────────
ATTEMPT2=$(curl -s -X POST "$API/api/tests/start" -H 'content-type: application/json' \
  -d "{\"guestId\":\"$GUEST\",\"topicId\":\"$TOPIC_ID\",\"type\":\"TOPIC\",\"durationMin\":30}" | sed -n 's/.*"attemptId":"\([^"]*\)".*/\1/p')
log "attempt2 (mobile): $ATTEMPT2"
agent-browser set viewport 390 844 >> "$LOG" 2>&1
goto "#/test/$ATTEMPT2"
wait_text "Question" "mobile runner loaded"
agent-browser eval "document.querySelectorAll('input[type=radio]')[1].click()" >> "$LOG" 2>&1; sleep 2.5
shot "07-mobile-runner-390"
pkill -f "bun server.js" 2>/dev/null; sleep 2
goto "#/home"; sleep 1
goto "#/test/$ATTEMPT2"
wait_text "You're offline" "mobile offline restore banner"
agent-browser eval "document.querySelectorAll('input[type=radio]')[0].click()" >> "$LOG" 2>&1; sleep 2
shot "08-mobile-offline-restored-390"

# ── 5. Keyboard focus pass (a11y) on the restored runner ─────────────────────
agent-browser eval "document.querySelector('input[type=radio]')?.focus()" >> "$LOG" 2>&1; sleep 1
shot "09-mobile-keyboard-focus-390"

start_server
log "=== BA-1 walkthrough complete ==="
log "screenshots in $SHOTS"
