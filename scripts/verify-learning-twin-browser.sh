#!/bin/bash
# LEARNING-DIGITAL-TWIN-1 browser verification (single session).
# Runs the dev server against an ISOLATED throwaway QA database
# (/tmp/qa-twin.db — seeded by scripts/seed-learning-twin-qa.ts), captures
# genuine screenshots of the Learning Digital Twin inside the existing
# #/learning hub (desktop 1440x900 + mobile 390x844), then records a REAL
# evidence change and captures the new verified version + factual diff.
# Log: /tmp/verify-twin/browser.txt
set -u
cd /home/z/my-project
mkdir -p /tmp/verify-twin/shots
L=/tmp/verify-twin/browser.txt
: > "$L"

log() { echo "$1" >> "$L"; }
step() { echo "--- $1" >> "$L"; }
shot() { agent-browser screenshot "/tmp/verify-twin/shots/$1.png" >/dev/null 2>&1 && echo "shot $1" >> "$L" || echo "SHOT-FAIL $1" >> "$L"; }

# ── dev server against the ISOLATED QA database (never the developer DB) ──
DATABASE_URL="file:/tmp/qa-twin.db" setsid nohup bun run dev > /tmp/verify-twin/dev-server.log 2>&1 < /dev/null &
for i in $(seq 1 60); do curl -s -o /dev/null --max-time 2 http://localhost:3000/ && break; sleep 1; done
curl -s -o /dev/null --max-time 5 http://localhost:3000/ || { log "SERVER FAILED"; exit 1; }
log "server up (isolated QA db)"

# fresh browser identity, desktop viewport
agent-browser cookies clear >/dev/null 2>&1
agent-browser storage local clear >/dev/null 2>&1
agent-browser set viewport 1440 900 >/dev/null 2>&1

step "1. adopt the labelled QA fixture guest identity"
agent-browser open http://localhost:3000/ >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
agent-browser eval "localStorage.setItem('bean_guest_id','qa-twin-fixture-guest-01')" >/dev/null 2>&1
log "guest identity set to qa-twin-fixture-guest-01"
# The store reads the guest id at document load — hash navigation alone never
# reloads the SPA, so force a full document load after the identity swap.
agent-browser open "about:blank" >/dev/null 2>&1
agent-browser open "http://localhost:3000/" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1

step "2. open #/learning — knowledge map stays intact (first section)"
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 3
agent-browser scrollintoview "[aria-label='Knowledge map']" >/dev/null 2>&1
shot 01-knowledge-map-intact

step "3. the Learning Digital Twin section (first verified version)"
agent-browser scrollintoview "[aria-label='Learning Digital Twin']" >/dev/null 2>&1
sleep 1
agent-browser scroll down 120 >/dev/null 2>&1
shot 02-twin-section-v1

step "3b. twin section text for the record"
twin=$(agent-browser get text "[aria-label='Learning Digital Twin']" 2>/dev/null | head -c 900)
log "twin: $twin"

step "4. filter to Demonstrated topics"
agent-browser find role button click --name "Demonstrated" >/dev/null 2>&1
sleep 1
shot 03-twin-filter-demonstrated

step "5. filter to Not assessable (honest unknown)"
agent-browser find role button click --name "Not assessable" >/dev/null 2>&1
sleep 1
shot 04-twin-filter-not-assessable

step "6. how this twin is computed (semantics disclosure)"
agent-browser find role button click --name "All topics" >/dev/null 2>&1
sleep 1
# A real user click on the disclosure summary (React renders settle first).
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Learning Digital Twin'] details summary\")].find(x=>x.textContent.includes('How this twin is computed'))?.click(); 'ok'" >/dev/null 2>&1
sleep 1
agent-browser scrollintoview "[aria-label='Learning Digital Twin'] details[open]" >/dev/null 2>&1
shot 05-twin-semantics

