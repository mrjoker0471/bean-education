#!/usr/bin/env bash
# ─── PLP-1 real-browser verification walkthrough (uncommitted local tooling) ───
# Drives the production standalone server on an isolated disposable DB with
# clearly-labelled QA fixtures, capturing genuine screenshots of the Portable
# Learning Passport: the guest passport (proofs only + the honest credentials
# note), the claimed learner's passport (valid credential + revoked/expired
# honestly excluded), the download flow (no share state created), the
# consent-gated one-time verification code, its disable/rotate semantics, the
# live "Record proof → passport updates" loop, and the end-to-end verification
# endpoint checks. Nothing here is real learner data — the DB is disposable
# and every fixture is labelled QA.
set -u
BASE="http://localhost:3100"
API="http://127.0.0.1:3100"
SHOTS="docs/screenshots/portable-learning-passport-1"
DBPATH=/tmp/plp1-qa.db
GUEST="plp1-guest-0001"
CLAIMED="plp1-claimed-0001"
mkdir -p "$SHOTS" /tmp/plp1-verify
LOG=/tmp/plp1-verify/plp1-browser.txt
SRVLOG=/tmp/plp1-verify/server.log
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
set_identity() {
  agent-browser eval "localStorage.setItem('bean_guest_id','$1'); location.reload()" >> "$LOG" 2>&1; sleep 4
}
goto_passport() {
  agent-browser eval "location.hash='#/learning'" >> "$LOG" 2>&1; sleep 2
  agent-browser eval "document.querySelector(\"[aria-label='Portable learning passport']\")?.scrollIntoView({block:'start'}); 'ok'" >> "$LOG" 2>&1
  sleep 2
  wait_text "Portable learning passport" "passport section" >/dev/null
}

log "=== PLP-1 walkthrough start ==="
rm -f "$DBPATH"
DATABASE_URL="file:$DBPATH" bunx prisma migrate deploy >> "$LOG" 2>&1 || { log "FATAL: migrate deploy"; exit 1; }
DATABASE_URL="file:$DBPATH" bun scripts/seed-portable-passport-qa.ts >> "$LOG" 2>&1 || { log "FATAL: seed"; exit 1; }
log "fixtures seeded (labelled QA exam + guest + claimed learner + 3 credentials)"

pkill -f "bun server.js" 2>/dev/null; sleep 1
start_server
log "server up on :3100 (disposable DB)"

# ── Phase A: the unclaimed GUEST learner (proofs only) ────────────────────────
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
agent-browser open "$BASE/" >> "$LOG" 2>&1; sleep 4
set_identity "$GUEST"
goto_passport
shot 01-desktop-guest-passport-section

wait_text "institution credentials require a BEAN account" "the honest guest credentials note" >/dev/null
wait_text "Linear equations" "the qualifying proof claim" >/dev/null
shot 02-desktop-guest-passport-records
p=$(agent-browser get text "[aria-label='Portable learning passport']" 2>/dev/null | head -c 1400)
log "guest passport text: $p"

step_dl() { log "--- download flow"; }
step_dl
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] button\")].find(b => b.textContent.includes('Download passport'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 2
wait_text "Passport downloaded" "download notice (snapshot + no share state)" >/dev/null
shot 03-desktop-guest-download-notice
# Downloading must NOT create share state — the consent row stays absent.
SHARE_ROWS=$(DATABASE_URL="file:$DBPATH" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
db.learningPassportShare.count().then(n => { console.log(n); return db.\$disconnect() });
" 2>>"$LOG")
log "share rows after download: $SHARE_ROWS (expect 0 — downloading is not sharing)"

log "--- enable verification (one-time code)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] button\")].find(b => b.textContent.includes('Enable verification'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 2
wait_text "Verification code (shown once" "one-time code disclosure" >/dev/null
CODE=$(agent-browser eval "document.querySelector(\"[aria-label='Verification code'] p.font-mono, [aria-label='Verification code'] p:nth-child(2)\")?.textContent ?? ''" 2>>"$LOG" | tail -1 | tr -d '\r')
CODE=$(echo "$CODE" | grep -o 'code=[A-Za-z0-9_-]*' | cut -d= -f2)
log "code extracted (length ${#CODE})"
shot 04-desktop-guest-verification-code

log "--- the code verifies against BEAN right now (end-to-end API check)"
VERIFY=$(curl -s -o /tmp/plp1-verify/verify.json -w "%{http_code}" "$API/api/learning/passport/verify?code=$CODE")
log "verify http=$VERIFY"
python3 - << PYEOF >> "$LOG" 2>&1
import json
d = json.load(open('/tmp/plp1-verify/verify.json'))
v = d.get('verification', {})
print('verify: integrity=%s passportHash=%s proofs=%s proofStatus=%s claimState=%s issuer=%s' % (
  v.get('integrityVerified'), (v.get('passportHash') or '')[:12], len(v.get('proofs', [])),
  (v.get('proofs') or [{}])[0].get('status'), (v.get('proofs') or [{}])[0].get('claimState'), v.get('issuer')))
PYEOF
log "privacy grep (must be empty):"
grep -cE "plp1-guest-0001|answersJson|correctIndex|tokenHash|guestId" /tmp/plp1-verify/verify.json >> "$LOG" 2>&1 || log "0 (clean)"

log "--- disable verification kills the code"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] button\")].find(b => b.textContent.includes('Disable verification'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 2
wait_text "stops working immediately" "disable notice" >/dev/null
shot 05-desktop-guest-disable-notice
DEAD=$(curl -s -o /dev/null -w "%{http_code}" "$API/api/learning/passport/verify?code=$CODE")
log "code after disable: http=$DEAD (expect 404)"

