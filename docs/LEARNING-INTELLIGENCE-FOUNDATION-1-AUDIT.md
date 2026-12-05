# LEARNING-INTELLIGENCE-FOUNDATION-1 — audit-first engineering record

Milestone: `learning-intelligence-foundation-1`
Baseline audited: `origin/main` `6248de3c8f2ae2ecdf84e968856990a0a200fe0e` (verified via `git ls-remote` on 2026-12-04)
Method: read-only audit of the live repository before any implementation — application code, Prisma schema and migrations, API routes, tests, ownership flows and documentation. No production database access; no external resources touched.

This document records what already exists, what is missing, what must NOT be recreated, and the source-of-truth decisions that scope the implementation. It is the audit half of the milestone; `docs/LEARNING-INTELLIGENCE-FOUNDATION-1.md` is the implementation record.

---

## 1. Executive summary

1. **Phase 3B personal learning intelligence is real, deterministic and tested.** Topic mastery, diagnostics, day planning, spaced revision, the mistake ledger and next-best actions already work end-to-end with fail-closed ownership. The graph must connect to these — never duplicate them.
2. **The exam curriculum catalogue is the only curriculum domain in the repository.** `Category → Exam → Stage → Subject → Unit → Topic` is real, seeded deterministically, and question-linked. There is **no academic curriculum domain**: no `AcademicCourse`, `AcademicSemester`, `AcademicPaper`, `AcademicUnit`, `AcademicTopic` models, no academic question models, no `/api/academic/*` routes, and no attempt rows carrying academic references (verified by exhaustive search at the baseline).
3. Because no academic learning records exist, the directive's own conditional governs: *"If historical academic attempts cannot support reliable reconstruction, do not manufacture scores. Preserve the available evidence, show the honest limitation and document exactly what cannot yet be proven."* The graph therefore ships a **domain-qualified architecture with a reserved academic adapter** and an honest "not yet in the catalogue" experience — no fabricated academic nodes, no empty `AcademicTopicMastery` table.
4. **No new persistence model is required.** All learner evidence the graph needs is already persisted (`TopicMastery`, `RevisionScheduleItem`, `MistakeRecord`, `StudyPlanTask`, `LearningAction`, `Attempt`). No migration ships in this milestone; the claim/export/deletion/checklists are untouched by construction.
5. The two topic namespaces in `perTopicJson` (real `Topic.id` vs free-text `"t:"` RIISHE labels) must stay separated. The graph represents catalogue concepts only; document labels are surfaced separately as unmapped document-learning activity with explicit provenance.

---

## 2. Existing learning intelligence (Phase 3B — do not recreate)

All under `src/lib/learning/` and `/api/learning/*`. Every capability below is deterministic (no LLM sets scores), evidence-based, and covered by focused tests.

