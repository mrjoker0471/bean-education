# LEARNING-DIGITAL-TWIN-1 — Implementation Record

**Milestone:** Learning Digital Twin 1
**Branch:** `feat/learning-digital-twin-1`
**Base (verified main):** `5f88fa470ed266e545f509a72769824ed5bc8c88` (LEARNING-INTELLIGENCE-FOUNDATION-1 complete, owner-merged through PRs #90 and #91)
**Status:** recorded at implementation completion; publication SHAs and CI run IDs live in `docs/milestone-ledger.json` and section 8 below.

---

## 1. What was built

The **Learning Digital Twin**: a reproducible, versioned representation of a
learner's actual educational state, derived from the existing Learning
Intelligence Graph and genuine learner evidence — inside the existing
`#/learning` hub, one connected product.

| Capability | Exam domain | Academic domain |
|---|---|---|
| Deterministic twin engine (pure, DB-free) | `src/lib/learning/twin.ts` | same module, domain carried in state |
| Verified snapshot persistence (version chain) | `LearningTwinSnapshot` rows keyed `(guestId, domain, scopeKey)` | same table, `domain='ACADEMIC'` |
| Minimum read API | `GET /api/learning/twin` (one route, both domains) | same route + `canViewCourse` visibility |
| UI section in `#/learning` | `TwinSection` below the Knowledge Map | domain switch reuses the established pattern |
| Learner lifecycle | claim-guest stamp + privacy export + account deletion + guest purge | same |

The twin answers, honestly and deterministically:
- What does this learner have evidence of knowing? → `DEMONSTRATED` topics with full provenance.
- Which concepts have insufficient evidence? → `INSUFFICIENT_EVIDENCE` (never zero mastery).
- What has changed since the previous verified state? → a factual field-level diff recorded at each transition.
- What evidence supports each state? → per-topic provenance (distinct questions, accuracy, attempts, correct distinct, last activity, status reason) and the pinned mastery-semantics block.
- Which information is unknown or not yet assessed? → `NOT_ASSESSED` (no evidence) and `NOT_ASSESSABLE` (no verified instrument exists).
- Can the exact same source evidence reproduce the exact same twin state? → yes: canonical JSON + SHA-256 fingerprint; every read re-verifies this and reports `reproduced`.

## 2. Audit findings and architecture decisions (recorded before implementation)

**Audited first, in the merged main:** the graph engine (`graph.ts` / `graph-dto.ts` / `graph-service.ts` — domain-qualified node ids, CONTAINS-only edges, coverage math, honest absence), both mastery engines (`mastery.ts`, `academic-mastery.ts` — distinct answered questions, latest answer wins, 5-question threshold, NEEDS_REVISION regression rule), the immutable `Attempt` evidence model, `assertLearningOwner` (fail-closed 503/403, guest-bearer mode), academic visibility (`resolveAcademicViewer` + `canViewCourse`), the full learner lifecycle (claim-guest transaction, privacy export v2, account deletion, guest purge), migration conventions, the milestone ledger and the branch-health gate.

**Decisions:**

1. **Reuse, never duplicate.** The twin contains NO second mastery engine and NO
   new curriculum logic. Each twin read (a) recomputes mastery through the
   EXISTING `recomputeTopicMastery` / `recomputeAcademicTopicMastery` engines
   (the same recompute-then-read contract as `/api/learning/mastery`), (b) builds
   the EXISTING `buildKnowledgeMap` / `buildAcademicKnowledgeMap` output, and (c)
   classifies + fingerprints that output with the new pure engine. Node identity,
   coverage math and catalogue truth all come from the graph, unchanged.
2. **The mastery thresholds are pinned in one place.** `MIN_EVIDENCE_QUESTIONS`,
   `STRONG_THRESHOLD`, `DEVELOPING_THRESHOLD` moved verbatim into
   `src/lib/learning/mastery-semantics.ts` (single source of truth); `mastery.ts`
   re-exports them unchanged (same values, same API — the existing pin test still
   passes). The twin embeds these values in every state it produces, so every
   snapshot records exactly which rules produced it.
3. **Persistence: the smallest architecture that satisfies versioning and
   reproducibility.** The twin STATE is deterministic derived state — it needs no
   persistence to be computed. What genuinely requires persistence is (a) the
   previous verified state, so "what changed?" can be answered, and (b) the
   reproducibility proof. Therefore: ONE table, ONE row per (learner, domain,
   scope) — `LearningTwinSnapshot` carrying the canonical state JSON, its
   fingerprint, the previous fingerprint and the recorded change summary.
   No snapshot history table, no unbounded growth: `version` increments ONLY when
   the fingerprint genuinely changes, and an identical recomputation writes
   NOTHING (proven by tests at row level).
4. **Volatile metadata never enters the fingerprint.** `computedAt` lives in its
   own column, outside `stateJson`; the response carries `reverifiedAt` as
   response-only metadata. The fingerprint covers exactly what the algorithm
   defines — never wall-clock time.
5. **Version bumps are inside the state.** `twinSchemaVersion` and
   `twinAlgorithmVersion` are part of the canonical state, so a version upgrade
   honestly produces a new fingerprint even when every topic state is unchanged —
   the diff then reports an algorithm upgrade with zero learner changes instead of
   pretending nothing happened. A previous state from an incompatible schema is
   superseded with an explicit `changeUnavailableReason`, never a fake diff.
6. **Canonical ordering is explicit.** Every array is sorted by nodeId (plus
   kind/label tiebreakers) BEFORE serialization — the tree's own order and the
   database's row order never leak into the fingerprint (row-order independence is
   test-pinned).
