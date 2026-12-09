# EDUCATION RESEARCH INTELLIGENCE 1 — MANDATORY PRE-IMPLEMENTATION AUDIT

Milestone: `education-research-intelligence-1` (Roadmap capability #11)
Branch: `feat/education-research-intelligence-1`
Base: `83a8f632fb61fbcbfdb9d9f001c2c3f86dea5d3b` (= live `origin/main` at audit time, byte-exact)
Audit written: 2026-12-09 (this session) · Committed BEFORE any application code on the feature branch
Status: audit document only — **no application code exists in this commit**

---

## 0. Method and provenance of this audit

Every finding below was produced by reading the actual source tree at the base SHA. Three
parallel source-level surveys covered (A) learning evidence systems, (B) aggregate systems,
(C) identity/consent/ownership, followed by direct spot-verification of the critical
constants and schema rows (`MIN_COHORT_LEARNERS`, `II_MIN_GROUP_LEARNERS`, `ConsentRecord`,
`mastery-semantics.ts` thresholds, `requireAdmin`, CI5/OPS-2 pins). Line numbers refer to the
base SHA tree and are reproduced with the exact symbols.

**Sandbox anomaly disclosure (recorded for the ledger):** the local checkout was found at a
sandbox-generated commit `9b31fdf883098d33635c7374383f39cdc888d737` (message: bare UUID
`97e366e0-a1aa-497e-8ca7-9c5e9ae6a3f7`, author `BEAN Education Operator`, contained by NO
remote ref) whose content DELETES the PLP-1 records (audit doc, ledger rows, migration,
passport routes, screenshots). This is the documented sandbox auto-checkout anomaly pattern
(BA-1 precedent). The commit was preserved locally at branch `sandbox/anomaly-9b31fdf` (never
to be pushed) and local `main` was repaired to `origin/main` by a local ref position repair
(ordinary reset to the byte-exact remote tip — NOT a remote history rewrite), exactly the
BA-1 closeout precedent. All preflight gates were then verified against the integrated state
`83a8f63` (details recorded in the ledger when entry #51 is appended).

**External-reference verification disclosure:** outbound network access from this sandbox to
non-GitHub hosts (meity.gov.in, indiacode.nic.in, icmr.nic.in) failed (DNS resolution /
TLS timeouts), so external legal/ethics sources could NOT be re-fetched live this session.
Section 12 therefore (a) cites the repository's own reviewed legal-readiness artifact —
`docs/INDIA-DATA-PRIVACY-AND-PLATFORM-LEGAL-READINESS.md`, "Reviewed against sources as of
23 November 2026" (a prior milestone's documented primary-source review), and (b) records
canonical identities of external instruments with explicit **TO VERIFY** flags. No legal
compliance claim is made anywhere; professional legal review remains an open owner
requirement, exactly as the prior docs state.

---

## 1. Product definition (from the kickoff)

> "Education Research Intelligence — privacy-preserving, consent-based research slices over
> the graph for the education community (aggregate patterns, never individual surveillance)."

Research questions the strategy names: which curriculum concepts commonly show insufficient
evidence; which learning gaps recur across appropriately sized consented populations; how
demonstrated topic mastery changes across a defined observation period; where evidence is
too sparse to support a research conclusion; which learning patterns merit further
investigation. Observation ≠ interpretation; correlation ≠ causation; no diagnosis, ranking
or prediction is derivable from any output.

ERI is **not** an individual learner analytics feature. Existing learner/teacher/institution
products keep their current ownership and access boundaries untouched.

---

## 2. Source-level findings — learning evidence systems

### 2.1 Learning Intelligence Graph
- `src/lib/learning/graph-service.ts` (873 lines; DB-backed read-only service) and
  `src/lib/learning/graph.ts` (784 lines; DB-free pure engine), contracts in
  `src/lib/learning/graph-dto.ts` (310 lines).
- Two structurally separate domains `GraphDomain = 'EXAM' | 'ACADEMIC'` (graph-dto.ts:17).
  Node identity: domain-qualified slug chains — `exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]`
  (`buildExamNodeId` graph.ts:58) and `academic:<courseSlug>:<semesterNumber>:<paperId>:<unitId>:<topicId>`
  (`buildAcademicNodeId` graph.ts:114). Separator `NODE_ID_SEPARATOR = ':'` (graph.ts:41).
- Node kinds: exam `EXAM|STAGE|SUBJECT|UNIT|TOPIC` (`EXAM_KIND_BY_DEPTH` graph.ts:139);
  academic `ACADEMIC_COURSE|SEMESTER|PAPER|ACADEMIC_UNIT|ACADEMIC_TOPIC`
  (`ACADEMIC_KIND_BY_DEPTH` graph.ts:92). The ONLY generated edge kind is `CONTAINS`
  (`GraphEdgeKind` graph-dto.ts:20; `buildContainsEdges` graph.ts:151) — prerequisite edges
  are architecture-reserved and never generated (graph.ts:8–9).
- Parent aggregation is evidence-weighted only: `computeCoverage` (graph.ts:176–226) emits
  `weightedAccuracyPct = Σ correctDistinct / Σ distinctEvidence` — "never the average of
  topic percentages"; parents never get a mastery band (`GRAPH_SEMANTICS` graph.ts:599–604).
- States on `GraphTopicStateDTO` (graph-dto.ts:94–122): `masteryStatus: NOT_ASSESSED |
  INSUFFICIENT_EVIDENCE | LEARNING | DEVELOPING | STRONG | NEEDS_REVISION`
  (`src/lib/learning/dto.ts:6–13`); `evidenceLevel: NO_EVIDENCE | BELOW_BAND_THRESHOLD |
  BANDED` (`evidenceLevelOf` graph.ts:230–234); revision due-states OVERDUE|DUE_TODAY|UPCOMING.
  `NOT_ASSESSED` is never persisted — it is the absence of a row (graph-service.ts:130–132
  whitelists persisted statuses).
- Unmapped document activity (`t:` labels) is surfaced separately with provenance and never
  merged into the curriculum: `UNMAPPED_DOCUMENT_PROVENANCE` (graph.ts:578),
  `shapeUnmappedDocumentActivity` (graph.ts:581), `loadUnmappedDocumentActivity`
  (graph-service.ts:216 — reads `Attempt.source='RIISHE'`, SUBMITTED/TIMED_OUT only).
- Ownership: `assertLearningOwner(guestId)` at `src/lib/learning/scope.ts:190–217` —
  fail-closed 503 on session/claim lookup failure (`OWNERSHIP_UNVERIFIED_MESSAGE`
  scope.ts:188), 403 "This learning history belongs to a different account." on foreign
  claimant (scope.ts:213–215); `claimedStudentIdFor` (scope.ts:154–161). 40+ call sites
  across learning routes.
- Bounds: `MAX_EXAMS = 60`, `MAX_TREE_NODES = 2000` (graph-service.ts:46–47),
  `MAX_ACADEMIC_COURSES = 60` (graph-service.ts:547).

### 2.2 Exam and academic topic mastery (deterministic engines)
- `src/lib/learning/mastery.ts` (394 lines) — exam domain; `src/lib/learning/academic-mastery.ts`
  (147 lines) — academic domain; pinned constants in `src/lib/learning/mastery-semantics.ts`:
  **`MIN_EVIDENCE_QUESTIONS = 5` (line 14), `STRONG_THRESHOLD = 80` (line 16),
  `DEVELOPING_THRESHOLD = 60` (line 18)** — re-exported verbatim at mastery.ts:39 and
  embedded inside every twin snapshot and proof claim (`masterySemantics` block).
- `mapMasteryStatus` (mastery.ts:143–183): distinct < 5 → `INSUFFICIENT_EVIDENCE` (149);
  previously banded AND latest accuracy < 60 → `NEEDS_REVISION` (159–165); ≥80 → `STRONG`
  (167); ≥60 → `DEVELOPING` (173); else `LEARNING` (179).
- Anti-gaming: evidence = DISTINCT questions, latest answer per question wins
  (`accumulateTopicEvidence` mastery.ts:88–125). `recomputeTopicMastery` (mastery.ts:230–328)
  streams SUBMITTED/TIMED_OUT attempts oldest→newest (cursor pagination,
  `EVIDENCE_PAGE_SIZE = 200` line 203); **only `source='BANK'` attempts contribute to exam
  mastery** (line 253); academic engine only `source='ACADEMIC'` (academic-mastery.ts:61).
- Storage: `TopicMastery` (schema.prisma:1566–1585, `@@unique([guestId, topicId])`) and
  `AcademicTopicMastery` (schema.prisma:1595–1614, `@@unique([guestId, academicTopicId])`),
  both with deliberately FK-less topic references and provenance snapshot fields
  (`evidenceQuestions`, `attemptCount`, `correctDistinct`, `accuracy`, `statusReason`,
  `lastActivityAt`, `computedAt`).
- Question verification: `Question.verificationStatus` (schema.prisma:174, default VERIFIED);
  `AcademicQuestion.verificationStatus` (schema.prisma:2866, default UNVERIFIED — "no AI or
  programmatic path can write VERIFIED", schema comment 2841–2845). Only VERIFIED questions
  count as bank evidence (graph-service.ts:113, 438).

### 2.3 Learning Digital Twin
- `src/lib/learning/twin.ts` (338 lines; pure), `twin-service.ts` (249 lines), `twin-dto.ts`
  (217 lines); route `src/app/api/learning/twin/route.ts` (ownership asserted line 44).
- `TwinStateDTO` (twin-dto.ts:91–117) with `TWIN_SCHEMA_VERSION = 1` (twin-dto.ts:33) and
  `TWIN_ALGORITHM_VERSION = 1` (line 36) INSIDE the canonical state.
- Five states `TwinTopicCategory` (twin-dto.ts:46–52): `DEMONSTRATED | REGRESSED |
  INSUFFICIENT_EVIDENCE | NOT_ASSESSED | NOT_ASSESSABLE`; classifier `classifyTopicState`
  (twin.ts:83–96); `verifiedBank === 0` ⇒ NOT_ASSESSABLE.
- Canonical fingerprint recipe: `canonicalJson` (twin.ts:45–55, recursive key-sorted JSON),
  `fingerprintState` = sha256 over canonical JSON (twin.ts:58–60),
  `canonicalStateJson` (twin.ts:67–69). Reconciliation `reconcileSnapshot`
  (twin-service.ts:75–199): fingerprint match ⇒ zero writes, `reproduced: true`; change ⇒
  one new version + field-level diff. `LearningTwinSnapshot @@unique([guestId, domain,
  scopeKey])` (schema.prisma:1653). `TWIN_SEMANTICS` disclosure (twin-dto.ts:210–216):
  "No language model ever assigns mastery… reading documents, page views, AI conversations
  and generated content are never treated as mastery evidence."

### 2.4 bean-proof-v1 (Proof of Mastery / Ability)
- `src/lib/learning/proof.ts` (392), `proof-dto.ts` (273), `proof-service.ts` (654);
  routes `src/app/api/learning/proofs/*`; `docs/PROOF-OF-MASTERY-AND-ABILITY-1.md` semantics.
- `PROOF_SCHEMA_VERSION = 1`, `PROOF_ELIGIBILITY_ALGORITHM_VERSION = 1`,
  `PROOF_FORMAT_ID = 'bean-proof-v1'` (proof-dto.ts:30–37). Eligibility
  `assessTopicEligible` (proof.ts:145–174): engine STRONG AND distinct ≥ 5 AND accuracy ≥ 80
  AND verifiedBank ≥ 1 AND node resolves; `PROOF_RULE_V1` string embedded verbatim
  (proof-dto.ts:57–58). Claims exclude learner ids, wall-clock issuance time, attempt ids,
  answers (proof-dto.ts:98–103).
- Lifecycle: identical-active refusal (`IDENTICAL_ACTIVE` proof-service.ts:368–372); new
  claim supersedes previous ACTIVE in one transaction (`status: 'SUPERSEDED'`,
  `activeKey: null`); single-active enforced by `LearningProof.activeKey @@unique`
  (schema.prisma:2985). `revokeLearningProof` (439–452) never rewrites claim/hash.
- Sharing/verification: `setProofSharing` (459–480) — one-time 32-byte code returned once,
  only `verifyTokenHash` stored; `verifyProofByToken` (517–627) strictly read-only, reports
  current per-record state (`DEMONSTRATED | REGRESSED | INSUFFICIENT_EVIDENCE | NOT_ASSESSED
  | NOT_ASSESSABLE | UNRESOLVED`, proof-dto.ts:70–76); review cadence 60 days
  (`PROOF_REVIEW_CADENCE_DAYS` proof.ts:41).
- Pseudonymous ref `learnerRefFor` (proof.ts:83–86): `bpr_` + sha256 over
  `${guestId}:bean-proof-learner-ref-v1` — deterministic per learner **by design** (two
  shared proofs from one learner are correlatable); the passport deliberately uses a
  different salt (`bpp_`, passport.ts:31–34) so artifacts cannot be cross-correlated by ref.

### 2.5 Evidence provenance and sufficiency
- No `TopicEvidence` table exists; evidence provenance = (1) `Attempt` rows
  (schema.prisma:227–268: `source BANK|RIISHE|ACADEMIC` line 253, `perTopicJson`,
  `answersJson`, dual `guestId`+`studentId`), (2) materialized `TopicMastery`/
  `AcademicTopicMastery` rows (per-topic provenance snapshot fields), (3)
  `DocumentTopicMapping` (schema.prisma:3025–3081: origin `RIISHE_SUGGESTION|OWNER`, status
  lifecycle SUGGESTED→OWNER_CONFIRMED→CURATOR_VERIFIED / REJECTED / REVOKED / STALE,
  `evidenceTextDigest` sha256, `activeKey @@unique` line 3077). Schema comment 3015–3024:
  "Document reading, upload, extraction and RIISHE conversations are not mastery evidence,
  and mapping activity never changes mastery or Proof-of-Mastery eligibility."
- Sufficiency: `MIN_EVIDENCE_QUESTIONS = 5` distinct; three-level `evidenceLevelOf`
  (graph.ts:230–234); bank gates `PRACTICE_MIN_QUESTIONS = 4` (src/lib/exam-coverage.ts:40),
  `DIAGNOSTIC_MIN_BANK = 6` / `DIAGNOSTIC_MAX_QUESTIONS = 10` (src/lib/learning/diagnostics.ts:32–33).
- Hook: `recordAttemptEvidence` (src/lib/learning/evidence.ts:33–123) — post-submit,
  non-fatal, idempotent; routes by `attempt.source`; `t:` labels filtered by
  `isCatalogueTopicId` (evidence.ts:29–31); IN_PROGRESS never counted (38–40).

### 2.6 Curriculum catalogues and topic identifiers
- Exam catalogue: `Category` → `Exam` (slug @unique, schema.prisma:22) → `Stage` → `Subject`
  → `Unit` → `Topic` (`@@unique([unitId, slug])` line 110); `Question` (158–202).
- Academic catalogue: `AcademicCourse` (2751; `slug @unique` 2753; `visibility` PRIVATE
  default 2762; `publicationStatus` DRAFT default 2764) → `AcademicSemester` →
  `AcademicPaper` → `AcademicUnit` → `AcademicTopic` (2828 — **no slug; only cuid id +
  title + order**) → `AcademicQuestion` (2846).
- Learner references are deliberately FK-less (TopicMastery.topicId,
  AcademicTopicMastery.academicTopicId, LearningProof.topicRefId) so evidence survives
  catalogue edits; dangling refs are honestly counted (`countUnresolved` graph.ts:565–574).

### 2.7 Simulation Universe evidence boundaries
- `src/lib/simulation/*`; `SimulationRun` (schema.prisma:3101–3127, `activeKey @@unique`).
- `SIMULATION_SEMANTICS_NOTE` / `SIMULATION_UNPROVEN_NOTE` (simulation/dto.ts:233–238)
  embedded in every outcome DTO; rubric tiers are "a decision option's quality band, never a
  mastery band" (dto.ts:17–22). Service comment (service.ts:17): no Attempt/mastery/proof
  writes. Doc §2.11 pins: a full run lifecycle writes ZERO rows to Attempt, TopicMastery,
  AcademicTopicMastery, RevisionScheduleItem, MistakeRecord, LearningAction, LearningProof.
- The ONLY sanctioned aggregate use today: TIS-1 `ClassroomEvidenceSnapshot.simulationJson`
  (schema.prisma:3161–3164) — tier counts over consented learners only
  (`buildSimulationAggregates`, teacher-intelligence/service.ts:260–263). II explicitly
  excludes simulations (`II_SEMANTICS_NOTES.simulationsNote`, institution-intelligence/constants.ts:82–83).

### 2.8 BEAN FuturePath exclusions and learner-stated goals
- `src/lib/learning/futurepath*.ts`; `FuturePathGoal` (title/motivation/outcomeNote/targetDate,
  schema.prisma:3243–3266), `FuturePathRequirement` (`source @default("LEARNER_STATED")`
  line 3281), `FuturePathTrajectory` (fingerprint recipe), `FuturePathGoalEvent`.
- `FUTUREPATH_SEMANTICS.statedNote` (futurepath-dto.ts:275–276): "BEAN never infers your
  preferences, ambition, ability or plans"; `evidenceNote` (279–280): reading/AI
  conversations/studio/simulations never establish mastery. Audit line 126: "goals never
  join any aggregate". II confirms: `II_SEMANTICS_NOTES.goalsNote`
  (institution-intelligence/constants.ts:84–85) — "No goal, trajectory or stated target ever
  enters an institution payload."

### 2.9 BEAN Anywhere pending offline work
- `src/lib/offline/attempt-draft.ts` (295 lines) + `flush.ts` (159 lines). Literal pending
  state `sync: 'pending-submit'` (attempt-draft.ts:56) means "never 'submitted'" (16–18);
  drafts live in localStorage only, per-identity key `bean_attempt_drafts_v1_<guestId>`
  (line 44), `MAX_DRAFTS_PER_GUEST = 3` (45).
- Guarantee: only server-accepted (SUBMITTED/TIMED_OUT) attempts reach the evidence hook;
  both mastery engines read only `status in ['SUBMITTED','TIMED_OUT']` (mastery.ts:240,
  academic-mastery.ts:61). Pending work structurally cannot become evidence. Passport
  exclusion `pending or offline-unverified work` (passport-dto.ts:246, 280).

### 2.10 bean-passport-v1 (PLP-1) — boundary for research
- `src/lib/learning/passport*.ts`; `LearningPassportShare` (schema.prisma:3001–3013,
  `@@unique([guestId])`, stores only sha256 `tokenHash`).
- The passport body is the credential surface (proof claims + credential display facts +
  `passportHash` + salted `bpp_` learner ref). `PASSPORT_SEMANTICS.notIncluded`
  (passport-dto.ts:246) enumerates what it never contains. Exclusion reasons
  (passport-dto.ts:150–163): `REVOKED_OR_SUPERSEDED | INTEGRITY_FAILED | NODE_UNRESOLVED |
  CURRENT_STATE_NOT_STRONG | CURRENT_EVIDENCE_INSUFFICIENT | REVOKED | EXPIRED`.
- Research must NOT re-expose passport internals (claims, contentHashes, learnerRefs) —
  those are credential identifiers, not aggregate facts.

---

## 3. Source-level findings — existing aggregate systems

### 3.1 Deterministic trend builder `src/lib/ci/trends.ts`
- Pure, deterministic, no DB access. `MIN_TREND_SAMPLE = 3` (line 25) — per-subject floor
  before trend direction/coverage detail is meaningful (used at 199, 276, 318).
- Inputs are teacher AI-evaluation `FinalReport` objects (`src/lib/ci/schemas.ts:190–228`) —
  **not learner evidence**; zero per-learner fields (CI-1 evidence charter,
  `src/lib/ci/evidence.ts:1–18`). Deterministic ordering by `createdAtIso` (168); closed
  category set `CATEGORY_ORDER` (144–155); `INSUFFICIENT_EVIDENCE` rows counted separately
  and surfaced as `missingEvidenceNote` (230–233); improvement signals emit a caveat with
  sample size (301). No `algorithmVersion` in the payload. **Route hygiene gaps:**
  `src/app/api/teach/classroom-intelligence/trends/route.ts` has NO rate limit, NO explicit
  `Cache-Control: no-store`, and no consent gating (consent gates report *creation* only —
  `src/lib/ci/queue.ts:112–114`, 265–270; withdrawal stops future evaluations, past reports
  remain readable — `src/lib/ci/trigger.ts:58–62`).

### 3.2 Classroom Intelligence CI-1…CI-7
- Teacher routes resolve identity via `requireApprovedTeacher()` (`src/lib/teach.ts:130–150`;
  401 no session / 403 unapproved TeacherProfile). Platform roles: `Student.role = STUDENT |
  PYQ_CURATOR | ADMIN` (`src/lib/roles.ts:19`; operator-CLI promotion only).
  `requireAdmin` (`src/lib/teach.ts:116–125`) — "no public API can grant the ADMIN role".
- CI-1 consent purpose `CLASSROOM_INTELLIGENCE_TEACHER` (`src/lib/ci/constants.ts:78`) is the
  **teacher's** consent to evaluation of their own classes — learners never consented.
- CI routes: `classroom-intelligence` (GET summary / POST consent, sameOrigin at 141),
  `trends` (GET 20–77, teacher-scoped `teacherProfileId` line 32), report delete/dispute/
  reconsider (ownership 404 pattern), `classes/[id]/evaluation` (consent gate 403 at
  161–166), TIS `class-evidence` GET (rateLimited 30/60s line 27, no-store line 34) and
  `class-evidence/plan` POST (sameOrigin + rate limit + zod).
- CI-5/6/7 are expert-reviewer/pilot systems (`src/app/api/ci5/**`, `ci6/**`, `admin/ci7/**`;
  pilot floors `CI7_EVALUATION_MIN_LABELLED_CASES = 10`, `MIN_INDEPENDENT_REVIEWERS = 2`,
  `MIN_HUMAN_LABELS = 10` at `src/lib/ci/fleet/pilot.ts:408–412`). CI-7's protocol-versioned
  consent ledger (`CI7_PILOT_PROTOCOL_VERSION = 'ci7-pilot-protocol-1'` line 30;
  `CI7_PILOT_CONSENT_POINTS` 854–861) is the best existing template for versioned,
  acknowledgement-point research consent.

### 3.3 Teacher Intelligence Studio (TIS-1)
- `src/lib/teacher-intelligence/service.ts` (775 lines), constants (TIS_CONSENT_PURPOSE line
  7; **`MIN_COHORT_LEARNERS = 3` line 15**), dto.ts (aggregate-only schema 121–151).
- Cohort: `classRosterStudentIds` (160–168, non-CANCELLED bookings) ∩ `consentedSubset`
  (171–178 — ConsentRecord purpose `CLASSROOM_LEARNING_EVIDENCE_SHARE`, `granted: true,
  withdrawnAt: null`). Evidence joined **only by claim-linked studentId**; unlinked rows are
  honest absence, never joined by guestId (comment 471–473).
- Suppression: `topicDetailAllowed = learnersWithEvidenceSet.size >= MIN_COHORT_LEARNERS`
  (524); below floor → counts-only mode (`coverage=null, topics=[], priorities=[]`, 595–597).
  `weightedAccuracyPct` is Σcorrect/Σevidence (74–77). Payload validated against
  `tisClassEvidencePayloadSchema` before return — a payload that cannot represent a
  per-learner row (607–610). Access audited (`writeAccessAudit` → `teacherIntelAuditEvent`
  `ACCESS_CLASS_EVIDENCE`, 620–625). Snapshots `ClassroomEvidenceSnapshot
  @@unique([classSessionId, dayKey])` (3171), fingerprint-deduped.

### 3.4 Institution Intelligence (II-1)
- `src/lib/institution-intelligence/service.ts` (974 lines), constants: `II_SCHEMA_VERSION = 1`
  (line 6), `II_ALGORITHM_VERSION = 1` (7), `II_CONSENT_PURPOSE =
  'INSTITUTION_LEARNING_EVIDENCE_SHARE'` (22), **`II_MIN_GROUP_LEARNERS = 3` (31)**.
- Members re-resolved live at EVERY aggregation (631–635); consent re-checked live (637–644,
  850–857) — withdrawal stops contribution "at the very next view".
- **Complementary suppression (subtraction resistance)** (706–713, 721–752, 777–780):
  institution detail computed only over qualifying cohorts; `rollUpMembers` = union of
  qualifying cohorts; `detailAllowed` requires `rollUpMembers.size >= II_MIN_GROUP_LEARNERS`;
  non-qualifying consented members excluded from every institution figure and disclosed only
  as counts (`iiExclusionsSchema` dto.ts:97–101). "Institution totals always equal exactly
  the sum of what is shown — nothing can be recovered by subtraction" (`rollUpNote`,
  constants.ts:70–71).
- Viewer gate `guardInstitutionView` (467–481): `requireOrgRole(viewerStudentId,
  organizationId, ORG_INSTRUCTOR_ROLES)` (`ORG_INSTRUCTOR_ROLES = ['OWNER','ADMIN','INSTRUCTOR']`,
  src/lib/institution.ts:67) AND `isOperationalOrg` (institution.ts:288–290). Access audited
  (`INTELLIGENCE_ACCESS` / `INTELLIGENCE_COHORT_ACCESS` → `organizationAuditEvent`).
- Snapshots `OrganizationIntelligenceSnapshot @@unique([organizationId, groupId, dayKey])`
  (3360); every payload carries schemaVersion + algorithmVersion (784–785, 955–956).

### 3.5 Snapshot / audit / provenance patterns
- Fingerprint recipe shared: `fingerprintState`/`canonicalStateJson` (twin.ts:58–69).
- Audit models (append-only): `OrganizationAuditEvent` (schema.prisma:1132–1146),
  `TeacherIntelAuditEvent` (3212–3224), `CareerAuditEvent` (1421–1433), `TeachAuditEvent`
  (615–627), `AcademicAuditEvent` (2926–2954), `ClassroomDisputeEvent` (2196–2221);
  AI-provenance `ClassroomAgentRun.inputDigest` (1944–1960) and evidence register
  `ClassroomEvidenceRef` (1993–2004). No research-purpose audit home exists yet (§5).

### 3.6 Rate limiting / cache / consent conventions
- `src/lib/rate-limit.ts`: `rateLimited(key, limit, windowMs)` (21–28), `clientKey`
  (31–35), in-memory sliding window. Two other limiters exist (learning/scope.ts:28–38;
  trust.ts row caps). `sameOrigin` (src/lib/auth.ts:146–154). `no-store` set on
  class-evidence, org-intelligence, consent, export routes; **missing** on CI-1D summary,
  CI trends, evaluation, disputes GETs (rely on force-dynamic only).
- Consent verification pattern (identical in TIS & II): latest record per purpose;
  `granted && withdrawnAt === null` (TIS service.ts:97–109; II service.ts:107–119).

---

## 4. Source-level findings — identity, consent and ownership

- `src/lib/auth.ts` (185 lines): `SESSION_COOKIE = 'bean_session'` (29; DB stores SHA-256
  hash only), `AuthStudent` (33–45; `role` comment: "always 'STUDENT' unless promoted via
  the operator CLI"; `signupIntent` explicitly NOT an authorization role), scrypt
  password hashing (49–66), `sameOrigin` (146–154), `resolveOwnerScope`/`ownedBy`
  (168–185, fail-closed `___no_owner___`).
- `assertLearningOwner` lives in `src/lib/learning/scope.ts:190–217` (fail-closed 503/403 —
  see §2.1). Guest identity is a client-held opaque id (8–64 chars, scope.ts:13); **there is
  no `Guest` Prisma model**.
- Consent: `ConsentRecord` (schema.prisma:1871–1881) — `studentId` FK cascade, `purpose`
  free String, `granted`, `grantedAt`, `withdrawnAt`; `@@index([studentId, purpose])`, no
  unique (append history). Schema comment 1830–1831: "purpose-specific optional consents
  (never bundled, never preselected)". **Exactly three purposes exist today**
  (exhaustive grep): `CLASSROOM_INTELLIGENCE_TEACHER` (teacher; CI), 
  `CLASSROOM_LEARNING_EVIDENCE_SHARE` (learner→class aggregates; TIS), 
  `INSTITUTION_LEARNING_EVIDENCE_SHARE` (learner→institution aggregates; II). **No research
  purpose exists; there is no code path that treats one purpose as another.**
- Institution roles: `OrganizationMembership.role = OWNER | ADMIN | INSTRUCTOR | STAFF |
  LEARNER | CAREER_COORDINATOR | RECRUITER` (schema.prisma:1038–1058); org verification
  `DRAFT | PENDING_REVIEW | APPROVED | REJECTED | SUSPENDED` (1012) with human-audited
  transitions. "A membership NEVER elevates Student.role" (1036–1037).
- Export: `src/app/api/auth/account/export/route.ts` — `EXPORT_VERSION = 'bean-export-v2'`
  (:8), consentRecords read :233–237, no passwordHash/verifyTokenHash.
- Deletion: `src/app/api/auth/account/delete/route.ts` — POST :108–254 (sameOrigin :110,
  rateLimited 5/10min :113, password re-auth :141–147, single transaction :150–235).
  `proofGuestIds` captured BEFORE proof deletion :177–179; `learningPassportShare` deleted
  by captured guestIds :184; `teacherIntelAuditEvents` deleted :228. ConsentRecord /
  LegalAcceptance / PrivacyRequest cascade from Student (schema `onDelete: Cascade`).
  **Aggregate snapshots (`ClassroomEvidenceSnapshot`, `OrganizationIntelligenceSnapshot`)
  survive account deletion** — they cascade on Organization/ClassSession, not Student.
- Guest claim: `src/app/api/auth/claim-guest/route.ts` — one transaction with 22
  `updateMany` statements (:45–89) stamping `studentId` onto attempt, topicMastery,
  academicTopicMastery, learningTwinSnapshot, learningProof, simulationRun, futurePath*,
  **learningPassportShare (:88)** etc.; where-clause always `{ guestId, studentId: null }`;
  guestId never rewritten; idempotent.
- Guest purge: `DELETE /api/account` (src/app/api/account/route.ts:20–97) — 22 `deleteMany`
  by guestId only (:38–76). ⚠️ Deviations: no `sameOrigin`, no rate limit, and where-clauses
  lack `studentId: null` (purging a guest identity also deletes claimed rows). No scheduled
  guest-purge job exists.
- Safeguarding/age: `Student.ageBand` (schema.prisma:415–419) — only `ADULT_18_PLUS` is ever
  stored; no DOB collected. UNDER_18 registration refused fail-safe
  (`src/app/api/auth/register/route.ts:101–112` → 403 `guardian_verification_unavailable`,
  DPDP §9 readiness comment; mirrored `/api/auth/google/complete/route.ts:56`).
  Verifiable parental consent is DESIGNED, NOT OPERATIONAL
  (`docs/INDIA-DATA-PRIVACY-AND-PLATFORM-LEGAL-READINESS.md` §C). Consequence: **no
  identifiable minor account can exist in the consented research population today** — but a
  future guardian flow would introduce minors, so the research purpose must permanently
  exclude child processing.
- Privacy request channel: `POST /api/privacy-request` (DPDP §13 readiness,
  privacy-request/route.ts:17), categories ACCESS|CORRECTION|ERASURE|CONSENT|GRIEVANCE|OTHER.
- Consent UI placement precedent: learner consent cards mount in the feature views they
  govern (`class-evidence-consent-card` in `class-detail-view.tsx`;
  `institution-evidence-consent-card` in `institution-org-view.tsx`); `settings-view.tsx`
  hosts account/privacy controls (Privacy section at :388–424; privacy-request form :425+).

---

## 5. Complete inventory of possible research data sources and their contracts

| # | Source (table) | Ownership / identity | Consent contract today | Research-relevant? |
|---|---|---|---|---|
| S1 | `TopicMastery` (1566–1585) | guestId + optional studentId (claim-stamped) | TIS purpose gates class aggregates; II purpose gates institution aggregates; **no research purpose** | YES — primary aggregate substrate; claim-linked rows only |
| S2 | `AcademicTopicMastery` (1595–1614) | same | same | YES — same as S1 |
| S3 | `Attempt` (227–268) | guestId + optional studentId | none for aggregation; contains answers | NO raw reuse — answers/`perTopicJson` prohibited; only its materialized derivative (S1/S2) qualifies |
| S4 | `LearningTwinSnapshot` (1637–1656) | guestId (+scope) | none for aggregation; per-learner state | NO raw reuse (per-learner stateJson); pattern-reuse only |
| S5 | `LearningProof` (2955–2989) | guestId + studentId | sharing consent (one-time code) | counts-only possible; **claims/hashes/refs prohibited** |
| S6 | `CareerCredential` | account-scoped | learner career surface | NO (career domain, out of scope for learning research) |
| S7 | `ClassroomEvidenceSnapshot` (3144–3173) | class-scoped | derived under TIS consent | NO direct reuse (TIS purpose ≠ research); pattern-reuse |
| S8 | `OrganizationIntelligenceSnapshot` (3347–3362) | org-scoped | derived under II consent | NO direct reuse (II purpose ≠ research); pattern-reuse |
| S9 | `SimulationRun` (3101–3127) | guestId + studentId | none for aggregation | OUT OF SCOPE v1 ("decision quality ≠ mastery" must not enter learning research) |
| S10 | `MistakeRecord` (1715–1738) | attempt-linked | none; snapshotJson embeds question text | NO (free text + question content) |
| S11 | `RiisheStudioActivity` / riishe chats | guest-scoped | private conversations | NO (never; kickoff §4) |
| S12 | `StudyDocument` + `DocumentTopicMapping` | guest-scoped | document contents private | NO (document contents prohibited; mapping provenance only as pattern) |
| S13 | `FuturePathGoal/Requirement` (3243–3288) | guest-scoped | learner-stated, excluded from aggregates by contract | NO (attitudinal self-report; separate purpose would be required) |
| S14 | `ConsentRecord` (1871–1881) | studentId | the consent substrate itself | YES — new purpose row |
| S15 | `Student` (397–452) | account | account data (email, role, ageBand) | identity only for cohort resolution; never disclosed |
| S16 | CI evaluation reports (`ClassroomEvaluationReport`) | teacher-identifiable | teacher consent only | NO (teacher evaluation evidence ≠ learner evidence; §6) |
| S17 | `LearningPassportShare` (3001–3013) | guestId | passport share consent | NO (passport consent ≠ research consent; artifact internals prohibited) |

**Central identity decision (forced by the audit):** the research population joins ONLY
claim-linked `studentId` rows (the TIS/II precedent, service.ts:471–473 / 646–659), because
`guestId` is an unauthenticated bearer id and unclaimed evidence has no accountable owner.
Learners who have not claimed their guest history cannot consent → their evidence is honest
absence in research, exactly as unlinked evidence is honest absence in TIS/II today.

---

## 6. Student evidence vs teacher evaluation evidence vs institution aggregates vs non-evidence

| Class | Examples | Current access boundary | ERI treatment |
|---|---|---|---|
| **Student learning evidence** | TopicMastery, AcademicTopicMastery (derived from learner attempts) | learner owner (assertLearningOwner); TIS/II aggregates under per-purpose learner consent | The ONLY eligible research substrate, under a NEW purpose-specific learner consent |
| **Teacher evaluation evidence** | ClassroomEvaluationReport / FinalReport, CI trends | teacher's own reports; teacher-level CI consent | **INELIGIBLE** — teacher consent ≠ learner consent; reports are evaluative text about identifiable teaching; reuse would exceed purpose and leak identity |
| **Institution aggregates** | OrganizationIntelligenceSnapshot, TIS class evidence | org OWNER/ADMIN/INSTRUCTOR under II/TIS learner consent | **NOT reusable as data** (different purpose, different audience, snapshots persist); pattern-reuse only |
| **Non-evidence activity** | Riishe conversations, documents/uploads, studio activity, FuturePath goals, simulation runs, passport internals | private to learner | **PROHIBITED** (kickoff §4; contract-pinned exclusions) |

---

## 7. Field-level data classification

**ALLOWED (aggregate-only, inside a governed research output):**
- Per bounded curriculum area (fixed catalogue rows): counts of topic-states summed over
  consented learners — INSUFFICIENT_EVIDENCE / LEARNING / DEVELOPING / STRONG /
  NEEDS_REVISION / DEMONSTRATED band counts; distinct-learner counts per area (only when the
  cohort passes the research floor); evidence-sufficiency counts (topics with
  `evidenceQuestions < MIN_EVIDENCE_QUESTIONS` vs ≥); verified-bank presence counts.
- Observation-window aggregates: fixed-window weekly counts of consented learners with
  mastery updates; coverage delta over the window (aggregate only).
- Population facts: consent-qualified population size (or honest SUPPRESSED state);
  suppression counts (how many cells suppressed, never their values).
- Methodology facts: question id, population definition, window, data-source + field
  provenance, aggregation algorithm + version, missing-evidence treatment, suppression
  rules, limitations, computation time.

**CONDITIONALLY ALLOWED (only with an explicit future audited extension — NOT in this slice):**
- Per-topic (leaf-level) research rows below the bounded area level (requires its own
  disclosure-resistance analysis and owner approval).
- Proof/credential COUNTS by status (already possible via S5) — excluded from v1 to keep the
  slice minimal and to avoid any credential-identifier adjacency.
- Simulation tier counts (SU1 boundary: "requires an explicitly audited evidence-contract
  extension first").

**PROHIBITED (never in any research DTO, log, or error):**
- Any per-learner row; any studentId/guestId/pseudonymous ref (`bpr_`, `bpp_`) or any
  contentHash/fingerprint/claim identifier at individual grain.
- Raw attempts, answers, answer keys, `perTopicJson`, `answersJson`, `MistakeRecord.snapshotJson`.
- Riishe conversations/prompts, document contents, personal notes, `statusReason` prose,
  FuturePath goal/motivation/outcomeNote free text, unmapped `t:` document labels.
- Teacher evaluation reports, institution/teacher audit details, org internals.
- Password hashes, tokens, session secrets, verifyTokenHash, share codes.
- Internal DB ids at learner grain (issuerOrganizationId/topicRefId/studentId).
- Any protected-characteristic inference; age/gender/region fields (none exist and none may
  be derived).
- Pseudonymized individual rows (never treated as anonymous data — kickoff §4).

---

## 8. Gap / risk matrix (36 rows)

Classes: EXISTS (works today, preserved), PARTIAL (exists but incomplete for research),
MISSING (must be built or the risk accepted), NEEDS-HARDENING (must be tightened),
OUT-OF-SCOPE (deliberately excluded from ERI-1).

| # | Area | Finding (evidence) | Class |
|---|---|---|---|
| G1 | Consent separation | Per-purpose ConsentRecord with no cross-purpose read path today (grep-verified; TIS service.ts:171–178, II 637–644) | EXISTS |
| G2 | Consent separation | `ConsentRecord.purpose` is a free String — no DB-level constraint prevents a future `purpose: { in: [...] }` widening | NEEDS-HARDENING (research module pins its exact purpose string and tests that only it qualifies) |
| G3 | Research consent purpose | No research-purpose consent exists anywhere (exhaustive purpose inventory §4) | MISSING → built in this slice |
| G4 | Default state | Optional consents are opt-in, nothing preselected (schema comment 1830–1831) | EXISTS |
| G5 | Withdrawal semantics | TIS/II withdrawal effective at next computation (live re-read per aggregation) | EXISTS (research clones it) |
| G6 | Withdrawal vs persisted snapshots | TIS/II daily snapshots persist past aggregates after withdrawal and survive account deletion (§4 deletion findings) | NEEDS-HARDENING → research v1 computes on demand and PERSISTS NOTHING (no snapshot table), eliminating the conflict structurally |
| G7 | Research audit home | No erasure-safe research access/consent audit model (OrganizationAuditEvent is org-scoped; TeacherIntelAuditEvent dies with actorId) | MISSING → new append-only ResearchAuditEvent (additive migration) |
| G8 | Guest consent | ConsentRecord is studentId-only; guests cannot hold research consent | MISSING → guests excluded honestly (fail-closed, consistent with G-identity) |
| G9 | Identity join | TIS/II join claim-linked studentId only; unlinked = honest absence (service.ts:471–473, 646–659) | EXISTS (research adopts verbatim) |
| G10 | Guest bearer risk | guestId is an unauthenticated bearer id (scope.ts:163–178) | EXISTS-as-risk → research never joins by guestId |
| G11 | Sample floor | Product floor = 3 (TIS constants.ts:15, II constants.ts:31); TIS's own comment documents the "1 of 2 learners" re-identification example | NEEDS-HARDENING → research floor raised to 5 (RESEARCH_MIN_COHORT_LEARNERS), rationale documented |
| G12 | Complementary suppression | EXISTS in II (706–780) with subtraction-resistant roll-up | EXISTS (research adopts the pattern for area roll-ups) |
| G13 | Small-cell disclosure | TIS/II suppress below floor; counts-only mode | EXISTS (pattern) |
| G14 | Repeated-query differencing | Fixed-catalogue questions do not exist yet; no arbitrary-parameter surface will exist | MISSING → fixed question catalogue (no user parameters) built in this slice |
| G15 | Rate limits on aggregate GETs | class-evidence/org-intelligence rate-limited; CI trends/summary/disputes are NOT (§3.1, §3.6) | NEEDS-HARDENING → research routes rate-limited (pre-existing CI gap disclosed, not silently expanded) |
| G16 | no-store on aggregate GETs | present on TIS/II routes; absent on CI trends route | NEEDS-HARDENING → research routes set no-store; CI gap disclosed |
| G17 | Version stamping | II payloads carry schemaVersion+algorithmVersion (784–785); CI trends carries none | EXISTS (II pattern adopted); CI gap disclosed |
| G18 | Per-learner-row structural ban | TIS zod exit gate blocks any per-learner row (607–610); II schemas have no learner id field | EXISTS (research clones the zod exit gate) |
| G19 | Missing-evidence honesty | NOT_ASSESSED never persisted; INSUFFICIENT_EVIDENCE distinct; evidenceLevelOf three-level | EXISTS (research preserves distinctions) |
| G20 | Duplicate evidence | DISTINCT-question accumulation, latest-wins (mastery.ts:88–125) | EXISTS (research consumes materialized rows, never re-counts attempts) |
| G21 | Determinism | Pure engines + fingerprint recipe + II/TIS snapshot fingerprinting | EXISTS (research aggregates deterministic; computedAt outside the data) |
| G22 | Curriculum identity stability | FK-less refs; catalogue edits orphan refs; honest unresolved counting | EXISTS-as-risk → unresolved evidence reported as its own bucket, never folded into mastery |
| G23 | Exam/academic mixing | Domains structurally separate (graph-dto.ts:17); II notes examUniverseNote "evidence coverage, never syllabus coverage" | EXISTS (research reports domains separately; no invented cross-domain equivalence) |
| G24 | Minors | UNDER_18 refused fail-safe; only ADULT_18_PLUS stored; guardian flow designed-not-operational | EXISTS (research permanently excludes child processing; no child accounts can exist today) |
| G25 | Minor data protection DPDP §9 | No tracking/behavioural monitoring exists; no ads | EXISTS |
| G26 | Account deletion lifecycle | 22-table transactional delete; passport-share captured via proofGuestIds :177–184 | EXISTS (research consent cascades via ConsentRecord→Student cascade; ResearchAuditEvent given the established deletion treatment) |
| G27 | Guest purge hygiene | /api/account purge lacks sameOrigin + rate limit and deletes claimed rows too (§4) | NEEDS-HARDENING → disclosed; research adds no guestId-bound table (nothing to purge beyond cascade) — the pre-existing gap is reported to the owner, not silently expanded |
| G28 | Claim mutation safety | claim-guest `{ guestId, studentId: null }` never rewrites guestId | EXISTS |
| G29 | Researcher role model | No research-user role exists; requireAdmin is the only governed elevated role (teach.ts:116–125) | MISSING → v1 gate = requireAdmin (internal governed workflow per kickoff §8 alternative) |
| G30 | External researcher access | Nothing exists; kickoff §8 says do not introduce by default | OUT-OF-SCOPE |
| G31 | Public learner directory / ranking | Does not exist; prohibited | OUT-OF-SCOPE |
| G32 | Differential privacy | Not implemented anywhere; kickoff §6 forbids home-grown DP claims | OUT-OF-SCOPE (no DP claim made) |
| G33 | Free-text aggregation | No free-text surface will exist in research DTOs (zod-gated enums/counts only) | EXISTS (by construction) |
| G34 | Cross-tenant isolation | II cohort scoping is org-bound; research v1 has NO org dimension at all (platform-internal) | EXISTS (stronger: no tenant axis exists) |
| G35 | Data warehouse / second copy | None; research computes over existing tables in place | EXISTS (no copy introduced) |
| G36 | Legal basis / professional review | Repo docs record DPDP facts reviewed 2026-11-23 and require counsel review before launch; no legal claim made | PARTIAL → disclosed unresolved professional-review requirement; research purpose documented for that review |

---

## 9. Data-flow diagrams (consent → aggregation → research output)

### D1. Research consent grant
```
Learner (Settings → Privacy card)
  → POST /api/learning/research-consent {grant:true}   [requireStudent + sameOrigin + rateLimited + no-store]
    → ConsentRecord.create { studentId, purpose: RESEARCH_LEARNING_EVIDENCE_SHARE, granted:true, grantedAt }
    → ResearchAuditEvent { entityType:'CONSENT', action:'RESEARCH_CONSENT_GRANTED', actorId=studentId }  (append-only)
  → response: own consent state (no data flow changes yet)
INVARIANT: guests get honest requiresSignIn; no write path exists for guests.
INVARIANT: no TIS/II/CI purpose is read, written, or consulted by this flow.
```

### D2. Research consent withdrawal
```
Learner → POST /api/learning/research-consent {grant:false}
  → ConsentRecord row { granted:false, withdrawnAt } (append-style; current = latest granted && withdrawnAt===null)
  → ResearchAuditEvent 'RESEARCH_CONSENT_WITHDRAWN'
EFFECT: the next eligible research computation re-reads consent live → learner's evidence
EXCLUDED from every subsequent output. Nothing persisted historically (research v1 has no
snapshot table), so there is no historical aggregate to claw back; outputs already viewed
by an operator remain as viewed (recalled information cannot be unrevealed — disclosed, not
promised otherwise).
```

### D3. Aggregation computation (per fixed question)
```
Operator (ADMIN) → GET /api/research/insights?questionId=<fixed-id>
  [requireAdmin 401/403 + sameOrigin + rateLimited + no-store]
  → consented population: ConsentRecord{purpose:RESEARCH_LEARNING_EVIDENCE_SHARE, granted:true, withdrawnAt:null}
      ∩ claim-linked evidence (TopicMastery/AcademicTopicMastery WHERE studentId IN population)
  → deterministic aggregation (pinned constants; domains kept separate)
  → suppression: floor check (population < RESEARCH_MIN_COHORT_LEARNERS ⇒ whole-question
    SUPPRESSED state); per-area rows require area cohort ≥ floor; complementary suppression
    on roll-ups (II pattern); suppressed cells disclosed only as COUNTS
  → zod payload schema gate (aggregate-only; per-learner row structurally unrepresentable)
  → ResearchAuditEvent { entityType:'ACCESS', action:'RESEARCH_INSIGHT_ACCESS',
     detail: questionId + cohort-size disclosure, actorId=operator studentId }
  → response (no-store)
INVARIANT: zero writes to any learner evidence table (read-only aggregation).
```

### D4. Research output delivery (what leaves the server)
```
Response DTO = { questionId, populationDefinition, consentQualifiedPopulationSize | SUPPRESSED,
  observationWindow, provenance{source tables, fields, masterySemantics}, algorithmVersion,
  missingEvidenceTreatment, suppressionRules + suppressionCounts, limitations,
  rows[] (area-level aggregate counts only), computedAt }
NO per-learner field exists in the schema; zod gate rejects otherwise.
```

### D5. Account deletion interplay
```
Learner deletes account (existing flow, unchanged)
  → ConsentRecord rows cascade-delete with Student (schema onDelete: Cascade)
  → TopicMastery/AcademicTopicMastery rows deleted by studentId inside the transaction
  → ResearchAuditEvent: actorId rows deleted with the account (TeacherIntelAuditEvent
    precedent :228); consent/access actions by OTHER actors remain as required by the
    append-only record (no learner identity in detail fields)
  → next research computation: learner absent (honest absence)
```

### D6. Guest claim interplay
```
Guest claims account (existing flow, unchanged)
  → claim-guest stamps studentId onto mastery rows { guestId, studentId: null } only
  → research eligibility APPEARS only if the learner separately grants the research purpose
    (claim never grants anything; consent never auto-grants on claim)
INVARIANT: claiming cannot make a guest's evidence research-eligible by itself.
```

---

## 10. Threat model

| # | Threat | Concrete scenario | Mitigation (design) | Residual risk |
|---|---|---|---|---|
| T1 | Re-identification from aggregate rows | Operator infers an individual from a unique area/state combination | Floor 5 + counts-only rows + no drill-down + no per-learner field in schema (zod exit gate) + no free text | Small residual when population barely exceeds floor — disclosed limitation |
| T2 | Differencing across areas | Subtracting overlapping-area rows to isolate one learner's states | Rows are topic-state SUMS over learners (not per-learner vectors); complementary suppression on roll-ups; no cross-area per-learner identity; population total never presented as the sum of shown rows when cohorts overlap | Residual overlap inference at the margin — accepted + disclosed |
| T3 | Small-cell disclosure | An area with 1–4 consented learners publishes a distribution | Primary suppression: area cohort < 5 ⇒ row suppressed; complementary suppression prevents reconstruction from roll-ups | Mitigated |
| T4 | Membership inference | "Is learner X in the research population / in area A?" | Population size disclosed only at question level; per-area cohort sizes shown only ≥5; no join surface; no lookup by person; access is audited | Mitigated for v1 audience (internal, audited) |
| T5 | Repeated-query / parameter manipulation | Slightly different date ranges/filters repeated to diff out individuals | NO user parameters exist: fixed question catalogue, fixed windows, fixed area definitions; rate limit on the insights route; every access audited | Eliminated by construction (no parameter surface) |
| T6 | Cross-purpose consent reuse | Classroom/institution consent silently treated as research consent | Research aggregation filters ONLY `RESEARCH_LEARNING_EVIDENCE_SHARE`; tests pin that TIS/II-consented-only learners contribute NOTHING; purpose string equality | Mitigated (structural + tested) |
| T7 | Withdrawal non-effect | Learner withdraws; aggregates still show them | Live consent re-read at every computation (TIS/II pattern); no persisted snapshots exist to retain stale contributions | Eliminated for future computations |
| T8 | Identity leak via logs/errors | studentId appears in a log line or error | Routes return typed error codes; zod payload gate; privacy wire-greps in tests (TIS/II precedent); no ids in any research DTO | Mitigated |
| T9 | Unauthorized audience | Learner/teacher/guest calls research endpoints | requireAdmin 401/403; learner consent routes requireStudent with guest-honest requiresSignIn; no public route exists | Mitigated |
| T10 | Identity substitution / account switching | Claim/guest flows make one account's evidence visible to another | No new ownership surface: research never reads by guestId; population resolution is server-side by ConsentRecord.studentId | Mitigated |
| T11 | Suppressed-value reconstruction | Reconstructing a suppressed area from published totals | II complementary-suppression pattern: roll-ups computed only over qualifying cohorts; suppression block discloses counts-of-cells, never values | Mitigated |
| T12 | Purpose creep into surveillance | Research surface grows into learner profiling | Fixed catalogue; non-goals (§15); audit + ledger record; any extension requires a new audited milestone | Governance control |

---

## 11. Privacy-mechanism table (risk → control → test)

| Risk (T#) | Control | Test (planned) |
|---|---|---|
| T1 | RESEARCH_MIN_COHORT_LEARNERS = 5 + counts-only rows + zod aggregate-only exit gate | Population 4 ⇒ whole-question SUPPRESSED; schema rejects any learner-keyed field |
| T2/T11 | Complementary suppression on roll-ups (II pattern); totals never presented as sum of shown rows | Fixture with overlapping cohorts: roll-up excludes non-qualifying cohorts; subtraction reconstruction test fails to recover suppressed values |
| T3 | Primary per-area suppression + suppression-count disclosure | Area with 3 learners ⇒ row absent, suppressedCount incremented, values absent from JSON |
| T4 | Question-level population size only; audited access | DTO contains exactly one population field; audit row written per access |
| T5 | Fixed catalogue (no request params beyond pinned questionId); rate limit | Unknown/extra query params rejected (zod strict); 429 after limit; parameter-fuzz tests return identical output for same question |
| T6 | Purpose string equality filter; nothing else consulted | Learner with TIS+II consent but no research consent contributes ZERO rows (exact row-count pin) |
| T7 | Live consent re-read per computation | Grant → aggregate contains learner; withdraw → next computation excludes (row-count + cell-value pin) |
| T8 | No ids in DTO; typed errors; wire privacy greps | JSON.stringify of every response greps clean for id-like fields; error paths return codes not identities |
| T9 | requireAdmin / requireStudent gates | Unauthenticated 401; non-admin 403; guest consent POST honest requiresSignIn |
| T10 | Server-side population resolution; no guestId reads | Cross-account isolation test (two learners, isolation pinned) |
| T7b | no-store + rate limit + sameOrigin | Header assertions; rate-limit unit tests |
| T12 | Fixed catalogue + non-goals + ledger | Source pins assert no arbitrary-query endpoint exists |

---

## 12. External legal, privacy and research-ethics assessment (primary sources; honest verification status)

**Verification method disclosure:** outbound access to non-GitHub hosts failed in this
sandbox (DNS/TLS failures for meity.gov.in, indiacode.nic.in, icmr.nic.in), so no external
instrument could be re-fetched live this session. Facts below are recorded from (a) the
repository's own reviewed artifact `docs/INDIA-DATA-PRIVACY-AND-PLATFORM-LEGAL-READINESS.md`
("Reviewed against sources as of: 23 November 2026"), and (b) canonical identities of the
instruments, each flagged **TO VERIFY** against the official text before any public claim.
Nothing here is a legal opinion; professional review remains open (the reviewed doc's own
header requirement).

| # | Instrument | Canonical identity (issuer · version/date) | Source URL (canonical home; NOT re-verified live this session) | Relevance to ERI | Status |
|---|---|---|---|---|---|
| E1 | Digital Personal Data Protection Act, 2023 | Parliament of India · Act No. 22 of 2023 (assented 2023-08-11) | indiacode.nic.in (Act 22 of 2023); dpdpa.gov.in | §4–5 purpose limitation + consent; §6 withdrawal as easy as giving; §8(5) security; §9 children (verifiable parental consent, no tracking/behavioural monitoring of children); §11–13 access/correction/erasure/grievance | In-repo review exists (2026-11-23); phased commencement, remaining provisions scheduled May 2027 (per that review) — **TO VERIFY** exact commenced sections at release |
| E2 | Digital Personal Data Protection Rules, 2025 | MeitY · notified 2025 with phased commencement (per in-repo review) | meity.gov.in / dpdpa.gov.in | Itemised notice, purpose-specific consent, withdrawal, retention/erasure schedules, security safeguards | In-repo review exists — **TO VERIFY** phase dates at release |
| E3 | ICMR National Ethical Guidelines for Biomedical and Health Research Involving Human Participants, 2017 | Indian Council of Medical Research · 2017 | icmr.nic.in | India's principal research-ethics guidance (health-domain); its consent/privacy/vulnerability principles are the nearest national reference point for research ethics, though education-domain research is not its direct subject | **TO VERIFY** (not re-fetched live; no education-domain statutory ethics code identified — recorded honestly as a gap requiring counsel/ethics review) |
| E4 | Institutional research-ethics norms (normative reference, non-statutory) | — | — | The strategy's own research-ethics rules (Section 1/5/6 of the kickoff) are treated as the binding internal review standard for this slice | Recorded as governance, not law |
| E5 | ISO/IEC 20889:2018 (de-identification nomenclature) | ISO · 2018 | iso.org | Vocabulary reference for k-anonymity/suppression terminology — cited as vocabulary only; **no compliance claim** | **TO VERIFY** |

**Conclusions drawn (conservative, no compliance claims):**
1. Research contribution must be **purpose-specific, voluntary, opt-in, private-by-default,
   withdrawable** — this is exactly what DPDP §4–6 readiness (in-repo review) and the
   strategy's own rules require; the slice implements precisely that.
2. **Children:** no child personal-data accounts can exist today (UNDER_18 refused
   fail-safe; DPDP §9); research consent is account-bound and the registration gate makes
   the research population adult by construction. If a guardian flow ever ships, the
   research purpose must remain categorically excluded from child processing (recorded as a
   permanent design constraint and non-goal).
3. **Small-population protection** is a research-ethics requirement independent of law; the
   raised floor (5) + suppression implement it.
4. **Unresolved:** formal legal review of the research purpose (and any future education-domain
   ethics review) is an owner requirement before any research output is ever used beyond
   internal operator governance; the public product surface makes no research claims.

---

## 13. Research eligibility and consent model (the design)

1. **Purpose (new, exact string):** `RESEARCH_LEARNING_EVIDENCE_SHARE` — a separate
   ConsentRecord purpose; grant/withdraw service cloned from the TIS/II pattern
   (idempotent, audited, withdrawal-immediate), wired to `ResearchAuditEvent`.
2. **Consent explanation (learner-facing, verbatim in UI):** what research is (aggregate
   patterns across consenting learners), exactly which fields contribute (topic mastery
   states and evidence sufficiency facts from the learning graph — never conversations,
   documents, uploads, goals, answers, identity), who can see outputs (BEAN platform
   administrators only in this slice), what withdrawal does (excludes future contributions
   at the next computation; already-viewed operator outputs cannot be unviewed), and that
   research contribution is entirely optional with no effect on any product feature.
3. **Default:** private (no consent row ⇒ no contribution). Guests: honest
   `requiresSignIn` — guests cannot consent and never contribute (G8).
4. **Eligibility of evidence:** claim-linked only (`studentId` present), consent active at
   computation time, mastery rows only (S1/S2). Unlinked/thin evidence is honest absence.
   `MIN_EVIDENCE_QUESTIONS = 5` is preserved: topics below it are INSUFFICIENT_EVIDENCE and
   are reported as the insufficient-evidence state — never as low mastery.
5. **Audience:** BEAN platform ADMIN (operator) only in this slice (kickoff §8 alternative
   "internal research approval and aggregate-preview workflow"). No external researcher role,
   no institution-facing research surface, no public access (§15).
6. **Fail-closed:** any consent/authorization ambiguity ⇒ the question returns an honest
   SUPPRESSED state or the route denies; never a degraded disclosure.
7. **Audit:** every consent change and every research output access writes an append-only
   `ResearchAuditEvent` (additive migration) with the actor, action, question id and
   cohort-size disclosure — never learner identity.
8. **Bounded retention:** research persists nothing computed (no snapshot table); consent
   records and audit rows follow the existing lifecycle (cascade on account deletion;
   audit rows by actorId follow the TeacherIntelAuditEvent precedent).

---

## 14. Sample-size and suppression analysis

- **Evidence base:** product floor is 3 (TIS `MIN_COHORT_LEARNERS` constants.ts:15; II
  `II_MIN_GROUP_LEARNERS` constants.ts:31). TIS's own comment documents why 3 is the
  *product* floor ("1 of 2 learners needs revision" example) — for research outputs the
  floor must be higher because outputs are longer-lived and their audience is governance,
  not a learner's own teacher.
- **Research floor (pinned):** `RESEARCH_MIN_COHORT_LEARNERS = 5`. Below it: whole-question
  SUPPRESSED state (population-level) or per-area primary suppression (row-level). Honest
  suppression is always disclosed as a state plus a count of suppressed cells.
- **Complementary suppression (II pattern adopted):** roll-up rows computed only over
  qualifying cohorts; totals never presented as the sum of shown rows when cohorts overlap;
  suppression block discloses counts of suppressed cells, never values (anti-T11).
- **Small/rare topic combinations:** the fixed catalogue aggregates at bounded area level;
  leaf topics never appear; rare combinations cannot be queried into existence (T5).
- **Denominator policy:** consent-qualified population size is disclosed at question level
  (a methodology fact); per-area cohort sizes disclosed only when ≥5; no other denominator.
- **Missing evidence:** INSUFFICIENT_EVIDENCE and NOT_ASSESSED remain distinct states in
  every output; "missing evidence must remain unknown, not negative" is pinned in the DTO
  methodology block.
- **Repetition controls:** no query parameters; fixed windows; rate limit
  (`research-insights:<studentId>`, 10 per 5 minutes) + audited access.

---

## 15. Reuse audit — can existing aggregates be safely reused?

| System | Verdict | Reason |
|---|---|---|
| TIS-1 class evidence aggregates | Pattern-reuse ONLY | TIS consent purpose gates teacher audience; payload schema is the strongest structural-privacy precedent (zod exit gate, counts-only floor, fingerprint snapshots) — cloned, not consumed |
| II-1 institution intelligence | Pattern-reuse ONLY | Purpose + audience differ; complementary suppression + versioned payloads + exclusions disclosure adopted verbatim as patterns |
| CI-1…CI-7 evaluation pipeline | NOT reusable | Teacher evaluation evidence; teacher consent ≠ learner consent; identity-bearing text |
| CI-2C trend builder (`ci/trends.ts`) | Pattern-reuse ONLY (determinism, sample floors, missing-evidence note) | Aggregates AI reports, not learner evidence; route hygiene gaps disclosed (G15/G16) |
| CI-7 pilot consent protocol | Pattern-reuse (versioned consent points idea) | Consent content differs; v1 research consent uses one pinned acknowledgement set in UI, versioned via the purpose semantics string |
| Snapshot machinery | NOT reused for research v1 | Persisted snapshots conflict with withdrawal/retention posture (G6) — research computes on demand and persists nothing |
| Audit streams | Pattern-reuse (new ResearchAuditEvent follows the established shape) | No research home exists |
| Rate-limit / sameOrigin / no-store helpers | Reused as-is | `rateLimited`, `clientKey`, `sameOrigin` |
| bean-proof/passport artifacts | NOT reused | Credential identifiers prohibited in research (§7) |

---

## 16. Retention, deletion and consent-withdrawal analysis

- **Withdrawal:** live re-read per computation (TIS/II pattern) ⇒ next eligible computation
  excludes the learner. Research v1 persists no aggregate, so there is no historical
  research artifact to retract; operator-viewed outputs cannot be unviewed (disclosed in
  consent text — never promised recallable).
- **Account deletion:** ConsentRecord cascades with Student (existing schema behavior);
  mastery rows deleted in the existing transaction; ResearchAuditEvent actorId rows deleted
  with the account (TeacherIntelAuditEvent precedent, delete route :228); no other research
  data exists to delete.
- **Guest purge:** research adds NO guestId-bound table (consent is studentId-bound), so
  the pre-existing purge behavior is untouched; guests were never contributors (G8).
- **Claim:** claiming stamps studentId on mastery rows only; it never creates consent —
  contribution begins only after a separate, explicit research-consent grant (D6 invariant).
- **Backups:** same honest limitation as the existing deletion flow (backup windows are an
  operator matter, disclosed there, unchanged here).

---

## 17. External-format / standards note

ERI is an internal aggregate-governance capability; it emits no portable credential and no
external data-format claim. No external standard compliance is claimed anywhere in this
milestone (contrast: PLP-1's honest rejection of W3C VC 2.0 / OB 3.0 / CLR 2.0 / xAPI —
that reasoning stands and is not re-litigated here).

---

## 18. Vertical slice choice — exactly ONE

**Chosen slice: the GOVERNED RESEARCH INSIGHTS WORKSPACE v1 — an internal (ADMIN-only),
aggregate-first research preview over a purpose-specific learner consent, with a FIXED
catalogue of three reviewed research questions.**

Components (all additive; no existing behavior changed):
1. **Consent (learner-facing):** `GET/POST /api/learning/research-consent`
   (`requireStudent`; guests honest-requiresSignIn; sameOrigin; rate-limited; no-store)
   writing `ConsentRecord` purpose `RESEARCH_LEARNING_EVIDENCE_SHARE` + `ResearchAuditEvent`;
   consent card in Settings → Privacy (place where §4/§6/§13 surfaces already live) with the
   full consent explanation of §13(2) and withdrawal.
2. **Audit (additive migration `20261213100000_education_research_intelligence_1`):**
   `ResearchAuditEvent` — append-only (entityType/entityId/actorId/actorRole/action/detail/
   createdAt), the established audit shape; joins account deletion via actorId precedent.
3. **Fixed research-question catalogue (pinned, versioned):**
   - `RQ1_EVIDENCE_SUFFICIENCY_BY_AREA` — per bounded curriculum area (exam categories and
     academic courses separately; fixed bounds): distribution of learners' topic states +
     evidence-sufficiency counts, with distinct-learner cohort size per area (≥5 only),
     INSUFFICIENT_EVIDENCE kept distinct, unresolved-mapping bucket honest.
   - `RQ2_MASTERY_STATE_DISTRIBUTION` — aggregate mastery-state distribution (LEARNING /
     DEVELOPING / STRONG / NEEDS_REVISION / INSUFFICIENT_EVIDENCE counts over banded
     evidence) across the consented population, per domain (exam vs academic kept separate).
   - `RQ3_COVERAGE_CHANGE_12W` — evidence-coverage change across a fixed 12-week observation
     window (weekly consented-activity counts + coverage delta), ≥2 points else honest
     INSUFFICIENT window state.
   Every output carries: population definition, consent-qualified population size or honest
   SUPPRESSED state, observation window, data-source/field provenance, aggregation algorithm
   version, missing-evidence treatment, suppression rules + counts, limitations, computedAt.
4. **Research service + DTO** (`src/lib/research-intelligence/`): deterministic, read-only,
   computes over TopicMastery/AcademicTopicMastery ∩ consent; RESEARCH_MIN_COHORT_LEARNERS
   = 5; primary + complementary suppression; zod aggregate-only payload exit gate; domains
   separate; no persistence.
5. **Routes:** `GET /api/research/questions` (catalogue + methodology, ADMIN), 
   `GET /api/research/insights?questionId=…` (ADMIN, rate-limited 10/5min, audited, no-store).
6. **Operator UI:** a research panel view in the existing admin area (fixed question cards,
   suppression states rendered honestly, methodology/limitations visible, no drill-down).
7. **Pins:** OPS-2 migration-count pin 40→41 (dated comment); CI5 baseline ledger pin 50→51
   in the ledger-append commit (established convention).

**Why this slice (reasoned rejection of alternatives):** an institution-facing or
external-researcher surface would require new role models, cross-institution consent
semantics and a data-use-register that do not exist (G29/G30) — the audit concludes the
safest first slice is the internal governed workflow the kickoff §8 names as the preferred
fallback. Per-topic leaf-level research rows need their own disclosure-resistance analysis
(§7 CONDITIONALLY ALLOWED) and are deferred. Nothing in the chosen slice weakens any
existing protection: it adds a new consent purpose without touching the three existing
purposes, computes read-only over existing tables, persists nothing, and exposes aggregates
only to the already-governed ADMIN gate.

---

## 19. Explicit non-goals (14)

1. No external researcher accounts, portals, APIs or public access of any kind.
2. No institution-facing research surface; no cross-institution comparison.
3. No learner ranking, institutional ranking, cohort league tables, or any score that could
   rank people or institutions.
4. No diagnosis, prediction, causal claim, or recommendation engine; no "learning patterns"
   beyond the three fixed descriptive questions.
5. No per-learner research rows, no pseudonymized exports, no dataset downloads, no CSV/JSON
   bulk export of research data.
6. No arbitrary SQL, arbitrary filters, arbitrary date ranges, free-text search aggregation,
   or any researcher-defined slicing.
7. No differential-privacy implementation or DP claim (no home-grown approximation).
8. No reuse of classroom (TIS), institution (II), teacher-evaluation (CI) or passport/proof
   consent or data as research inputs.
9. No new data warehouse, no second copy of the learning graph, no ETL pipeline.
10. No minors' research participation — permanently excluded; no guardian-consent-dependent
    research path in this milestone.
11. No teacher evaluation evidence, career credentials, FuturePath goals, Riishe
    conversations, documents/uploads, or simulation outcomes as research inputs.
12. No AI/LLM anywhere in the research computation path (deterministic aggregation only).
13. No changes to existing learner/teacher/institution products, consent purposes, mastery
    engines, proof/passport systems, or the classroom-intelligence routes (pre-existing CI
    route-hygiene gaps are disclosed, not silently "fixed" beyond this milestone's scope).
14. No public research publication surface; no compliance or legal-approval claims anywhere.

---

## 20. Audit conclusion

The architecture can support a privacy-preserving research capability cleanly: per-purpose
consent infrastructure, claim-linked identity discipline, deterministic mastery truth,
aggregate-only payload gates, complementary-suppression precedent, and append-only audit
conventions all exist and are reusable as patterns. What is missing is exactly the
research-specific layer (purpose, audit home, fixed governed catalogue, raised floor), which
is what the chosen slice builds — nothing more. Implementation proceeds only after this
audit is committed on `feat/education-research-intelligence-1`, before any application code.
