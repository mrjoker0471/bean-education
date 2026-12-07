# TEACHER INTELLIGENCE STUDIO 1 — MANDATORY PRE-IMPLEMENTATION AUDIT

Milestone id: `teacher-intelligence-studio-1`
Branch: `feat/teacher-intelligence-studio-1`
Base named in the milestone authorization: `b57ee78e26e4dc4ba54760f187d2cbcae83d52dc`.

## 0. Base verification (independently performed before any write)

- `git fetch origin` → `origin/main` = `b57ee78e26e4dc4ba54760f187d2cbcae83d52dc` at the start of this session — byte-identical to the SHA named in the authorization. That SHA is the owner-merged records finalization PR #100 (`merge parents bef4eb47 + b1141adc`), closing SIMULATION-UNIVERSE-1.
- SU1 final gate re-verified in this session before TIS work began: PR #99 MERGED (API + gate machine-verified), PR #100 MERGED (API verified), post-merge main CI `47732391117` completed SUCCESS on the exact SHA `b57ee78e`; `bun scripts/branch-health.mjs --gate simulation-universe-1` ⇒ **VERDICT PASS (exit 0)** at the final integrated state after the branch-reconciliation terminal round (65/65 remote heads at the tip, 0 mismatches); ledger entry `simulation-universe-1` COMPLETE with all seven verified CI runs; durable checkpoint CP-29 created and restore-verified.
- The SU1 terminal closeout then appended a docs-only dated records commit `2a7fd1b0819b13583766105625e99991b711f2c8` (CI-6/CI-7/RPLI1 terminal precedent, disclosed in advance; terminal main CI `47736123006` completed SUCCESS on that exact SHA). `git diff b57ee78e 2a7fd1b` touches exactly three docs files (`DEVELOPMENT_ROADMAP.md`, `MILESTONE-LEDGER.md`, `milestone-ledger.json`) — **zero code, zero schema, zero UI**. The TIS-1 branch therefore starts at the current verified main tip `2a7fd1b`, whose direct parent is the authorized base `b57ee78e`; the two are content-identical for all product code.
- `git merge-base --is-ancestor b57ee78e 2a7fd1b` ⇒ proven. Working tree clean in the dedicated milestone worktree (§11).

This document is recorded BEFORE any implementation change. Nothing below has been implemented yet.

## 1. The existing Classroom Intelligence system (CI-1…CI-7) — must not be duplicated or weakened

CI-1…CI-7 are the consent-gated **teaching-quality evaluation** system for the teacher's OWN live classroom sessions. Its evidence charter is deliberately bounded: evidence comes from `ClassSession` lesson-plan fields, `ClassBooking` attendance aggregates, `LiveClassSession`/`LiveClassParticipant` verified connection intervals (aggregate only — "no identities, no per-student rows to the model"), `LiveWhiteboardState` stroke counts, and opt-in teacher notes. What is NEVER collected: "audio, video, screen content, chat transcripts, per-student behaviour profiles, cameras-off/silence 'engagement' signals" (`src/lib/ci/evidence.ts`). CI reads **zero rows from any learner-evidence table** (Attempt, TopicMastery, AcademicTopicMastery, RevisionScheduleItem, MistakeRecord, LearningAction, LearningProof, LearningTwinSnapshot, DocumentTopicMapping, SimulationRun) and is pinned never to infer individual mastery (`tests/unit/ci3-workflow.test.ts` — limitations must include `'never to infer individual mastery'`).

Shipped and working (all ledger entries COMPLETE):