| Capability | Files | Key semantics (verified) |
|---|---|---|
| Topic mastery | `mastery.ts`, `dto.ts` | Evidence unit = **distinct answered questions** per topic (`Map<qid, latest correct?>`, latest answer wins). `< 5` distinct ⇒ `INSUFFICIENT_EVIDENCE`; `≥ 80` ⇒ STRONG, `≥ 60` ⇒ DEVELOPING, else LEARNING; regression to `NEEDS_REVISION` only when previous band ∈ {STRONG, DEVELOPING, NEEDS_REVISION} and latest-attempt accuracy `< 60`; **no row ⇒ NOT_ASSESSED (never persisted)**; unanswered/invalid answers excluded (`isValidAnswerIndex`); only `status ∈ {SUBMITTED, TIMED_OUT}` and `source = 'BANK'` contribute; `t:` topics excluded. Persisted in `TopicMastery` (guest+topic unique, `topicId` deliberately FK-less so mastery survives catalogue edits). Deterministic cursor pagination `(startedAt asc, id asc)`, 200/page, chunked question metadata (500). |
| Evidence hook | `evidence.ts` | `recordAttemptEvidence(attemptId)` runs post-submit inside `POST /api/attempts/[id]` (non-fatal): mastery recompute → mistake records → revision ladder moves. |
| Diagnostics | `diagnostics.ts` | VERIFIED-only bank, `DIAGNOSTIC_MIN_BANK = 6`, ≤ 10 questions, TOPIC/UNIT/SUBJECT/EXAM scopes routed through catalogue relations, resume-not-stack, honest 409 on thin banks. |
| Day planner | `planner.ts`, `plan-service.ts` | Evidence-cited candidates, capacity fill, immutable completed history (PLANNED-only regeneration). |
| Revision ladder | `revision.ts` | 1→3→7→14→30→60 days, misconception pull ≤ +1 day, one row per (guest, topic). |
| Mistake ledger | `mistakes.ts` | `CONCEPT` requires a grounded explanation, `REPEAT_GAP` requires a real prior miss, immutable upserts keyed `(attemptId, questionId)`. |
| Next-best actions | `actions.ts`, `actions-service.ts` | Fixed base priorities + evidence boosts + improvement-gated outcome boosts, dismiss/snooze/complete lifecycle, max 5. |
| Learner digest | `insights.ts` | Server-only `LEARNER CONTEXT` block for Riishe tutor grounding; 14-day observed activity vs stated preferences kept separate. |

**Ownership scope** (`scope.ts`): `guestIdSchema` (8–64), `guestIdFromQuery`, `assertLearningOwner` (fail-closed 503 on session/claim lookup failure; 403 when a signed-in account that is not the claimant touches a claimed identity; unclaimed guest = bearer), `claimedStudentIdFor` via the most recent attempt row. `rateLimited` in-memory buckets. This is the pattern every new learning route must reuse.

