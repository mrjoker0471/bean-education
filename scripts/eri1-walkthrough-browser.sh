#!/usr/bin/env bash
# ─── ERI-1 real-browser verification walkthrough ──────────────────────────────
# Drives the PRODUCTION standalone server on an isolated disposable DB with
# clearly-labelled QA fixtures, capturing genuine screenshots of the Education
# Research Intelligence governed workspace:
#   • the honest whole-question SUPPRESSED state (population 4 < research floor 5),
#   • the learner consent card (OFF → granted) in Settings → Privacy with the
#     full disclosure,
#   • the published aggregate view AFTER the walkthrough learner grants consent
#     (population 4 → 5; the not-consented and classroom-only learners are
#     visibly excluded from every figure),
#   • RQ1 area rows, RQ2 domain distributions, RQ3 12-week window with one
#     honestly SUPPRESSED week point and the current coverage block,
#   • the provenance/methodology disclosure,
#   • withdrawal lifecycle (learner withdraws → the next computation is
#     suppressed again),
#   • mobile (390px) + keyboard-focus evidence, and end-to-end API checks
#     (guest honest state, 401/403, strict-parameter 400, no-store, audit rows).
#
# Sessions follow the II-1 pattern: login via the API with curl, then inject
# the httpOnly cookie into the browser context (the cookie is Secure-only and
# this browser refuses it over plain http; sameOrigin matches localhost:3100).
# Nothing here is real learner data — the DB is disposable and every fixture
# is labelled QA.
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/education-research-intelligence-1"
DBPATH=/tmp/eri1-qa.db
DEMO_PASS="bean-eri1-demo"
LEARNER="eri1-q@qa-fixture.invalid"
ADMIN="eri1-admin@qa-fixture.invalid"
RQ1="RQ1_EVIDENCE_SUFFICIENCY_BY_AREA"
RQ2="RQ2_MASTERY_STATE_DISTRIBUTION"
RQ3="RQ3_COVERAGE_CHANGE_12W"
mkdir -p "$SHOTS" /tmp/eri1-verify
LOG=/tmp/eri1-verify/eri1-browser.txt
SRVLOG=/tmp/eri1-verify/server.log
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

open_question() { # open_question <id> — click the question's View aggregate button
  agent-browser eval "[...document.querySelectorAll('button')].find(b => (b.getAttribute('data-testid')||'').includes('research-open-$1'))?.click(); 'ok'" >> "$LOG" 2>&1
  sleep 3
}

scroll_output() { # bring the rendered insights output into view before shooting
  agent-browser eval "document.querySelector(\"[data-testid='research-insights-output']\")?.scrollIntoView({block:'start'}); 'ok'" >> "$LOG" 2>&1
  sleep 2
}

scroll_privacy() {
  agent-browser eval "document.querySelector(\"[aria-label='Privacy']\")?.scrollIntoView({block:'start'}); 'ok'" >> "$LOG" 2>&1
  sleep 2
}

# ── 0. disposable DB + seed + standalone server on :3100 ─────────────────────
log "=== ERI-1 walkthrough start ==="
rm -f "$DBPATH"
DATABASE_URL="file:$DBPATH" bunx prisma migrate deploy >> "$LOG" 2>&1 || { log "FATAL: migrate deploy"; exit 1; }
DATABASE_URL="file:$DBPATH" bun scripts/seed-eri1-qa.ts >> "$LOG" 2>&1 || { log "FATAL: seed"; exit 1; }
log "fixtures seeded (labelled QA catalogue + 9 accounts; research consent = A-D only, below floor by design)"

