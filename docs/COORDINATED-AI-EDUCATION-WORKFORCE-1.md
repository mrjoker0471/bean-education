# COORDINATED AI EDUCATION WORKFORCE 1 — Implementation Record

**Milestone:** `coordinated-ai-education-workforce-1` (roadmap capability #12, ledger entry #52)
**Branch:** `feat/coordinated-ai-education-workforce-1` · **Base:** `c0a7fb988453f34bc58947834aa2d300c1258113` (live origin/main byte-exact at kickoff)
**Audit:** `docs/COORDINATED-AI-EDUCATION-WORKFORCE-1-AUDIT.md` committed at `35d83b7` BEFORE any application code
**Implementation:** `b622dbd99e62fd74feafbf42dfa1a601a043a17a`
**PR:** #108 (OPEN / UNMERGED for owner approval — the automation never merges)

---

## 1. What was built

The **Governed Learner Study Conference v1** — the coordinated-ai-education-workforce-1 vertical slice selected by the audit (§14). A learner requests a conference over their own scope; a deterministic coordinator plans exactly two governed specialist tasks and synthesizes a provenance-bearing review. Nothing in the deterministic truth layer (mastery, twin, proofs, planner) is ever written by the workforce — pinned by a source-scan test.

| Role | Model calls | Boundary |
|---|---|---|
| Coordinator `BEAN_WORKFORCE_COORDINATOR` | 0 | pure plan + synthesis; never expands the plan; never persists unvalidated output |
| Evidence Specialist `BEAN_WORKFORCE_EVIDENCE_SPECIALIST` | 0 | reads only the owner's twin via the existing owner-scoped service; provenance copied verbatim |
| Strategy Specialist `BEAN_WORKFORCE_STRATEGY_SPECIALIST` | exactly 1 | consumes ONLY the frozen fenced brief; no db/tools/network/identity; server-side ref resolution drops hallucinated citations |

## 2. Files

**New**
- `src/lib/workforce/constants.ts` — pinned limits (1 model call, 45s timeout, slot-aligned 30-min replay, 3/10min run rate, verbatim semantics notes)
- `src/lib/workforce/contracts.ts` — zod `.strict()` versioned DTOs (brief / strategy output / review payload); structurally cannot represent a mastery score or per-attempt row
- `src/lib/workforce/digest.ts` — sha256 over canonical key-sorted JSON (the twin/proof recipe)
- `src/lib/workforce/registry.ts` — 3 governed roles; contract-version pinning; model budgets in the spec; data scopes; mustNever lists
- `src/lib/workforce/model-adapter.ts` — provider seam with the timeout race, one strict retry, classified failures, brief fencing
- `src/lib/workforce/coordinator.ts` — deterministic plan + synthesizer + `ScopeNotFoundError`
- `src/lib/workforce/specialists/evidence.ts` — deterministic brief builder over `buildLearningTwin`
- `src/lib/workforce/specialists/strategy.ts` — the single budgeted model call + `resolveStrategyRefs` hallucination containment
- `src/lib/workforce/service.ts` — replay window, persistence, P2002 convergence, audit, owner-scoped list/read
- `src/app/api/learning/workforce/study-review/route.ts` — POST run + GET history/single (sameOrigin, strict body, owner guards, rate limits, no-store)
- `src/components/bean/learning/workforce-study-review.tsx` — the learner section (honest states, citations, disclosures)
- `prisma/migrations/20261214100000_coordinated_ai_education_workforce_1/migration.sql` — two additive tables
- `scripts/seed-caew1-qa.ts`, `scripts/caew1-walkthrough-browser.sh` — labelled QA fixtures + browser evidence (disposable DB only)
- `tests/unit/workforce-{core,service,routes,lifecycle,a11y}.test.ts(x)` — 64 tests

**Modified (all additive)**
- `prisma/schema.prisma` — `WorkforceStudyReview` (`@@unique(replayKey)`, guestId/studentId ownership) + `WorkforceAuditEvent` (FK-less personal-column precedent)
- `src/app/api/auth/claim-guest/route.ts` — claim transaction grows 22→23 stamping statements
- `src/app/api/auth/account/delete/route.ts` — preview counters + transaction removes reviews by studentId + audit events by actorId
- `src/app/api/account/route.ts` — guest purge removes workforce rows by guestId
- `src/app/api/auth/account/export/route.ts` — `bean-export-v2` gains `workforceStudyReviews`
- `src/components/bean/views/learning-view.tsx` — the section wires into the existing hub
- `src/lib/api.ts` — two typed API client functions
- `tests/unit/ops2-restore.test.ts` — migration-count pin 41→42 (dated comment)
- `tests/unit/learning-compat.test.ts`, `tests/unit/riishe-phase3d-chat-preferences.test.ts` — fakes extended additively for the new tables (nothing weakened)

## 3. Governance and truth rules

1. **One model call per review** — `MAX_MODEL_CALLS_PER_REVIEW = 1`, budget lives IN the registry spec; specialists cannot call each other (import-graph test-pinned).
2. **Deterministic-first** — zero evidence ⇒ honest `INSUFFICIENT_EVIDENCE` abstention BEFORE any model call (service test: adapter spy stays at 0).
3. **Provenance copied, never recomputed** — brief topics come verbatim from the twin; `masterySemantics` re-exported from `mastery-semantics.ts`; evidence digest = sha256 over canonical JSON.
4. **Hallucination containment** — every recommendation's `evidenceRefIds` must resolve to brief topics WITH provenance; unresolved ⇒ whole recommendation dropped + counted. LIVE-PROVEN: the real provider fabricated one citation during the walkthrough and the post-pass dropped it (audit trail `droppedUnresolved 1`).
5. **Verb allowlist** — 6 actions mapping only to real BEAN capabilities (practice, strengthen evidence, mistakes, revision, planner, ask-teacher); confidence expresses evidence support, never ability.
6. **Write boundary** — the workforce's ONLY write targets are `workforceStudyReview.create` + `workforceAuditEvent.create` (source-scan test over all 9 workforce files for forbidden write tokens).
7. **Replay** — slot-aligned 30-minute window: same slot ⇒ verbatim reuse at zero model cost; next slot ⇒ genuine re-run; FAILED rows carry nonce keys and never occupy the dedupe key.
8. **Timeout** — 45s budget at the workforce seam (the platform-wide no-timeout gap closed for this path), promise-race, honest `MODEL_TIMEOUT` class.
9. **Audit** — append-only `WorkforceAuditEvent`, coarse detail only (status class + counts; never learner content or recommendation text), best-effort so audit failure never blocks the outcome; personal column removed only by the actor's own account deletion.
10. **No new consent purpose** — owner-initiated assistance over owner data (the twin/graph/proofs posture), reasoned in audit §7.2 and disclosed as an owner-revisitable decision.

## 4. Database and migration proof

- ONE additive migration `20261214100000_coordinated_ai_education_workforce_1` (2 CREATE TABLE, no DROP/ALTER — test-pinned); 42 migrations total.
- Fresh-DB `prisma migrate deploy` clean; `prisma migrate diff --exit-code` drift gate 0; OPS-2 pin 41→42 with the dated comment.

## 5. Verification results (exact commands)

| Check | Command | Result |
|---|---|---|
| Full regression | `bun test --isolate` | **3190 pass / 0 fail** across 218 files (was 3126/213; +64 tests / +5 files) |
| Lint | `bun run lint` | 0 |
| Typecheck | `bun x tsc --noEmit` | 0 |
| Production build | `bun run build` | exit 0 (16 documented pre-existing warnings unchanged) |
| Migrations | `bunx prisma migrate deploy` (fresh DB) | clean, 42 migrations |
| Drift gate | `bunx prisma migrate diff --from-url … --exit-code` | 0 |
| CI (push head) | run `48233064430` | SUCCESS on `b622dbd` (gh API verified to completion) |
| CI (PR head) | run `48233915760` | SUCCESS on `b622dbd` (gh API verified to completion) |

## 6. Browser evidence

9 genuine screenshots (`docs/screenshots/coordinated-ai-education-workforce-1/`) from `scripts/caew1-walkthrough-browser.sh` against the production standalone server on the disposable `/tmp/caew1-qa.db` with clearly-labelled QA fixtures:

1. empty section · 2. honest abstention (zero model calls in the DB row) · 3. evidence section · 4. **COMPLETED review from one real provider call** (`modelCallCount 1`, grounded recommendations, cited topics) · 5. verbatim semantics/provenance disclosure · 6. replay at zero model cost · 7. history list · 8. mobile 390 · 9. keyboard focus.

Append-only audit trail captured live: `REQUESTED→ABSTAINED (modelCalls 0)`, `REQUESTED→COMPLETED (topicsInBrief 3, recommendations 2, droppedUnresolved 1)`, `ACCESSED (replayed within window; zero model calls)`. API checks: guest-bearer list 200 + no-store, smuggled `studentId` field 400, cross-origin 403, claimed-by-another 403.

## 7. Security and privacy posture

- The model sees ONLY the fenced, schema-generated brief — no answers, no attempt ids, no identity fields, no free learner text.
- Strict zod at every boundary; a smuggled `studentId` field in the body is a 400; client-supplied mastery/scores are structurally inexpressible.
- Ownership via the real fail-closed guards (503 unresolvable / 403 claimed-by-another); stranger review reads are honest 404s indistinguishable from nonexistent.
- Rate limits 3/10min (run) and 30/60s (list) per owner; replay prevents cost-amplifying duplicate runs.
- Prompt injection: brief fenced as untrusted data + schema-validated output + ref resolution; no tools, no retrieval, no network for the model.

## 8. Disclosed limitations and owner decisions

- Recommendation prose quality is provider-dependent; the tests pin the CONTRACT (schema, refs, verbs, bounds), not the prose.
- The audit's `#/workforce` hash-route sketch was refined to the in-hub section (narrower; no route changes) — disclosed in the audit and the implementation commit.
- Timeout envelope (45s), replay window (30 min, slot-aligned) and rate limits are documented defaults, owner-retunable constants.
- The legacy raw-reply chat surface (`src/app/api/bean/chat/route.ts`) predates the governance contracts and is untouched — flagged in audit §13 as an owner-visible inconsistency.
- The standing DPDP child-safeguard professional-review item is unchanged and remains open at the owner level (no new data category or consent purpose was introduced here).

## 9. Non-goals (audit §13 — unchanged)

No task bus or queue refactor; no model tiers or streaming; no tool-calling protocol; no changes to the CI classroom fleet; no consent-purpose changes; no mastery/proof/twin write-path changes; no speech/document/web ingestion into the workforce; no teacher- or institution-facing surface; no new dependencies, paid services, scheduled jobs, or telemetry.