7. **Five honest categories, exactly mapped to the existing semantics:**
   `DEMONSTRATED` (banded: LEARNING/DEVELOPING/STRONG), `REGRESSED`
   (NEEDS_REVISION — previously banded, latest attempt below the developing
   threshold), `INSUFFICIENT_EVIDENCE`, `NOT_ASSESSED` (no row), `NOT_ASSESSABLE`
   (no verified bank questions — the current instruments cannot assess it). An
   existing evidence row is never erased by an empty bank (the row's category
   stands with `assessable: false`), and missing evidence is never turned into
   zero mastery or negative ability.
8. **Concurrent first computation converges.** Two simultaneous reads (e.g. a
   StrictMode double mount) can race on the first snapshot insert; the unique key
   `(guestId, domain, scopeKey)` makes exactly one win and the loser catches
   `P2002`, re-reads the winner's row and continues through normal reconciliation
   — one row, no error (found in real browser verification, test-pinned).

## 3. Truth and evidence rules (compliance)

- Mastery truth comes ONLY from the existing deterministic engines; no LLM
  assigns mastery, scores, ability or learner state anywhere in the twin.
- Reading, page views, AI conversations and generated content are never evidence:
  the twin consumes only mastery rows that are themselves computed exclusively
  from real submitted attempts (source BANK/ACADEMIC; RIISHE `t:` labels stay
  unmapped with provenance, exactly as the graph handles them).
- Missing evidence is never zero: `INSUFFICIENT_EVIDENCE` and `NOT_ASSESSED`
  stay distinct, `NOT_ASSESSABLE` states honest non-assessability, and both
  carry `provenance: null` — no fabricated numbers for absence.
- No predictions of intelligence, personality, potential, worth or future
  success; no progress labels on changes — the diff carries factual from/to
  snapshots and a sorted list of the fields that genuinely differ.
- No fabricated prerequisites, equivalences or academic capabilities: the twin
  adds no edges, no bands on parents, no cross-domain merges. Exam and academic
  domains remain structurally separate (separate engines, separate tables,
  separate snapshot rows, separate visibility rules).

## 4. Files

**Engine + contracts**
- `src/lib/learning/twin-dto.ts` — DTO contracts, `TWIN_SCHEMA_VERSION = 1`,
  `TWIN_ALGORITHM_VERSION = 1`, `TWIN_SEMANTICS` (honest computation disclosure).
- `src/lib/learning/twin.ts` — pure engine: `canonicalJson`, `canonicalStateJson`,
  `fingerprintState` (SHA-256), `classifyTopicState`, `assembleTwinState`
  (canonical ordering, `TWIN_MAX_NODES = 2000` with honest `truncated`),
  `diffTwinStates` (factual diffs, `MAX_TWIN_TOPIC_CHANGES = 200` with honest
  truncation).
