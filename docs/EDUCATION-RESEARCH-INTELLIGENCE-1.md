# EDUCATION RESEARCH INTELLIGENCE 1 — implementation record

Milestone: `education-research-intelligence-1` (Roadmap capability #11) · Branch `feat/education-research-intelligence-1` · PR #107 (OPEN/UNMERGED for owner review)

## 1. What was built

The **governed research insights workspace v1** — the single vertical slice chosen by the committed audit
(`docs/EDUCATION-RESEARCH-INTELLIGENCE-1-AUDIT.md`, commit `a16a2bb`, BEFORE any application code):

- **Purpose-specific research consent** (`RESEARCH_LEARNING_EVIDENCE_SHARE`): a NEW ConsentRecord purpose that is
  never derived from the classroom (`CLASSROOM_LEARNING_EVIDENCE_SHARE`), institution
  (`INSTITUTION_LEARNING_EVIDENCE_SHARE`), teacher-evaluation (`CLASSROOM_INTELLIGENCE_TEACHER`) or
  passport-sharing consent. Private by default (no row ⇒ zero contribution); guests honestly `requiresSignIn`
  with no write path; withdrawal effective at the next computation (consent re-read live at every aggregation);
  grant/withdraw audited to a new append-only `ResearchAuditEvent`. Learner card in Settings → Privacy with the
  full disclosure (aggregate-only, fields enumerated, admin-only audience, no-recall honesty, no product-feature
  effect).
- **A CLOSED research-question catalogue** (exactly three fixed questions; no caller can add parameters):
  `RQ1_EVIDENCE_SUFFICIENCY_BY_AREA` (per exam category + per academic course), `RQ2_MASTERY_STATE_DISTRIBUTION`
  (per domain, exam/academic never merged), `RQ3_COVERAGE_CHANGE_12W` (12 Monday-aligned Asia/Kolkata weeks +
  current coverage block; honest limitation: no retroactive delta — ERI-1 persists nothing).
- **Disclosure resistance**: `RESEARCH_MIN_COHORT_LEARNERS = 5` (raised from the product floor 3 with the audit's
  evidence-based rationale), whole-question suppression below the floor, per-area primary suppression,
  counts-only suppressed-cell disclosure, complementary-suppression roll-up discipline (the II-1 pattern),
  bounded 40-area views, `zod .strict()` payloads that structurally cannot represent a per-learner row, and a
  `zod .strict()` insights query that rejects ANY extra parameter (no filter/date-range/drill-down surface —
  repeated-query differencing has nothing to work with).
- **Deterministic learning truth**: read-only computation over `TopicMastery`/`AcademicTopicMastery` joined ONLY
  by claim-linked `studentId` (the TIS/II precedent; guestId is never a research join key). Curriculum resolution
  is consistent across ALL questions (unresolved rows counted, never aggregated). `INSUFFICIENT_EVIDENCE` is a
  first-class state, never folded into a negative signal. Rows are consumed as materialized (learner, topic)
  units — attempts are never re-counted. The pinned mastery semantics (`MIN_EVIDENCE_QUESTIONS = 5`,
  `STRONG_THRESHOLD = 80`, `DEVELOPING_THRESHOLD = 60`) are re-exported from `mastery-semantics.ts` — no new
  thresholds, no re-scoring, no LLM anywhere.
- **Every output discloses**: population definition, consent-qualified population size or the honest SUPPRESSED
  state, observation window, data-source/field provenance (incl. the pinned mastery semantics), aggregation
  algorithm version, missing-evidence treatment, suppression rules, limitations, computation time.
- **Admin workspace** `#/admin/research` (requireAdmin; every access audited with a cohort-size disclosure, never
  learner identity) + the learner consent card (Settings → Privacy).
- **Lifecycle**: account deletion removes the actor's `ResearchAuditEvent` rows (TeacherIntelAuditEvent
  precedent) with the delete preview counting them; `bean-export-v2` gains the `educationResearch` audit-events
  section; claim-guest needs NO research wiring (consent is account-bound by design — test-pinned).

## 2. Files

- `prisma/schema.prisma` + `prisma/migrations/20261213100000_education_research_intelligence_1/migration.sql`
  (ONE additive table `ResearchAuditEvent`; nothing existing touched)
- `src/lib/research-intelligence/constants.ts` (purpose, floor=5, closed catalogue, semantics notes, versions)
- `src/lib/research-intelligence/dto.ts` (aggregate-only `.strict()` zod contracts)
- `src/lib/research-intelligence/service.ts` (consent lifecycle + deterministic aggregation + suppression)
- `src/app/api/learning/research-consent/route.ts` (learner GET/POST; requireStudent, sameOrigin, rate limits,
  no-store)
- `src/app/api/research/questions/route.ts` + `src/app/api/research/insights/route.ts` (admin; requireAdmin,
  sameOrigin, rate limits, no-store, strict query, audited)