- **CI-1** runtime: durable evaluation queue (`ClassroomEvaluationJob`, CAS + leases + honest FAILED), consent gating (`CI_CONSENT_PURPOSE='CLASSROOM_INTELLIGENCE_TEACHER'` on `ConsentRecord`, checked at enqueue AND claim), evidence gathering + Zod honesty schemas, Learner/Judge/orchestrator pipeline, versioned `ClassroomEvaluationReport` (+ `ClassroomEvidenceRef` register + `ClassroomStudentSummary` for ATTENDED bookings only), student class summaries route (`/api/learn/class-summaries`, booking-scoped, class-level content, fixed scope note), disputes + admin adjudication, deletion/export.
- **CI-2** trust: 12 expert-reviewed quality fixtures, deterministic trends (`buildTeacherTrends`, `MIN_TREND_SAMPLE = 3`, per-subject, improvement signals with `classesCompared`, static RESOURCE_CATALOGUE — "never model-invented analytics"), learning links (`buildLearningLinks` — deterministic token-overlap into the real exam catalogue, "No match → empty lists"), dispute reconsideration with decision-maker recusal, reliability and security batteries.
- **CI-3…CI-7** fleet/governance: 19-role agent registry with contract honesty checks C1–C7, LiveKit structured-only observer (consent-gated, disclosed in-room), 12 domain packs all `IN_REVIEW` (zero VERIFIED — human curator gate), lexical retrieval with licence gates, language governance (TRANSCRIPTION structurally UNSUPPORTED), reviewer qualification/assignment/rubric/benchmark/report-audit ledgers, CI-6 expert activation (verified-expert count 0 — honest), CI-7 pilot protocol (default DISABLED, NOT STARTED — honest).
- **Teacher UI**: the `Classroom Intelligence` tab in the teacher dashboard (`teacher-ci-panel.tsx`, 804 lines): consent card, evaluated classes with report versions + insufficient-evidence/human-review banners, trends section, dispute dialogs, request-evaluation with opt-in notes, observer controls (CI-4G), honest empty states.
- **Gaps that remain in CI by design**: no transcription; fleet auto-dispatch flag OFF (`BEAN_CI_FLEET_AUTO_DISPATCH`); zero VERIFIED packs; no real expert review executed; in-process workers only (no cron).

**TIS-1 relationship to CI:** reuse the consent mechanics pattern (`ConsentRecord` per-purpose), the trends honesty pattern (minimum samples, small-sample caveats), the class-summary access-control pattern (roster-derived, class-level content only), and the route contract. TIS-1 does **not** duplicate the evaluation pipeline, does not touch CI tables' semantics, and does not replace any CI service. CI answers "how did I teach?" from classroom artifacts; TIS answers "what does the evidence say my class should learn next?" from learner learning evidence — a different question on a different (consent-gated) substrate.

## 2. The learning intelligence stack — the integration target

- **Mastery engines** (`src/lib/learning/mastery.ts`, `academic-mastery.ts`): deterministic recompute from real submitted attempts only; distinct-question evidence, latest answer wins; pinned semantics `MIN_EVIDENCE_QUESTIONS = 5`, `STRONG_THRESHOLD = 80`, `DEVELOPING_THRESHOLD = 60` (`mastery-semantics.ts` — "documented, pinned rules (NOT tunables)"). Rows: `TopicMastery` / `AcademicTopicMastery` keyed `@@unique([guestId, topicId])` with `studentId String?`, `status INSUFFICIENT_EVIDENCE|LEARNING|DEVELOPING|STRONG|NEEDS_REVISION`, `accuracy` (0–100 distinct), `evidenceQuestions`, `correctDistinct`, `lastActivityAt`. Both carry `@@index([studentId, status])`.
- **Learning Intelligence Graph** (`graph.ts` / `graph-service.ts` / `graph-dto.ts`): domain-qualified node identity (`exam:…` / `academic:…`), CONTAINS edges only, parent nodes carry coverage counters only, `computeCoverage()` is pure and owner-agnostic — feed it per-learner `CoverageInput[]` and it produces aggregate counters + `weightedAccuracyPct = Σ correctDistinct / Σ distinctEvidence` ("never the average of topic percentages"). `GraphCoverageDTO` separates `topicsWithEvidence / topicsWithoutEvidence / topicsWithInsufficientEvidence / totalDistinctEvidence` (quantity) from band counts (state). This is exactly the aggregate-first vocabulary capability #6 calls for.
- **Twin** (`twin.ts`…): pure classifier over existing mastery output; five honest categories; recompute-then-read with idempotent versioning ("identical recomputation writes NOTHING"). Its idempotent-write-on-read precedent is the model for TIS snapshots.
- **Identity/claim model (verified in source)**: owned rows carry required `guestId` + optional `studentId`; `studentId` is stamped ONLY by `/api/auth/claim-guest` (idempotent `updateMany … studentId: null`), which the client auto-runs at sign-in/sign-up for the device's guest identity. Attempt creation and mastery recompute write `guestId`-keyed rows; booking rows (`ClassBooking.studentId`) are written signed-in. Therefore a class-roster join (`booking.studentId → evidence.studentId`) sees exactly the learners whose identity linkage exists — unlinked evidence is honest absence, never fabricated, and privacy-aligned.
- **Simulation Universe** (`src/lib/simulation/*`, `SimulationRun`): learner-owned runs with dual identity, server-computed `resultJson` (`ScenarioOutcomeDTO` — tier counts, criteria roll-ups, `unprovenNote`), FK-less `scenarioId` + version pin, graph-grammar alignments resolved read-time with honest `resolved:false`. `@@index([studentId, status])` exists. SU1 integrity pins: a full lifecycle writes zero rows to any mastery/assessment table (`tests/unit/simulation-service.test.ts` NO-MASTERY-LEAK battery); banned mastery vocabulary; "not mastery" note. `docs/SIMULATION-UNIVERSE-1.md:70` gates any new surfacing: "requires an explicitly audited evidence-contract extension first" — this audit is that record for class-level aggregation.

