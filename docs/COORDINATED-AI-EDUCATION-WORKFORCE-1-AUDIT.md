# COORDINATED AI EDUCATION WORKFORCE 1 — Pre-Implementation Audit

**Milestone:** `coordinated-ai-education-workforce-1` (roadmap capability #12, ledger entry #52)
**Branch:** `feat/coordinated-ai-education-workforce-1`
**Audit commit position:** this document is committed BEFORE any application code on the feature branch — the commit history must and does demonstrate audit-first ordering.
**Base verified at kickoff:** `c0a7fb988453f34bc58947834aa2d300c1258113` (= live `origin/main` byte-exact via `git ls-remote`; local `main` and HEAD identical; working tree clean).
**Audit method:** source-level inspection of the actual tree (not documentation-only), on the verified base. Six deep inspection passes covered every area mandated by the kickoff brief; every load-bearing citation below carries an exact path (and, where stated, a line reference verified during this audit). Upstream research documents were read in full before architecture decisions:
- `docs/BEAN-CLASSROOM-INTELLIGENCE-AGENT-RESEARCH.md` (185 lines, CI-3A — read in full)
- `docs/BEAN-CLASSROOM-INTELLIGENCE-AGENT-CHARTER.md` (1411 lines — §1, §3, §4, §5 catalogue, §12 structured contract, §13 model routing, §15 security, §16 performance read directly; TOC cross-checked)
- `docs/BEAN-EDUCATION-2031-STRATEGY.md` — capability #12 definition: "the specialist-agent fleet operating on the same governed data contracts, extending reach without inventing facts" (line 36) and the sequencing principle: "no capability is built on claimed data" (line 38).

**Evidence-class discipline used throughout this document:**
- **[FACT]** — verified by direct source read during this audit session (path + symbol or line).
- **[INFER]** — a conclusion drawn from verified facts; the reasoning is stated.
- **[ASSUMPTION]** — a working premise that could not be verified in this sandbox and must be treated as unproven.

---

## 0. Executive summary

BEAN Education already owns a real, durable, heavily honesty-engineered specialist-agent system — but it is **classroom-scoped by construction**, not platform-wide. The Classroom Intelligence (CI) fleet has: an 18-role registry with strict contract-version pinning (`src/lib/ci/fleet/registry.ts`), a deterministic dispatcher with caps, priorities and backpressure (`src/lib/ci/fleet/dispatcher.ts`), a CAS/lease worker pool over the `ClassroomFleetTask` table (`src/lib/ci/fleet/worker.ts`), a charter-§12 validated output envelope (`src/lib/ci/fleet/contracts.ts`), grounding/audit/safety passes (`src/lib/ci/fleet/runtime.ts`), and ~30 dedicated test files pinning the behaviors. What it does NOT have — verified by grep and source read, not assumed — is any path for coordination across the rest of the platform: its evidence vocabulary is a verbatim copy of the five classroom evidence kinds (`src/lib/ci/fleet/contracts.ts:36-42`), its coordination identity is `classSessionId` (`taskKey = "<classSessionId>:<agentId>[:<domain>]"`, `contracts.ts:243`), and its specialist outputs are never merged into any consumer outside the classroom report pipeline.

Equally, the learning-data side of the platform is governed by contracts that are exactly what capability #12 needs to "operate on": the deterministic mastery engines with pinned thresholds (`src/lib/learning/mastery-semantics.ts:14-18`), the Learning Digital Twin's canonical fingerprinted state with five honest topic categories (`src/lib/learning/twin.ts`, `twin-dto.ts`), the Learning Intelligence Graph's CONTAINS-only honest tree (`src/lib/learning/graph.ts`), Proof-of-Mastery (`bean-proof-v1`), and the aggregate surfaces' live consent re-read + zod exit gates (TIS/II/ERI). None of these write paths is agent-accessible today; none of them should ever be.

The genuinely missing piece is a **small governed coordination layer** that can orchestrate specialist work over those shared, validated education data contracts — with typed versioned contracts, bounded delegation, permission-aware data access, provenance, honest abstention and audit — plus **one concrete vertical slice** proving it end-to-end with a real education outcome.

**Recommended vertical slice (full rationale in §14): the Governed Learner Study Conference v1** — a coordinator that plans exactly two specialist tasks and one deterministic synthesis over the requesting learner's OWN twin/graph/mastery contracts: an **Evidence Specialist** (deterministic, zero model calls, reads only owner-scoped twin/graph DTOs, emits a strict validated `EvidenceBriefDTO`) and a **Study Strategy Specialist** (exactly one bounded model call consuming ONLY the validated brief, output schema-validated, every recommendation ref-resolved server-side, verb-allowlisted, no ranking/decision language), followed by a deterministic synthesizer that assembles a provenance-bearing, uncertainty-preserving, zod-gated `StudyReviewDTO`, persisted once, audited, exportable, deletable. No new queue. No new dependency. One additive migration with two tables. No consent-purpose change (owner-initiated assistance over owner data; §7.3).

---

## 1. Existing components and exact source locations

### 1.1 Model-call layer (the only two SDK entry points) [FACT]

| Component | Location | Verified behavior |
|---|---|---|
| Provider wrapper | `src/lib/riishe/ai.ts` | `import ZAI from 'z-ai-web-dev-sdk'` (line 6); singleton `ZAI.create()` (13-17); `chat(messages)` (20-29) calls `zai.chat.completions.create({ messages, thinking: { type: 'disabled' } })`, throws on empty reply; `chatJson<T>` (74-94, ONE strict retry on parse failure); `extractJson` (35-67, fence-strip + balanced-scan, **blind cast** — no schema validation at this layer); `fenceDocumentText` (100-105, injection fence); `webSearch` (168-179, the SDK's `functions.invoke('web_search')`); error classifiers `isProviderError`/`isContentFilterError`/`isRateLimitError` (181-201); `AI_UNAVAILABLE_MESSAGE` (8-9). System prompts ride as `role:'assistant'` — the `'system'` role is never used in this codebase. **No timeout, no retry-on-provider-error, no streaming, no tool-calling anywhere.** |
| Direct SDK import #2 | `src/app/api/bean/chat/route.ts:4,144-151` | The BEAN chat route bypasses the wrapper and replies raw after an empty-check only (153-158) — the one surface where model prose is trusted. Pre-Phase-3B guest-bearer contract, private in-memory limiter 20/5min. |
| CI adapter seam | `src/lib/ci/model-adapter.ts` | `CiModelAdapter { id; complete({system,user}) }` (17-22); `ServerProviderAdapter` → `chat()` (29-39); `getCiModelAdapter()` null when `CI_MODEL_ADAPTER_DISABLED==='1'` (51-56); process hooks `setCiModelAdapterForProcess`/`resetCiModelAdapterForTests` (61-70); `completeJson<T>` with ONE strict malformed-output retry (94-126, malformed detection regex at 111); `CiModelUnavailableError`/`CiModelOutputError` (74-86); `fenceClassroomText` (135-142). **This is the only provider-swap interface in the repo.** |

### 1.2 Classroom Intelligence specialist fleet [FACT]

- **Registry:** `src/lib/ci/fleet/registry.ts` — strict `fleetAgentSpecSchema` (23-43: `agentId`, `agentVersion`, `purpose`, `runtime`, `pools`, `contractVersion: z.literal(FLEET_CONTRACT_VERSION)`, `mustNever` ≤20, `dynamicDomain`, `capacityGated`); in-memory `Map` store; `registerAgent` (61), `resolveAgentId` (97 — dynamic subject-expert instances require pack status VERIFIED/IN_REVIEW); `registerCoreFleet()` (155-467) registers **18 roles** (charter Agents 00-18) with per-agent `mustNever` lists; auto-called on import (471).
- **Dispatcher:** `src/lib/ci/fleet/dispatcher.ts` — `planFleetTasks` (103, pure: core pair always, mandatory audit pair always, ≤ `FLEET_MAX_DOMAINS_PER_CLASS`=3 domain specialists, language only on server-detected multilingual notes, enrichment coaches); `dispatchFleetForSession` (194: consent guard, `taskKey` uniqueness + P2002 re-read idempotency, `ensureFleetWorker`); auto-dispatch flag-gated off (`BEAN_CI_FLEET_AUTO_DISPATCH === 'true'`, 296-298).
- **Worker:** `src/lib/ci/fleet/worker.ts` — `claimNextFleetTask` (98-199: take 10, priority order, claim-time consent re-check → SKIPPED, unresolvable agent → SKIPPED, ENRICHMENT backpressure skip, CAS claim); `runFleetTask` (211-313: heartbeat, executor seam, **`validateFleetTaskOutput` before anything persists**, identity mismatch → FAILED, `fleetPermanent` skips retry); `recoverExpiredFleetLeases` (318), `cancelFleetTasksForSession` (343), bounded pool `fleetTick` (412, concurrency 1..32), `ensureFleetWorker` (448), `fleetDrainForTests` (439).
- **Runtime handlers:** `src/lib/ci/fleet/runtime.ts` (1267 lines) — `runSubjectSpecialist` (218, dynamic per-domain experts with glossary cap 30, grounding resolution `resolveGrounding` :137, prohibition refusal `matchesProhibition` :304, structured handoffs only to declared related domains :322-355); `runEvidenceAuditor` (506, deterministic resolution pass always + ONE bounded model challenge pass only when deterministic verdicts empty :580-619); `runSafetyGuardian` (645, **deterministic-only**); `runCorePairFromCi1` (703, maps CI-1 rows, never re-runs the model); `runTeacherCoach` (821, strips ranking language); `runStudentRevisionCoach` (919, deterministic assembly); `runLanguageSpecialist` (1075); `runIndependentCriticPass` (1008 — **not dispatchable as a queue task**; `executeFleetTask` throws `FleetNotImplementedError` for `INDEPENDENT_CRITIC` :1228-1232); `planHandoffFollowUps` (412 — **no production caller**); `executeFleetTask` router (1216-1242) + `registerFleetRuntime()` auto-registration (1263). Only 8 of 18 registered roles have runtime handlers.
- **Contracts:** `src/lib/ci/fleet/contracts.ts` — `FLEET_CONTRACT_VERSION = '1.1.0'` (:32); `fleetTaskOutputSchema` (:113) validating the charter-§12 envelope (findings with `evidenceRefIds`/`sourceRefs`/confidence/limitations, `unknowns`, `conflicts`, `riskFlags`, `requiresHumanReview`); evidence-kind enum is the verbatim copy of the 5 CI-1 classroom kinds (:36-42); `taskKey` scheme (:243); handoff budget (maxAttempts 1-3, timeoutMs 5-120s, `FLEET_MAX_HANDOFFS_PER_OUTPUT = 3` :82).
- **CI-1 core pipeline:** `src/lib/ci/agents/learner.ts` + `judge.ts` (zod-validated `completeJson` calls) + `orchestrator.ts` (pure deterministic `buildFinalReport`/`buildStudentSummary`, regex conflict detectors, bucket caps); `src/lib/ci/pipeline.ts` (stage machine, evidence gather, publish transaction, evidence-ref rows, dispute rebuild); `src/lib/ci/schemas.ts` (all learner/judge/report/summary/dispute zod contracts + `normaliseStructuredOutput`).
- **Evidence system:** `src/lib/ci/evidence.ts` — exactly 5 authorized kinds (`CI_EVIDENCE_KIND`, `constants.ts:37-43`: LESSON_PLAN, ATTENDANCE_RECORD, PARTICIPANT_INTERVALS aggregates-only, WHITEBOARD_SNAPSHOT stroke-count-only, TEACHER_LESSON_NOTES opt-in); `gatherEvidence` (131-241) with honest `available:false` degradation; `evidenceDigest` sha256 (256-260) recorded per agent run (`inputDigest`); `ClassroomEvidenceRef` register persisted per report (deliberately FK-less).
- **Surfaces:** admin + teacher + student CI routes under `src/app/api/admin/classroom-intelligence*`, `src/app/api/teach/classroom-intelligence`, student summary routes; CI-5 reviewer governance (`src/app/api/ci5/*`, `src/lib/ci/fleet/reviewers.ts`, `assignments.ts`, curator gates), CI-6 expert onboarding, CI-7 pilot protocol (`src/app/api/admin/ci7/*`, `Ci7PilotActivation` append-only ledger with checksum-bound activation/rollback kill-switch).

### 1.3 Durable work infrastructure — three sibling queues, zero shared abstraction [FACT]

| Queue | Prisma model | Implementation | Claim semantics | Retry | Lease |
|---|---|---|---|---|---|
| Riishe jobs | `RiisheJob` (schema.prisma:526-546, `@@unique([kind, refId])` idempotency) | `src/lib/riishe/jobs.ts` | CAS `updateMany` QUEUED→RUNNING, take 20, per-owner caps `MAX_OWNER_RUNNING=2`/`MAX_OWNER_PENDING=10` (37-38), durable `JobQuota` hourly reservation `{analyse:30, generate:12, explain:6, research:6}` (40-45) | re-queue while `attempts < maxAttempts` (2), FAILED never purged, no backoff | `LEASE_MS` 12 min (35), heartbeat 60s, `recoverExpiredLeases` (250-279) |
| CI evaluation | `ClassroomEvaluationJob` (schema:1912-1939, `classSessionId @unique`) | `src/lib/ci/queue.ts` | CAS claim take 5, **claim-time consent re-check** (withdrawal → SKIPPED), `P2002` race re-read "full idempotency" (164-174) | `CI_MAX_ATTEMPTS=3` (`constants.ts:95`), no backoff | `CI_LEASE_MS` 12 min (:93), heartbeat 60s, `recoverExpiredCiLeases` (342-358) |
| CI fleet tasks | `ClassroomFleetTask` (schema:2062-2090, `taskKey @unique`) | `src/lib/ci/fleet/worker.ts` | CAS claim take 10 by priority, claim-time consent + agent-resolution + backpressure honesty skips | `FLEET_MAX_ATTEMPTS=3` (`fleet/constants.ts:233`), `fleetPermanent` bypass, no backoff | `FLEET_LEASE_MS` 8 min (:230), heartbeat 60s (:232), concurrency 4 (1..32) |

Shared pieces: `WorkerLoopLiveness` (`src/lib/worker-liveness.ts:7-13`) and the consent gate `hasCiConsent`. Worker startup: `src/instrumentation.ts` `bootstrapDurableQueueWorkers()` (41-81) eagerly starts all three at boot in the nodejs runtime (skipped in production-build phase); `/api/healthz` requires DB ok + all three workers registered (`src/lib/health.ts:130-155`). **No cron/scheduler exists anywhere in the repo** (verified by grep); time-based state is lazy-on-read.

Audit-record layer: 20 append-only event models inventoried (`TeachAuditEvent`, `OrganizationAuditEvent`, `CareerAuditEvent`, `ClassroomAgentRun` with sha256 `inputDigest`, `ClassroomPackReview` checksum-bound, `ExpertReviewerEvent`, `LanguageCapabilityReview`, `ClassroomReportAuditReview`, `Ci7DisagreementAnalysis`, `Ci7PilotActivation`, `AcademicAuditEvent`, `TeacherIntelAuditEvent`, `FuturePathGoalEvent`, `ResearchAuditEvent`, plus dispute/appeal/complaint events). Convention: create-only rows; FK-less actor columns are personal — removed only by the actor's own account deletion (`src/app/api/auth/account/delete/route.ts:232-238`); audit writes on reads are best-effort and never block.

### 1.4 Learning intelligence contracts (the "shared, validated education data contracts") [FACT]

- **Mastery engines:** `src/lib/learning/mastery-semantics.ts` — the single source: `MIN_EVIDENCE_QUESTIONS = 5` (:14), `STRONG_THRESHOLD = 80` (:16), `DEVELOPING_THRESHOLD = 60` (:18); re-exported verbatim by `mastery.ts`; embedded in every twin state and proof claim. Evidence = DISTINCT answered questions, latest outcome per question wins (`accumulateTopicEvidence`, mastery.ts:88-125); "No LLM ever sets a score; no client input can write these rows; reading documents or notes never counts as evidence" (mastery.ts header). Written only by the deterministic engines via the evidence hook `recordAttemptEvidence` (`src/lib/learning/evidence.ts:33-123`) from the attempt-submit route.
- **Learning Intelligence Graph:** `src/lib/learning/graph.ts` (pure engine) + `graph-service.ts` (DB) + `graph-dto.ts`. CONTAINS-only edges (`GraphEdgeKind = 'CONTAINS'`, graph-dto.ts:20); domain-qualified node-id grammar (`exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]`, buildExamNodeId graph.ts:58-65; academic equivalent :114-119); parent coverage is evidence-weighted `Σ correctDistinct / Σ evidenceQuestions` — never averaged, null when no evidence; unmapped document activity never merges (`GRAPH_SEMANTICS` :599-604). **Never persisted** — a read-only join over catalogue + mastery tables.
- **Learning Digital Twin:** `src/lib/learning/twin.ts` (pure) + `twin-service.ts` (DB) + `twin-dto.ts`. `TWIN_SCHEMA_VERSION = 1`, `TWIN_ALGORITHM_VERSION = 1` (twin-dto.ts:33,36); canonical key-sorted JSON → SHA-256 fingerprint (`fingerprintState` twin.ts:58-60); five honest categories `DEMONSTRATED | REGRESSED | INSUFFICIENT_EVIDENCE | NOT_ASSESSED | NOT_ASSESSABLE` (twin-dto.ts:46-51) with null provenance for absence ("absence is stated, never zeroed", twin.ts:98-116); `buildLearningTwin(guestId, params, now?, academicViewer?)` (twin-service.ts:206-260) = recompute-through-existing-engines + `buildKnowledgeMap` verbatim + assemble + reconcile snapshot (identical recompute writes NOTHING); `TWIN_MAX_NODES = 2000` with honest `truncated`. Twin topic node: `nodeId, label, category, assessable, provenance{masteryStatus, accuracyPct, distinctEvidence, attemptCount, correctDistinct, statusReason, lastActivityAt}` (twin-dto.ts:71-88).
- **Proof-of-Mastery / Proof of Ability:** `src/lib/learning/proof*.ts` — exactly one kind `TOPIC_MASTERY_STRONG` (proof-dto.ts:48-49); eligibility = engine STRONG + `distinctEvidence >= 5` + `accuracyPct >= 80` + verified-bank ≥1 + catalogue resolution (`assessTopicEligibility` proof.ts:145-174); `PROOF_FORMAT_ID='bean-proof-v1'`; `contentHash` = SHA-256 over canonical JSON excluding learner identity/issuance time; one ACTIVE proof per (learner, node, kind) via `activeKey`; verification strictly read-only separating integrity/truth/staleness (`computeVerifyFacts` proof.ts:285-342; staleness by **content comparison**, never timestamps).
- **DocumentTopicMapping never-mastery rule:** `document-mapping-service.ts:14` ("This service NEVER writes TopicMastery / AcademicTopicMastery / LearningProof rows…"); `DOCUMENT_MAPPING_SEMANTICS.masteryRule` (document-mapping-dto.ts:142-143); pinned in graph semantics and three test files.
- **Supporting services:** planner/plan-service, revision ladder `[1,3,7,14,30,60]`, mistakes (evidence-only categories), insights (STATED vs OBSERVED, "quiet stretches are never treated as lower ability"), FuturePath (stated-goal trajectories; requirement nodeIds resolved server-side, unresolved stays UNMAPPED), Passport (`bean-passport-v1`, separate `LearningPassportShare` model, hash-only share codes).

### 1.5 Aggregate governance surfaces (consent, suppression, audit patterns to preserve) [FACT]

| Surface | Lib | Consent purpose (exact string) | Floor | Structural guarantee |
|---|---|---|---|---|
| Teacher Intelligence Studio | `src/lib/teacher-intelligence/` | `CLASSROOM_LEARNING_EVIDENCE_SHARE` (constants.ts:7) | `MIN_COHORT_LEARNERS = 3` (:15) | aggregate-only payload, zod exit gate (`tisClassEvidencePayloadSchema.safeParse`, service.ts:607-610), TeacherIntelAuditEvent, fingerprint-idempotent daily snapshots |
| Institution Intelligence | `src/lib/institution-intelligence/` | `INSTITUTION_LEARNING_EVIDENCE_SHARE` (constants.ts:22) | `II_MIN_GROUP_LEARNERS = 3` (:31) | complementary suppression (below-floor cohorts excluded from every figure + disclosed as counts, service.ts:706-780), versioned payloads, live membership+consent re-read at every aggregation (:628-644) |
| Education Research Intelligence | `src/lib/research-intelligence/` | `RESEARCH_LEARNING_EVIDENCE_SHARE` (constants.ts:13) | `RESEARCH_MIN_COHORT_LEARNERS = 5` (:28) | closed 3-question catalogue, `.strict()` zod query + payload gates, whole-question + per-area/per-domain/per-week suppression, **no persistence at all** (no snapshot model), live consent re-read at every computation (service.ts:382-387), ResearchAuditEvent |
| Simulation Universe | `src/lib/simulation/` | none (learner-owned) | — | **zero-write boundary**: "NO write outside SimulationRun rows ever happens here (pinned by tests)" (service.ts:15-17); decisions never Attempt rows, never mastery evidence |
| BEAN Anywhere | `src/lib/offline/` | none | — | pending-offline drafts are PENDING until server acceptance; server is the only scoring writer; pending answers structurally excluded from every aggregate |
| Portable Learning Passport | `src/lib/learning/passport*.ts` | separate `LearningPassportShare` model (not a ConsentRecord purpose) | — | hash-only share codes, one-time return, tamper-checked artifact |

Consent is `ConsentRecord` (schema.prisma:1871-1881): `purpose` is a plain String — the four purpose values above are the complete verified set; withdrawal is live (excluded from the NEXT computation, test-pinned per surface); guests are honestly excluded from every aggregate surface (account-bound by design).

### 1.6 Authentication, ownership, tenancy, governance [FACT]

- **Sessions:** `src/lib/auth.ts` — scrypt (N=16384,r=8,p=1), 256-bit tokens stored as SHA-256, `bean_session` httpOnly cookie, 30-day sliding TTL, `getSessionStudent()` (104-130); `requireStudent()` (157-159); `sameOrigin(req)` (146-154, applied across 144 files); login timing-equalization + no enumeration.
- **Roles:** `src/lib/roles.ts` — `ROLES = ['STUDENT','PYQ_CURATOR','ADMIN']`; **no API can raise a role** (promotion exclusively via operator CLI `scripts/grant-role.ts`, ADR-014); `requireAdmin` (`src/lib/teach.ts:116-123`), `requireApprovedTeacher` (130-150; teacher = approved profile, never a role, ADR-017), `requirePyqCurator` (roles.ts:68-75).
- **Learner ownership:** `src/lib/learning/scope.ts` — `guestIdSchema` (13), `guestIdFromQuery` (16-21), `assertLearningOwner(guestId)` (190-217): session resolution must COMPLETE else fail-closed 503; claimed-by-another → 403; no session → documented guest-bearer mode (ADR-002). "No client-supplied studentId exists in any learning request schema" (:177-178 comment).
- **Claim:** `src/app/api/auth/claim-guest/route.ts` — one `db.$transaction([...])` with exactly 22 `updateMany` statements stamping `studentId` onto all learner tables (45-89; idempotent, never overwrites another student's rows, guestId untouched).
- **Deletion:** `src/app/api/auth/account/delete/route.ts` — GET preview (31 live counters) + POST with sameOrigin, rate limit 5/10min, typed confirm `'DELETE'`, password re-auth, one transaction of 32 explicit table operations ordered children-before-parents, FK-less personal audit rows deleted with the actor, files unlinked post-commit.
- **Export:** `src/app/api/auth/account/export/route.ts` — `bean-export-v2`, 45 owner-scoped reads, sections include learning (proofs/mappings/simulations/twins/futurePath), consentRecords, classroomIntelligence, teacherIntelligenceStudio, educationResearch; no password hashes, no file bytes, no server paths.
- **Institution tenancy:** `src/lib/institution.ts` — `requireActiveMembership` (182-195), `requireOrgRole`/`requireOrgAdmin`/`requireOrgInstructor` (198-223), `isOperationalOrg` (288-290), `evaluatePrivateClassAccess` (246-259); org powers never elevate `Student.role` (ADR-031); every org route re-verifies per request.
- **Rate limiting:** `src/lib/rate-limit.ts` — `rateLimited(key, limit, windowMs)` sliding-window over a module-level Map (in-process only; documented accepted trade-off), `clientKey` proxy-aware, `resetRateLimits` test helper; sibling fixed-window limiter in `src/lib/learning/scope.ts:26-46`; durable DB-backed counters for org anti-spam (`institution.ts:373-404`) and provider quotas (`JobQuota`).
- **API governance:** `docs/API-SURFACE-GOVERNANCE-1.md` + `docs/API-SURFACE-REGISTRY.md` — zod-strict parameter contracts, `no-store` on identity-bearing responses, sameOrigin on mutations, 401/403/404 honesty conventions, "No route deleted; no request/response contract changed; no authorization weakened"; **no middleware exists by design** — all guards are per-route.

### 1.7 Dependencies and deployment envelope [FACT]

- Runtime deps (62): Next.js ^16.1.1, React 19, Prisma 6.11.1, zod ^4.0.2, `z-ai-web-dev-sdk ^0.0.18` (the AI SDK), livekit trio, pdfjs-dist, sharp, etc. **Verified absent:** no langchain/llamaindex/autogen/crewai, no redis/bullmq/kafka/rabbitmq, no express/fastify, no otel/sentry, no payment SDK (statically guarded by `tests/unit/free-pilot-protection.test.ts`).
- CI: `.github/workflows/ci.yml` — single `quality` job on bun 1.3.14: checkout → `bun install --frozen-lockfile` → `prisma generate` → `prisma migrate deploy` (production command, OPS-1E) → `prisma migrate diff --exit-code` (schema↔migration drift gate) → `bun run lint` → `bun x tsc --noEmit` → `bun test --isolate` → `bun run build`. Isolated `DATABASE_URL=file:/tmp/bean-ci-isolated.db`; no secrets.
- Deployment: `output: "standalone"`, Bun executes the standalone server; security headers on `/:path*` (nosniff, DENY frames, strict referrer, scoped permissions-policy; HSTS gated by env; CSP deliberately deferred); `env-startup.ts` requires `DATABASE_URL` `file:` scheme (SQLite single-writer, ADR-004) and throws at boot otherwise with variable-names-only message discipline; no Dockerfile; Caddy proxy :81→:3000.
- Migrations: `prisma/migrations/*` chain (41 entries; latest `20261213100000_education_research_intelligence_1`); production = `migrate deploy` only; the OPS-2 migration-count pin is updated in the ledger convention when the count changes.

---

## 2. Existing agent capabilities and actual limitations

**What the existing fleet genuinely does well** [FACT, all test-pinned]:
1. Contract-first specialists — every model output passes a strict zod schema before anything persists; contract-invalid output FAILS with the validator reason (`tests/unit/ci3-worker-dispatcher.test.ts` E1.x).
2. Grounding discipline — subject specialists' `sourceRefs` must resolve to registered sources; unregistered/foreign citations are demoted with confidence forced low (`resolveGrounding`, runtime.ts:137); the evidence auditor deterministically challenges findings and preserves disagreements verbatim.
3. Honest state separation — `INSUFFICIENT_EVIDENCE` is a first-class status; model failure ≠ low confidence ≠ insufficient evidence (charter §12.1 rule, enforced in worker + contracts).
4. Safety — deterministic-only Safety Guardian over protected-characteristic and decision-language term lists; ranking language stripped from coach output; `requiresHumanReview` on HIGH_STAKES packs.
5. Durable execution — CAS claims, leases, heartbeats, claim-time consent re-checks, bounded retries, honest FAILED states.
6. Provenance — sha256 `inputDigest` per agent run; evidence-ref registers persisted per report; modelId recorded (never shown to students).

**Actual limitations (verified, each load-bearing for this milestone):**
1. **Classroom-only evidence vocabulary.** `fleetEvidenceKindEnum` is the five classroom kinds (contracts.ts:36-42); the fleet cannot run over learning-graph/twin/mastery/document/academic data. No imports connect `src/lib/ci` to `src/lib/learning`, `src/lib/riishe`, or `src/lib/academic*` (grep-verified).
2. **Coordination identity is one class session.** `taskKey = "<classSessionId>:<agentId>[:<domain>]"`; `ClassroomEvaluationJob.classSessionId @unique`. There is no learner-scoped, institution-scoped or platform-scoped coordination identity.
3. **No agent-to-agent delegation exists.** Each task = at most ONE model call + deterministic passes. Structured handoffs exist as records; `planHandoffFollowUps` (which would convert RECORDED handoffs into PROPOSED follow-up tasks) has **no production caller** — handoffs are one-way paper today.
4. **The independent critic pass is production-dead** (exported + tested, but the CI-3G workflow never invokes it and dispatching it as a task deliberately throws).
5. **8 of 18 registered roles have no runtime handler** — the registry documents the workforce; the executor serves a subset.
6. **No fleet→consumer path outside the classroom pipeline.** Specialist outputs (`ClassroomFleetTask.outputJson`) reach users only as aggregate task counts; auditor verdicts and critic results never surface.
7. **No model-tier routing, no per-call timeout, no token budget, no provider concurrency control, no retry backoff/jitter** anywhere (charter §13.2/§13.3/§16.2 specify them; none implemented — verified by grep for `MAX_STEPS|tokenBudget|maxTokens` and by reading both queue implementations).
8. **No tool-calling protocol.** Zero `tools:`/`tool_choice` usage; the only non-chat capability is the SDK's `web_search` invoked directly by specific pipelines.
9. **No shared queue abstraction** — three sibling implementations duplicate CAS/lease/heartbeat/retry semantics with divergent constants (poll 2.5s vs 5s; lease 8 vs 12 min; attempts 2 vs 3).
10. **Model prose is trusted raw in exactly one legacy surface** (`src/app/api/bean/chat/route.ts` returns the reply after an empty-check only) — a known pre-governance contract, not touched by this milestone.
11. **Guest-bearer trust boundary** — unclaimed `guestId` (8-64 chars) is a documented bearer credential for learning reads (ADR-002); claimed identities get fail-closed 403/503 guards. Any workforce surface must treat `guestId` as a secret and inherit the same guards.

**Conclusion:** the CI fleet is a proven fleet *within its charter boundary*; it is not a platform-wide coordinator, and generalizing it in place would mean rewriting its evidence vocabulary, task identity, dispatcher and 30+ pinned test files. The honest reading: reuse its *discipline* (contracts, registry, validation-before-persist, honest states, audit, injection fencing), not its *classroom coupling*.

---

## 3. Reusable infrastructure versus genuinely missing capabilities

**Safely reusable as-is (no duplication):** [FACT]
- Provider wrapper + JSON plumbing: `chat`, `extractJson`, `chatJson` conventions, `fenceDocumentText` (extend the fence discipline, not the raw-trust path).
- The adapter seam *pattern* (interface + id + process-level test hook) from `model-adapter.ts`.
- Zod-strict DTO discipline, `normaliseStructuredOutput`-style honesty normalization, INSUFFICIENT_EVIDENCE-as-value convention.
- The deterministic-master + bounded-model-assistant composition pattern (orchestrator.ts precedent).
- Learner ownership guard `assertLearningOwner` + `guestIdFromQuery` + sameOrigin + `rateLimited` utilities.
- The consent/audit conventions: append-only FK-less personal audit rows, best-effort access audit, in-transaction consent audits, live consent re-read.
- The claim/deletion/export lifecycle seams (add new owner tables to each — additive, same pattern as every predecessor milestone).
- The twin/graph/mastery read services (`buildLearningTwin`, `buildKnowledgeMap`, mastery recompute-then-read) as the data contracts the workforce operates ON — read-only.
- The evidence-weighted coverage + honest category vocabulary (`TwinTopicCategory`, `TwinProvenanceDTO`).
- CI workflow, migration discipline, standalone build.

**Genuinely missing (and built by this milestone):**
1. A **workforce coordination layer** that is not classroom-locked: typed specialist registry (role, responsibility boundary, contract version, data scopes, tool allowlist, model budget), a deterministic coordinator with a fixed bounded plan, and specialist contracts validated at every boundary — `src/lib/workforce/` (new).
2. A **learner-scoped coordination identity** with replay protection (content-hash reuse window) and one-shot synchronous execution — no second durable queue (the kickoff forbids one when existing infrastructure serves; a bounded synchronous workflow with an explicit timeout race needs no queue).
3. A **model timeout** at the workforce seam (the platform-wide gap; closed for the workforce path only this milestone — `WORKFORCE_MODEL_TIMEOUT_MS` via a promise race, honest `ModelUnavailable` outcome on timeout).
4. **Ref-resolution validation** over model-generated recommendations (every `evidenceRefIds` must resolve to the brief the specialist actually received — the CI-1 auditor discipline, applied to a new domain).
5. A **workforce audit trail** (`WorkforceAuditEvent`) following the TeacherIntelAuditEvent/ResearchAuditEvent precedent.
6. Lifecycle integration: claim-guest stamping (transaction grows 22→23), deletion preview + transaction (grows by the two new tables + audit), export (`bean-export-v2` gains a workforce section).

**Explicitly NOT built here (see §13):** cross-feature task bus, workflow/DAG state tables, model tiers, shared queue refactor, tool-calling protocol, new specialist runtimes for the CI fleet's unhandled roles, critic-pass wiring, admin retry for CI evaluations, multi-node scaling.

---

## 4. Agent role and responsibility boundaries (proposed workforce v1)

One responsibility per specialist; typed versioned contracts; delegation only through the coordinator's fixed plan; specialists never call specialists; nobody grants itself permissions (the registry is code, registration refuses contract-version drift, and data scopes are declared per role and enforced by construction — a specialist physically receives only its scoped inputs).

| Role | Id | Model calls | Inputs (scoped) | Output contract | Hard boundaries (`mustNever`-class) |
|---|---|---|---|---|---|
| Coordinator | `BEAN_WORKFORCE_COORDINATOR` | 0 — deterministic | owner scope, request params | fixed 2-task plan + synthesis | never a model call; never persists unvalidated specialist output; never expands the plan |
| Evidence Specialist | `BEAN_WORKFORCE_EVIDENCE_SPECIALIST` | **0** | twin state + graph topic detail + mastery semantics for the requester's own scope, resolved through existing owner-scoped services | `EvidenceBriefDTO` (strict zod) | never recomputes mastery with its own logic (the engines stay single-source); never fabricates counts (provenance copied verbatim from twin DTOs); never emits per-attempt or per-answer data |
| Study Strategy Specialist | `BEAN_WORKFORCE_STRATEGY_SPECIALIST` | **exactly 1** | ONLY the validated `EvidenceBriefDTO` (fenced as untrusted data) | `StrategyOutputDTO` (strict zod) | never sees raw DB rows, raw documents, chat history or identity fields; every recommendation must reference brief `evidenceRefIds` that resolve server-side or is dropped with an honest unknown; action verbs from a fixed allowlist; no ranking of learners, no grades, no credential or consequential-outcome language; may abstain (`INSUFFICIENT_EVIDENCE`) |
| Synthesizer (part of coordinator) | — | 0 | validated specialist outputs | `StudyReviewDTO` (strict zod exit gate before persist) | never invents content; carries provenance (adapter id, model id class, schema/algorithm versions, evidence digest, computedAt) and the unknowns list verbatim |

These boundaries are structural: the coordinator passes the brief, not DB access; the strategy specialist is a pure function of (adapter, brief, contract prompt); there is no tool surface for it to misuse. Deterministic computation (evidence, synthesis, validation) is never delegated to the model — the charter's distinction between deterministic computation and model-generated assistance is preserved at the role level.

---

## 5. Proposed coordination and delegation architecture

```
POST /api/learning/workforce/study-review        (owner-guarded, sameOrigin, rate-limited, no-store)
        │
        ▼
service.runStudyReview(ownerScope, params, now)
        │ 1. replay window check: sha256(scopeKey+params+day) against recent completed rows → honest reuse
        │ 2. WORKFORCE_REVIEW_REQUESTED audit (best-effort, no identity beyond the actor's own column)
        ▼
coordinator.planReview(params)                    (pure; fixed plan; caps from constants)
        │
        ├─ Task 1: evidenceSpecialist.run(ownerScope, params)
        │            ├─ buildLearningTwin(guestId, {domain, examSlug|courseSlug, tz})  ← existing owner-scoped service
        │            ├─ extract topic rows → EvidenceBriefDTO (zod .strict())
        │            └─ zero topics with any evidence ⇒ ABSTAIN (no model call, honest terminal state)
        ▼
        ├─ Task 2 (only if Task 1 completed): strategySpecialist.run(adapter, brief)
        │            ├─ getCoordinatorAdapter() → null ⇒ honest UNAVAILABLE outcome
        │            ├─ one completeJson call (system contract + fenced brief), timeout race
        │            ├─ zod strict parse; ONE strict malformed retry (CiModelAdapter convention)
        │            └─ deterministic post-pass: drop recommendations with unresolvable evidenceRefIds;
        │                 unknowns preserved; verb allowlist enforced by schema enum
        ▼
        └─ synthesizer.buildStudyReview(plan, brief, strategy|abstention, provenance)
                     ├─ StudyReviewDTO zod exit gate (500-on-drift, the TIS/II/ERI convention)
                     ├─ persist exactly one WorkforceStudyReview row (+ sha256 contentHash, replay key)
                     └─ WORKFORCE_REVIEW_COMPLETED / _FAILED / _ABSTAINED audit
```

- **Bounded by construction:** plan length fixed at 2 tasks; model calls ≤ 1 per review; brief topics capped (`MAX_TOPICS_IN_BRIEF`); prompt bounded (no catalogue dumps — the brief carries only the scope's topic states); no recursion (specialists cannot invoke the coordinator or each other — enforced by module structure and pinned by a test that the strategy module imports nothing from the coordinator and no specialist module imports another specialist).
- **Deterministic-first:** the entire pipeline runs without any model call when evidence is insufficient; the model is used only for the bounded assistance step, and its output never touches deterministic state (no mastery/twin/proof writes — structurally impossible: the workforce module imports no mastery writer).
- **Why not the CI fleet for this:** §2 limitation 1-2. Why not a queue: the workflow is a bounded, seconds-scale, owner-initiated computation — the existing three queues serve class/post-class work; the kickoff prohibits a fourth when not needed. Timeout race + honest failure replaces lease semantics for a synchronous unit of work.

---

## 6. Data contracts and permitted tool interfaces

**Versioned contracts** (`src/lib/workforce/contracts.ts`, all zod `.strict()`, `WORKFORCE_CONTRACT_VERSION = '1.0.0'` literal-pinned in the registry):
- `EvidenceBriefDTO`: `scope{domain, scopeKey, scopeLabel, scopeTrust}`, `masterySemantics` re-exported verbatim from `mastery-semantics.ts` (the ERI `masterySemantics` re-export precedent — no new thresholds), `topics[]` = `{nodeId, label, category (the five twin categories), assessable, provenance}` copied from twin DTOs (never recomputed), `countsByCategory`, `evidenceDigest` (sha256 over the brief's canonical JSON), `briefSchemaVersion`, `generatedAt`. Structurally incapable of representing per-attempt rows or answers.
- `StrategyOutputDTO`: `status: COMPLETED | INSUFFICIENT_EVIDENCE`, `recommendations[]` = `{action (enum allowlist: PRACTICE_TOPIC | REVISION_LADDER | REVIEW_MISTAKES | PLAN_SESSION | ASK_TEACHER | INSUFFICIENT_EVIDENCE_NOTE), topicNodeId, rationale (bounded), evidenceRefIds[], confidence LOW|MEDIUM|HIGH, limitation?}`, `unknowns[]`, `requiresHumanReview` optional-true. Extra fields rejected by `.strict()`.
- `StudyReviewDTO`: request echo (scope + params), brief summary (counts, not full brief), recommendations (validated), `provenance` `{workforceContractVersion, evidenceSpecialistVersion, strategySpecialistVersion, adapterId, modelCallCount, briefEvidenceDigest, masterySemantics}`, `uncertainty` `{unknowns, droppedUnresolvedRecommendations, abstained}`, `semanticsNotes` (verbatim honesty disclosures: model-generated suggestions ≠ mastery facts; deterministic sources listed), `computedAt`, `reviewId`.

**Permitted tool interfaces — none for the model.** The model gets no tools, no function-calling, no retrieval loop, no network. The only "tools" in the system are the coordinator's two server-side service calls, and the strategy specialist's input is the frozen validated brief. This is the strictest reading of charter §15.2 ("All agent tools must be narrow, typed BEAN service calls") achievable without building a tool protocol — and it is the correct one for a first vertical slice.

**What the workforce may never touch (write-wise):** `TopicMastery`/`AcademicTopicMastery`, `LearningProof`, twin snapshots beyond the standard read-path reconcile, `ConsentRecord`, roles, memberships, attempts, bookings, any trust/complaint row, any catalogue row. Verified plan: the workforce module imports zero Prisma write calls except its own two tables and its audit model.

---

## 7. Authentication, consent, privacy and tenant-isolation requirements

1. **Auth:** the route resolves the requester through the established learner-ownership chain: `guestIdFromQuery` → `assertLearningOwner` (fail-closed 503 on unresolvable session/claim state; 403 claimed-by-another). No client-supplied studentId/learnerId exists in any schema (the platform rule). Guests (unclaimed) may run reviews on their own guest data — the same bearer contract as every learning read; the review is owner-initiated assistance, the audience is the owner.
2. **Consent:** **no new ConsentRecord purpose.** The kickoff's consent requirement (and the ERI precedent) applies to surfaces computing over OTHER learners' data; this slice computes only over the requesting learner's own rows, initiated by that learner — the same consent posture as `/api/learning/twin`, `/graph`, `/proofs` (none of which carry a purpose). Adding a purpose here would create a redundant gate on owner-initiated self-data reads and would dilute the meaning of the four existing purposes. Disclosed as a reasoned decision, revisitable by the owner (§13).
3. **Privacy / data minimisation:** the brief contains topic slugs, labels, categories and aggregate provenance — no answers, no attempt ids, no free-text learner content, no chat/document excerpts; the model sees only the brief. The persisted review stores recommendations + summary counts + digests (not the full brief). Logs follow the platform discipline (no learner content in log lines).
4. **Tenant isolation:** there is no institution axis on this surface — it is learner-scoped. Academic-domain twin reads flow through `buildLearningTwin`'s existing visibility handling (PRIVATE/ORG/PUBLIC course visibility with honest 404, graph-service.ts:776-778) via the `academicViewer` parameter resolved server-side. Cross-tenant leakage is structurally impossible when every query is owner-scoped; test-pinned (§11).
5. **Lifecycle:** claim-guest stamps `workforceStudyReview` (transaction 22→23); deletion preview counts + deletes the owner's review rows and `WorkforceAuditEvent` rows (personal-column precedent); export gains a `workforceStudyReviews` section. No withdrawal surface applies (no consent purpose); deletion is the removal path.
6. **Rate limits:** `rateLimited` on the shared utility — run `3 / 10 min` per owner (each run can cost a model call; the strictest comparable is ERI's 10/300s admin read; model-costing routes like `riishe/generate` use durable hourly quotas, but a synchronous 1-call review needs only a simple window), list/read `30 / 60s`.

---

## 8. Threat model

| # | Threat | Control | Test pin (planned) |
|---|---|---|---|
| T1 | Prompt injection via learner-controlled strings (topic labels come from the catalogue; scope labels from catalogue titles; the only learner-adjacent free text would be… none — the brief has no free text) | The brief is schema-generated JSON with bounded fields; it is still fenced as untrusted data before the model; the strategy contract instructs data-not-instructions | injection-string-in-label fixture → recommendation output unchanged/abstain; fence present (string pin) |
| T2 | Model output smuggling extra fields / schema drift | zod `.strict()` on the specialist output; one strict retry then honest failure | invalid-output fixtures (extra field, wrong enum, missing ref) → dropped or FAILED honestly |
| T3 | Fabricated evidence citations (hallucinated refs) | server-side `evidenceRefIds` resolution against the brief; unresolved → recommendation dropped + counted in `droppedUnresolvedRecommendations` | hallucinated-ref fixture → recommendation dropped, unknown preserved |
| T4 | Mastery/proof contamination (model inventing mastery claims) | model output schema has NO mastery vocabulary; synthesizer never writes mastery tables; workforce module imports no mastery writer | source-scan pin: workforce files contain no TopicMastery/AcademicTopicMastery/LearningProof write; output with band-language → schema refusal |
| T5 | Privilege escalation / self-granted scopes | registry is code; scopes declared per role; specialists are pure functions of injected inputs; no tool surface | registry tamper test: unknown contract version refused; specialist module import-graph pin |
| T6 | Cross-tenant / cross-owner leakage | every query owner-scoped from the server-resolved identity; academic visibility via existing guard | stranger-guest fixture → sees only own rows; claimed-by-other → 403; fail-closed 503 pins |
| T7 | Replay / duplicate execution / cost amplification | replay window on content hash (honest `reused` response, no second model call); per-owner rate limits; 1 model call cap | duplicate POST within window → `reused: true`, zero model invocations (adapter spy) |
| T8 | Timeout/hang (provider stall) | promise-race timeout at the workforce seam; honest UNAVAILABLE outcome; no orphaned partial persist | adapter-never-resolves fixture → UNAVAILABLE within budget, zero rows persisted |
| T9 | Partial failure / inconsistent persistence | persist once, after validation; audit best-effort; no multi-row invariants beyond the single review row | audit-write-failure fixture → read still succeeds (best-effort convention) |
| T10 | Sensitive-data leakage via logs or stored payload | payload minimisation (no answers/attempt ids/chat); log-line scan | stored-JSON identity/answer-field scan; console-error fixture scan |
| T11 | `INSUFFICIENT_EVIDENCE` folded into fake success | abstention is a terminal honest state surfaced in UI + DTO; no model call made | zero-evidence fixture → ABSTAINED, adapter spy 0 calls |
| T12 | Untrusted web/document content entering the workforce | v1 surface has no document/web ingestion path at all (brief is twin-derived only) — structurally excluded this milestone | n/a (structural); documented in §13 non-goals |

Human-review invariant: recommendations are advisory study suggestions; the deterministic surfaces (planner, revision ladder) remain authoritative for anything consequential; the review explicitly states it cannot certify mastery or make consequential decisions (`semanticsNotes`).

---

## 9. Failure handling, retries, timeouts, budgets and concurrency

- **Timeouts:** `WORKFORCE_MODEL_TIMEOUT_MS = 45_000` promise race around the single adapter call (route `maxDuration = 60` aligned with the bean/chat precedent). On timeout: honest `UNAVAILABLE` outcome, audit `WORKFORCE_REVIEW_FAILED` with reason class, HTTP 502, zero rows persisted.
- **Retries:** malformed model output gets ONE strict corrective retry (the `completeJson` convention, ported to the workforce adapter seam). Provider failures are NOT retried inside the request (the caller sees an honest failure; replay protection allows a manual re-run after the window — deliberately simple for v1).
- **Idempotency/replay:** `replayKey = sha256(ownerKey + domain + scopeKey + paramsCanonical + dayKey(Asia/Kolkata))`; a completed review with the same key inside `WORKFORCE_REPLAY_WINDOW_MINUTES = 30` returns the stored payload with `reused: true` and zero model calls.
- **Budgets:** 1 model call; brief topics ≤ `MAX_TOPICS_IN_BRIEF = 40` (twin itself caps at 2000; the brief takes the evidence-bearing subset with honest omission counts); recommendations ≤ `MAX_RECOMMENDATIONS = 6`; rationale ≤ 400 chars; unknowns ≤ 10.
- **Concurrency:** no worker loop, no shared mutable state beyond the in-memory rate limiter; two concurrent identical POSTs may both run (the replay key collapses the second *after* the first persists — same convention as twin P2002 convergence; the loser re-reads and returns the winner's row with `reused: true`). In-flight single-flight guard per owner is deliberately NOT added (keeps the service stateless and test-friendly; the rate limiter bounds abuse).
- **Honest failure taxonomy:** `UNAVAILABLE` (adapter null / provider error / timeout), `INVALID_OUTPUT` (schema after retry), `ABSTAINED` (insufficient evidence — not a failure), `OK` (with `uncertainty` disclosure). Distinguishing model failure from low confidence from insufficient evidence follows charter §12.1.

---

## 10. Database and migration impact

One additive migration `20261214100000_coordinated_ai_education_workforce_1` (next sequential number after `20261213100000_education_research_intelligence_1`; naming follows the established `<date><seq>_<milestone>` convention):

```
model WorkforceStudyReview {
  id              String   @id @default(cuid())
  guestId         String          // owner bearer identity (never rewritten; claim stamps studentId)
  studentId       String?         // claim-guest stamp
  domain          String          // EXAM | ACADEMIC
  scopeKey        String          // exam slug or course slug
  replayKey       String          // sha256(owner+scope+params+day) — replay-window lookup
  status          String          // COMPLETED | ABSTAINED | FAILED  (honest terminal states)
  payloadJson     String          // the validated StudyReviewDTO (recommendations + provenance + uncertainty)
  contentHash     String          // sha256 over the payload canonical JSON
  adapterId       String?         // null when no model call was made (ABSTAINED) or failed
  modelCallCount  Int      @default(0)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  @@unique([replayKey])           // replay collapse at the DB level
  @@index([guestId, createdAt])
  @@index([studentId, createdAt])
}

model WorkforceAuditEvent {
  id         String   @id @default(cuid())
  entityType String   // REVIEW | ACCESS
  entityId   String   // reviewId for review events; the requesting owner's studentId for access
  actorId    String   // personal column — removed only by the actor's own account deletion (precedent)
  actorRole  String
  action     String   // WORKFORCE_REVIEW_REQUESTED | WORKFORCE_REVIEW_COMPLETED |
                      // WORKFORCE_REVIEW_ABSTAINED | WORKFORCE_REVIEW_FAILED
  detail     String?  // status class + counts; NEVER learner content, never recommendations text
  createdAt  DateTime @default(now())
  @@index([entityType, entityId])
  @@index([actorId, createdAt])
}
```

- Additive + reversible (drop the two tables); zero changes to existing tables; no enum blocks (platform convention — states are String + zod).
- **OPS-2 migration-count pin** updates 41→42 in the same convention as every predecessor (dated comment in the ledger).
- Claim transaction grows by one `updateMany` (`workforceStudyReview`), deletion transaction grows by two `deleteMany` operations + preview counters, export gains one section — all following the exact seams used by `SimulationRun`/`ResearchAuditEvent`.
- `prisma migrate diff --exit-code` drift gate must pass (CI step 6).

---

## 11. Test plan, regression risks and compatibility requirements

**New test files (planned):**
1. `tests/unit/workforce-contracts.test.ts` — brief/strategy/review schema validation, `.strict()` extra-field rejection, enum allowlists, version literals, determinism of the brief from fixed twin fixtures, replay-key math (Asia/Kolkata day boundary).
2. `tests/unit/workforce-evidence.test.ts` — the deterministic specialist over real isolated Prisma+SQLite: brief copied verbatim from twin provenance (no recomputation), honest omission counts, zero-evidence → ABSTAIN with zero adapter calls, guestId never a join key beyond owner scope, no mastery writes (zero-write pin over the evidence tables), exam/academic separation.
3. `tests/unit/workforce-strategy.test.ts` — adapter-seam behavior: valid output passes; malformed JSON → one strict retry then honest failure; schema-invalid output → refusal; hallucinated evidenceRefIds → dropped + counted; ranking/decision-language fixture → schema refusal or stripped; adapter null → UNAVAILABLE; timeout race → UNAVAILABLE; prompt contains the fence; no identity fields in the prompt (scan).
4. `tests/unit/workforce-service.test.ts` — full lifecycle on isolated DB: end-to-end OK path (payload persisted, audit rows, contentHash stable across re-runs of identical evidence), replay window (second call `reused: true`, zero model calls), ABSTAIN path, FAILED path (provider throw → 502 semantics, zero partial rows), concurrent duplicate → single persisted row (replay-key unique), determinism byte-check.
5. `tests/unit/workforce-routes.test.ts` — 401 guest semantics per the bearer contract (guests allowed on their own data — the honest-bearer contract), 403 claimed-by-another, fail-closed 503, sameOrigin 403, rate-limit 429, strict body/query 400s, no-store headers, list endpoint owner-scoping, audit rows written, cross-account isolation (stranger never sees another's reviews).
6. `tests/unit/workforce-lifecycle.test.ts` — claim-guest stamping (transaction grows 22→23; unclaimed rows untouched by another student's claim), deletion preview + deletion removes reviews + audit rows and nothing else, export contains the workforce section, and the existing compat pins extended (not weakened — the count assertions change because a table legitimately joins the claim; the change is disclosed in the commit message).
7. `tests/unit/workforce-a11y.test.tsx` — UI honesty: aria-live output region, 44px targets, no mastery-score vocabulary in UI strings, honest ABSTAINED/UNAVAILABLE states rendered.

**Regression risks and controls:**
- Claim-guest transaction edit (22→23) touches a pinned surface → extend `learning-compat` fixture maps and count expectations; run the full compat file.
- Deletion/export route edits touch two large routes → additive only; the existing deletion/export suites must stay green unchanged.
- `page.tsx` + store route union edits are additive hash routes (the `not-found` fallback covers unknowns; no existing route changes).
- OPS-2 pin update is the documented convention (precedent: 40→41 in ERI-1).
- No existing test is weakened or skipped; the full suite must pass with zero deletions of pinned behavior.

**Compatibility requirements:** zod v4 API (`.strict()` available), Prisma 6 `updateMany`/`deleteMany` shapes, bun test `--isolate` (no `mock.module` leakage), Next 16 route conventions (`force-dynamic`, `runtime='nodejs'`), standalone build.

---

## 12. Implementation approaches considered

**Approach A — Generalize the CI fleet to non-classroom scopes.** Extend `fleetEvidenceKindEnum`, generalize `taskKey` beyond `classSessionId`, broaden the dispatcher, and add learner-scope task roles to `runtime.ts`. *Rejected:* it rewrites the load-bearing identity and evidence vocabulary of a subsystem pinned by ~30 test files; the charter deliberately scopes the fleet to classroom evidence (§4, §7); the fleet's queue is for post-class batch work, not interactive owner requests; regression risk is high and the classroom invariants (the milestone's own predecessors) would be put at risk for no classroom benefit. "Do not duplicate components that can safely be reused" cuts both ways — reuse the *discipline*, not the *coupling*.

**Approach B (RECOMMENDED) — New governed workforce module with one vertical slice.** `src/lib/workforce/` implementing the §5 architecture: code registry with contract-version pinning (registry.ts pattern from CI, independent and smaller), deterministic coordinator, one deterministic specialist, one model-backed specialist, strict contracts, audit + lifecycle integration, additive migration. Reuses: provider wrapper, ownership guards, rate limiter, audit precedents, twin/graph/mastery read services, honesty conventions. No new dependency, no new queue, no consent-purpose change. Risk profile: additive-only; every touchpoint with existing code is a seam the platform already exercises (claim/delete/export/route-union).

**Approach C — Adopt a third-party agent framework (LangGraph / CrewAI / Agno class).** *Rejected outright*, consistent with CI-1A/CI-3A recorded decisions: duplicates BEAN-owned queue/evidence/audit infrastructure, adds runtime weight, violates the kickoff constraint ("Do not adopt a large third-party agent framework without source-level evaluation, compatibility testing and a clear architectural justification") — the CI-3A research already evaluated this class at source level and recorded the rejection; nothing in this milestone's requirements reopens it.

**Recommendation:** Approach B. It satisfies "coordinated" (a real coordinator + specialists with typed exchanges), "governed" (registry, scopes, validation, audit, owner guards), and "operating on shared, validated education data contracts" (the twin/graph/mastery contracts are the substrate), with the smallest blast radius and full reversibility.

---

## 13. Explicit non-goals and unresolved owner decisions

**Non-goals for this milestone (each deliberately out of scope):**
1. No platform-wide task bus, workflow/DAG engine, or shared queue refactor (the three queues stay as they are).
2. No model tiers, provider fallback routing, token accounting, or streaming.
3. No tool-calling protocol or retrieval loop for specialists.
4. No changes to the CI classroom fleet (no critic wiring, no handoff dispatching, no ADMIN_RETRY, no new fleet roles).
5. No consent-purpose changes; no new aggregate surface over other learners' data; no cross-institution or research capability.
6. No mastery/proof/twin write-path changes of any kind; the deterministic engines remain the single source.
7. No speech/audio, no document ingestion into the workforce, no web retrieval in the workforce path.
8. No teacher- or institution-facing workforce surface (learner-owned slice only).
9. No new dependencies, no paid services, no scheduled jobs, no telemetry.
10. No mobile-specific redesign; the UI is one additive learner panel consistent with existing patterns.

**Unresolved owner decisions (blockers documented, not silently invented):**
1. **MaxDuration/timeout envelope:** 45s model timeout within a 60s route window is adopted as a reasonable default; if the owner expects larger briefs (40 topics) to need longer provider windows, the constant is a one-line change.
2. **Replay window length (30 min) and rate limits (3/10min)** are defaults chosen from comparable surfaces; owner may retune without contract changes.
3. **Future specialist expansion** (teacher-facing class-review workforce, institution-facing, curriculum specialist over academic catalogues) is intentionally deferred; the registry supports it without schema change, but no surface is promised.
4. **The legacy raw-reply chat surface** (`src/app/api/bean/chat/route.ts`) predates the governance contracts and is NOT touched by this milestone — flagging it as a known owner-visible inconsistency (not a blocker; separate decision).
5. **External legal/ethics verification:** this slice introduces no new personal-data category and no new consent purpose, so the ERI-1 professional-review requirement is not triggered here; the standing DPDP child-safeguard professional-review item (charter §15.4) remains an open owner-level requirement platform-wide, unchanged by this milestone.

---

## 14. Vertical slice selection (from the audit, not before it)

**Chosen: Governed Learner Study Conference v1** (the §5 architecture, one learner-facing surface).

**Why this slice (grounded in verified findings):**
1. It exercises every capability the kickoff demands of the slice: explicit specialist responsibilities (§4 table), governed typed exchange (`EvidenceBriefDTO` → `StrategyOutputDTO` → `StudyReviewDTO`), bounded safe orchestration (fixed plan, 1 model call, no delegation cycles), permission-aware execution (owner-scoped services; the model never touches data access), provenance + uncertainty (digests, versions, unknowns, dropped-count), safe failure/retry (timeout race, honest taxonomy, replay collapse), and a genuinely useful outcome (an evidence-cited study plan that respects the deterministic truth layer).
2. It is the smallest slice that proves **coordination** rather than a scripted chatbot: without the coordinator + registry + contracts, none of the guarantees above can be demonstrated.
3. It reuses the platform's strongest assets (twin honesty categories, mastery semantics pin, ownership fail-closed guards, audit precedents) — the capability's definition ("the specialist-agent fleet operating on the same governed data contracts") is literally satisfied.
4. It cannot damage the classroom fleet, the mastery engines, or any aggregate surface (zero imports of their write paths; pinned by source-scan tests).
5. It leaves clean expansion seams (registry slots, scoped brief producers, one more specialist) without promising them.

**Precise product surface:** a learner panel (`#/workforce` additive hash route; entry card from the existing Learning hub) with: scope selector (exam/course the learner already uses elsewhere), "Request study conference" action (44px target, rate-limit aware), honest rendering of COMPLETED / ABSTAINED / UNAVAILABLE / FAILED states, recommendations with per-item evidence citations and confidence, uncertainty + provenance disclosure, and the verbatim honesty note that these are model-generated suggestions over deterministic evidence — never mastery facts. Review history (bounded list) for the owner.

---

## 15. Verification status disclosure

- All findings marked [FACT] were verified by direct source inspection in this session on base `c0a7fb9`; the six subsystem passes were executed against the actual tree (not docs).
- Line numbers cited were verified at read time on the exact base commit; they may drift if predecessors change (none will — the base is the milestone base).
- External legal/ethics sources were not re-fetched in this sandbox (consistent with the standing ERI-1 disclosure); this audit makes **no compliance claim** and requires none for a no-new-consent, no-new-data-category slice; the platform-wide professional-review requirement remains open and unchanged.
- The strategy-specialist model behavior (quality of recommendations) is inherently provider-dependent: the tests pin the *contract* (schema, refs, verbs, bounds), not the prose quality — stated honestly.
- **[ASSUMPTION]** the z-ai provider accepts the established `role:'assistant'` system-prompt convention for the single workforce call — the same convention every existing surface uses (verified pattern), so this is a continuity assumption, not a new integration risk.
