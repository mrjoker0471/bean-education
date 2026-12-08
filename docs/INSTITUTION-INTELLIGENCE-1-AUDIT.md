# INSTITUTION INTELLIGENCE 1 — PRE-IMPLEMENTATION AUDIT

Milestone: `institution-intelligence-1` — capability #8 of the 2031 build order.
Audit record written BEFORE any application code, on the verified base
`c4a729c691912bd865931038fac00af52b0605b3` (= live origin/main at kickoff, fetch-verified;
PR #103 / BFP-1 closeout gate PASS; ledger entry #47 COMPLETE; CP-31 bundle sha256-verified;
zero open PRs). Method: three independent source-level audits (institution architecture,
LIG/twin/evidence contracts, consent/privacy/audit contracts) + strategy/roadmap alignment.
Every claim below cites a real file path on the audited base.

## 1. THE ROADMAP DEFINITION THIS MILESTONE MUST SATISFY

`docs/BEAN-EDUCATION-2031-STRATEGY.md` line 32 (verbatim): "8. **Institution
Intelligence** — org-scoped aggregates over the graph with membership authorization;
cohort coverage and outcomes without exposing any individual's private graph."

Prior milestones deliberately reserved this capability, and both pinned the boundary in
writing:

- TIS-1 audit: "Cross-institution isolation: learning-evidence tables carry no
  `organizationId` — tenant isolation is structural only because no feature joins learner
  evidence to organizations … **institution-wide aggregates are capability #8 (explicitly
  NOT this milestone)**" and gap rows "20 | Institution-wide cohort intelligence |
  **Explicitly out of scope** (capability #8, separate milestone)" / "23 | Cross-institution
  cohort comparison | **Explicitly out of scope**".
- BFP-1 audit §3 (verbatim): "teacher/institution surfaces for goals" out of scope; §4:
  "goals never join any aggregate".

So II-1 is exactly the first feature that joins learner evidence to organizations — which
makes the privacy red lines in the kickoff the primary engineering constraint, not an
afterthought.

## 2. SUBSYSTEM AUDIT (facts on the verified base)

### 2.1 Organization, membership, roles, authorization — EXISTS AND WORKING

- Models `Organization` (orgType, verificationStatus DRAFT→PENDING_REVIEW→APPROVED/REJECTED,
  APPROVED⇄SUSPENDED, isActive soft-archival), `OrganizationMembership` (role
  OWNER|ADMIN|INSTRUCTOR|STAFF|LEARNER|CAREER_COORDINATOR|RECRUITER; status
  INVITED|ACTIVE|SUSPENDED|LEFT; @@unique([organizationId, studentId])),
  `OrganizationGroup` (the cohort/batch: academicYear/programmeLabel/batchLabel/sectionLabel/
  trackLabel, capacity ≤2000, ACTIVE|ARCHIVED), `OrganizationGroupMembership`
  (enrollmentState ACTIVE|LEFT, rows never deleted), `OrganizationAuditEvent` (append-only,
  entityType ORGANIZATION|MEMBERSHIP|INVITATION|GROUP|GROUP_MEMBERSHIP|ASSIGNMENT|CREDENTIAL|
  ANNOUNCEMENT|RESOURCE), `OrganizationInvitation` (SHA-256 tokenHash, INVITABLE_ROLES never
  OWNER/ADMIN), `OrganizationAssignment`/`AssignmentSubmission` — prisma/schema.prisma
  lines 997–1226. Schema invariants: "A membership NEVER elevates Student.role".
- Server authorization source of truth `src/lib/institution.ts` (409 lines):
  `ORG_ADMIN_ROLES=['OWNER','ADMIN']`, `ORG_INSTRUCTOR_ROLES=['OWNER','ADMIN','INSTRUCTOR']`,
  fail-closed DB-backed guards `requireActiveMembership`, `requireOrgRole`,
  `requireOrgAdmin`, `requireOrgInstructor` (discriminated-union results with
  401/403/404), pure `evaluatePrivateClassAccess`, `isLegalVerificationTransition`,
  `isOperationalOrg` (APPROVED && isActive), `evaluateMemberAction` (last-owner
  protection), `appendOrgAudit(tx, …)` (in-transaction audit write), DB-row-count 24h
  rate limiting (`countRecentOrg`/`orgRateLimited`).
- Session/CSRF: `src/lib/auth.ts` — `getSessionStudent`/`requireStudent` (httpOnly
  `bean_session`, sha256 tokenHash, 30-day sliding), `sameOrigin(req)` (Origin-vs-host;
  non-browser passes). Per-route guards only; no middleware.ts
  (docs/API-SURFACE-GOVERNANCE-1.md §2).
- Platform-admin trust review: `requireAdmin()` (src/lib/teach.ts) over
  `/api/admin/organizations` (verification queue), `/api/admin/organizations/[orgId]/verification`
  (legal-transition-only decisions, reason ≥10 chars, audited), `/api/admin/organizations/[orgId]/audit`
  (last 50 org audit events, actor display names only).
- Client capability mirror (deliberate duplication, by design):
  `src/lib/capabilities.ts` `evaluateOrgCapabilities` — "A hidden button is NOT a
  substitute for server security."

### 2.2 Existing institution dashboards — COUNT-ONLY BY DESIGN

- `GET /api/organizations/[id]/dashboard` returns verification status, membership role
  flags and six activity counters + last-10 audit events. Route header comment: "no
  personal learning data (Riishe chats, documents, goals, notes, attempts) is ever
  included, and roster-style data never exposes emails."
- UI: `src/components/bean/views/institution-view.tsx` (org list, truthful verification
  badges), `institution-org-view.tsx` (2975 lines; sections overview|members|groups|
  classes|assignments|resources|reports via hash route `#/institution/:orgId/:section`),
  `institution-group-view.tsx` (roster/classes/assignments tabs), `admin-organizations-view.tsx`
  (trust review console). `ReportsPanel` (institution-org-view.tsx ~2622–2657) renders the
  six counters with the note "Every figure derives from this organization's own activity.
  Personal learning data … is never included, for any member."
- **Gap**: the institution surface contains ZERO learning-derived metrics. That absence
  was deliberate (Phase 7: "richer analytics would need institution-owned activity beyond
  this phase") and is precisely the II-1 gap.

### 2.3 Classroom Intelligence CI-1..CI-7 — EXISTS, but NOT institution aggregation

- CI-1 evaluation pipeline (jobs keyed to bookings with final attendance; per-class
  reports), CI-2 quality + governance (teacher dispute flow, admin Trust Center, 13-scenario
  reliability suite), CI-3 agent fleet + ISCED-F taxonomy + consent-gated observer, CI-4
  licence gate + retrieval + curator ledger, CI-5 reviewer governance (ExpertReviewerProfile,
  append-only events, self-review impossible) + durable language governance, CI-6 real expert
  network (honest ZERO activation), CI-7 pilot machinery (all-zero counts by design).
- Service seam: `src/lib/ci/**` uses narrow structural DB seams (`*DbFromPrisma`).
- Verified negative: **no institution-scoped aggregation exists in any CI module** — fleet
  reporting aggregates reviewer ledgers, never organization cohorts.

### 2.4 Learning Intelligence Graph — the aggregation kernel ALREADY EXISTS

- Pure engine `src/lib/learning/graph.ts`: `computeCoverage(states, opts?)` is
  **owner-agnostic** — `CoverageInput = { status: MasteryStatus; distinctEvidence: number;
  correctDistinct: number }` per topic; evidence-weighted parent accuracy
  (Σ correctDistinct / Σ evidenceQuestions, never averaged percentages; parents never
  receive a mastery band); honest `truncated` flag. An institution aggregate can feed it N
  learners' topic states unchanged.
- Node identity grammar `exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]` /
  `academic:<course>:<semester>:<paper>:<unit>:<topic>`; CONTAINS-only edges
  (prerequisites are architecture-reserved and never generated — an institution view must
  not invent them either).
- Chain-integrity resolution pattern: `buildTopicDetail` / `buildAcademicTopicDetail`
  (src/lib/learning/graph-service.ts) — resolve by full slug chain or return nothing.
- Verified bank gates: `PRACTICE_MIN_QUESTIONS = 4` (src/lib/exam-coverage.ts:40),
  `DIAGNOSTIC_MIN_BANK = 6` (src/lib/learning/diagnostics.ts:32).

### 2.5 Learning Digital Twin + mastery engines — the only truth chain

- Pinned semantics `src/lib/learning/mastery-semantics.ts`: MIN_EVIDENCE_QUESTIONS = 5,
  STRONG_THRESHOLD = 80, DEVELOPING_THRESHOLD = 60 — documented constants, not tunables.
- Deterministic engines `recomputeTopicMastery` / `recomputeAcademicTopicMastery` over
  immutable `Attempt` rows (SUBMITTED|TIMED_OUT only; distinct questions, latest answer
  wins) → `TopicMastery` / `AcademicTopicMastery` rows (per-learner-per-topic counters:
  status, accuracy, evidenceQuestions, attemptCount, correctDistinct).
- Twin classifier `classifyTopicState({masteryStatus, verifiedBank})`
  (src/lib/learning/twin.ts:83) → DEMONSTRATED | REGRESSED | INSUFFICIENT_EVIDENCE |
  NOT_ASSESSED | NOT_ASSESSABLE — shared by twin, proofs and FuturePath. NOT_ASSESSED is
  never persisted (no row = not assessed).
- Snapshot recipe: `canonicalJson` + sha256 `fingerprintState`; reconcile fingerprint match
  ⇒ zero writes; P2002 race convergence. Reused by FuturePath trajectories and TIS daily
  snapshots.
- **Institution aggregates must consume these rows READ-ONLY (recompute-then-read stays a
  learner-side contract; the org layer never recomputes mastery, never writes evidence
  tables).**

### 2.6 Proof-of-Mastery — reuse, never duplicate

- `ProofStatus = ACTIVE|REVOKED|SUPERSEDED`; eligibility = engine STRONG ∧ distinct
  evidence ≥ 5 ∧ accuracy ≥ 80 ∧ verifiedBank ≥ 1 ∧ node resolves. Proof claims freeze the
  mastery row's numbers. II-1 adds no proof semantics; if proof counts are surfaced they
  are read-only counters of existing rows.

### 2.7 Teacher Intelligence Studio (TIS-1) — THE closest precedent

- `src/lib/teacher-intelligence/{service,dto,constants}.ts` + routes
  `/api/teach/class-evidence(+/plan)`, `/api/learning/class-evidence-consent`.
- Consent: purpose `CLASSROOM_LEARNING_EVIDENCE_SHARE` on `ConsentRecord`; grant/withdraw
  idempotent + audited in-transaction; checked at EVERY aggregation; guests get honest
  `requiresSignIn` (no write path).
- Suppression: `MIN_COHORT_LEARNERS = 3` (constants.ts:15) — below it the payload is
  counts-only (`coverage: null`, `topics: []`, `priorities: []`) with a disclosed
  `cohortMinimum`/`topicDetailAllowed` block; below-minimum days store NO trend point
  (honest absence).
- Structural privacy gate: payload `safeParse` against the aggregate-only zod schema
  before leaving the service — "NO schema below can represent a per-learner row,
  identifier or state" (dto.ts header).
- Aggregation: `accumulateMasteryRows` keyed `domain:refId` over
  `topicMastery`/`academicTopicMastery` (take 5000 each), band counts from mastery status,
  `weightedAccuracyPct = round(Σ correctDistinct / Σ distinctEvidence × 100)` (null when no
  evidence — never a fabricated zero), deterministic priority score with reasons citing the
  real numbers, bounds MAX_TOPICS_IN_VIEW=40 / trend ≤30 points.
- Snapshots: `ClassroomEvidenceSnapshot` @@unique([classSessionId, dayKey]), fingerprint
  idempotent upsert, "Dropping snapshots loses nothing that is not re-derivable from live
  evidence".
- Read auditing: `writeAccessAudit` (best-effort) — the ONLY read-audit precedent in the
  repo.

### 2.8 BEAN FuturePath — consumer precedent for honest gap semantics

- `classifyRequirementGap` consumes `classifyTopicState`; trajectories stage evidence
  discipline (Repair → Establish → Strengthen → Demonstrate) with `nextStepFor` bank gates;
  fingerprinted versioned state. Goals are learner-private and "never join any aggregate"
  (BFP-1 §4) — **II-1 must not surface goal data in any institution payload.**

### 2.9 Simulation Universe — decision-quality only

- `SimulationRun` outcomes are MODEL|ACCEPTABLE|POOR|SKIPPED tier counts; writing zero rows
  to any mastery table. SU-1 pinned: "Surfacing scenario participation anywhere near
  mastery/twin requires an explicitly audited evidence-contract extension first" — TIS-1
  was that extension for class aggregates (tier counts with the verbatim
  SIMULATION_UNPROVEN_NOTE). II-1 may include the same count-only simulation aggregates per
  consented cohort; never per-learner.

### 2.10 Consent, privacy, export, deletion, audit — reusable contracts

- `ConsentRecord` (per-purpose rows; cascade on student deletion) — purposes today:
  CLASSROOM_LEARNING_EVIDENCE_SHARE (TIS), CLASSROOM_INTELLIGENCE_TEACHER (CI). **No
  institution-purpose consent exists.** Under-18 accounts refused outright (schema
  preamble; guardian flow ships separately).
- Export `GET /api/auth/account/export` (bean-export-v2) includes consentRecords and
  organization memberships (ids only). Deletion `POST /api/auth/account/delete` and guest
  purge `DELETE /api/account` run one-transaction deleteMany cascades keyed by
  studentId/guestId. Guest claim `POST /api/auth/claim-guest` moves `studentId: null` rows
  across 21 learner tables — **aggregates must therefore compute from live rows at read
  time, never from identity-bearing historical stores.**
- Audit streams: per-domain append-only event tables
  (`TeachAuditEvent`, `OrganizationAuditEvent`, `CareerAuditEvent`, `AcademicAuditEvent`,
  `TeacherIntelAuditEvent`); `appendOrgAudit(tx, …)` is the org-stream writer; reads of
  dashboards/aggregates are NOT audited anywhere except TIS.
- Rate limiting: in-memory sliding window `rateLimited(key, limit, windowMs)` +
  `clientKey(req, scope)` (src/lib/rate-limit.ts) for API scopes; DB-row-count limiter for
  org lifecycle. TIS route shape: `dynamic='force-dynamic'`, `runtime='nodejs'`,
  guard → param validation → rate limit → service; mutations add `sameOrigin`; private
  payloads `Cache-Control: no-store`.

### 2.11 The organization↔curriculum link — EXACTLY ONE exists

- `AcademicCourse.organizationId` (plain ref) + `visibility: PRIVATE|ORG|PUBLIC`
  (prisma/schema.prisma ~2756; `canViewCourse` in src/lib/academic.ts). ORG courses owned
  by the institution are the only institution-owned curriculum there is.
- **No org→Exam mapping model exists.** `ClassSession.subject` is free text; no
  enrollment table ties a learner to an exam. Any EXAM-domain institution coverage can
  therefore only be derived from consented members' actual evidence rows (the TIS pattern),
  disclosed honestly as evidence-derived — never claimed as syllabus coverage.

## 3. GAP MATRIX

Legend: 1 = existing and working · 2 = partially implemented · 3 = missing ·
4 = needs hardening · 5 = out of scope for II-1.

| # | Capability / concern | Status | Evidence |
|---|---|---|---|
| 1 | Org membership, roles, fail-closed route guards | 1 | institution.ts guard family; phase7-org-access tests |
| 2 | Append-only org audit stream + platform-admin readback | 1 | OrganizationAuditEvent; /api/admin/organizations/[orgId]/audit |
| 3 | Org dashboard counters (non-learning) | 1 | /api/organizations/[id]/dashboard; ReportsPanel |
| 4 | LIG evidence-weighted coverage kernel (owner-agnostic) | 1 | graph.ts computeCoverage |
| 5 | Twin classifier honest five categories | 1 | twin.ts classifyTopicState |
| 6 | Pinned mastery semantics 5/80/60 + recompute engines | 1 | mastery-semantics.ts; mastery.ts; academic-mastery.ts |
| 7 | Consent purpose mechanics + audited grant/withdraw | 1 | ConsentRecord; TIS service |
| 8 | Class-level consent-gated cohort aggregate (TIS) | 1 | teacher-intelligence/service.ts |
| 9 | Aggregate-only DTO + structural zod privacy gate | 1 | teacher-intelligence/dto.ts |
| 10 | Per-day fingerprint snapshots (idempotent) | 1 | ClassroomEvidenceSnapshot |
| 11 | Export / deletion / purge / claim lifecycle | 1 | account routes; claim-guest; tests |
| 12 | Org-owned curriculum (ACADEMIC ORG courses) | 1 | AcademicCourse.organizationId + canViewCourse |
| 13 | Institution-level learning aggregates | 3 | absent end-to-end (TIS-1 gap row 20) |
| 14 | Cohort (OrganizationGroup) learning intelligence | 3 | groups exist; zero learning aggregation |
| 15 | Institution-purpose learner consent | 3 | only two CI purposes exist |
| 16 | Org/group snapshot store + trend | 3 | only class-level snapshots exist |
| 17 | Institution attention areas w/ explainable reasons | 3 | absent |
| 18 | Institution intelligence UI | 3 | ReportsPanel has counters only |
| 19 | Read-access auditing for institution views | 4 | org mutations audited; reads not (only TIS audits reads) |
| 20 | Suppression rules for institution-level views | 4 | MIN_COHORT_LEARNERS=3 is class-scoped only; no subtraction-resistance design |
| 21 | Deletion/claim-correct aggregates | 4 | TIS precedent exists; no org-level pin |
| 22 | Small-cohort identity protection (subtraction/repeated queries) | 4 | no framework anywhere |
| 23 | Cross-institution comparison | 5 | TIS-1 gap row 23 out of scope |
| 24 | Individual learner drill-down for staff | 5 | red line — never built |
| 25 | Institution→EXAM curriculum binding | 5 | no model exists; honest evidence-derived only |
| 26 | New mastery engine / second graph / LLM scores | 5 | red line |
| 27 | Goal-level institution surfaces | 5 | BFP-1 §3/§4 pins |
| 28 | Teacher reteach-plan workflow at institution level | 5 | TIS plan stays class-scoped |
| 29 | Notification/email delivery, paid deps, new infra | 5 | Phase 7 known gap, separate concern |
| 30 | Changes to CI-1..7 machinery or reviewer governance | 5 | separate domain, no changes |

## 4. VERTICAL-SLICE DECISION (the highest-value missing end-to-end capability)

One coherent capability: **the institution-scoped, consent-gated, aggregate-only read
layer over the existing Learning Intelligence Graph**, with governance — capabilities A
(institution overview), B (cohort intelligence), C (institutional planning, minimal),
D (governance and trust) of the kickoff, built as one slice:

1. **A — Institution overview** (`GET /api/organizations/[id]/intelligence`):
   consented-member + qualifying-cohort summary; institution coverage and band
   distributions over the ACADEMIC org-curriculum universe ∪ evidence-derived topics;
   evidence sufficiency (INSUFFICIENT_EVIDENCE vs unknown) honestly separated; 14-day
   activity window; org trend from per-day snapshots (≤30 points, honest absence below
   detail minimum); topic view bounded to 40 by real evidence quantity.
2. **B — Cohort intelligence** (`GET /api/organizations/[id]/intelligence/groups/[groupId]`):
   per-OrganizationGroup aggregate over ACTIVE enrollments ∩ consented members; coverage +
   topic aggregates gated on ≥3 members-with-evidence; cohort comparison ONLY among
   qualifying cohorts in the org payload (neutral metric table, same metrics, no ranking
   language, size disclosed next to every row).
3. **C — Institutional planning (minimal, honest)**: attention areas derived ONLY from
   the evidence-backed priority recipe (needsRevision×3 + insufficientEvidence×2 +
   below-60 accuracy, reasons citing the real numbers, top 8, deterministic), each with an
   evidence-signal readout comparing earliest vs latest snapshot where history exists
   (FEWER/MORE support signals, UNCHANGED, or INSUFFICIENT_HISTORY — never a prediction),
   plus links into the org's EXISTING workflows (assignments / classes / groups sections),
   never a new planning engine.
4. **D — Governance and trust**: read access = ACTIVE membership ∧ role ∈
   {OWNER, ADMIN, INSTRUCTOR} ∧ `isOperationalOrg`; every read writes an
   `OrganizationAuditEvent` (new entityType `INTELLIGENCE`) via the established in-service
   best-effort pattern; provenance fields (algorithmVersion, schemaVersion, computedAt,
   consent counts, suppression disclosures) in every payload; learner-side consent surface
   (`GET/POST /api/learning/institution-evidence-consent`, purpose
   `INSTITUTION_LEARNING_EVIDENCE_SHARE`, audited grant/withdraw, guests get
   `requiresSignIn`); learner consent card mounted in the institution workspace overview
   for members.

Persistence: ONE additive table `OrganizationIntelligenceSnapshot`
(@@unique([organizationId, groupId, dayKey]), groupId "" = org-level scope, fingerprint
idempotent upsert, cascade from Organization, never keyed by learner). No other schema
change. No changes to mastery/graph/twin/proof/goal/CI code paths.

## 5. PRIVACY AND HONESTY MECHANISM TABLE (every red line → concrete mechanism)

| Red line (kickoff) | Mechanism |
|---|---|
| Strict institution/organization isolation | `requireStudent` + `requireOrgRole(ORG_INSTRUCTOR_ROLES)` + `isOperationalOrg` on every endpoint; group payload re-verifies `group.organizationId === orgId` (honest 404 otherwise); mastery queries are bounded `studentId IN consented-of-THIS-org` |
| No cross-tenant data leakage | Consented-member resolution is per-org from `OrganizationMembership` rows; another org's members can never enter the consented set; routes tested for cross-tenant 404/403 |
| No exposure of private learner graphs | Aggregate-only zod payload (counts/distributions/ratios/label snapshots); no schema field can carry a per-learner row or id; service `safeParse` gate before return |
| Aggregate-first presentation | Every displayed value is a count, band distribution, Σ/Σ ratio or label; no averages-of-percentages anywhere |
| Minimum cohort-size + suppression | `II_MIN_GROUP_LEARNERS = 3` (same floor as TIS `MIN_COHORT_LEARNERS`); below it a group is counts-only AND excluded from the institution roll-up |
| Small cohorts must not be recoverable by subtraction | Institution totals are computed ONLY over qualifying cohorts; below-minimum cohorts are excluded from ALL detail (disclosed as counts: cohortsBelowMinimum, excluded consented members); institution totals therefore equal exactly the sum of what is shown — nothing inferable by subtraction |
| Repeated-query / differential disclosure | No free-form slicing parameters (only org + one group id, both role-gated); suppression is deterministic (same data → same payload); no time-machine or per-topic drill-down endpoints; trend points carry the same suppression discipline |
| Consent and lawful purpose | New purpose `INSTITUTION_LEARNING_EVIDENCE_SHARE`; contribution requires granted && withdrawnAt === null, checked at EVERY aggregation; withdrawal stops contribution immediately; grant/withdraw audited; guests cannot write consent (requiresSignIn) |
| Respect learner ownership, export, deletion | Aggregates compute from live `studentId`-keyed rows at read time; deletion removes the learner (ConsentRecord cascades) → next read simply excludes them; snapshots are fingerprint idempotent, cascade from Organization, never keyed by learner, and re-derivable; export unchanged (consent rows + memberships already exported) |
| Administrative access auditable | Every intelligence read writes `OrganizationAuditEvent` (entityType INTELLIGENCE, action ACCESS_INTELLIGENCE / ACCESS_COHORT_INTELLIGENCE) with actor id+role and cohort-size disclosure in detail; visible in the existing admin audit readback |
| Unknown evidence remains unknown | Coverage distinguishes topicsWithInsufficientEvidence (INSUFFICIENT_EVIDENCE rows) from topicsWithoutEvidence (no row = NOT_ASSESSED / unknown); NOT_ASSESSABLE (verifiedBank 0) surfaced via verifiedBank; EXAM universe honestly disclosed as evidence-derived (no syllabus binding exists) |
| No LLM-generated mastery/ability scores | Service is deterministic; weightedAccuracyPct is Σ/Σ over real evidence or null; no model call anywhere in the module; no prediction of outcomes |
| No individual rankings or hidden profiling | No ranking of learners (learners are only counts); cohort summaries are neutral metric rows with sizes disclosed, no "best/worst" labels; attention areas rank TOPICS, not people |

## 6. EXPLICITLY OUT OF SCOPE (this milestone)

Cross-institution comparison; individual learner drill-down for staff; teacher reteach
plans at institution level; any new mastery/proof/simulation semantics; LLM-set scores;
goal-level institution surfaces; institution→EXAM mapping model; notifications/emails;
changes to CI-1..7, FuturePath, or any learner-owned flow's behavior; non-additive
migration; paid dependencies or new infrastructure.

## 7. TEST PLAN (mapped to kickoff Phase 6)

- Service (real isolated Prisma/SQLite): aggregation correctness (Σ/Σ, band counts, claim
  and consent joins), consent grant/withdraw immediacy, cohort minimum suppression +
  subtraction-resistance (below-min cohort excluded from totals; totals equal Σ shown),
  evidence-sufficiency vs unknown honesty, org-curriculum union for ACADEMIC, EXAM
  evidence-derived disclosure, attention determinism + reasons, snapshot idempotency +
  trend honest absence, cross-org isolation, no-write pin (zero changes to learner
  evidence tables), audit rows written.
- Routes: fail-closed session (guest 401), LEARNER/STAFF 403, non-operational org 403,
  cross-tenant 404, sameOrigin on mutations, rate limit, no-store, payload shape over the
  wire, consent route (guest requiresSignIn, idempotent grant/withdraw, audited).
- Migration: empty-database deploy + existing-data preservation + schema-shape pins.
- Deletion/claim regression: learner deletion removes contribution from the next
  aggregate; guest-claim joins the cohort only from claim time.
- UI/a11y: aggregate-only render, empty states, counts-only (suppressed) state, consent
  card states, ≥44px targets, keyboard labels, mobile + desktop.