pkill -f "server.js" 2>/dev/null; sleep 1
(cd .next/standalone && DATABASE_URL="file:$DBPATH" NODE_ENV=production PORT=3100 HOSTNAME=127.0.0.1 bun server.js >> "$SRVLOG" 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null "$API" && break; sleep 1; done
log "server up on :3100 (disposable DB)"

# ── Phase A: ADMIN sees the honest SUPPRESSED state (population 4 < 5) ────────
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser open "$BASE/" >> "$LOG" 2>&1; sleep 4
become "$ADMIN"
goto_view "#/admin/research"
wait_text "Education Research Intelligence" "research workspace header" >/dev/null
wait_text "Evidence sufficiency across curriculum areas" "the fixed catalogue cards" >/dev/null
shot 01-desktop-admin-research-catalogue

open_question "$RQ2"
wait_text "SUPPRESSED" "the honest below-minimum state" >/dev/null
scroll_output
shot 02-desktop-admin-research-suppressed
p=$(agent-browser get text "[data-testid='research-insights-output']" 2>/dev/null | head -c 800)
log "suppressed output text: $p"

# ── Phase B: the LEARNER grants the research purpose (Settings → Privacy) ─────
become "$LEARNER"
goto_view "#/settings"
scroll_privacy
wait_text "Research contribution is OFF" "the honest default (private by default)" >/dev/null
shot 03-desktop-learner-consent-off
c=$(agent-browser get text "[data-testid='research-consent-card']" 2>/dev/null | head -c 1200)
log "consent card text: $c"

agent-browser eval "[...document.querySelectorAll('button')].find(b => b.getAttribute('data-testid')==='research-consent-toggle')?.click(); 'ok'" >> "$LOG" 2>&1
sleep 3
wait_text "Research contribution is ON" "consent granted notice" >/dev/null
shot 04-desktop-learner-consent-granted

# ── Phase C: ADMIN recomputes — the aggregate now publishes (population 5) ────
become "$ADMIN"
goto_view "#/admin/research"
open_question "$RQ2"
wait_text "Consent-qualified learners" "the population block" >/dev/null
scroll_output
wait_text "Published" "the published state badge" >/dev/null
shot 05-desktop-admin-research-rq2-published
p=$(agent-browser get text "[data-testid='research-insights-output']" 2>/dev/null | head -c 1400)
log "published RQ2 text: $p"

open_question "$RQ1"
wait_text "Curriculum areas" "RQ1 area rows" >/dev/null
scroll_output
shot 06-desktop-admin-research-rq1-area-rows
p=$(agent-browser get text "[data-testid='research-area-rows']" 2>/dev/null | head -c 1200)
log "RQ1 area text: $p"

open_question "$RQ3"
wait_text "Evidence activity by week" "RQ3 week points" >/dev/null
scroll_output
shot 07-desktop-admin-research-rq3-window
p=$(agent-browser get text "[data-testid='research-week-points']" 2>/dev/null | head -c 900)
log "RQ3 weeks text: $p"

log "--- provenance + methodology disclosure"
agent-browser eval "[...document.querySelectorAll(\"[data-testid='research-insights-output'] details summary\")].find(s => s.textContent.includes('Provenance, methodology and limitations'))?.scrollIntoView({block:'center'}); 'ok'" >> "$LOG" 2>&1
sleep 1
agent-browser eval "[...document.querySelectorAll(\"[data-testid='research-insights-output'] details summary\")].find(s => s.textContent.includes('Provenance, methodology and limitations'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 2
shot 08-desktop-admin-research-provenance

# ── Phase D: withdrawal lifecycle — the next computation is suppressed again ──
become "$LEARNER"
goto_view "#/settings"
scroll_privacy
agent-browser eval "[...document.querySelectorAll('button')].find(b => b.getAttribute('data-testid')==='research-consent-toggle')?.click(); 'ok'" >> "$LOG" 2>&1
sleep 3
wait_text "Research contribution is OFF" "withdrawal applied in the UI" >/dev/null
shot 09-desktop-learner-consent-withdrawn

become "$ADMIN"
goto_view "#/admin/research"
open_question "$RQ2"
wait_text "SUPPRESSED" "the post-withdrawal honest suppressed state" >/dev/null
scroll_output
shot 10-desktop-admin-research-post-withdrawal-suppressed

# ── Phase E: re-grant for the remaining API checks + mobile + focus ───────────
become "$LEARNER"
goto_view "#/settings"
scroll_privacy
agent-browser eval "[...document.querySelectorAll('button')].find(b => b.getAttribute('data-testid')==='research-consent-toggle')?.click(); 'ok'" >> "$LOG" 2>&1
sleep 2

agent-browser set viewport 390 844 >> "$LOG" 2>&1
goto_view "#/settings"
scroll_privacy
wait_text "Research contribution is ON" "mobile consent card" >/dev/null
shot 11-mobile-learner-consent

become "$ADMIN"
agent-browser set viewport 390 844 >> "$LOG" 2>&1
goto_view "#/admin/research"
wait_text "Evidence sufficiency across curriculum areas" "mobile research workspace" >/dev/null
open_question "$RQ2"
wait_text "Consent-qualified learners" "mobile insights output" >/dev/null
scroll_output
shot 12-mobile-admin-research

agent-browser set viewport 1440 900 >> "$LOG" 2>&1
goto_view "#/admin/research"
open_question "$RQ1"
sleep 2
agent-browser eval "[...document.querySelectorAll('button')].find(b => (b.getAttribute('data-testid')||'').includes('research-open-$RQ1'))?.focus(); 'ok'" >> "$LOG" 2>&1
sleep 1
shot 13-desktop-keyboard-focus

# ── Phase F: end-to-end API checks against the standalone build ───────────────
log "--- API checks"
LEARNER_TOKEN=$(curl -s -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$LEARNER\",\"password\":\"$DEMO_PASS\"}" -D - -o /dev/null | grep -o 'bean_session=[^;]*' | cut -d= -f2)
ADMIN_TOKEN=$(curl -s -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$ADMIN\",\"password\":\"$DEMO_PASS\"}" -D - -o /dev/null | grep -o 'bean_session=[^;]*' | cut -d= -f2)

GUEST_STATE=$(curl -s "$API/api/learning/research-consent")
log "guest consent state: $GUEST_STATE (expect requiresSignIn true, granted false)"

UNAUTH_401=$(curl -s -o /dev/null -w "%{http_code}" "$API/api/research/insights?questionId=$RQ1")
log "insights unauthenticated: http=$UNAUTH_401 (expect 401)"

LEARNER_403=$(curl -s -o /dev/null -w "%{http_code}" -H "cookie: bean_session=$LEARNER_TOKEN" "$API/api/research/insights?questionId=$RQ1")
log "insights as learner: http=$LEARNER_403 (expect 403)"

STRICT_400=$(curl -s -o /dev/null -w "%{http_code}" -H "cookie: bean_session=$ADMIN_TOKEN" "$API/api/research/insights?questionId=$RQ1&studentId=x&from=2026-01-01")
log "insights with extra params: http=$STRICT_400 (expect 400)"

INSIGHTS=$(curl -s -D - -H "cookie: bean_session=$ADMIN_TOKEN" "$API/api/research/insights?questionId=$RQ2" | tr -d '\r')
HEADERS=$(echo "$INSIGHTS" | head -12)
BODY=$(echo "$INSIGHTS" | tail -1)
log "insights headers: $(echo "$HEADERS" | grep -i -E 'cache-control|HTTP/')"
echo "$BODY" | grep -q '"Consent-qualified learners"' && BODY_HAS_POP=0 || BODY_HAS_POP=1
POP=$(echo "$BODY" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['population']['consentQualifiedLearners'], d['population']['published'], d['domainDistributions'][0]['learnersWithEvidence'], d['domainDistributions'][0]['rows'])" 2>/dev/null || echo "parse-fail")
log "RQ2 population (consented, published, examLearners, examRows): $POP (expect 5 True 5 5)"
LEAK=$(echo "$BODY" | grep -c -E '"studentId"|"guestId"|qa Walkthrough Learner|QA Learner' || true)
log "identity leak grep: $LEAK matches (expect 0)"
NOSTORE=$(echo "$HEADERS" | grep -ci "no-store" || true)
log "no-store header present: $NOSTORE (expect >=1)"

AUDITS=$(DATABASE_URL="file:$DBPATH" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
db.researchAuditEvent.findMany({ orderBy: { createdAt: 'asc' } }).then(rows => {
  console.log(rows.map(r => r.action).join(','));
  return db.\$disconnect();
});" 2>/dev/null)
log "audit trail actions: $AUDITS"

# Consent-state API for the signed-in learner (granted after Phase E re-grant)
LEARNER_STATE=$(curl -s -H "cookie: bean_session=$LEARNER_TOKEN" "$API/api/learning/research-consent")
log "learner consent state: $LEARNER_STATE (expect granted true)"

log "=== ERI-1 walkthrough end ==="