**Routes** (all `force-dynamic`, all reuse the helpers above; the two `POST`/`PATCH` mutations add `sameOrigin` + zod + rate limits): `/api/learning/overview`, `/mastery` (recomputes on read), `/plan` (GET/POST regenerate), `/plan/[id]` (PATCH task actions), `/revision`, `/mistakes` (GET) + `/mistakes/[id]` (PATCH self-tags), `/actions` (GET/POST decisions), `/diagnostic` (POST). Note: existing routes enforce freshness via `force-dynamic` only; **new graph routes add explicit `Cache-Control: no-store`** (the repo's identity-route idiom) without touching existing contracts.

**`Attempt` linkage facts** (schema 227–261): attempt↔question linkage is JSON (`questionIdsJson`, `answersJson`); attempt↔topic linkage is `topicId` (scope) + `perTopicJson` (`{topicId: {name, correct, total}}`). Exactly three creation sites: `POST /api/tests/start` (BANK), `POST /api/riishe/tests/[id]/start` (RIISHE), `startDiagnostic()` (BANK, config-marked). Scoring is server-side and idempotent.

---

## 3. Curriculum domains

### 3.1 Exam domain (real)

`Category → Exam → Stage → Subject → Unit → Topic` (schema 12–120) with:

- Unique slugs per level (`@@unique([unitId, slug])` etc.), deterministic seed IDs from `prisma/seed.ts` (`to_<exam>_<stage>_<subject>_<unit>_<topic>`), `Topic.canonicalSlug` as the designed cross-exam shared-library join.
- Provenance: `Exam.syllabusStatus` (VERIFIED/PARTIAL/UNVERIFIED) + `contentNote` + `sourceRefs`; `Question.sourceType` (ORIGINAL/PYQ_VERIFIED/PYQ_UNVERIFIED) + `verificationStatus`; runtime honesty — `POST /api/tests/start` selects only `verificationStatus: 'VERIFIED'`.
- Public catalogue reads (no auth, by design): `/api/catalog`, `/api/exams`, `/api/exams/[slug]` (full ordered tree + provenance counts), `/api/topics/[id]`.

### 3.2 Academic domain (does not exist — decisive finding)

Exhaustive search at the baseline found **zero** occurrences of academic curriculum models, routes or attempt references. What does exist under "academic" is unrelated: `OrganizationGroup.academicYear` (free-text label), `CareerProject.category = 'ACADEMIC'`, the CI-3B ISCED taxonomy adapter (explicitly "does not replace BEAN's existing subject/syllabus catalogue"), and `docs/PHASE2B_PYQ_CURATOR.md`'s documented limitation: *"The catalogue currently only carries government-exam style entries (examSlug); college/university semester papers cannot be represented honestly yet."*

Consequences for this milestone:

- `Attempt` has **no academic reference fields**; no academic scoring path exists.
- Adding `AcademicTopicMastery` now would create a table that cannot ever contain a row — not "absolutely essential", so it is **not** added. The domain-qualified node-ID scheme reserves the `academic:` prefix so future models can adopt it without collisions.
- The UI exposes the domain selector honestly: the exam domain is fully browsable; the academic domain renders an explicit "not yet available" state (never an error, never fabricated progress).

### 3.3 RIISHE document intelligence (adjacent, deliberately separate)

- `StudyDocument` (guest-owned, files never web-served), `analysisJson` with per-topic `origin: 'SOURCE_HEADING' | 'AI_INFERRED'`, `StudyFact`/`FormulaNote` verification states, `RiisheTest` + `RiisheQuestion` (free-text `topic` ≤ 120 chars, VALIDATED-only publication).
- The **`t:` label convention** is born in `POST /api/attempts/[id]` (`"t:" + q.topic`) and consumed by `isCatalogueTopicId` (excluded from mastery/revision) — the codebase's existing honest separation. RIISHE-side aggregation (`/api/riishe/weak-topics`) uses the raw label. **The graph must not merge these labels into curriculum concepts** — no LLM equivalence, no auto-mapping. Surfaced only as unmapped document-learning activity with provenance labels.
- **Studio isolation invariant** (schema comment 1688–1692 + `studio-store.ts`): studio rows never write `Attempt`/`TopicMastery`/`RevisionScheduleItem`/`MistakeRecord`/`LearningAction` — a completed learning activity is an activity record, never knowledge evidence. The graph preserves this: studio activity is not graph evidence.
- Learner digest: `buildLearningDigest(guestId)` grounds the tutor in real mastery/revision/mistake state; never persisted as a profile.

### 3.4 Learner, career and institution records

- Guest identity is client-held (`localStorage` UUID, `resetGuestIdentity()` privacy control), transported per-request as `guestId`; server session lives in `src/lib/auth.ts` (cookie + scrypt, sliding TTL).
- **claim-guest** (`POST /api/auth/claim-guest`): one transaction of 12 `updateMany({ where: { guestId, studentId: null }, data: { studentId } })` calls over attempts, documents, tests, chat turns, research sessions/candidates and the five Phase 3B learning tables. Idempotent; never rewrites `guestId`. **No new model joins this milestone** (nothing new is claimed).
- **Privacy export** (`GET /api/auth/account/export`, `bean-export-v2`, `no-store`): includes `learning: { mastery, planTasks, revisionSchedule, mistakes, actions }` — the graph reads exactly these tables, so graph-derivable data is already export-covered.
- **Account deletion** (`POST /api/auth/account/delete`) and **guest-scope erasure** (`DELETE /api/account`): ordered transactions purging the learning tables before attempts. No new table changes these flows.
- `StudentCareerSkill` / `CareerProject` / `CareerCredential` are student-owned (session-bound, student cascade) with `StudentCareerSkill.verificationLabel = SELF_DECLARED` server-forced on creation — **self-declared career skills are not verified mastery** and are excluded from graph evidence.
- Institutions: `Organization` / `OrganizationMembership` (role+status) with `requireActiveMembership`/`requireOrgRole` guards and `evaluatePrivateClassAccess` — people/cohort organization, not a course catalogue. No private academic courses exist to authorize today; the audit records this for the future academic adapter.

---

## 4. Duplication risks and source-of-truth decisions

| Risk | Decision for this milestone |
|---|---|
| A second exam mastery engine | **Forbidden.** The graph reads the existing `TopicMastery` rows (same recompute, same semantics). Coverage summaries aggregate existing rows; no new scoring. |
| Averaging topic percentages into a parent band | **Forbidden.** Parent nodes carry coverage counters only (topics with/without evidence, per-status counts, Σ distinct evidence). Any displayed parent accuracy is evidence-weighted: `Σ correctDistinct / Σ evidenceQuestions` — never `mean(topic accuracies)`. No parent mastery band is assigned. |
| Merging the exam and academic catalogues | **Forbidden by the directive and by reality** (the academic catalogue does not exist). Domain-qualified node IDs (`exam:…`, reserved `academic:…`) make collisions structurally impossible. |
| Free-text `t:` labels becoming curriculum concepts | **Forbidden.** Document labels stay in the unmapped-document-activity section with provenance strings. |
| `examLabel` display snapshots used as identity | Graph identity uses slug chains (stable per level), with DB ids carried only as `refId` for routing to existing views. |
| Inventing prerequisite edges | **Forbidden.** Edge vocabulary is `CONTAINS` only, generated from real hierarchy relations. Unsupported edge types are architecture-reserved, never generated, never displayed. |
| Static seed arrays used at runtime (`ci/learning-links.ts` reads the `EXAMS` TS array) | The graph reads the **database** (runtime source of truth), consistent with `/api/exams/[slug]`. |
| Dangling references (`TopicMastery.topicId` is FK-less by design; catalogue rows can vanish) | The builder treats them as honest absence: skipped nodes + an explicit `unresolvedEvidenceCount` note, never a crash and never a fabricated topic. |

---

## 5. Gap analysis against the directive

| Directive requirement | Existing state | Gap → scope |
|---|---|---|
| Unified graph over both catalogues | Exam tree exists; academic absent | Domain-qualified graph service + exam adapter + reserved academic adapter (honest unavailable state) |
| Connect graph to genuine learner records | `TopicMastery` etc. exist and are authoritative | New read-only aggregation layer joining catalogue structure to learner state |
| Evidence-based learner state; activity ≠ evidence distinctions | Already encoded in Phase 3B invariants + studio isolation | Reuse; surface distinction in DTO semantics notes and UI labels |
| Coverage summaries with weighted math | No coverage engine exists (verified: no coverage/graph code in `src/lib/learning`) | New pure aggregation functions (unit-tested) |
| Knowledge Map UI in `#/learning` | `learning-view.tsx` has a flat "Mastery map" list only | New accessible knowledge-map section (tree, search, filters, detail) — same view, no second dashboard |
| Read APIs with ownership + bounded queries | Route conventions established | Two new GET routes reusing `assertLearningOwner`, `no-store`, bounded takes |
| Academic mastery where evidence exists | No academic evidence exists | Honest limitation documented; nothing manufactured |
| New-model lifecycle hooks (claim/export/delete) | Checklist exists | **Not triggered** — no new model ships |

---

## 6. Performance and integrity constraints carried into the implementation

- Catalogue reads: per-exam bounded queries with `select` projections and `orderBy` on real columns (`order`, `name`) — no N+1 (stages/subjects/units/topics fetched in four queries keyed by parent ids).
- Learner state reads: all queries keyed by the validated `guestId` with existing indexes (`[guestId, status]` on `TopicMastery`; `@@index([guestId])` on attempts/mistakes); bounded `take`s; aggregate via `groupBy` where counts suffice.
- Mastery truth is never recomputed by graph routes — they read persisted rows (the submit-time hook and `/api/learning/mastery` remain the only writers/read-recomputers), so the graph can never drift from assessment truth mid-request.
- Deterministic output: stable node ordering (`order` fields, then label), stable node IDs, stable JSON key order — the same learner+catalogue state yields byte-identical maps (a requirement for the future Learning Digital Twin).
- Privacy: no client-supplied scores/ownership; `no-store` on private learner payloads; no other learner's rows reachable (guest-scoped queries + `assertLearningOwner`).

---

## 7. Explicit limitations recorded by this audit

1. The academic curriculum cannot be represented because it does not exist in the repository — nothing about it can be honestly shown beyond the reserved extension point.
2. Mastery states inherit Phase 3B semantics exactly; any upstream change (thresholds, bands) flows through automatically — the graph adds no second truth.
3. Unmapped document activity is attempt-derived (submitted/timed-out RIISHE tests, bounded scan) — document reads and studio completions are deliberately **not** evidence and are not shown as such.
4. CI-run verification for the preceding ledger correction relied on the owner-verified directive references (GitHub API rate limit + absent auth facility at correction time); recorded with provenance in the ledger JSON and to be re-verified when the facility is present.

---

## 8. DATED CORRECTION — 2026-12-04 (append-only; sections 1–7 preserved as written)

Section 3.2 ("Academic domain does not exist — decisive finding") and the related
decisions in sections 4, 5 and 7 were **wrong**, and the implementation that
followed them initially shipped a reserved-but-inert academic adapter. The
correction was made the same day, before publication:

**What actually happened.** The audit ran against a stale sandbox working tree
(local checkout at a pre-2026-11-30 snapshot) in which the ACADEMIC-CATALOG-1
files sat as untracked leftovers, invisible to the git-anchored audit searches.
The milestone baseline — `origin/main` `6248de3c8f2ae2ecdf84e968856990a0a200fe0e`,
independently verified via `git ls-remote` — does contain the full academic
domain, merged as **ACADEMIC-CATALOG-1 (PR #65, 2026-11-30**, migration
`20261130010345_academic_catalog_1`**)**:

- Models: `AcademicCourse → AcademicSemester → AcademicPaper → AcademicUnit →
  AcademicTopic` plus `AcademicQuestion` (five-way source separation; only
  curator-verified `VERIFIED` rows are selectable for practice — the same
  honesty rule as the exam bank).
- `Attempt` carries `source = 'ACADEMIC'` and `academicCourseId` /
  `academicPaperId` / `academicTopicId` plain references (no FK — attempt
  history survives catalogue edits, mirroring `TopicMastery.topicId`).
- Ownership and visibility are real and established: `canViewCourse` /
  `canPracticeInCourse` (PRIVATE = owner only; ORG = active members; PUBLIC =
  everyone when PUBLISHED), `resolveAcademicViewer` (session identity + ACTIVE
  organization memberships), org-scoped management and moderation.

**What the audit missed and the implementation then covered.** The scoring path
was already trustworthy for per-question academic evidence (server-side scoring
through the shared BANK | RIISHE | ACADEMIC adapter; `perTopicJson` keys for
academic attempts are real AcademicTopic ids), and no academic mastery existed.
Per the directive's primary branch ("Where reliable per-question evidence
exists, implement academic topic mastery using the same deterministic evidence
semantics"), the milestone therefore adds:

- `AcademicTopicMastery` (additive migration `20261204090000`), deliberately
  separate from `TopicMastery`, with the identical deterministic semantics and
  the full learner-lifecycle integration (claim-guest, privacy export, both
  deletion flows, guest purge).
- The real academic graph adapter: domain-qualified `academic:` node ids, the
  `assembleAcademicTree` engine, visibility-filtered course selection, and
  honest disclosure of what remains exam-only today (the mistake ledger, the
  spaced-revision ladder and diagnostics are exam-catalogue scoped; academic
  topic detail reports `mistakes.supported = false` with a verbatim note rather
  than fabricating those records).

**Lessons recorded.** (1) Audit conclusions must be pinned to a verified
`git ls-tree origin/main` of the actual baseline, not to a working tree that a
sandbox may have re-rooted on an older commit. (2) The task's audit-first rule
worked: the error was caught before publication by cross-checking the ledger
(A `academic-catalog-1 — COMPLETE — PR 65`) against the audit's claim, and the
correction — including this document — is itself part of the milestone record.