- `src/lib/learning/mastery-semantics.ts` — pinned mastery constants (single
  source of truth).
- `src/lib/learning/mastery.ts` — re-exports the pinned constants verbatim (no
  behaviour change).

**Persistence**
- `prisma/schema.prisma` — `LearningTwinSnapshot` (additive; dual ownership
  `guestId` + `studentId?`; `@@unique([guestId, domain, scopeKey])`).
- `prisma/migrations/20261205090000_learning_digital_twin_1/migration.sql` — one
  new table + three indexes, nothing else touched.

**Service + API**
- `src/lib/learning/twin-service.ts` — recompute-then-read orchestration,
  idempotent snapshot reconciliation (zero-write on match, one version on change,
  P2002 race convergence), honest `null` for unknown/invisible scopes.
- `src/app/api/learning/twin/route.ts` — `GET` with `guestIdFromQuery` +
  `assertLearningOwner` + academic viewer, `Cache-Control: no-store`, honest 400/
  404/403/503, no client-supplied state accepted anywhere.
- `src/lib/api.ts` — `learningTwin` client binding.

**UI**
- `src/components/bean/learning/learning-twin.tsx` — `TwinSection` (version strip
  with fingerprint, reproduction statement, five category chips with counts,
  coverage badge, factual changes disclosure, category filter with `aria-pressed`,
  bounded scrollable topic list with provenance, "How this twin is computed"
  disclosure, honest empty/error states, ≥44px targets, polite live region,
  responsive desktop + mobile, no internal-infrastructure language).
- `src/components/bean/views/learning-view.tsx` — `TwinSection` inserted between
  the Knowledge Map and the personal-learning grid (everything else untouched).

**Learner lifecycle**
- `src/app/api/auth/claim-guest/route.ts` — snapshots join the claim (learningRows count updated).
- `src/app/api/auth/account/export/route.ts` — `learning.twinSnapshots` section (full state, no opaque blobs).
- `src/app/api/auth/account/delete/route.ts` — snapshots purge with the account (+ preview count).
- `src/app/api/account/route.ts` — snapshots erase with the guest scope (+ count).

**QA**
- `scripts/seed-learning-twin-qa.ts` — labelled fixture on an isolated throwaway
  DB (guest `qa-twin-fixture-guest-01`, exam `qa-twin-exam`, all five categories
  through the REAL engine, two-phase history for the genuine NEEDS_REVISION
  transition).
- `scripts/verify-learning-twin-browser.sh` — single-session browser evidence
  (desktop 1440×900 + mobile 390×844), including a REAL evidence change recorded
  live (thin → demonstrated) with the version chain and factual diff.

**Tests**
- `tests/unit/learning-twin-core.test.ts` — canonical serialization, stable
  fingerprints, volatile exclusion, row-order independence, five categories,
  provenance honesty, pinned semantics, domain separation, factual diffs
  (catalogue vs learner separation, no progress labels, bounding, determinism).
- `tests/unit/learning-twin-service.test.ts` — real Prisma on disposable SQLite:
  v1 computation, byte-identical reproduction with ZERO writes (row-level),
  exactly-one-new-version on a genuine evidence change, deleted-evidence honesty,
  dangling-evidence accounting, owner isolation, honest null for unknown scope,
  academic domain separation + visibility (stranger = same as nonexistent).
- `tests/unit/learning-twin-routes.test.ts` — validation, ownership (bearer/403/
  fail-closed 503, no snapshot access after a failed check), recompute-through-
  the-real-engine proof, no-store, honest 404, reproduction + version chain over
  the wire, P2002 race convergence.
- `tests/unit/learning-twin-migration.test.ts` — empty-database deploy (exact
  columns + indexes), idempotent redeploy, existing-data preservation.
- `tests/unit/learning-twin-a11y.test.tsx` — mounted markup + source-level pins
  (five readable categories with explanations, filter group, bounded scroll,
  fingerprint labelling, honest reproduction/changes copy, semantics disclosure,
  no internal-infrastructure language, honest empty states).

