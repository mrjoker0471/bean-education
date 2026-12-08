#!/usr/bin/env bash
# ─── BA-1 load-time reconciliation pass (fresh identity, end-to-end) ──────────
# Exercises the final reconciliation path: a pending submission retained
# offline is carried out AUTOMATICALLY at the next connected runner load —
# with the server re-validating identity, timing, membership and scoring.
# Uses a fresh guest identity (also demonstrates per-identity draft keys).
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/bean-anywhere-1"
DBPATH=/tmp/ba1-qa.db
GUEST="ba1-guest-0002"
LOG=/tmp/ba1-verify/ba1-loadtime.txt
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
  pkill -f "bun server.js" 2>/dev/null; sleep 1
  (cd .next/standalone && DATABASE_URL="file:$DBPATH" NODE_ENV=production PORT=3100 HOSTNAME=127.0.0.1 bun server.js >> /tmp/ba1-verify/server.log 2>&1 &)
  for i in $(seq 1 30); do curl -s -o /dev/null "$API" && break; sleep 1; done
}
click_btn() {
  agent-browser eval "(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent && x.textContent.includes('$1')); if (b) { b.click(); return 'CLICKED'; } return 'NOT-FOUND'; })()" 2>>"$LOG" | tee -a "$LOG"
}

start_server
log "server up (fresh pass)"

TOPIC_ID=$(DATABASE_URL="file:$DBPATH" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
db.topic.findFirst({ where: { canonicalSlug: 'qa-anywhere:anywhere-topic' }, select: { id: true } }).then(t => { console.log(t.id); return db.\$disconnect() });
" 2>>"$LOG")

agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser eval "localStorage.setItem('bean_guest_id','$GUEST'); location.hash='#/home'; location.reload()" >> "$LOG" 2>&1; sleep 4
log "guest identity: $GUEST (fresh — own draft key)"

ATTEMPT=$(curl -s -X POST "$API/api/tests/start" -H 'content-type: application/json' \
  -d "{\"guestId\":\"$GUEST\",\"topicId\":\"$TOPIC_ID\",\"type\":\"TOPIC\",\"durationMin\":30}" | sed -n 's/.*"attemptId":"\([^"]*\)".*/\1/p')
log "attempt: $ATTEMPT"
agent-browser eval "location.hash='#/test/$ATTEMPT'" >> "$LOG" 2>&1; sleep 3
wait_text "Question" "connected runner"

# Answer offline-submittable set: 4 answers while connected, then go offline
for i in 1 2 3; do
  agent-browser eval "document.querySelectorAll('input[type=radio]')[$(( i - 1 )) % 4].click()" >> "$LOG" 2>&1; sleep 1.2
  click_btn "Next" >> "$LOG" 2>&1; sleep 0.8
done
agent-browser eval "document.querySelectorAll('input[type=radio]')[2].click()" >> "$LOG" 2>&1; sleep 2.5
log "4 answers given (connected)"

# Offline: submit → retained as pending
pkill -f "bun server.js" 2>/dev/null; sleep 2
log "server stopped (offline)"
click_btn "Submit test" >> "$LOG" 2>&1; sleep 1
click_btn "Submit final answers" >> "$LOG" 2>&1; sleep 2.5
wait_text "not yet a recorded result" "pending submission retained offline"
shot "12-pending-before-reconnect-1440"

# THE LOAD-TIME RECONCILIATION PATH:
# server comes back FIRST, then the runner is re-entered (fresh mount).
# The connected GET succeeds and the retained submission is carried out
# automatically — server-side validation + scoring decide the outcome.
start_server
log "server restored; re-entering runner (fresh mount → connected GET + auto-flush)"
agent-browser eval "location.hash='#/home'" >> "$LOG" 2>&1; sleep 1
agent-browser eval "location.hash='#/test/$ATTEMPT'" >> "$LOG" 2>&1; sleep 5
wait_text "of the maximum score" "load-time reconciliation → server-accepted result"
shot "13-loadtime-reconciliation-result-1440"
log "final hash: $(agent-browser eval 'location.hash' 2>>"$LOG")"

# Draft hygiene: after acceptance the draft must be gone (fresh key for this guest)
LEFT=$(agent-browser eval "(() => { const raw = localStorage.getItem('bean_attempt_drafts_v1_$GUEST'); if (!raw) return 'KEY-GONE'; const m = JSON.parse(raw); return Object.keys(m).length === 0 ? 'EMPTY-AFTER-ACCEPT' : ('LEFT:' + Object.keys(m).join(',')); })()" 2>>"$LOG")
log "draft store after acceptance: $LEFT"

# Score honesty: the result must come from the server (4 answered, 1-mark questions)
agent-browser get text main 2>>"$LOG" | grep -oE "Score: [0-9]+ / [0-9]+|[0-9]+% of the maximum score" >> "$LOG" 2>&1 || true
log "=== load-time reconciliation pass complete ==="
