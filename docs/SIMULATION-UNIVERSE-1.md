# SIMULATION UNIVERSE 1 — DESIGN AND IMPLEMENTATION

Milestone id: `simulation-universe-1`
Branch: `feat/simulation-universe-1`
Base: verified live `origin/main` `1c050d1e28a03e1dc32c70cb66958a028d117a66`.
Pre-implementation audit: `docs/SIMULATION-UNIVERSE-1-AUDIT.md` (recorded before any implementation change).

## 1. Objective

The first complete, usable Simulation Universe experience: scenario-based practice and assessment rendered on the same evidence model — expanding what learners can **demonstrate**, not what the system assumes. Learners work through structured, contextual scenarios, make consequential decisions, receive server-authoritative rubric feedback, and get an honest evidence-backed outcome that routes them back into the existing learning, practice and revision experiences.

## 2. Architecture decisions

1. **Isolated scenario assessment contract — not an `AssessmentSource` extension.** The shared adapter's only consumers are Attempt lifecycle paths that feed the mastery machinery; its scoring shape is a single `correctIndex` per item. Scenario decisions are tiered (MODEL / ACCEPTABLE / POOR) with per-option contextual feedback that must stay secret until the learner commits. Forcing scenarios through Attempt rows would place narrative choices one hop from mastery engines forever, guarded only by negative rules. SU1 therefore builds `src/lib/simulation/*` as an isolated, additive contract that reuses the *semantics* (server-authoritative evaluation, honest gaps, bounded queries, provenance, graph node identity) without touching the adapter, the Attempt lifecycle, or any mastery engine. `AssessmentSource` stays `BANK | RIISHE | ACADEMIC`. No second mastery engine exists: the scenario engine produces decision-quality summaries only — never bands, never `TopicMastery`/`AcademicTopicMastery`/`LearningProof` rows.

2. **Scenario definitions are code-defined, versioned registry entries** (`src/lib/simulation/scenarios.ts`), validated at module load with zod (structure, unique ids, 2–5 options per decision, 3–8 decision points, tier validity, criteria referential integrity, alignment node-id grammar via the existing `parseExamNodeId`/`parseAcademicNodeId` validators). Content is reviewable in the PR, hash-stable, deterministic; no new curator workflow is required for v1. Every definition carries explicit provenance: `BEAN_ORIGINAL` practice content, never presented as institutional or exam material.

3. **One new learner-owned table** `SimulationRun` — additive-only migration, dual ownership (`guestId` required + `studentId?`), plain FK-less `scenarioId` reference (history survives registry evolution), `scenarioVersion` pinning which definition the run played against, `status IN_PROGRESS | COMPLETED | ABANDONED` (studio lifecycle precedent), `decisionsJson` as the learner-evidence map `{ decisionId: { optionId, recordedAt } }` (idempotent per decision under concurrency), server-computed `resultJson`, and the nullable `activeKey` single-live-run uniqueness pattern proven by `DocumentTopicMapping`. No second decisions table, no progress column: the runner position is derived server-side from `decisionsJson`.

4. **Server-authoritative lifecycle.** Begin: one IN_PROGRESS run per (owner, scenario) — resume instead of stacking. Decision record: PATCH validates owner, run status, the pinned definition version, that `decisionId` is the next undecided point in sequence (409 + `expectedDecisionId` on stale/racing writes), and that `optionId` exists; replaying the identical decision is idempotent; committed decisions cannot be altered (409). Submit: deterministic evaluation over recorded decisions with undecided points as honest `SKIPPED` gaps; idempotent duplicate submit returns the existing result with `duplicate: true`; completion releases the active key. Abandon: explicit route; no auto-timer (scenarios are deliberately untimed practice).

5. **Answer secrecy for rubric feedback.** Runner payloads carry prompts and option labels only. Tier, feedback and consequence for an option are returned **only** after the choice is committed, and only for the chosen option. Full per-decision review (all feedback, tiers, consequences) unlocks at completion — the same reveal discipline as attempt results.

6. **Evaluation is a pure, deterministic function** (`evaluateScenarioRun`): per decision → chosen option's tier (or `SKIPPED`); per-criteria roll-ups; honest decision-quality labels that never use mastery vocabulary; explicit "what this does not prove" note in every outcome. Determinism is pinned by table-driven unit tests.

7. **Curriculum alignment through the existing graph grammar.** Definitions declare topic-depth node ids (`exam:…` / `academic:…`, 5 segments); the service resolves labels at read time with the same catalogue-chain queries `graph-service.ts` uses and honestly marks unresolvable alignments (`resolved: false`) — never fabricated names. Scenarios link OUT to graph topic detail, `#/practice`, topic tests and diagnostics.

8. **API surface** (all under `/api/simulations`, conventions: `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`, zod validation, `sameOrigin()` CSRF on mutations, per-owner rate limits via the learning scope limiter, `no-store` on private payloads, `{ error }` envelope, fail-closed `assertLearningOwner`):
   - `GET /api/simulations` — discovery list (content only, bounded)
   - `GET /api/simulations/[scenarioId]` — detail: objectives, transparent rubric criteria, alignments (resolved labels + resolvable flag), provenance, version
   - `POST /api/simulations/[scenarioId]/runs` — begin or resume (returns sanitized first/next decision)
   - `GET /api/simulations/runs` — owner's run history (take ≤ 20, truncation flag)
   - `GET /api/simulations/runs/[runId]` — sanitized run state with next decision
   - `PATCH /api/simulations/runs/[runId]` — record a decision (secret feedback only for the chosen option)
   - `POST /api/simulations/runs/[runId]/submit` — finalize (server-authoritative, idempotent)
   - `GET /api/simulations/runs/[runId]/result` — full outcome review (completion-gated)
   - `POST /api/simulations/runs/[runId]/abandon` — explicit abandon
   Rate limits: `sim-run-start` 10/h, `sim-decision` 60/min, `sim-submit` 20/min, `sim-abandon` 20/min — per owner.

