# BEAN FUTUREPATH 1 — AUDIT (written before any application code)

- **Milestone**: `bean-futurepath-1` (2031-strategy capability #7 — BEAN FuturePath)
- **Base**: verified live `main` = `4f4541fc793cc7a397f41d32ccca95a204db98ba` (ls-remote byte-exact; TIS-1 terminal tip)
- **Written**: 2026-12-07, before any schema, API, UI or test change on `feat/bean-futurepath-1`
- **Method**: strategy + roadmap + milestone ledger read; five subsystem audits (goals/planning, Learning Intelligence Graph + Digital Twin, Proof/RIISHE/Simulation evidence, auth-consent-privacy-export-deletion contracts, career/TIS-1 UI conventions) performed against the exact base commit; every claim below cites a file path on that commit.

**Scope statement.** FuturePath is the learner-controlled goal-trajectory system:
CURRENT VERIFIED LEARNING STATE → LEARNER-STATED TARGET → HONEST GAP → REALISTIC SEQUENCE → ACTIONABLE NEXT STEPS.
This audit classifies what exists, what is missing, what needs hardening and what is explicitly out of scope, then commits to ONE end-to-end vertical slice. It does not rebuild existing goals, planners, career catalogues or the mastery engine.

---

## 1. What the foundation already provides (verified on the base commit)

### 1.1 The only mastery truth chain (must be consumed read-only, never duplicated)

Immutable `Attempt` rows (SUBMITTED/TIMED_OUT over `verificationStatus: 'VERIFIED'` bank questions, `prisma/schema.prisma:227`) → deterministic engines `recomputeTopicMastery` (`src/lib/learning/mastery.ts:230`) / `recomputeAcademicTopicMastery` (`src/lib/learning/academic-mastery.ts:52`) → `TopicMastery` (:1562) / `AcademicTopicMastery` (:1591) rows → twin classifier `classifyTopicState` (`src/lib/learning/twin.ts:83`) → `LearningTwinSnapshot` (:1633, versioned + sha256-fingerprinted per `(guestId, domain, scopeKey)`) → Proof-of-Mastery anchoring (`src/lib/learning/proof-service.ts:348`).

Pinned semantics (single source of truth `src/lib/learning/mastery-semantics.ts`): `MIN_EVIDENCE_QUESTIONS = 5`, `STRONG_THRESHOLD = 80`, `DEVELOPING_THRESHOLD = 60`; `MasteryStatus = NOT_ASSESSED | INSUFFICIENT_EVIDENCE | LEARNING | DEVELOPING | STRONG | NEEDS_REVISION`; twin categories `DEMONSTRATED | REGRESSED | INSUFFICIENT_EVIDENCE | NOT_ASSESSED | NOT_ASSESSABLE`. Practice gate `PRACTICE_MIN_QUESTIONS = 4`, diagnostic gate `DIAGNOSTIC_MIN_BANK = 6`. RIISHE `t:` labels, studio activity, mapping activity and simulation outcomes are structurally quarantined from mastery (pinned no-leak test batteries).

### 1.2 Node identity and the concept universe

`buildExamNodeId` / `parseExamNodeId` (`src/lib/learning/graph.ts:58/:76`) and `buildAcademicNodeId` / `parseAcademicNodeId` (:114/:130) — domain-qualified slug chains, the only concept ids. Only edge kind: `CONTAINS` (:151). **No prerequisite/similarity edges exist anywhere** — they are architecture-reserved and must not be invented by FuturePath. Verified document→concept mappings (`DocumentTopicMapping`, schema :2995) carry the trust gradient `SUGGESTED < OWNER_CONFIRMED < CURATOR_VERIFIED`, but they are learning context, never mastery.

### 1.3 Deterministic next-step machinery (the sequencing vocabulary)

- `nextStepFor(state, verifiedBank, {...})` (`graph.ts:248`) — per-topic deterministic next step with an honest reason string, gated by bank sizes.
- `buildVisibleActions` / `rankActions` (`actions-service.ts:28`, `actions.ts:103`) — hub-level ranked actions with lifecycle suppression.
- Revision ladder (`src/lib/learning/revision.ts`, `[1,3,7,14,30,60]`, timezone-aware due states), mistake ledger (`MistakeRecord`), day planner (`plan-service.ts` / `planner.ts`).
- Coverage aggregation `computeCoverage` (`graph.ts:176`) — evidence-weighted `Σ correctDistinct / Σ evidenceQuestions`, never averaged percentages; parent nodes carry no mastery band.

### 1.4 Existing goals and preferences (the learner-stated surface that exists today)

- `StudyGoal` (schema :466): `title`, optional `examId`/`topicId`, optional `targetDate`, `status ACTIVE|COMPLETED|ARCHIVED`; routes `GET/POST /api/student/goals`, `PATCH/DELETE /api/student/goals/[id]`; UI `#/goals` (`goals-view.tsx`). **No motivation, no pause lifecycle, no goal progress, no concept-gap view; the create/edit UI never sends exam/topic; account-scoped only (studentId), absent from guest claim.**
- Learner preferences: `Student.preferencesJson` (`dailyMinutes`, `goalExam` free text, `learningStyle`, ...) — everything learner-STATED; the stated-vs-observed split is rendered honestly in `LearningInsightsDTO` (`src/lib/learning/dto.ts:166`). Nothing is inferred.
- Planner join: `GOAL_WORK` plan tasks and `LearningAction` rows reference the goal id inside `evidenceJson` / `actionKey` only — no relational goal→evidence join, and undated goals are invisible to the planner (`planner.ts` `goalsNearTarget`).

### 1.5 Contracts every new learner-owned model must join

`guestIdSchema` + `assertLearningOwner` (`src/lib/learning/scope.ts:190`, fail-closed 503 / foreign-claimant 403 / guest-bearer), `sameOrigin` (`src/lib/auth.ts:146`), per-owner rate limits, zod DTOs in per-domain files, additive-only migrations (`prisma/migrations/<ts>_<milestone>/`), schema-drift gate in CI (`.github/workflows/ci.yml`), and registration in exactly four lifecycle flows: claim-guest (`claim-guest/route.ts`), export v2 (`account/export/route.ts`), account deletion (`account/delete/route.ts` + preview counts) and guest purge (`api/account/route.ts`). View registration: `Route` union + `parseHash`/`routeToHash` (`src/lib/store.ts`), page switch (`src/app/page.tsx`), nav defs (`src/lib/navigation.ts`, learner-personal → `MY_LEARNING_MENU`).

### 1.6 Career domain (Phase 7) — relevance boundary

`StudentCareerSkill` (schema :1252) is **self-stated only** (`verificationLabel` server-forced to `SELF_DECLARED` at `career/skills/route.ts:54`); no learning-evidence linkage exists anywhere in the career domain (`docs/PHASE7_CAREER_PORTFOLIO.md`). There is no reliable evidence substrate for "career skill" requirements — FuturePath must not pretend one exists.

### 1.7 Simulation Universe + TIS-1 relevance

`SimulationRun` outcomes are decision-quality only (`MODEL|ACCEPTABLE|POOR|SKIPPED` + verbatim `SIMULATION_UNPROVEN_NOTE`); zero mastery writes, pinned by test. TIS-1 surfaces them to teachers only under consent + audit-gated contract extension (`buildSimulationAggregates`, `src/lib/teacher-intelligence/service.ts:260`). For FuturePath, simulations can be **linked as optional practice contexts** (with their unproven note carried verbatim) — never as evidence of goal attainment.

---

## 2. Gap matrix

Legend — 1 = already implemented and usable; 2 = partially implemented; 3 = missing; 4 = needs hardening; 5 = explicitly out of scope.

| # | Capability (BFP-1 directive) | Status | Evidence (base commit) | Disposition |
|---|---|---|---|---|
| 1 | Learner-stated goal records (create/edit) | **2** | `StudyGoal` + `#/goals`; no motivation/outcome fields; UI cannot attach a topic | FuturePath goals carry the full stated record (target, motivation, optional outcome note, optional deadline) |
| 2 | Goal lifecycle pause/resume/complete/archive | **3** | `StudyGoal` has only ACTIVE/COMPLETED/ARCHIVED, no PAUSED, no transition discipline | Implement lifecycle with a validated transition matrix |
| 3 | Goal history preservation | **3** | No goal event log; `updatedAt` only | Append-only goal event records for material stated changes |
| 4 | Never infer preferences/ambition/ability | **1** | Stated-vs-observed split (`insights.ts`); nothing inferred anywhere | Preserve: FuturePath stores only learner-stated facts |
| 5 | Evidence-backed current state per concept | **1** | Twin classifier + mastery tables + `loadLearnerTopicState` (`graph-service.ts:89`) | Reuse verbatim (read-only consumer; recompute-then-read per `mastery.ts` contract) |
| 6 | Honest unknown states (NOT_ASSESSED / INSUFFICIENT_EVIDENCE / NOT_ASSESSABLE) | **1** | `twin.ts` categories + `STATUS_LEGEND` + `resolved:false` patterns | Reuse statuses verbatim; unknowns stay unknown |
| 7 | Activity ≠ assessment ≠ mastery distinction | **1** | Schema quarantine comments + pinned no-leak tests | Preserve; FuturePath never promotes studio/mapping/simulation rows |
| 8 | Proof-of-Mastery eligibility reuse | **1** | `proof.ts` deterministic 4-requirement eligibility; `TOPIC_MASTERY_STRONG` | Link eligible requirements to the EXISTING proof flow; no second proof system |
| 9 | Simulation outcomes under established semantics | **1** | `SIMULATION_UNPROVEN_NOTE`; decision-quality only | Optional context links only; unproven note carried verbatim |
| 10 | Goal → target requirements mapping (explicit, with provenance) | **3** | Nothing joins a goal to concept requirements; `StudyGoal.topicId` unused by UI | Learner-stated requirements over catalogue nodes with `LEARNER_STATED` provenance; unresolved nodes stay honestly UNMAPPED |
| 11 | Verified vs unknown requirement distinction | **3** | Nothing | Node resolution at read time (chain-integrity pattern of `graph-service.ts:813`); no invented equivalences |
| 12 | Honest gap analysis per requirement | **3** | Nothing at goal level | Per-requirement board: twin category + evidence numbers + why; **no goal-level percentage, no gap score** |
| 13 | Realistic trajectory (sequence from verified prerequisites) | **3** | No prerequisite edges exist (reserved); `nextStepFor` is per-topic only | Deterministic ordering from *verified states only* (revision-due → evidence gaps → diagnostics → demonstrated→prove), dependencies made visible as ordered stages; never fabricated prerequisites |
| 14 | Explainable steps (why each step appears) | **2** | `nextStepFor`/actions carry reason strings — but not goal-linked | Every step carries a reason derived from shown evidence state (same discipline as `nextStepFor`) |
| 15 | Learner control over steps (edit/reorder/reject/pause) | **3** | Plan tasks allow COMPLETE/SKIP/DEFER — not goal-linked | Step-level dismiss/restore/reorder; controls survive recomputation and are versioned |
| 16 | Avoid fabricated dates / success probabilities | **1** | No such fields anywhere | Keep absent; only arithmetic deadline visibility (days remaining) like `planHint()` |
| 17 | Evidence-backed progress over time | **2** | Twin snapshots version per (domain, scope) + `changeSummaryJson`; nothing goal-linked | Trajectory versions (fingerprint + factual change summary) anchored to the twin snapshot of the goal's scope |
| 18 | Safe recomputation when evidence/goals change | **1 (pattern)** | Twin reconcile: fingerprint match ⇒ zero writes; P2002 convergence (`twin-service.ts:118`) | Same recipe: canonical JSON + sha256 fingerprint + idempotent reconcile + bounded race handling |
| 19 | Link steps to existing learning experiences | **2** | Deep-link routes exist (`#/topic/<id>`, `#/academic/course/<slug>`, `#/simulations`, `#/learning`) but are not goal-linked | Steps deep-link only; no new learning experiences |
| 20 | Guest-bearer + claim support for goals | **3** | `StudyGoal` is account-scoped only | FuturePath tables dual-ownership (`guestId` + nullable `studentId`) like the learning family |
| 21 | Export / deletion / purge participation | **1 (contract)** | Four flows verified (`§1.5`) | Register all new tables in all four flows |
| 22 | Consent + audit for learner data | **1 (pattern)** | `ConsentRecord` purposes; `TeacherIntelAuditEvent` | FuturePath goals are private to the learner — no secondary-use surface in this slice ⇒ no new consent purpose needed; goal event log provides the trail |
| 23 | Career/skill-development goals with evidence | **5** | No evidence substrate in career domain (`§1.6`) | Out of scope for evidence mapping; stated-only career-flavoured goals remain storable as free text (honest, unmapped) |
| 24 | Cross-domain (EXAM+ACADEMIC) unified overview API | **5 for this slice** | `overview` is exam-only; aggregates are per-domain by parameter | A goal pins ONE domain+scope (exam or course); no new cross-domain aggregate engine |
| 25 | Institution/teacher visibility of goals | **5** | TIS-1 is aggregate-first over consented classroom evidence only | Private learner goals never surface to teachers/institutions in this slice |

### Discovered defect (disclosed, OUT of BFP-1 scope)

The knowledge map's academic course picker passes the course slug through the `examSlug` client parameter (`knowledge-map.tsx` `selectCourse` → `api.learningGraph(guestId, {domain, examSlug})`), while the academic graph branch reads only `courseSlug` (`graph/route.ts:52`, `graph-service.ts:681`) — course switching in the map silently falls back to the first visible course. Exam-domain flows are unaffected (they pass `courseSlug` explicitly). This belongs to shipped LIF-1 surfaces, not FuturePath; it is recorded here honestly for the owner and is NOT fixed inside this milestone's branch (milestone-scoped discipline).

---

## 3. Vertical slice decision

**One slice: "Goal → verified requirements → honest gap board → explainable trajectory → actionable next steps → evidence-backed revision — for a goal pinned to one curriculum scope (exam or academic course), plus honest stated-only goals where no mapping exists."**

Rationale:
- It is the highest-value missing capability: requirements 10–15 and 17 are the core FuturePath relationship, and nothing in the repo touches them.
- It is the smallest COMPLETE slice: goals without a mappable scope still work honestly (lifecycle + stated record + explicit "no verified requirement mapping available" state), so capability A holds universally while C/D activate only where the repository has reliable data (§1.1, §1.6).
- It reuses every pinned primitive: mastery chain (read-only), twin classifier, `MIN_EVIDENCE_QUESTIONS`/thresholds, canonical-JSON fingerprint recipe, `P2002` convergence, bank gates, deep-link routes, four lifecycle flows, guard order.

### What will be built (additive only)

- **Schema (one additive migration, four tables)**: `FuturePathGoal` (dual-ownership; stated fields: title, motivation, outcome note, optional target date; optional `domain`+`scopeKey` pin; status lifecycle ACTIVE/PAUSED/COMPLETED/ARCHIVED), `FuturePathRequirement` (goal-scoped catalogue-node requirement, `LEARNER_STATED` source, unique per goal+node), `FuturePathTrajectory` (versioned canonical state + sha256 fingerprint + previous fingerprint + factual change summary + twin-snapshot anchor), `FuturePathGoalEvent` (append-only material-change log). No existing table is altered.
- **Domain engine** (pure, deterministic, testable): requirement state classification (twin categories verbatim), deterministic stage ordering from verified states only, learner-control carry-over, fingerprint idempotency. Imports pinned constants; adds zero new thresholds, zero probabilities, zero dates.
- **API** under `/api/learning/futurepath*` with the exact graph-route guard order (`guestIdSchema` → `assertLearningOwner` → zod → service → `no-store`), `sameOrigin` on every mutation, per-owner rate limits, honest 404/403/409, and registration in claim/export/delete/purge.
- **UI**: one new learner view `#/futurepath` registered in `MY_LEARNING_MENU` — first-use/empty state, create flow (stated fields + optional domain/scope/concept pickers over the real catalogues), goal list with factual counts, goal detail (stated block with provenance, gap board, trajectory with version history, step controls), insufficient-evidence and unmapped-requirement states, loading/error states, desktop+mobile, keyboard accessible.

### Explicitly out of scope for BFP-1

- Cross-domain aggregate trajectories; prerequisite-edge creation; any new mastery/proof/simulation semantics; LLM-set scores or inferred targets; teacher/institution surfaces for goals; career-domain evidence mapping; changes to `StudyGoal` or `#/goals` (the existing surface stays untouched); any non-additive migration.

---

## 4. Honesty and privacy plan (mapping the directive's red lines to mechanisms)

| Red line | Mechanism in this slice |
|---|---|
| No LLM-set mastery/ability/proof scores | FuturePath writes no score columns anywhere; states come only from the twin classifier |
| No intelligence/personality/worth/guaranteed-success predictions | No predictive field exists in the schema; no probability computation in the engine |
| No inferred preferences | Only learner-stated fields are stored; nothing is derived into preferences |
| No fabricated requirements/prerequisites | Requirements are learner-stated over catalogue nodes; ordering derives from verified evidence states only; no edge invention |
| Unknown stays unknown / insufficient stays insufficient | Verbatim twin categories; UNRESOLVED requirement = honest UNMAPPED state with no gap inference |
| Explanations + provenance on recommendations | Every step carries a reason + evidence numbers; requirement source rendered (`You stated this`); trajectory versions carry factual change summaries |
| Guest-claim / export / deletion / purge | All four flows registered for all four tables |
| Server-side authorization, fail closed | `assertLearningOwner` guard order copied from `graph/route.ts`; `sameOrigin`; rate limits; never client-trusted ids |
| Institution/organization boundaries | Academic scope respect `resolveAcademicViewer` + `canViewCourse` (invisible ≡ nonexistent) |
| No private-goal leakage to teachers/institutions | No teacher/institution API or UI in this slice; goals never join any aggregate |
| AI assist boundaries | No LLM anywhere in the slice (deterministic engine only) |

*Audit ends. Application code begins only after this document is committed.*
