#!/bin/bash
# PROOF-OF-MASTERY-AND-ABILITY-1 browser verification (single session).
# Runs the dev server against an ISOLATED throwaway QA database
# (/tmp/qa-proof.db — seeded by scripts/seed-learning-proof-qa.ts), captures
# genuine screenshots of the Proofs of Mastery section inside the existing
# #/learning hub (desktop 1440x900 + mobile 390x844), exercises the real
# interactions (record a proof, enable the one-time verification link, the
# two-step revoke confirmation) and verifies the public verification endpoint
# end-to-end. The repo root is resolved from this script's own location so the
# verification always runs the milestone checkout.
# Log: /tmp/verify-proof/browser.txt
set -u
cd "$(dirname "$0")/.."
REPO="$(pwd)"
mkdir -p /tmp/verify-proof/shots
L=/tmp/verify-proof/browser.txt
: > "$L"

log() { echo "$1" >> "$L"; }
step() { echo "--- $1" >> "$L"; }
shot() { agent-browser screenshot "/tmp/verify-proof/shots/$1.png" >/dev/null 2>&1 && echo "shot $1" >> "$L" || echo "SHOT-FAIL $1" >> "$L"; }

# ── dev server against the ISOLATED QA database (never the developer DB) ──
DATABASE_URL="file:/tmp/qa-proof.db" setsid nohup bun run dev > /tmp/verify-proof/dev-server.log 2>&1 < /dev/null &
for i in $(seq 1 60); do curl -s -o /dev/null --max-time 2 http://localhost:3000/ && break; sleep 1; done
curl -s -o /dev/null --max-time 5 http://localhost:3000/ || { log "SERVER FAILED"; exit 1; }
log "server up (isolated QA db) from repo $REPO"

# fresh browser identity, desktop viewport
agent-browser cookies clear >/dev/null 2>&1
agent-browser storage local clear >/dev/null 2>&1
agent-browser set viewport 1440 900 >/dev/null 2>&1

step "1. adopt the labelled QA fixture guest identity"
agent-browser open http://localhost:3000/ >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
agent-browser eval "localStorage.setItem('bean_guest_id','qa-proof-fixture-guest-01')" >/dev/null 2>&1
log "guest identity set to qa-proof-fixture-guest-01"
# The store reads the guest id at document load — hash navigation alone never
# reloads the SPA, so force a full document load after the identity swap.
agent-browser open "about:blank" >/dev/null 2>&1
agent-browser open "http://localhost:3000/" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1

step "2. open #/learning — the Knowledge Map stays intact (first section)"
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 3
agent-browser scrollintoview "[aria-label='Knowledge map']" >/dev/null 2>&1
shot 01-knowledge-map-intact

step "3. the Proofs of Mastery section (can-prove + working-toward)"
agent-browser scrollintoview "[aria-label='Proofs of mastery']" >/dev/null 2>&1
sleep 1
agent-browser scroll down 120 >/dev/null 2>&1
shot 02-proofs-section-desktop

step "3b. proofs section text for the record"
p=$(agent-browser get text "[aria-label='Proofs of mastery']" 2>/dev/null | head -c 1000)
log "proofs: $p"

step "4. the issued proofs list (active record + fingerprint + privacy state)"
agent-browser scrollintoview "text=Issued proofs" >/dev/null 2>&1
sleep 1
agent-browser eval "document.querySelector(\"[aria-label='Proofs of mastery']\")?.scrollIntoView({block:'end'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 03-proofs-issued-active

step "5. the eligible-but-unissued topic shows its Record proof affordance (fractions)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.includes('Record proof'))?.scrollIntoView({block:'center'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 04-proofs-record-affordance

step "6. working toward it — the thin topic's specific missing requirement"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] h3\")].find(h => h.textContent.includes('Working toward it'))?.scrollIntoView({block:'center'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 05-proofs-working-toward

step "7. record the SECOND proof through the real UI (fractions — genuine click)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.includes('Record proof'))?.click(); 'ok'" >/dev/null 2>&1
sleep 4
agent-browser eval "document.querySelector(\"[aria-label='Proofs of mastery']\")?.scrollIntoView({block:'end'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 06-proofs-second-recorded
second=$(agent-browser get text "[aria-label='Proofs of mastery']" 2>/dev/null | grep -c "Active proof recorded")
log "active-proof chips after recording: $second"

step "8. enable the one-time verification link (explicit consent, genuine click)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.includes('Enable verification link'))?.click(); 'ok'" >/dev/null 2>&1
sleep 4
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] div\")].find(d => d.getAttribute('aria-label') === 'Verification link')?.scrollIntoView({block:'center'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 07-proofs-share-link-once
link=$(agent-browser get text "[aria-label='Verification link']" 2>/dev/null | head -c 400)
log "verification link disclosure: $link"
CODE=$(agent-browser get text "[aria-label='Verification link']" 2>/dev/null | grep -o 'code=[A-Za-z0-9_-]*' | head -1 | cut -d= -f2)

step "9. the public verification endpoint answers with minimal facts (end-to-end)"
if [ -n "${CODE:-}" ]; then
  curl -s -D /tmp/verify-proof/verify-headers.txt "http://localhost:3000/api/learning/proofs/verify?code=$CODE" > /tmp/verify-proof/verify-body.json
  log "verify HTTP headers:"; head -c 400 /tmp/verify-proof/verify-headers.txt >> "$L"
  log "verify body (truncated):"; head -c 700 /tmp/verify-proof/verify-body.json >> "$L"
  grep -qi "cache-control: no-store" /tmp/verify-proof/verify-headers.txt && log "no-store header confirmed" || log "NO-STORE MISSING"
else
  log "VERIFY-SKIP: link code not captured"
fi

step "10. how proofs work (semantics disclosure, genuine click)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] details summary\")].find(x => x.textContent.includes('How proofs work'))?.click(); 'ok'" >/dev/null 2>&1
sleep 1
agent-browser scrollintoview "[aria-label='Proofs of mastery'] details[open]" >/dev/null 2>&1
shot 08-proofs-semantics

step "11. the two-step revoke confirmation (Confirm revoke appears, not clicked)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.trim() === 'Revoke')?.click(); 'ok'" >/dev/null 2>&1
sleep 1
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.includes('Confirm revoke'))?.scrollIntoView({block:'center'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 09-proofs-revoke-confirm
# step back — do NOT revoke the fixture proof
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Proofs of mastery'] button\")].find(b => b.textContent.trim() === 'Revoke')?.click(); 'ok'" >/dev/null 2>&1
sleep 1

step "12. mobile viewport 390x844 — the proofs section stays one connected product"
agent-browser set viewport 390 844 >/dev/null 2>&1
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 4
agent-browser scrollintoview "[aria-label='Proofs of mastery']" >/dev/null 2>&1
sleep 1
shot 10-proofs-mobile-section
agent-browser eval "document.querySelector(\"[aria-label='Proofs of mastery']\")?.scrollIntoView({block:'end'}); 'ok'" >/dev/null 2>&1
sleep 1
shot 11-proofs-mobile-issued

step "13. keyboard accessibility: focus reaches the domain group"
agent-browser set viewport 1440 900 >/dev/null 2>&1
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 3
agent-browser eval "document.querySelector(\"[aria-label='Proofs of mastery'] button\").focus()" >/dev/null 2>&1
agent-browser press Tab >/dev/null 2>&1
focused=$(agent-browser eval "document.activeElement && (document.activeElement.textContent || '').slice(0, 40)" 2>/dev/null)
log "after Tab focus: $focused"
shot 12-proofs-keyboard-focus

echo "BROWSER DONE" >> "$L"