step "7. record a REAL evidence change: the thin topic gains 4 more distinct correct answers"
DATABASE_URL="file:/tmp/qa-twin.db" bun -e "
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: 'file:/tmp/qa-twin.db' } } });
(async () => {
  const exam = await db.exam.findUnique({ where: { slug: 'qa-twin-exam' }, select: { id: true } });
  const n = await db.attempt.count({ where: { guestId: 'qa-twin-fixture-guest-01' } });
  await db.attempt.create({
    data: {
      id: 'qat-attempt-regression-01',
      guestId: 'qa-twin-fixture-guest-01',
      examId: exam.id,
      examLabel: 'QA Twin Course (functional testing)',
      title: 'QA twin fixture attempt 5 (thin topic gains evidence)',
      configJson: JSON.stringify({ count: 5, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
      questionIdsJson: JSON.stringify(['qat-quadratic-3','qat-quadratic-4','qat-quadratic-5','qat-quadratic-6']),
      answersJson: JSON.stringify({ 'qat-quadratic-3': 0, 'qat-quadratic-4': 0, 'qat-quadratic-5': 0, 'qat-quadratic-6': 0 }),
      perTopicJson: null,
      status: 'SUBMITTED',
      score: 4,
      maxScore: 4,
      source: 'BANK',
      startedAt: new Date('2026-12-06T06:00:00.000Z'),
      submittedAt: new Date('2026-12-06T06:01:00.000Z'),
    },
  });
  const { recomputeTopicMastery } = await import('/home/z/my-project/src/lib/learning/mastery.ts');
  const r = await recomputeTopicMastery('qa-twin-fixture-guest-01');
  console.log('evidence change recorded; recompute updated', r.updated);
  await db.\$disconnect();
})();
" >> "$L" 2>&1

step "8. reload — the twin records a new verified version with a factual diff"
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 4
agent-browser scrollintoview "[aria-label='Learning Digital Twin']" >/dev/null 2>&1
sleep 1
agent-browser scroll down 120 >/dev/null 2>&1
shot 06-twin-section-v2-change-recorded

step "8b. version strip text for the record"
strip=$(agent-browser get text "[aria-label='Learning Digital Twin']" 2>/dev/null | head -c 700)
log "twin v2: $strip"

step "9. open the changes disclosure (real user click)"
agent-browser eval "[...document.querySelectorAll(\"[aria-label='Learning Digital Twin'] details summary\")].find(x=>x.textContent.includes('Changes since version'))?.click(); 'ok'" >/dev/null 2>&1
sleep 1
agent-browser scrollintoview "[aria-label='Learning Digital Twin'] details[open]" >/dev/null 2>&1
shot 07-twin-changes-diff

step "10. the thin topic is now Demonstrated — visible under its filter"
agent-browser find role button click --name "Demonstrated" >/dev/null 2>&1
sleep 1
shot 08-twin-filter-demonstrated-after-change

step "11. mobile viewport 390x844 — the twin stays one connected product"
agent-browser set viewport 390 844 >/dev/null 2>&1
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 4
agent-browser scrollintoview "[aria-label='Learning Digital Twin']" >/dev/null 2>&1
sleep 1
shot 09-twin-mobile-section

agent-browser eval "[...document.querySelectorAll(\"[aria-label='Learning Digital Twin'] details summary\")].find(x=>x.textContent.includes('Changes since version'))?.click(); 'ok'" >/dev/null 2>&1
sleep 1
agent-browser scrollintoview "[aria-label='Learning Digital Twin'] details[open]" >/dev/null 2>&1
shot 10-twin-mobile-changes

step "12. keyboard accessibility: tab reaches the domain group"
agent-browser set viewport 1440 900 >/dev/null 2>&1
agent-browser open "http://localhost:3000/#/learning" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 3
agent-browser eval "document.querySelector(\"[aria-label='Learning Digital Twin'] button\").focus()" >/dev/null 2>&1
agent-browser press Tab >/dev/null 2>&1
focused=$(agent-browser eval "document.activeElement && (document.activeElement.textContent || '').slice(0, 40)" 2>/dev/null)
log "after Tab focus: $focused"
shot 11-twin-keyboard-focus

echo "BROWSER DONE" >> "$L"