## 3. Teacher-facing surfaces today (verified)

- Teacher dashboard `#/teach/dashboard` (approved teachers only; `requireApprovedTeacher()` on every mutation): Profile, My classes (drafts/publish/unpublish/cancel/attendance), Trust & Quality, Classroom Intelligence tabs.
- BEAN Teach marketplace + live classroom (Phase 4A/5/6/7 all COMPLETE): free-seat bookings, verified attendance evidence (advisory suggestion, teacher confirms), institution org/group classes (`audience PUBLIC|ORGANIZATION|GROUP` with `organizationId?/organizationGroupId?`; every class still carries a required `teacherProfileId`).
- Roles: server roles are `STUDENT | PYQ_CURATOR | ADMIN` only — teacher capability is an approved `TeacherProfile`, never a role; there is no ClassTeacher assignment model; class authorization is profile ownership (`classSession.teacherProfileId === profile.id`).
- Verified-absent searches (case-insensitive across `src/`): **`reteach` — zero matches; `intervention` — zero matches; teacher cohort analytics — none; class-level views over the learning graph — none; any teacher/class read API over learning-evidence tables — none.** No teacher-facing lesson/intervention planner exists (the planner stack is learner-self only).

## 4. Privacy / consent / authorization machinery to reuse verbatim

- **Route contract** (pinned by `api-surface-csrf.test.ts`, `simulation-routes.test.ts`): `sameOrigin(req)` CSRF on mutations → defensive parse + zod → fail-closed ownership/role guard (`assertLearningOwner` guest-bearer/403/503; `requireApprovedTeacher`; `requireStudent`) → per-owner `rateLimited(key, limit, windowMs)` → service → `{error}` JSON shape + `Cache-Control: no-store` on private payloads; honest 404 for ownership mismatches ("never a leak"); 503 fail-closed on session-resolution failure.
- **Consent machinery**: `ConsentRecord` (`studentId`, `purpose`, `granted`, `grantedAt`, `withdrawnAt`) — "optional-purpose identifier (independent per purpose)". CI proves the pattern (grant/withdraw/enqueue-time/claim-time checks). **There is currently no student-side consent purpose for classroom use of learning evidence** — CI consent is teacher-level only, and CI deliberately excludes learner evidence entirely.
- **Privacy ops**: export v2 (`bean-export-v2`, 37 domains, includes `consentRecords` and the CI block) and transactional account deletion with live preview + password re-auth + FK-safe order + explicit FK-less-row deletes (`classroomEvaluationDispute` precedent). Age gate: no under-18 accounts can exist (fail-safe 403), so every learner evidence row belongs to an adult account holder.
- **Audit**: append-only audit-event tables written inside the state-change transaction (`TeachAuditEvent`, `OrganizationAuditEvent`, `ClassroomDisputeEvent`, `CareerAuditEvent`, `AcademicAuditEvent`; CI-5 `ClassroomReportAuditReview` binds sha256 checksums). No audit writes exist on learning-evidence reads — a TIS access record is a new, meaningful event following the established append-only pattern.
- **Rate limiting**: in-memory sliding window (`src/lib/rate-limit.ts`, `clientKey(req, scope)` IP-keyed; learning routes use per-owner keys). No durable store — accepted trade-off documented in source.
- **Cross-institution isolation**: learning-evidence tables carry no `organizationId` — tenant isolation is structural only because no feature joins learner evidence to organizations. TIS-1 keeps it structural: aggregation is scoped to ONE class's bookings via profile ownership; no org-wide learner query exists in the slice; institution-wide aggregates are capability #8 (explicitly NOT this milestone).

