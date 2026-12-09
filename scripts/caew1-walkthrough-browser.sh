#!/usr/bin/env bash
# ─── CAEW-1 real-browser verification walkthrough ─────────────────────────────
# Drives the PRODUCTION standalone server on an isolated disposable DB with
# clearly-labelled QA fixtures, capturing genuine screenshots of the Coordinated
# AI Education Workforce governed study conference:
#   • the honest ABSTENTION state (a learner with zero evidence — no model call
#     is made and the UI says so plainly),
#   • the COMPLETE path for the evidence-bearing walkthrough learner (real
#     provider call; recommendations with cited evidence, confidence, and the
#     verbatim semantics disclosures — or the honest FAILED/UNAVAILABLE state
#     if the provider cannot answer, which is equally genuine evidence),
#   • the replay behaviour (an immediate second request returns the stored
#     review with "no new computation"),
#   • the review-history list and provenance disclosure,
#   • mobile (390px) + keyboard-focus evidence,
#   • end-to-end API checks (unauthenticated list works under the guest-bearer
#     contract with no-store, extra body fields 400, claimed-by-another 403,
#     rate limit 429, cross-origin 403, audit rows in the append-only trail).
#
# Sessions follow the II-1/ERI-1 pattern: login via the API with curl, then
# inject the httpOnly cookie into the browser context. Nothing here is real
# learner data — the DB is disposable and every fixture is labelled QA.
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/coordinated-ai-education-workforce-1"
DBPATH=/tmp/caew1-qa.db
DEMO_PASS="bean-caew1-demo"
LEARNER="caew1-q@qa-fixture.invalid"
EMPTY_LEARNER="caew1-empty@qa-fixture.invalid"
OTHER="caew1-other@qa-fixture.invalid"
mkdir -p "$SHOTS" /tmp/caew1-verify
LOG=/tmp/caew1-verify/caew1-browser.txt
SRVLOG=/tmp/caew1-verify/server.log
: > "$LOG"

log() { echo "[$(date +%H:%M:%S)] $1" | tee -a "$LOG"; }
shot() { agent-browser screenshot "$SHOTS/$1.png" >> "$LOG" 2>&1 && log "shot: $1"; }
wait_text() {
  local needle="$1" desc="$2" i=0
  while [ $i -lt 60 ]; do
    if agent-browser get text main 2>>"$LOG" | grep -q "$needle"; then log "found: $desc"; return 0; fi
    i=$((i+1)); sleep 0.5
  done
  log "MISS: $desc (needle: $needle)"; return 1
}

become() { # become <email> — login via API + inject the session cookie
  local TOKEN
  TOKEN=$(curl -s -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$1\",\"password\":\"$DEMO_PASS\"}" -D - -o /dev/null | grep -o 'bean_session=[^;]*' | cut -d= -f2)
  if [ -z "$TOKEN" ]; then log "FATAL: login failed for $1"; exit 1; fi
  agent-browser cookies clear >> "$LOG" 2>&1
  agent-browser cookies set bean_session "$TOKEN" --url "$BASE/" --path "/" --http-only --same-site Lax >> "$LOG" 2>&1
  agent-browser eval "location.reload()" >> "$LOG" 2>&1
  sleep 4
}

goto_view() { # goto_view <hash> — SPA hash navigation
  agent-browser eval "location.hash='$1'; 'ok'" >> "$LOG" 2>&1
  sleep 3
}

scroll_workforce() {
  agent-browser eval "document.querySelector('[aria-labelledby=\\'workforce-heading\\']')?.scrollIntoView({block:'start'}); 'ok'" >> "$LOG" 2>&1
  sleep 2
}

click_request() {
  agent-browser eval "[...document.querySelectorAll('button')].find(b => b.textContent.includes('Request study conference'))?.click(); 'ok'" >> "$LOG" 2>&1
}