- `src/components/bean/research-intelligence/research-consent-card.tsx` (Settings → Privacy mount)
- `src/components/bean/views/admin-research-view.tsx` + navigation/store/page wiring (`#/admin/research`)
- `src/app/api/auth/account/delete/route.ts` + `src/app/api/auth/account/export/route.ts` (lifecycle joins)
- `src/lib/api.ts` (typed client methods)
- `tests/unit/research-intelligence-{core,service,routes,ui}.test.tsx?` (4 new files, 67 tests)
- `scripts/seed-eri1-qa.ts` + `scripts/eri1-walkthrough-browser.sh` (QA tooling, disposable fixtures)
- `tests/unit/ops2-restore.test.ts` (migration pin 40→41, dated comment), `tests/unit/navigation.test.ts`
  (six consoles), export/deletion test fakes

## 3. Truth and evidence rules (compliance)

- No per-learner rows in any research DTO (structurally impossible via `.strict()` schemas; test-pinned).
- No identity, no pseudonymous refs (`bpr_`/`bpp_`), no credential identifiers, no answers/attempts/documents/
  conversations/goals/simulation data anywhere in research.
- No LLM anywhere in the computation path; no invented curriculum relationships; no fabricated observations.
- Missing evidence stays unknown, not negative: `INSUFFICIENT_EVIDENCE` ≠ low mastery; `NOT_ASSESSED` (no row)
  is honest absence; unresolved curriculum references are counted, never aggregated.
- No DP claim; no legal-compliance claim; no public research surface; no learner/institution ranking.
- The question catalogue is CLOSED: fixed ids, fixed windows, fixed area definitions; any new question requires
  a new audited milestone.

## 4. Migration details

- `20261213100000_education_research_intelligence_1`: exactly ONE new table (`ResearchAuditEvent`), additive
  only. Fresh-DB `prisma migrate deploy` applies all 41 migrations; `prisma migrate diff --exit-code` reports
  zero drift; OPS-2 migration-count pin honestly updated 40→41 with the dated comment.
- Deletion story: dropping the table loses only governance audit history — no learner evidence depends on it.

## 5. Testing and evidence

- Full regression: `bun test --isolate` **3126 pass / 0 fail across 213 files** (was 3059/209; +67 ERI-1 tests).
- `bun run lint` 0 · `bunx tsc --noEmit` 0 · `bun run build` clean (16 documented pre-existing warnings).
- Browser evidence: 13 genuine screenshots (`docs/screenshots/education-research-intelligence-1/`) from the
  PRODUCTION standalone server on the disposable `/tmp/eri1-qa.db` with clearly-labelled QA fixtures
  (`scripts/seed-eri1-qa.ts` — safe to delete): honest SUPPRESSED state (4 < 5), learner consent OFF → granted,
  published RQ2 with the unconsented and classroom-only learners visibly excluded (5 learners / 6 exam rows —
  correct (learner, topic) unit counting), RQ1 area rows, RQ3 window with honest unpublished weeks, provenance
  disclosure, withdrawal → next computation SUPPRESSED again, mobile 390, keyboard focus.
- End-to-end API checks on the standalone build: guest honest `requiresSignIn`; insights 401 (unauthenticated) /
  403 (learner) / 400 (extra params) / 200 + no-store (admin); identity-leak grep 0; append-only
  `ResearchAuditEvent` trail shows the full consent→computation→withdrawal lifecycle.

## 6. Security and privacy

- Research audience: BEAN platform ADMIN only (requireAdmin). No external researchers, no public access.
- Consent separation is structural (exact purpose string equality) AND tested (cross-purpose consent contributes
  zero rows; the service source never contains another purpose string).
- Suppression is fail-closed; suppressed cells are disclosed only as counts; totals never presented as the sum
  of shown rows when cohorts overlap.
- Minors: permanently excluded (no child accounts can exist — UNDER_18 registration refused fail-safe, DPDP §9
  readiness). Any future guardian flow must keep the research purpose categorically excluded from child
  processing (audit §12, non-goal 10).
- No paid dependencies, no new dependencies, no telemetry, no second data warehouse, no snapshot persistence.

## 7. Known limitations and extension points

- Historical per-week coverage deltas are not reconstructable without persisted history — RQ3 reports activity
  recency + CURRENT coverage and discloses this limitation verbatim (audit §18).
- Per-topic (leaf-level) research rows are OUT OF SCOPE (audit §7 conditionally-allowed — needs its own
  disclosure-resistance analysis + owner approval).
- Unpublished week points are indistinguishable between "suppressed small cohort" and "no activity" BY DESIGN
  (the honest label reads "Not disclosed — below the minimum or no activity").
- External legal/ethics facts carry TO VERIFY flags (sandbox network restriction disclosed in the audit §12);
  professional review remains an open owner requirement before any research output is used beyond internal
  operator governance.
- Pre-existing CI trends-route hygiene gaps (no rate limit / no no-store on `classroom-intelligence/trends`)
  are disclosed in the audit (G15/G16) and deliberately not silently expanded by this milestone.
