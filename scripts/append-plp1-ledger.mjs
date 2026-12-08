// ─── One-shot records tool: append PLP-1 milestone ledger entry #50 ────────────
// The append-ba1-ledger.mjs pattern: appends the honest PR_OPEN interim entry
// for portable-learning-passport-1, updates the CI5 baseline pin 49 → 50 in the
// SAME commit, and preserves every prior entry untouched (append-only).
// Run: bun scripts/append-plp1-ledger.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const PATH = 'docs/milestone-ledger.json'
const ledger = JSON.parse(readFileSync(PATH, 'utf8'))

const IMPL = '80e92b18945bcb6c1c9357341d9b8624da3ad909'
const AUDIT = '37411369f1f6057b47ab08a089eeb9cd723e1c75'
const BASE = '903163fdfe8e1000835fb60995cc8ea04b7d857c'

if (ledger.milestones.some(m => m.id === 'portable-learning-passport-1')) {
  console.log('entry already appended — nothing to do (idempotent)')
  process.exit(0)
}

const entry = {
  id: 'portable-learning-passport-1',
  status: 'PR_OPEN',
  title: 'PORTABLE LEARNING PASSPORT 1 — roadmap capability #10 ("the learner-owned export of mastery, credentials and evidence history (privacy export → verifiable portable format), under the learner\'s control end-to-end"), delivered as ONE complete end-to-end vertical slice AFTER the mandatory pre-implementation audit (docs/PORTABLE-LEARNING-PASSPORT-1-AUDIT.md committed at 3741136 BEFORE any application code on the verified base 903163f = live origin/main byte-exact at kickoff; all 11 Phase-0 predecessor gates verified PASS this session: origin/main 903163f ls-remote byte-exact, BA-1 ledger #49 COMPLETE, CP-38 durable evidence sha256 eb76300a8502340a92b3beb44a2b703aac48171ee5ba813bfa3a9cebcf7a68ca re-verified byte-exact + git bundle verify PASS + restore drill + fsck --strict recorded PASS, gate --gate bean-anywhere-1 VERDICT PASS exit 0 with ZERO manual items (gh machine-verified via the durable toolkit shim), CI 47987753270 + newest main run 47987512781 both SUCCESS on the exact terminal SHA with no newer main runs, PR #105 MERGED (mergedBy mrjoker0471, mergeCommit 116b402 — the mrjoker47 question resolved: GitHub reports mrjoker0471), zero open PRs, remote census 69/69 heads exactly at 903163f, next ledger number identified as #50 by inspecting the live file, daily progress Job 565451 verified ACTIVE and untouched with no new scheduled job created). Audit content: source-level findings with exact paths/symbols/line references across bean-export-v2 (44-read signed-in privacy export incl. proofs/twin/mastery/credentials/consents, verifyTokenHash never selected, email+chats+correctIndex correctly private-only), the bean-proof-v1 system (immutable claim, canonicalJson sha256-canonical-json-v1, PROOF_RULE_V1 deterministic eligibility, unique activeKey one-ACTIVE-per-node, one-time share code hash-stored, public-by-token read-only verification with honest current-truth, 60-day cadence), the CareerCredential system (issuer-org staff only in BEAN-verified non-EMPLOYER orgs, dual-audit events, permanent revocation, NO stored EXPIRED status — expiry must be derived at read time, NO out-of-session verification, NO issuer signature, learner self-issue impossible), ownership/consent/lifecycle (fail-closed assertLearningOwner, claim never overwrites, guestId never rewritten, UNDER_18 registration refused DPDP §9), 34-row gap matrix, data-flow diagrams with the no-claim-mutation invariant, privacy classification, 12-row threat analysis, cryptographic design review (integrity reuse verbatim; authenticity honestly issuer-only; signing explicitly out of scope — no home-grown scheme), external standards assessment (W3C VC 2.0 Recommendation 2024-05-15, OB 3.0, CLR 2.0, xAPI 1.0.3/IEEE 9274, Caliper, EDC-L — all rejected honestly; versioned bean-passport-v1 with disclosed limits), minor-safeguarding analysis, reasoned selection of ONE vertical slice, 12 explicit non-goals). The chosen slice: the LEARNER PASSPORT V1 — assemble/understand/download/share-gate/verify in the existing Learning hub — (1) bean-passport-v1 artifact: deterministic schema-versioned assembly (PASSPORT_SCHEMA_VERSION=1, sha256-canonical-json-v1 over the canonical body via the twin/proof canonicalJson recipe; generatedAt + privacy flags outside the hash) of ALREADY-EXISTING records — ACTIVE proof claims referenced verbatim from bean-proof-v1 (claim integrity re-verified via claimContentHash; CURRENT engine output re-checked against the documented rule with the pinned MIN_EVIDENCE_QUESTIONS/STRONG_THRESHOLD constants — no new thresholds, no new proof kinds, no re-scoring) plus currently-valid institution credentials (stored ISSUED + expiry-derived ACTIVE/EXPIRED/REVOKED via deriveCredentialState — expiry is a derived current fact, never a stored rewrite) for a claimed learner resolved through the existing claimedStudentIdFor (guests get proofs-only passports with the honest note); excluded records named+reasoned+counted (REVOKED_OR_SUPERSEDED / INTEGRITY_FAILED / NODE_UNRESOLVED / CURRENT_STATE_NOT_STRONG / CURRENT_EVIDENCE_INSUFFICIENT / REVOKED / EXPIRED) — never silently dropped, never presented as achievements; honesty disclosures INSIDE the hashed body (snapshot/no-signature/no-external-standard/no-identity/claw-back) so tampering cannot drop them; pseudonymous passport-salted learner ref bpp_ (distinct salt from the proof learnerRef — no cross-artifact correlation); id-free credential fingerprints (sha256 over display facts) for verifier matching; NO identity, NO attempts, NO answers, NO internal ids (issuerOrganizationId/topicRefId/studentId), NO account-export payload, NO secrets anywhere — test-pinned at engine/service/route/wire levels; (2) four routes with the established contract (assertLearningOwner fail-closed 503/403, sameOrigin, rateLimited, no-store): GET /api/learning/passport (owner view: artifact + per-record why-qualifies facts + exclusions + share state without secrets), GET /api/learning/passport/download (attachment bean-passport-v1.json — a privacy right that creates NO share state, browser-evidence-pinned share rows stayed 0), POST /api/learning/passport/share (explicit consent; one-time 256-bit base64url code returned exactly once; only its sha256 hash stored; rotation kills the previous code; disable kills immediately), GET /api/learning/passport/verify (public-by-token, STRICTLY READ-ONLY — never recomputes mastery, never writes, row-count-pinned; rate-limited 30/5min per code hash; reports CURRENT per-record facts INCLUDING records outside the current assembly so a held artifact\'s revoked/superseded/expired entries are detected, never hidden; unreadable claims reported honestly via the structural fallback); (3) ONE additive migration 20261212100000_portable_learning_passport_1 (LearningPassportShare: id, guestId UNIQUE, studentId?, tokenHash?, sharedAt?, timestamps — consent state only, no passport content, no identity fields; tokenHash lookup index), additive-only, fresh-db migrate-deploy tested + existing-data preservation proven + prisma migrate diff --exit-code drift gate clean; share row joins the guest→account claim (studentId stamped, guestId never rewritten — claim-guest updateMany), the account-delete flow (guestIds captured BEFORE proof deletion inside the transaction) and the guest purge flow (deleteMany by guestId); (4) PassportSection UI in the Learning hub below Proofs of Mastery (learning-passport.tsx + learning-view.tsx mount): what qualifies and why, who issued each credential + BEAN org verification status truthfully attributed to BEAN, currently-demonstrated/regressed states, the three verification questions (integrity offline / authenticity + current truth online only), snapshot-vs-live, what sharing exposes, what revocation can and cannot achieve, excluded records named+counted in a details disclosure, honest guest note (credentials require an account), download, one-time code display, enable/disable; mobile 44px touch targets, bounded max-h-96 scroll areas, polite aria-live region, explicit section labeling; (5) OPS-2 migration-count pins honestly updated 39→40 with the dated comment (the SU1 44→45 / TIS-1 45→46 / BFP-1 / II-1 honest-pin-update pattern); ci5-baseline-audit pin honestly updated 49→50 in the SAME commit as this append (the documented convention); (6) tests: 5 new files / 59 tests (core 17 — canonical hashing + key-order independence + tamper detection incl. disclosures, salted pseudonyms, id-free fingerprints, derived states with expiry honesty, rule mirror, format honesty; service 12 on real isolated Prisma+SQLite — inclusion exactness incl. thin-evidence refusal, cross-time hash determinism, privacy pins, credential lifecycle incl. post-generation revocation surfacing, CURRENT_STATE_NOT_STRONG exclusion after a real regression attempt, INTEGRITY_FAILED exclusion, one-time code rotation/disable, read-only verification row-count proof, cross-learner isolation, claim/deletion lifecycle; routes 13 — validation, foreign-claimant 403 with zero reads after the failed check, fail-closed 503, attachment+no-store headers, consent gating + rotation, share 20/min + verify 30/5min rate limits, wire-level privacy greps; a11y 7 + source pins; migration 5) — full suite 3059 pass / 0 fail across 209 files (was 3000/204), lint 0 + tsc 0 + production build clean; (7) browser evidence: 13 genuine screenshots docs/screenshots/portable-learning-passport-1/ via scripts/plp1-walkthrough-browser.sh against the PRODUCTION standalone server on the disposable /tmp/plp1-qa.db with clearly-labelled QA fixtures (scripts/seed-portable-passport-qa.ts, VERIFIED fixture questions, safe to delete) — guest passport + honest credentials note 01-02, download notice 03 (share rows stayed 0), one-time verification code 04, disable notice 05, how-it-works 06, live Record-proof→passport-update loop 07-08, claimed learner\'s valid credential + issuer facts 09, excluded revoked/expired named+reasoned 10, mobile 390 11-12, keyboard focus 13; end-to-end API checks on the standalone build: verify 200 integrityVerified=true ACTIVE DEMONSTRATED issuer BEAN Education, privacy grep CLEAN, code after disable 404, unknown code 404, owner view exclusions [REVOKED 1, EXPIRED 1]; disclosed: one walkthrough grep MISS was case-sensitivity in the walkthrough\'s own needle (the capitalized text renders and is visible in shots 01-02) — UI unaffected. PRIVACY/SECURITY: the passport is private by default; downloading is not sharing; no LLM-generated mastery; no invented evidence; client-trusted status impossible (verification is server-side); no ability to modify an issued claim while preserving its integrity claim; authenticity/integrity/current-truth kept visibly separate; no compliance claim with any external standard; no paid services, no new dependencies, no telemetry, no public directory.',
  branch: 'feat/portable-learning-passport-1',
  baseMainSha: BASE,
  commits: [AUDIT, IMPL],
  commitNotes: [
    '3741136 = the mandatory pre-implementation audit (audit-first precedent: committed BEFORE any application code; docs-only)',
    `${IMPL.slice(0, 7)} = the implementation (schema additive migration + dto + pure engine + service + 4 routes + UI section + api client + lifecycle joins + 59 new tests + 13 browser screenshots + the honest ops2 39→40 pin update)`,
  ],
  remoteFeatureSha: IMPL,
  pushVerifiedAt: new Date().toISOString(),
  finalMainSha: null,
  syncStatus: 'AHEAD_ONLY',
  syncNote: 'the documented normal state for an OPEN implementation PR (the BFP-1/II-1/BA-1 PR_OPEN precedent) — the branch carries the milestone commits ahead of main; synchronization to main happens by the owner merge; the records commit that carries this ledger entry rides the same PR (the BA-1 d12a69f pattern) and its SHA + records-head CI are appended at closeout',
  pr: {
    number: 106,
    state: 'OPEN',
    url: 'https://github.com/mrjoker0471/bean-education/pull/106',
    headSha: IMPL,
    baseSha: BASE,
    ciAtCreation: 'both head runs verified SUCCESS to completion on the exact PR head 80e92b18945bcb6c1c9357341d9b8624da3ad909 via gh API: push 47998033663 + pull_request 47998089563; exactly ONE implementation PR #106, created by the automation and left OPEN/UNMERGED for owner approval (the automation never merges); zero other PRs open at creation (census verified in Phase 0 and re-checked at PR creation)',
    mergedAt: null,
    mergedBy: null,
    mergeCommitSha: null,
    note: 'LEFT OPEN AND UNMERGED for owner review — Portable Learning Passport #11 (Education Research Intelligence) NOT started; no new scheduled job, existing daily progress workflow untouched',
  },
  ci: [
    {
      runId: '47998033663',
      conclusion: 'SUCCESS',
      subject: 'push event on the implementation head 80e92b18945bcb6c1c9357341d9b8624da3ad909 — verified to completion via gh API',
    },
    {
      runId: '47998089563',
      conclusion: 'SUCCESS',
      subject: 'pull_request event on PR #106 head 80e92b18945bcb6c1c9357341d9b8624da3ad909 — verified to completion via gh API',
    },
  ],
  evidence: {
    audit: 'docs/PORTABLE-LEARNING-PASSPORT-1-AUDIT.md (committed at 3741136 BEFORE any application code)',
    record: 'docs/PORTABLE-LEARNING-PASSPORT-1.md (implementation record: files, compliance rules, migration proof, test totals, browser evidence, security/privacy, limitations)',
    screenshots: 'docs/screenshots/portable-learning-passport-1/ — 13 genuine production-standalone screenshots (disposable /tmp/plp1-qa.db, clearly-labelled QA fixtures scripts/seed-portable-passport-qa.ts)',
    tests: 'full regression bun test --isolate 3059 pass / 0 fail across 209 files (includes the 59 new PLP-1 tests), bun run lint 0, bunx tsc --noEmit 0, bun run build clean, prisma migrate deploy clean + migrate diff --exit-code drift gate 0',
    browserApi: 'verify endpoint 200 integrityVerified=true / ACTIVE / DEMONSTRATED / issuer BEAN Education; privacy grep CLEAN (no guestId/studentId/tokenHash/answers/correctIndex/email); code after disable 404; unknown code 404; owner view exclusions [REVOKED 1, EXPIRED 1]; download created zero share rows',
    standards: 'audit §11: W3C VC 2.0 (Recommendation 2024-05-15), OB 3.0, CLR 2.0, xAPI 1.0.3/IEEE 9274.1.1-2023, Caliper 1.1/1.2, EDC-L assessed — none claimable without issuer-signing infrastructure; bean-passport-v1 carries the no-compliance disclosure verbatim inside the hashed body',
  },
  statusNote: 'honest PR_OPEN interim state (the BA-1 #49 precedent): the artifact schema version is bean-passport-v1 (1); the records commit carrying this entry rides PR #106 and its own SHA + records-head CI runs are appended at closeout; finalMainSha stays null until the owner merge produces one; OWNER MERGED / POST-MERGE CI / LEDGER COMPLETE / CHECKPOINT TERMINAL / BRANCH RECONCILIATION / FINAL GATE deliberately PENDING the owner merge',
  checkpoint: {
    cp: 'CP-39 (authoritative feature-head bundle at the PLP-1 records head, created immediately after the records push following the CP-37 precedent; recorded in the append-only MANIFEST with sha256, bundle verify, restore drill and fsck --strict evidence)',
    file: 'portable-learning-passport-1-records-<records-sha7>.bundle',
    sha256: 'recorded in the durable MANIFEST immediately after the records push',
    refs: 'main (903163f = origin/main byte-exact pre-merge) + feat/portable-learning-passport-1 (the records head)',
    verified: 'git bundle verify + restore drill reproducing the records HEAD byte-for-byte + git fsck --strict, all recorded in the durable MANIFEST immediately after the push',
  },
  preMergeGate: {
    command: 'bun scripts/branch-health.mjs --gate portable-learning-passport-1 (run after the records push; output recorded in the durable CP-39 MANIFEST entry per the CP-37 precedent)',
    verdict: 'recorded post-hoc in the MANIFEST (expected: FAIL on exactly the 2 owner-controlled requirements — ledger PR_OPEN + PR #106 open — with zero manual items, the documented pre-merge pattern)',
    clean: 'every machine-checkable requirement except the 2 owner-controlled ones must pass (commits published byte-exact, no stranded claimed commits, ahead-only correctly classified as ordinary in-flight work)',
    note: 'the terminal PASS gate happens post-merge at the integrated state per the BFP-1/II-1/BA-1 documented pattern',
  },
  disclosedSessionFacts: [
    'sandbox reset removed the worktree/gh install again; the durable toolkit at /home/sync survived and the credential chain was ACTIVE without re-auth (gh-wrapper.sh bridges the durable token; a PATH shim /tmp/gh-shim made gh available to the branch-health gate so the BA-1 terminal gate ran with ZERO manual items)',
    'dependencies were re-installed via bun install (bun.lock respected, 895 packages) before the battery; the dev QA DB (file:./db/custom.db resolved from the schema dir) received the additive migration via prisma migrate deploy',
    'all live GitHub facts re-fetched before acting per the kickoff; main never advanced during the session (903163f byte-exact at branch creation and at PR creation)',
    'the fixture/test fixes during development (fixture seeding order, IDENTICAL_ACTIVE reuse in the integrity test, BigInt PRAGMA unique flag, a11y comment-stripping) are ordinary red-green development, all disclosed in the final green state',
    'no new scheduled job was created; the existing daily progress workflow (Job 565451) is preserved untouched; Education Research Intelligence (#11) NOT started',
  ],
}

ledger.milestones.push(entry)

// The CI5 baseline pin lives in tests/unit/ci5-baseline-audit.test.ts and is
// honestly updated 49 → 50 in the SAME commit as this append.
const PIN = 'tests/unit/ci5-baseline-audit.test.ts'
let pin = readFileSync(PIN, 'utf8')
if (!pin.includes('toBe(49)')) {
  console.error('CI5 baseline pin not in the expected state (expected toBe(49)) — aborting without writing')
  process.exit(1)
}
pin = pin.replace('toBe(49)', 'toBe(50)')
writeFileSync(PIN, pin)

writeFileSync(PATH, JSON.stringify(ledger, null, 2) + '\n')
console.log(`appended entry #${ledger.milestones.length}: ${entry.id} (${entry.status}); CI5 baseline pin updated 49 → 50`)