## 5. BEAN Education 2031 strategy — capability #6 (verbatim scope)

> "**Teacher Intelligence Studio** — classroom-facing views over the same graph: where a class's evidence is thin, which concepts need re-teaching — always consent-gated, aggregate-first, never a surveillance surface."

Governing principles that bind this milestone (strategy lines 40–47): evidence over appearance (small samples stay INSUFFICIENT_EVIDENCE; no row = NOT_ASSESSED); explainability over authority (every state and recommendation carries its reason; evidence-weighted aggregation, never averaged labels); separation of concerns ("curriculum coverage ≠ learning activity ≠ assessment evidence ≠ mastery state ≠ evidence quantity ≠ recommendation priority — six different things, kept visibly different"); ownership and privacy (guest-bearer + claim, export and deletion; private stays private); "No unsupported edges, no invented equivalences, no LLM-set scores, no client-trusted numbers"; "The system measures recorded learning evidence — never a person's worth or potential." The roadmap (`docs/DEVELOPMENT_ROADMAP.md`) contains **no** `teacher-intelligence-studio` entry yet — this milestone adds it.

## 6. Gap matrix — every relevant capability classified

| # | Capability | State | Evidence |
|---|---|---|---|
| 1 | Teaching-quality evaluation of own live classes (CI-1) | **Shipped and working** | CI ledger COMPLETE; pipeline + reports + versions |
| 2 | Teacher trends over own teaching reports (CI-2C) | **Shipped and working** | `buildTeacherTrends`, min-3 honesty, UI section |
| 3 | Student class-level summaries + learning links (CI-1D/2D) | **Shipped and working** | `/api/learn/class-summaries`, booking-scoped |
| 4 | Disputes + admin adjudication (CI-1E/2E) | **Shipped and working** | dispute routes + admin panel + recusal |
| 5 | Classroom observer + disclosure (CI-3D/4G) | **Shipped and working** | structured-only, consent-gated, in-room disclosure |
| 6 | Expert/fleet governance CI-3…CI-7 | **Shipped and working** (governance states honest: packs IN_REVIEW, pilot NOT STARTED) | CI-5/6/7 ledgers, reporting zeros disclosed |
| 7 | Learner graph/mastery/twin/proof surfaces (student-facing) | **Shipped and working** | LIF1/LDT1/POMA1/RPLI1/SU1 ledger COMPLETE |
| 8 | Class-roster access control for class-level content | **Shipped and working** | booking-scoped summaries, attendance gating |
| 9 | Consent to use learner evidence for class insights | **Missing** | no student-side purpose exists; CI consent is teacher-only |
| 10 | Class-level aggregate over learning evidence (coverage + band distributions) | **Missing** | no route/service joins roster to TopicMastery/AcademicTopicMastery |
| 11 | Concept-level "where learners need support" (aggregate, explainable) | **Missing** | `reteach`/`intervention` searches: zero matches |
| 12 | Explainable reteaching priorities from real evidence | **Missing** | nothing ranks concepts for a class; no invented mappings allowed |
| 13 | Class learning trends over time | **Partially implemented** | CI trends cover teaching quality only; no learner-evidence snapshots exist (mastery rows are current-state) |
| 14 | Teacher intervention/lesson planning tied to evidence | **Missing** | planner stack is learner-self only; no class plan artifact |
| 15 | Simulation Universe outcomes in class view (authorized) | **Missing** | SU1 resultJson exists server-side; no class-level aggregate; gated by SIMULATION-UNIVERSE-1.md §70 |
| 16 | Activity vs participation vs evidence vs mastery distinctions in a teacher view | **Partially implemented** | distinctions exist in learner surfaces (evidenceLevel, coverage counters, insights honesty notes); no teacher surface shows them |
| 17 | Teacher-controlled dismissals of insights | **Missing** | LearningAction is learner-owned; nothing teacher-owned exists |
| 18 | Meaningful audit of teacher access to class evidence | **Missing** | no audit write on any evidence read |
| 19 | Individual learner profiling for teachers | **Explicitly out of scope** (this milestone and the product) | strategy: "never a surveillance surface"; CI pin "never to infer individual mastery" |
| 20 | Institution-wide cohort intelligence | **Explicitly out of scope** (capability #8, separate milestone) | strategy #8; owner directive: one milestone at a time |
| 21 | Per-student reports/leaderboards/behaviour scores | **Explicitly out of scope** (unsafe) | CI evidence charter; strategy anti-surveillance |
| 22 | LLM-generated mastery scores or predictions | **Explicitly out of scope** (unsafe) | strategy "no LLM-set scores"; mastery engines deterministic |
| 23 | Cross-institution cohort comparison | **Explicitly out of scope** | isolation structural; no org-wide learner query |
| 24 | Recording/transcription-based engagement analytics | **Explicitly out of scope** (unsafe) | CI charter: never collected; ADR-020 live-only |
| 25 | Payments/monetization of the studio | **Explicitly out of scope** | Phase 8 deferred; free pilot |

## 7. Product direction recorded before implementation (Phase 2)

The Studio is built on the existing Learning Intelligence Graph and evidence model, for ONE teacher's OWN classes:

- **Class evidence coverage and gaps** — per-topic aggregate counters (learners with evidence, without, insufficient) from the real mastery rows of roster learners; honest absence preserved.
- **Concept-level understanding** — aggregate mastery-band distributions per topic (LEARNING/DEVELOPING/STRONG/NEEDS_REVISION/INSUFFICIENT_EVIDENCE counts) + evidence-weighted accuracy (Σ/Σ, never averaged) + evidence quantity (distinct answers) shown beside every number.
- **Explainable reteaching priorities** — deterministic priority ranking citing the real numbers behind it (counts, weighted accuracy, evidence quantity, verified bank); no LLM; no invented concept mappings — the topic set comes from the class's consented learners' real evidence, never from class-title text matching.
- **Classroom learning trends** — idempotent per-day class snapshots (server-computed, written on read only on genuine change — the twin precedent) + deterministic day-over-day trend when ≥2 snapshots exist; honest "first day — trend appears as snapshots accumulate".
- **Intervention planning** — teacher-owned per-class reteach plan items (add/reorder/note/complete/dismiss) tied to the topics the evidence names; teacher-controlled dismissals persist.
- **Simulation Universe outcomes** — aggregate tier counts and criteria roll-ups from consented learners' COMPLETED runs of scenarios whose alignments resolve; decision-quality vocabulary only; the verbatim "does not prove mastery" note carried; zero writes to any mastery table (pinned).
- **Distinctions kept visibly different** — participation (bookings/attendance counts), activity (submitted-attempt counts), evidence quantity (distinct evidence), mastery state (bands), recommendation priority — separate payload sections, separate labels, never merged into one score.
- **Class-level summaries only** — every aggregate enforces a minimum cohort size (MIN_COHORT_LEARNERS = 3) before any topic-level distribution is shown; below it the studio shows honest "cohort too small" with counts only. No per-student row, id, name, or state can appear in any teacher payload (structurally: the DTO schemas have no per-learner field; pinned by tests).

## 8. Hard privacy requirements recorded before implementation (Phase 3)

1. **Consent-gated evidence use**: a NEW student-side `ConsentRecord` purpose `CLASSROOM_LEARNING_EVIDENCE_SHARE`. A learner's evidence contributes to class aggregates only while the consent is granted and not withdrawn; withdrawal stops future aggregation immediately (checked at every aggregation, the CI enqueue/claim precedent). No consent ⇒ zero contribution, honestly reflected in the cohort counts.
2. **Aggregate-first**: all teacher payloads carry counts, distributions and reasons only. No per-learner identifiers, rows, or states ever leave the server for a teacher. Topic-level detail requires the cohort minimum.
3. **Strict authorization chain**: session → `requireApprovedTeacher` → class ownership (`classSession.teacherProfileId === profile.id`, honest 404 otherwise) → roster derived from THAT class's bookings only. No org-wide or cross-class learner query exists in the slice.
4. **No cross-institution leakage**: aggregation is keyed by `classSessionId` via its own roster; institution audiences change nothing about the join (the roster is the same booking table); no `organizationId`-based learner query is introduced.
5. **No individual profiling outside authorized educational purposes**: no behaviour scores, no engagement predictions, no personality/potential language; participation is attendance evidence exactly as the existing trust/CI surfaces define it.
6. **No LLM-generated mastery scores; no client-trusted evidence; no invented explanations**: mastery states are read from the existing rows (never recomputed, never inferred); all numbers come from server-side DB reads; every displayed reason cites the underlying counts.
7. **Student ownership preserved**: consent records already flow through export (`consentRecords`) and deletion; the new teacher-owned tables are class-owned (cascade via ClassSession) and the new audit events are explicitly deleted with the actor's account (the `classroomEvaluationDispute` FK-less-delete precedent); export/deletion additions follow the honest pin-update precedent.
8. **Audit**: meaningful access recorded (teacher views class evidence; consent grant/withdraw; plan mutations) through an append-only audit-event table following the established per-domain pattern, written inside the state-change transaction where applicable.
9. **Unknown/insufficient stays unknown/insufficient**: unclaimed evidence, withdrawn consent, thin banks, unresolved scenario alignments, too-small cohorts, missing snapshots — every one renders an explicit honest state, never a fabricated zero or percentage.

## 9. The chosen vertical slice (highest-value confirmed gap)

The highest-value gap confirmed by the matrix is **#9–#14 taken together as ONE end-to-end slice**: consent-gated, aggregate-first class learning evidence with explainable reteaching priorities, a teacher-controlled plan, and idempotent trends — capability #6's exact sentence, one class at a time. The slice reuses: `ConsentRecord` purpose pattern, `requireApprovedTeacher` + profile-ownership guards, `computeCoverage`-style evidence-weighted math over the pinned mastery semantics, the twin's idempotent-write-on-read precedent for snapshots, the append-only audit pattern, the standard route contract, and the teacher dashboard's tab structure. It adds: one additive migration (three new tables: per-day class evidence snapshots, per-class reteach plan items, TIS audit events — plus nothing else; no indexes needed on existing tables, both mastery tables already carry `@@index([studentId, status])` and `SimulationRun` carries `@@index([studentId, status])`), three route paths (`GET /api/teach/class-evidence`, `POST /api/teach/class-evidence/plan`, `GET|POST /api/learning/class-evidence-consent`), one focused service module, and one new tab in the existing teacher dashboard view. Explicitly NOT in this slice: institution-wide aggregates (#8), per-student anything, CI pipeline changes, planner-engine changes, new hash views or nav items, payments.

## 10. Integrity commitments recorded before implementation

- The existing CI-1…CI-7 services, routes, tables and pins are preserved byte-for-byte; no CI file changes except none — the slice touches no CI module.
- BANK/RIISHE/ACADEMIC attempt/mastery/revision/mistake/proof/twin/planner behaviour is untouched; mastery tables are READ-ONLY in this slice; zero writes to any learning-evidence table.
- No second mastery engine; no averaged parent bands; evidence-weighted aggregation only; banned-vocabulary discipline carried into all new copy; the six-way separation enforced in payload structure and tests.
- Additive migration only; empty-database + existing-data-preservation + schema-drift tests follow the SU1 migration-test pattern.
- Route contract (sameOrigin, zod, fail-closed ownership, per-owner rate limits, no-store, honest 404/503) verified by tests before publication; CSRF sweep extended to the new routes by the existing registry-driven test.
- Full regression suite + focused suites + lint + tsc + production build must pass before push; browser acceptance (desktop 1440×900 + mobile 390×844) captured as genuine screenshots; real CI run IDs verified to completion; exactly ONE implementation PR left OPEN/UNMERGED for owner approval; the automation never merges.

## 11. Environment note (session facts, no impact on product code)

Work runs in the dedicated git worktree `/home/z/bean-tis1` on `feat/teacher-intelligence-studio-1` (the SU1 worktree isolation pattern, per the CP-27/CP-28 sync-daemon disclosure). Durable GitHub authorization verified at session start (`bean-auth-status` EXIT 0, identity `mrjoker0471`, push permission true); no login requested. `/home/sync` (OSS-backed) does not enforce permission bits — disclosed platform limitation already recorded in the toolkit AUTH-ARCHITECTURE addendum.