**Updated pins (established convention)**
- `tests/unit/learning-compat.test.ts` — twin snapshots join the full lifecycle
  (claim stamps `studentId`, export carries them, both deletion flows purge
  them; pins 6→7 / 7→8 for the new table).
- `tests/unit/riishe-phase3d-chat-preferences.test.ts` — snapshot stub so the
  shared claim/export/delete transaction keeps its happy path.
- `tests/unit/ops2-restore.test.ts` — migration chain count 32→33
  (`20261205090000_learning_digital_twin_1`).
- `tests/unit/ops-auth-model-b.test.ts` — the "facility NOT PRESENT" probes now
  also skip when the durable user-token facility (`~/.config/bean-git/gh-token`,
  the approved Model A source in AUTH-ARCHITECTURE) exists — their precondition
  ("no credential source at all") is false on a machine where the owner has
  completed persistent authorization.

## 5. Migration details

`20261205090000_learning_digital_twin_1` — additive-only, exactly one table:

- `LearningTwinSnapshot(id, guestId, studentId?, domain, scopeKey, scopeLabel,
  twinSchemaVersion, twinAlgorithmVersion, version DEFAULT 1, stateJson,
  stateFingerprint, previousFingerprint?, changeSummaryJson?, computedAt)`.
- Unique `(guestId, domain, scopeKey)`; indexes `(guestId, domain)` and
  `(studentId, domain)`.
- Zero alterations to existing tables; nothing existing is rewritten.
- Rollback story: the table is derived state — it can be dropped and fully
  recomputed from the mastery tables (themselves recomputable from immutable
  `Attempt` rows) at any time; the next twin read simply starts a fresh version
  chain from the same deterministic source evidence.
- Validated on empty databases, on idempotent redeploy, and on existing-data
  preservation (`prisma migrate deploy` against disposable SQLite; the deployed
  chain matches `prisma/schema.prisma` exactly).

## 6. Testing and evidence

- `bun test --isolate` — **2501 tests, 0 failures** across 174 files (3 honest
  precondition skips in the ops-auth probes; baseline was 2440 — the +61 are the
  twin suites and updated pins).
- `bun run lint` — clean. `bunx tsc --noEmit` — clean.
- Production build — green (the 16 pre-existing Turbopack warnings on
  `src/lib/ci/*`, `pyq.ts`, `riishe/*` are unchanged from main; none reference
  twin code).
- Migration validation — deploy + redeploy + schema-diff + existing-data paths
  all pass on isolated databases.