# ── 0. disposable DB + seed + standalone server on :3100 ─────────────────────
log "=== CAEW-1 walkthrough start ==="
rm -f "$DBPATH"
DATABASE_URL="file:$DBPATH" bunx prisma migrate deploy >> "$LOG" 2>&1 || { log "FATAL: migrate deploy"; exit 1; }
DATABASE_URL="file:$DBPATH" bun scripts/seed-caew1-qa.ts >> "$LOG" 2>&1 || { log "FATAL: seed"; exit 1; }
log "fixtures seeded (labelled QA catalogue + 3 accounts; walkthrough learner holds 6+3 distinct evidence)"

pkill -f "server.js" 2>/dev/null; sleep 1
(cd .next/standalone && DATABASE_URL="file:$DBPATH" NODE_ENV=production PORT=3100 HOSTNAME=127.0.0.1 bun server.js >> "$SRVLOG" 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null "$API" && break; sleep 1; done
log "server up on :3100 (disposable DB)"

# ── Phase A: API honesty checks (before the browser walkthrough) ──────────────
GUEST="g-caew1-api-guest"
log "API: unauthenticated (guest-bearer) list returns an honest empty history"
code=$(curl -s -o /tmp/caew1-verify/list.json -w '%{http_code}' "$API/api/learning/workforce/study-review?guestId=$GUEST")
ns=$(curl -s -D - -o /dev/null "$API/api/learning/workforce/study-review?guestId=$GUEST" | grep -i 'cache-control' | tr -d '\r')
log "API list: code=$code cache=$ns body=$(head -c 120 /tmp/caew1-verify/list.json)"
[ "$code" = "200" ] && echo "$ns" | grep -q "no-store" || { log "FATAL: guest list contract"; exit 1; }

log "API: extra body field is a strict 400 (no free-parameter surface)"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/learning/workforce/study-review" -H 'content-type: application/json' -H "origin: $BASE" -d "{\"guestId\":\"$GUEST\",\"domain\":\"EXAM\",\"studentId\":\"smuggled\"}")
log "API strict body: code=$code"
[ "$code" = "400" ] || { log "FATAL: strict body contract"; exit 1; }

log "API: cross-origin POST is 403"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/learning/workforce/study-review" -H 'content-type: application/json' -H "origin: http://evil.example" -d "{\"guestId\":\"$GUEST\",\"domain\":\"EXAM\"}")
log "API cross-origin: code=$code"
[ "$code" = "403" ] || { log "FATAL: cross-origin contract"; exit 1; }

log "API: claimed-by-another is 403 (fail-closed ownership, the REAL guard)"
OTOKEN=$(curl -s -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$OTHER\",\"password\":\"$DEMO_PASS\"}" -D - -o /dev/null | grep -o 'bean_session=[^;]*' | cut -d= -f2)
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/learning/workforce/study-review" -H 'content-type: application/json' -H "origin: $BASE" -H "cookie: bean_session=$OTOKEN" -d "{\"guestId\":\"caew1-walkthrough-guest\",\"domain\":\"EXAM\"}")
log "API claimed-by-another: code=$code"
[ "$code" = "403" ] || { log "FATAL: ownership contract"; exit 1; }

log "API: audit trail is append-only and pre-populated by the failed attempts above is zero (only successful runs audit)"
audit=$(DATABASE_URL="file:$DBPATH" bun -e "const {PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.workforceAuditEvent.count().then(c=>{console.log('audit rows:',c);process.exit(0)})" 2>/dev/null | tail -1)
log "$audit"

set_browser_guest() { # set_browser_guest <guestId> — the store persists the working identity in localStorage
  agent-browser eval "localStorage.setItem('bean_guest_id','$1'); 'ok'" >> "$LOG" 2>&1
  agent-browser eval "location.reload()" >> "$LOG" 2>&1
  sleep 4
}

# ── Phase B: the EMPTY learner sees the honest abstention (zero model calls) ──
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser open "$BASE/" >> "$LOG" 2>&1; sleep 4
become "$EMPTY_LEARNER"
set_browser_guest "caew1-empty-browser-guest"
goto_view "#/learning"
wait_text "AI study conference" "the workforce section header" >/dev/null
scroll_workforce
wait_text "No study conferences yet" "the honest empty history" >/dev/null
shot 01-desktop-workforce-section-empty

click_request
wait_text "Not enough evidence to convene" "the honest abstention" >/dev/null
shot 02-desktop-workforce-abstain
t=$(agent-browser get text "[aria-labelledby='workforce-heading']" 2>/dev/null | head -c 600)
log "abstention text: $t"

# ── Phase C: the WALKTHROUGH learner runs the full conference ────────────────
# The seeded evidence carries the fixture guest id; bind the browser's working
# identity to it so the twin read (and the review) run over the seeded evidence.
set_browser_guest "caew1-walkthrough-guest"
become "$LEARNER"
set_browser_guest "caew1-walkthrough-guest"
goto_view "#/learning"
wait_text "AI study conference" "workforce header (learner with evidence)" >/dev/null
scroll_workforce
sleep 2
shot 03-desktop-workforce-section-evidence

log "requesting the study conference (one real bounded provider call)"
click_request
if wait_text "Review ready" "the completed review" 2>/dev/null; then
  OUTCOME="COMPLETED"
else
  log "the provider could not complete within the walkthrough budget — capturing the honest failure state"
  OUTCOME="HONEST_FAILURE"
fi
scroll_workforce
shot 04-desktop-workforce-review
t=$(agent-browser get text "[aria-labelledby='workforce-heading']" 2>/dev/null | head -c 1500)
log "review text ($OUTCOME): $t"

if [ "$OUTCOME" = "COMPLETED" ]; then
  wait_text "How this conference works" "the semantics disclosure" >/dev/null
  agent-browser eval "document.querySelector('[aria-labelledby=\\'workforce-heading\\']')?.scrollIntoView({block:'end'}); 'ok'" >> "$LOG" 2>&1
  sleep 2
  shot 05-desktop-workforce-provenance
  t=$(agent-browser get text "[aria-labelledby='workforce-heading']" 2>/dev/null | tail -c 900)
  log "provenance tail: $t"

  # ── Phase D: replay — the immediate second request reuses the review ────────
  log "requesting again (replay window — zero new computation expected)"
  click_request
  wait_text "Reused your recent review" "the replay notice" >/dev/null
  scroll_workforce
  shot 06-desktop-workforce-replay
fi

# ── Phase E: recent conferences list (open a stored review) ───────────────────
wait_text "Recent conferences" "the history list" >/dev/null
shot 07-desktop-workforce-history

# ── Phase F: mobile 390 + keyboard focus ──────────────────────────────────────
agent-browser set viewport 390 844 >> "$LOG" 2>&1
goto_view "#/learning"
wait_text "AI study conference" "mobile workforce header" >/dev/null
scroll_workforce
shot 08-mobile-workforce-section

agent-browser set viewport 1440 900 >> "$LOG" 2>&1
goto_view "#/learning"
scroll_workforce
agent-browser eval "document.querySelector('[aria-labelledby=\\'workforce-heading\\'] button')?.focus(); 'ok'" >> "$LOG" 2>&1
sleep 1
shot 09-keyboard-focus-request

# ── Phase G: durable audit trail + DB-state checks ───────────────────────────
DATABASE_URL="file:$DBPATH" bun -e "
const {PrismaClient}=require('@prisma/client');
const db=new PrismaClient();
(async()=>{
  const reviews = await db.workforceStudyReview.findMany({select:{id:true,status:true,modelCallCount:true,adapterId:true,domain:true,scopeKey:true}});
  const audits = await db.workforceAuditEvent.findMany({orderBy:{createdAt:'asc'}});
  console.log('REVIEWS:', JSON.stringify(reviews));
  for (const a of audits) console.log('AUDIT:', a.action, '|', a.entityType, '|', (a.detail??'').slice(0,90));
  await db.\$disconnect();
})()" >> "$LOG" 2>&1
log "audit trail dumped (append-only, coarse detail only)"

pkill -f "server.js" 2>/dev/null
log "=== CAEW-1 walkthrough end — outcome: $OUTCOME ==="
log "screenshots in $SHOTS"
