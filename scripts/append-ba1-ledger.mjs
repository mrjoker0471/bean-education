// append-ba1-ledger.mjs — one-shot records tool for the BA-1 ledger append
// (the same pattern as append-ii1-ledger.mjs). Appends ledger entry #49 for
// bean-anywhere-1 with the honest PR_OPEN status.
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'docs/milestone-ledger.json'
const ledger = JSON.parse(readFileSync(path, 'utf8'))

if (ledger.milestones.some(m => m.id === 'bean-anywhere-1')) {
  console.log('entry already present — nothing to do')
  process.exit(0)
}

const entry = {
  id: 'bean-anywhere-1',
  status: 'PR_OPEN',
  title: 'BEAN ANYWHERE 1 — roadmap capability #9 ("the graph and practice experiences on low-bandwidth and offline-first paths, keeping the same honesty semantics"), delivered as ONE complete end-to-end vertical slice AFTER the mandatory pre-implementation audit (docs/BEAN-ANYWHERE-1-AUDIT.md committed at 14ab732 BEFORE any application code on the verified base 8b831d7: source-level findings with exact paths/symbols across the app shell (single-route SPA, hash routing, no loading/error boundaries), PWA/service-worker/manifest DEFINITIVELY MISSING, cache-policy census (83/271 routes headed, 91 GET unheaded, live-probed), the full browser-storage inventory (4 localStorage keys + 1 sessionStorage key, zero IndexedDB/CacheStorage/offline handling), graph/practice/entitlement (VERIFIED-only selection, runner never ships correctIndex, exam-lock masking), the attempt pipeline (server-only scoring, duplicate:true idempotency, Attempt has zero unique constraints — disclosed, not widened), mastery/twin/proof truth contracts, guest/claim/export/deletion/consent; 31-row gap matrix in five classes; connected+offline data-flow diagrams with invariants; safe/constrained/never cache classification; sync-integrity analysis (duplicates/stale/entitlement/account-change/interrupted); 13-row threat table; 10 explicit non-goals; reasoned slice rejection of a service-worker shell (shared-cache risk + empty-shell value) and offline content packs (no content versioning, no licensing model, exam-lock masking would be defeated)). The chosen slice: the NETWORK-RESILIENT LEARNING AND PRACTICE LOOP over the existing bank-practice runner — (1) identity-bound local draft store src/lib/offline/attempt-draft.ts: schema-versioned localStorage mirror keyed bean_attempt_drafts_v1_<guestId> (per-identity key = no cross-account read or inheritance), bounded MAX_DRAFTS_PER_GUEST=3 with insert-then-prune, expiry from the server-provided endsAt+grace+pruning buffer, session-only in-memory fallback when storage is unavailable, holds ONLY what GET /api/attempts/[id] served (structurally no correctIndex/explanation — test-pinned), never tokens/mastery/scores; (2) safe reconciliation src/lib/offline/flush.ts: pending-submit-first ordering, single-flight guard per attempt, conservative isLikelyNetworkError classification (TypeError/Load failed/Failed to fetch/offline signal = network failure keeps work PENDING; any HTTP-status error = a server verdict → rejection that PRESERVES the payload with the honest reason), duplicate:true adopted as an idempotent success (no second server attempt), reconnect driven ONLY by the platform online event — no timers, no polling, no background sync, no service worker; (3) runner integration test-runner-view.tsx: the mirror is kept warm on every connected load (the explicit offline-prep moment), an offline GET failure restores the identity-bound mirror under a truthful banner with a user-gated Refresh-from-server (server truth re-fetch never overwrites unsynced answers), autosave failures are no longer silently dropped (honest "Saved on this device — not yet synced" chip), a network-failed submission is retained verbatim as PENDING_SUBMISSION ("not yet a recorded result; only the server can accept it") with a Send-now retry, a server rejection is surfaced with the reason while the answers are preserved, the client clock remains offset-derived from the server anchors (no local-clock trust), zero client scoring added, and the existing exam-lock masking + visual identity are untouched. LEARNING-TRUTH RULES enforced and test-pinned: no mastery/proof/scoring from offline client state (the flush module is pinned free of any mastery/evidence/proof identifier), only the SERVER accepting the submission clears the draft, offline responses stay PENDING until the authoritative server accepts them, the server re-validates identity (attempt.guestId), status/timing, question membership and option validity at sync (server contracts unchanged — zero server-side changes, zero schema/migration changes, zero new dependencies, no paid services). PRIVACY/SECURITY: no session tokens or secrets in browser storage (test-pinned), no shared caches introduced (no SW, no Cache Storage), drafts keyed per guest identity so one account can never read or inherit another identity\'s pending work, no third-party services, no telemetry.',
  branch: 'feat/bean-anywhere-1',
  baseMainSha: '8b831d74b1853218127d4717549d5e4bbe027670',
  commits: [
    '14ab732993456ab9edfb536b823cd2788cf087e8',
    'd606e3852be0947e6c85f5a0b414bb631fffc3b7',
  ],
  commitNotes: [
    '14ab732 = the mandatory pre-code audit (docs/BEAN-ANYWHERE-1-AUDIT.md) — committed BEFORE any application code, the BFP-1/II-1 audit-first precedent',
    'd606e38 = the implementation (offline draft store + flush module + runner integration + 32 new tests in 3 files + the QA fixture seeder + the three reproducible walkthrough scripts + 12 genuine browser screenshots)',
  ],
  remoteFeatureSha: 'd606e3852be0947e6c85f5a0b414bb631fffc3b7',
  pushVerifiedAt: '2026-12-08 (git ls-remote independently verified byte-exact after the push: the explicit HEAD:refs/heads/feat/bean-anywhere-1 refspec push created the remote branch directly at d606e38 on top of the pre-push fetch-verified main 8b831d7 — ordinary non-force fast-forward only, history never rewritten; the records push below is verified the same way)',
  finalMainSha: null,
  syncStatus: 'AHEAD_ONLY',
  syncNote: 'the documented normal state for an OPEN implementation PR (the BFP-1/II-1 PR_OPEN precedent) — the branch carries the milestone commits ahead of main; synchronization to main happens by the owner merge, then branch reconciliation per the established closeout pattern',
  pr: {
    number: 105,
    state: 'OPEN',
    url: 'https://github.com/mrjoker0471/bean-education/pull/105',
    headSha: 'd606e3852be0947e6c85f5a0b414bb631fffc3b7',
    baseSha: '8b831d74b1853218127d4717549d5e4bbe027670',
    ciAtCreation: 'both head runs verified SUCCESS to completion on the exact PR head d606e38: push 47979126457 + pull_request 47979192385 (gh API, exact head SHA d606e3852be0947e6c85f5a0b414bb631fffc3b7)',
    mergedAt: null,
    mergedBy: null,
    mergeCommitSha: null,
    note: 'exactly ONE implementation PR #105, created by the automation and left OPEN/UNMERGED for owner approval (the automation never merges); zero other PRs open at creation (census verified in Phase 0 and re-checked at PR creation)',
  },
  ci: [
    {
      runId: '47979126457',
      conclusion: 'SUCCESS',
      subject: 'push event on the implementation head d606e3852be0947e6c85f5a0b414bb631fffc3b7 — verified to completion via gh API',
    },
    {
      runId: '47979192385',
      conclusion: 'SUCCESS',
      subject: 'pull_request event on PR #105 head d606e3852be0947e6c85f5a0b414bb631fffc3b7 — verified to completion via gh API',
    },
  ],
  evidence: {
    tests: 'full regression bun test --isolate 3000 pass / 0 fail across 204 files (includes 32 new BA-1 tests: offline-attempt-draft — roundtrip persistence, identity binding + tampered-guestId refusal, schema-version rejection, expiry + cap pruning with insert-then-prune, honest dirty-state helpers, server-anchor-only clock, answer-key absence in raw storage, no-secrets pin, storage-unavailable fallback; offline-flush — verbatim payload replay, duplicate:true idempotent success, network failure keeps work PENDING, server rejection preserves the payload with the honest reason, identity mismatch refused without network, autosave reconciliation, honest network-vs-server classification incl. navigator.onLine, single-flight concurrent guard, reconnect subscription shape; offline-runner-truth source pins — no client scoring, server-only acceptance clears the draft, offline restore identity-bound, reconnect the ONLY automatic trigger (exactly one setInterval = the pre-existing exam clock), autosave failures surface honestly, flush module derives nothing)',
    lint: 'bun run lint exit 0 (after every implementation edit)',
    tsc: 'bunx tsc --noEmit exit 0 (after every implementation edit)',
    build: 'bun run build exit 0 (production standalone build, re-run after the reconciliation-guard fix)',
    migration: 'NONE REQUIRED — zero schema changes, zero migrations (the slice is client-side only by deliberate audit-driven design); the Phase-0 empty-DB property is untouched and CI still proves the full 39-migration chain on a fresh SQLite database every run',
    browser: '12 genuine screenshots (desktop 1440×900 + mobile 390×844, docs/screenshots/bean-anywhere-1/) captured by scripts/ba1-walkthrough-browser.sh + ba1-flush-continuation.sh + ba1-loadtime-pass.sh against the PRODUCTION standalone server on the disposable /tmp/ba1-qa.db with clearly-labelled QA fixtures (scripts/seed-bean-anywhere-qa.ts — 6 VERIFIED fixture questions, safe-to-delete): 01 connected runner, 02 answers + mirror verified in localStorage (DRAFT-OK evidence), 03 offline-restore banner after the server process was killed mid-session (SPA-hash navigation only, no reload — no service worker exists, the disclosed scope boundary), 04 offline answering with the honest not-yet-synced chip, 05 pending-submission banner "not yet a recorded result", 06 pending-state persistence (first-pass flush click raced the CLI text search — captured between 05 and the deterministic re-drive), 07-08 mobile connected/offline, 09 keyboard focus, 10 mobile Send-now flush → SERVER-scored result (0/6 honest verdict, no client inflation), 12 pending before reconnect, 13 load-time reconciliation → server-accepted result 2/6 33% (Correct 2 / Wrong 2 / Skipped 2, EMPTY-AFTER-ACCEPT draft hygiene, idempotent re-entry redirect evidence logged)',
    disclosures: [
      'REAL BUG FOUND AND FIXED during the browser walkthrough (disclosed in the implementation commit): the retry guards originally keyed on the chip state (netSyncStateRef) and returned early when the connected-load path invoked them before any chip state existed — re-keyed onto the draft (the source of truth) for both retryPendingSubmit and flushLocalOnly; the fix is covered by the walkthrough evidence (the load-time reconciliation pass reproduced the exact scenario end-to-end).',
      'The first walkthrough pass captured every offline phase but the flush click raced the agent-browser CLI text search; screenshot 06 documents the pending state persisting correctly at that moment, and the deterministic re-drive (eval-based clicks) produced the flush evidence in 10 and 13.',
      'The second /api/tests/start call in the first pass RESUMED the still-IN_PROGRESS first attempt (resume-by-title contract) rather than creating a second attempt — the walkthrough evidence therefore reflects one genuine attempt per phase; the final load-time pass used a fresh guest identity (ba1-guest-0002) and a genuinely new attempt.',
      '"Offline from initial load" is honestly OUT OF SCOPE for BA-1 (no service worker): the walkthrough simulates interruption AFTER the SPA has loaded (server process killed mid-session) — exactly the connection-lost-mid-session condition the slice targets; a fresh visit while offline cannot load any SPA without a SW shell, which the audit deliberately deferred (§10).',
      'Pre-existing hardening gaps recorded in the audit and NOT bundled into this milestone (scope discipline): Attempt table has zero unique constraints (duplicate-submit protection is the non-transactional status check — BA-1 does not widen it: flush is single-flight and sequential), no rate limit/sameOrigin on the legacy attempt routes, no guest-identity rotation at sign-out, DELETE /api/account unauthenticated bearer, 91 GET routes without Cache-Control. These belong to a future hardening milestone with the owner\'s authorization.',
    ],
  },
  statusNote: 'PUBLISHED_AWAITING_OWNER_MERGE — exactly one implementation PR (#105) OPEN/UNMERGED; the automation never merges; the owner controls the merge; after the merge the established terminal-closeout pattern follows (post-merge main CI verification, ledger status PR_OPEN → COMPLETE, branch reconciliation round, fresh gate at the integrated state, durable checkpoint).',
  checkpoint: null,
  preMergeGate: null,
  disclosedSessionFacts: 'The durable credential chain was used without re-authentication (bean-auth-status: ACTIVE, identity mrjoker0471, push true; the persistent token at /home/z/.config/bean-git/gh-token was bridged into gh via BEAN_GITHUB_TOKEN_FILE and never printed or stored in any repo file). A stale walkthrough server from the previous II-1 session (started 2026-12-08 00:57) was found holding port 3100 during the first walkthrough run — identified via ps, killed, and the walkthrough script\'s pkill pattern corrected (bun server.js); the first run\'s "Topic not found" error was this stale-server artifact, not an application defect, and every subsequent run used the correct disposable DB. No force-push, no reset, no rebase, no history rewrite anywhere in this milestone.',
}

ledger.milestones.push(entry)
writeFileSync(path, JSON.stringify(ledger, null, 2))
console.log(`appended entry #${ledger.milestones.length}: ${entry.id} (${entry.status})`)