- Browser evidence — 11 genuine screenshots in
  `docs/screenshots/learning-digital-twin-1/`: the Knowledge Map intact above the
  twin, the twin v1 with all five categories and provenance, category filters,
  the computation disclosure, a LIVE-recorded version 2 after a real evidence
  change (thin → demonstrated) with its factual diff ("Thin evidence →
  Demonstrated, 2 → 6 distinct answers"), mobile 390×844, keyboard focus, and
  zero 5xx in the server log.

## 7. Security and privacy

- `assertLearningOwner` before any DB read; a failed check leaves zero snapshot
  access and zero mastery writes (test-pinned via call recorders).
- One learner cannot access another's twin: snapshots are guest-scoped, claimed
  identities are enforced (403), and academic visibility is enforced
  (`canViewCourse`) — an invisible course is indistinguishable from a nonexistent
  one (honest 404, no snapshot write).
- `Cache-Control: no-store` on the private learner payload; `force-dynamic`.
- No client-supplied mastery, scores, evidence quantities or ownership are
  accepted anywhere — every authoritative value is computed server-side.
- Bounded queries: streaming evidence pages of 200, catalogue caps of 60, node
  cap 2000 with honest truncation, diff cap 200 with honest truncation.
- Lifecycle complete: claim (studentId stamped, guestId never rewritten),
  privacy export (full state included), account deletion and guest purge.

## 8. Publication record

Recorded in `docs/milestone-ledger.json` (entry
`learning-digital-twin-1`) with the pushed feature SHA (independently verified
via `git ls-remote`), the single PR left OPEN/UNMERGED for owner review, the
PR-head CI run IDs, the verified durable Git bundle checkpoint, and the
`bun scripts/branch-health.mjs --gate learning-digital-twin-1` result. See the
ledger entry and the final report for the exact SHAs, run IDs and URLs.

## 9. Known limitations

- The twin covers one scope at a time (one exam or one academic course) — the
  same scope model as the Knowledge Map. A whole-learner "all scopes" fingerprint
  is future work and deliberately not invented here.
- Version history is one step deep (current + previous + recorded diff) by
  design — the smallest architecture that answers "what changed since the
  previous verified state?" without unbounded snapshot creation.
- The exam-domain twin inherits the graph's per-exam node bound (2000) and says
  so honestly via `truncated`.
- Academic topics report no revision ladder or mistake ledger — those features
  are exam-catalogue scoped today (inherited honestly from the graph, not faked).
- `reproduced` is false for a first computation by definition; the reproducibility
  proof is stated from the second computation onward (any identical recomputation,
  including across sessions and processes, byte-matches).

## 10. Post-merge verification and closeout (2026-12-05)

Owner directive Part 1, executed in the same session the merge was reported:

- **Owner merge verified via the GitHub API**: PR #92 `merged=true`,
  `merged_at=2026-12-05T04:27:52Z`, merge commit
  `6f86a3cfe8c0df25b83a98d99f46301069d811e0` = live main (independently
  confirmed by `git fetch` + `git ls-remote`; the API-reported
  `merge_commit_sha` byte-matches the fetched `origin/main`). Zero open PRs
  after the merge.
- **Post-merge main CI run `47478782285`** (head `6f86a3cf`, push event):
  `status=completed`, `conclusion=success` — it was IN PROGRESS at the
  owner's last check; its final conclusion was fetched from the API, not
  assumed.
- **All four PR-head CI runs re-verified SUCCESS**: `47477040447` (push) +
  `47477105698` (pull_request) on head `4392e730`; `47477590104` (push) +
  `47477594827` (pull_request) on head `8abc063`.
- **Ancestry proof**: all eight milestone commits (`60f98ba`…`8abc063`) pass
  `git merge-base --is-ancestor` against live main.
- **Dated append-only ledger reconciliation** (§8's publication record and
  the ledger entry): `status` `PR_OPEN` → `COMPLETE`; `pr.state` `OPEN` →
  `MERGED` with full merge metadata; `remoteFeatureSha` `4392e730` →
  `8abc063` (stale value preserved verbatim in the ledger's dated
  `statusNote` and in git history — it was accurate when commit `8abc063`
  recorded it, before that same commit was pushed); `commits` extended with
  the two records commits; `ci` extended to all five real runs;
  `finalMainSha` = `6f86a3cf`. Nothing erased.
- **Roadmap corrections** (dated): the twin paragraph's status was still
  `IN_PROGRESS` and — a factual error introduced at publication — wrongly
  carried the previous milestone's publication text (PR #90, commits
  `931a6cf…fd35f89`, base `6248de3c`); both corrected with the true twin
  publication + merge record, the erroneous text preserved in git history.
  The LI paragraph's stale `OPEN_REVIEW` status was corrected to `COMPLETE`
  in the same records commit (CP-18's deferred correction item).
- **Branch reconciliation round** (owner step 6): census 62 remote heads; 61
  fast-forward candidates (ahead=0, ancestry-proven); 60 branches advanced to
  main `6f86a3cf` in ONE ordinary non-force multi-ref push over HTTPS;
  independent `git ls-remote` verification **60/60 exactly at main, 0
  mismatches**; zero unique commits anywhere. Recorded in the JSON ledger's
  `branchReconciliation` with the prior rounds preserved via
  `priorRoundNote`.
- **Gate**: `bun scripts/branch-health.mjs --gate learning-digital-twin-1`
  re-run after the closeout push (verdict recorded in the final report).
- **Durable checkpoint**: `learning-digital-twin-1-finalized-<tip>.bundle`
  created from the closeout records tip and verify-checked (append-only
  MANIFEST entry, CP-20); the earlier `8abc063` publication bundle is
  untouched.