log "--- the honest how-it-works disclosure"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('How the passport works'))?.scrollIntoView({block:'center'}); 'ok'" >> "$LOG" 2>&1
sleep 1
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('How the passport works'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 1
shot 06-desktop-guest-how-it-works

log "--- live loop: record the fractions proof through the proofs UI, then the passport updates"
agent-browser eval "document.querySelector(\"[aria-label='Proofs of mastery']\")?.scrollIntoView({block:'start'}); 'ok'" >> "$LOG" 2>&1
sleep 2
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.includes('Record proof'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 3
wait_text "Proof recorded" "proof recorded notice" >/dev/null
shot 07-desktop-proofs-recorded
goto_passport
wait_text "Fractions" "the second claim entered the passport" >/dev/null
shot 08-desktop-guest-passport-updated

# ── Phase B: the CLAIMED learner (proof + credentials + honest exclusions) ────
set_identity "$CLAIMED"
goto_passport
wait_text "Foundations of Algebra" "the valid credential" >/dev/null
wait_text "Valid now" "credential validity badge" >/dev/null
shot 09-desktop-claimed-passport-records
p=$(agent-browser get text "[aria-label='Portable learning passport']" 2>/dev/null | head -c 1600)
log "claimed passport text: $p"

log "--- the excluded records are named and counted, never silently dropped"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('Not in the passport'))?.scrollIntoView({block:'center'}); 'ok'" >> "$LOG" 2>&1
sleep 1
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('Not in the passport'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 1
shot 10-desktop-claimed-excluded-details
p=$(agent-browser get text "[aria-label='Portable learning passport']" 2>/dev/null | grep -E "Revoked|expired" | head -4)
log "excluded rows visible: $p"

# ── Phase C: mobile 390 + keyboard ─────────────────────────────────────────────
agent-browser set viewport 390 844 >> "$LOG" 2>&1
goto_passport
shot 11-mobile-passport-section
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('Not in the passport'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 1
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Portable learning passport'] details summary\")].find(s => s.textContent.includes('How the passport works'))?.click(); 'ok'" >> "$LOG" 2>&1
sleep 1
shot 12-mobile-passport-disclosures

log "--- keyboard focus reaches the passport actions"
agent-browser set viewport 1440 900 >> "$LOG" 2>&1
goto_passport
agent-browser eval "document.querySelector(\"[aria-label='Portable learning passport'] button\")?.focus(); 'ok'" >> "$LOG" 2>&1
sleep 1
FOCUSED=$(agent-browser eval "document.activeElement?.textContent?.trim().slice(0,40) ?? 'none'" 2>>"$LOG" | tail -1)
log "focused element: $FOCUSED"
shot 13-desktop-keyboard-focus

# ── Phase D: API-level honesty checks on the standalone build ─────────────────
log "--- GET /api/learning/passport (claimed): no identity/internal ids over the wire"
curl -s "$API/api/learning/passport?guestId=$CLAIMED" -o /tmp/plp1-verify/owner.json
python3 - << PYEOF >> "$LOG" 2>&1
import json
d = json.load(open('/tmp/plp1-verify/owner.json'))
a = d['artifact']
print('owner view: format=%s proofs=%s credentials=%s excludedCreds=%s shared=%s' % (
  a['format'], a['body']['summary']['proofCount'], a['body']['summary']['credentialCount'],
  a['body']['summary']['excludedCredentials'], a['privacy']['shared']))
text = json.dumps(d)
bad = [s for s in ['plp1-claimed-0001', 'student-plp1-claimed', 'issuerOrganizationId', 'passwordHash', 'tokenHash', 'answersJson', 'correctIndex', '@example.invalid'] if s in text]
print('identity/secret grep:', bad if bad else 'CLEAN')
PYEOF

log "--- unknown verification code is an honest 404"
UNKNOWN=$(curl -s -o /dev/null -w "%{http_code}" "$API/api/learning/passport/verify?code=ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ")
log "unknown code: http=$UNKNOWN (expect 404)"

log "=== PLP-1 walkthrough complete ==="
pkill -f "bun server.js" 2>/dev/null || true
log "screenshots in $SHOTS"