9. **Student UX integrated into the existing experience.** New hash views: `#/simulations` (hub: discovery cards + run history), `#/simulations/<scenarioId>` (detail with transparent rubric), `#/simulations/run/<runId>` (runner + completion review). One new nav item ("Simulations") in `GUEST_NAV`/`SIGNED_IN_NAV` with a `NAV_ICONS` entry; the navigation structure tests are updated honestly to the new pinned shape. Runner conventions mirror the existing test runner (radio-card options ≥44px, keyboard accessible, live-region announcements, honest loading/empty/error states, 320–1440 responsive). The existing practice runner, diagnostics and learning hub sections are untouched; no gamification.

10. **Learner lifecycle integration at all four established points** — `claim-guest` stamping, account export section, account deletion preview+transaction, guest purge — exactly like DocumentTopicMapping. Runs carry `startedAt`/`completedAt`/per-decision `recordedAt` facts as recorded acts; no new audit table is created.

11. **Integrity pins (tested):** a full run lifecycle writes ZERO rows to `Attempt`, `TopicMastery`, `AcademicTopicMastery`, `RevisionScheduleItem`, `MistakeRecord`, `LearningAction`, `LearningProof`; proof eligibility recomputation is unaffected; BANK/RIISHE/ACADEMIC regression suites stay green.

## 3. Files

- `prisma/schema.prisma` — model `SimulationRun` (additive)
- `prisma/migrations/20261208080000_simulation_universe_1/migration.sql`
- `src/lib/simulation/dto.ts` — versions, tiers, zod validation, DTOs, semantics disclosure
- `src/lib/simulation/engine.ts` — pure engine: sanitization, next-decision derivation, deterministic evaluation, outcome labels
- `src/lib/simulation/scenarios.ts` — registry + three curriculum-grounded BEAN-original scenario definitions
- `src/lib/simulation/service.ts` — DB service: definition listing/detail with alignment resolution, begin/resume, decision record, submit, abandon, history, result
- `src/app/api/simulations/route.ts`, `…/[scenarioId]/route.ts`, `…/[scenarioId]/runs/route.ts`, `…/runs/route.ts`, `…/runs/[runId]/route.ts`, `…/runs/[runId]/submit/route.ts`, `…/runs/[runId]/result/route.ts`, `…/runs/[runId]/abandon/route.ts`
- `src/lib/api.ts` — client functions
- `src/lib/store.ts`, `src/lib/navigation.ts`, `src/components/bean/header.tsx`, `src/app/page.tsx` — routing/nav registration
- `src/components/bean/views/simulation-view.tsx`, `src/components/bean/views/simulation-run-view.tsx`
- `src/app/api/auth/claim-guest/route.ts`, `src/app/api/auth/account/export/route.ts`, `src/app/api/auth/account/delete/route.ts`, `src/app/api/account/route.ts` — lifecycle integration
- Tests under `tests/unit/simulation-*.test.ts` (+ honest pin updates in navigation/compat/registry tests)
- Docs: this file, the audit, registry entries, ledger entry, roadmap paragraph

## 4. Testing and evidence plan

Focused suites: definition validation (structure, referential integrity, node-id grammar, provenance labels); engine determinism (tier rubric table-driven, skip honesty, criteria roll-ups, label vocabulary); sanitization (no tier/feedback/consequence leakage pre-commit); service lifecycle (resume-not-stack, activeKey uniqueness, stale-write 409, idempotent submit, abandon); ownership isolation (cross-owner 404, fail-closed 403/503, CSRF, no-store, rate limits); lifecycle (claim/export/delete/purge); no-mastery-leak (zero rows in all protected tables after a complete run); graph alignment resolution incl. unresolvable honesty; migration (empty + existing data, idempotency, drift); a11y/responsive pins; navigation/route registration pins; api-surface registry pins. Full battery: `bun test --isolate`, lint, tsc, production build, migration deploy on empty + populated DB, schema drift check, browser acceptance (desktop 1440 + mobile 390) on disposable seeded data with genuine screenshots.

## 5. Known limitations and extension points

- Decision sequences are linear with per-option consequences; full graph branching (branch-and-rejoin DAGs) is an extension point of the registry format, not built in v1.
- Scenario decision points do not embed existing verified questions in v1; scenario outcomes route learners into practice/diagnostics instead. Embedding verified assessment checkpoints inside runs is a separately justified, explicitly audited future extension of the evidence contract.
- Scenario outcomes do not appear in the #/learning hub, twin or graph in v1; they live in the Simulation Universe surfaces and link INTO learning. Surfacing scenario participation anywhere near mastery/twin requires an explicitly audited evidence-contract extension first.
- The registry ships three scenarios; content expansion needs no schema change (definitions are versioned code; runs pin the version they played).
