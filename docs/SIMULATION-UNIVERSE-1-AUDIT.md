# SIMULATION UNIVERSE 1 — MANDATORY PRE-IMPLEMENTATION AUDIT

Milestone id: `simulation-universe-1`
Branch: `feat/simulation-universe-1`
Base: verified live `origin/main` `1c050d1e28a03e1dc32c70cb66958a028d117a66`.

Verification of the base (independently performed before any write):

- `git fetch origin` → `origin/main` = `1c050d1e28a03e1dc32c70cb66958a028d117a66`, byte-identical to the SHA stated in the milestone authorization.
- Recent main history confirms RPLI1 closure: `e0691b9` (implementation tip) ancestry-proven in main; PR #96 owner-merged at `bae55129`; records PR #97 owner-merged at `47d9560`; finalization PR #98 owner-merged at `7d356a2`; terminal dated closeout `1c050d1` rides no PR (CI-6/CI-7 precedent). CI runs recorded on the merge SHAs: `47597481995`+`47597504408` (e0691b9), `47597511891` (bae55129), `47598972059`+`47598976470` (4b7750c), `47609832832` (47d9560), `47611329212`+`47611399431` (ab5110b), `47611448932` (7d356a2) — all SUCCESS per the merged records.
- `git merge-base --is-ancestor` proves `e0691b9` and `4b7750c` are ancestors of `1c050d1e`.
- Working tree equals `origin/main` exactly (`git diff origin/main` empty, status clean) inside the milestone worktree (see §9 environment note).

This document is recorded BEFORE any implementation change. Nothing below has been implemented yet.

## 1. Assessment infrastructure (what exists and must not be weakened)

### 1.1 Shared assessment-source adapter (`src/lib/assessment-source.ts`)

- One dispatch point resolving attempt questions per source. `AssessmentSource = 'BANK' | 'RIISHE' | 'ACADEMIC'`. Four normalized loaders: runner questions (no answers), score rows (`correctIndex`, `optionCount`, topic refs), option counts (autosave validity bound), post-submission result rows.
- All three sources are MCQ-shaped: scoring is `selected === correctIndex`; validity is per-question option range (`isValidAnswerIndex`); `topicId`/`topicName` drive per-topic aggregation.

**Can it safely carry a `SIMULATION` source? — Investigated, conclusion: NO, by deliberate contract decision.**

1. Every consumer of the adapter is the Attempt lifecycle (`/api/attempts/[id]` scoring → `perTopicJson` → `recordAttemptEvidence` → `recomputeTopicMastery` / `recomputeAcademicTopicMastery` / `recordMistakes` / `applyRevisionOutcome`). Routing scenario decisions through Attempt rows would place narrative choices one hop away from the mastery machinery the milestone must protect ("a narrative choice … must never become mastery evidence"). Guarding that hop would require negative guards in shared code forever; an isolated contract needs none.
2. The adapter's scoring shape is a single `correctIndex` per question. Scenario decisions are tiered (MODEL / ACCEPTABLE / POOR) with per-option contextual feedback and consequences — not one correct index, and feedback must stay secret until the learner commits a choice, then be revealed only for the chosen option. Forcing that into `correctIndex` semantics would degrade both systems.
3. The existing attempt safeguards (answer secrecy, option-range validity, timing, submission idempotency, EXAM-LOCK masking) are tuned for exam practice; scenario runs have different semantics (no timer pressure, revisitable narrative, tiered rubrics) and would either inherit wrong rules or grow special cases.

Therefore SU1 creates an **isolated scenario assessment contract** (`src/lib/simulation/*`) that reuses the *semantics* (server-authoritative evaluation, honest gaps, bounded queries, provenance, curriculum node identity) and the *graph integration* (node-id grammar) without touching the adapter, the Attempt lifecycle, or any mastery engine. `AssessmentSource` remains `BANK | RIISHE | ACADEMIC`. No second mastery engine is created: the scenario engine produces decision-quality summaries only, never bands, never `TopicMastery`/`AcademicTopicMastery`/`LearningProof` rows.

### 1.2 Attempt lifecycle

- `POST /api/tests/start` (`src/app/api/tests/start/route.ts`): guestId-bearer identity (zod 8–64), server-side question selection gated on `verificationStatus: 'VERIFIED'` only (unverified/rejected PYQ rows can never enter practice), honest 409 on insufficient coverage, resume-by-scope (one IN_PROGRESS per scope+title), EXAM-LOCK custom-duration rules, config snapshot in `configJson`.
- `GET/PATCH/POST /api/attempts/[id]` (`src/app/api/attempts/[id]/route.ts`): ownership `attempt.guestId !== guestId → 404`; server-authoritative timeout (2-min grace, auto-submit `TIMED_OUT`); PATCH autosave merges only allowed ids and only valid option indices; POST submit is server-scored and idempotent (duplicate returns existing result, `duplicate: true`); after scoring, `recordAttemptEvidence` fires non-fatally (Phase 3B hook).
- `GET /api/attempts/[id]/result` (`src/app/api/attempts/[id]/result/route.ts`): reveals answers/explanations only after submission; out-of-range stored indices render as skipped; per-topic results included.

### 1.3 Diagnostics (`src/lib/learning/diagnostics.ts`) — explicitly NOT a simulation

The existing diagnostic is a **mastery probe**: it reuses the attempt engine end-to-end with a `kind: 'DIAGNOSTIC'` config marker, selects ≤10 VERIFIED questions through the topic relation for TOPIC/UNIT/SUBJECT/EXAM scopes, times at 1 min/question ("mastery probe, not exam simulation" — the file's own comment), and yields per-topic results + mastery evidence via the normal hook. SU1 does not modify diagnostics and does not present scenarios as diagnostics. A scenario run is a different instrument: contextual decision practice with rubric outcomes that are explicitly not mastery.

## 2. Learning intelligence stack (integration targets)

- **Mastery engines** (`src/lib/learning/mastery.ts`, `academic-mastery.ts`): deterministic recompute from ALL submitted attempts (oldest→newest cursor pages of 200), distinct-question evidence, latest answer wins, `MIN_EVIDENCE_QUESTIONS = 5`, `STRONG = 80`, `DEVELOPING = 60` pinned in `mastery-semantics.ts`; RIISHE `t:` labels never become mastery; small samples stay `INSUFFICIENT_EVIDENCE`.
- **Learning Intelligence Graph** (`src/lib/learning/graph.ts` + `graph-service.ts`): DB-free engine; domain-qualified node identity `exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]` and `academic:<course>:<semester>:<paper>:<unit>:<topic>`; only TOPIC-depth nodes may be mapping targets (RPLI1 precedent); `buildKnowledgeMap`/`buildAcademicKnowledgeMap` assemble learner state; the graph never writes mastery. **Scenario→curriculum alignment will reuse these exact parsers/builders and the TOPIC-depth rule; no second graph.**
- **Learning Digital Twin** (`twin.ts`/`twin-service.ts`/`twin-dto.ts`): pure classifier over existing mastery output; five honest categories (DEMONSTRATED / REGRESSED / INSUFFICIENT_EVIDENCE / NOT_ASSESSED / NOT_ASSESSABLE); canonical key-sorted JSON + sha256 `fingerprintState`; recompute-then-read; `TWIN_MAX_NODES = 2000`; factual field-level diffs only. **SU1 writes nothing the twin reads; scenario outcomes cannot enter twin states.**
- **LearningProof** (`proof.ts`/`proof-service.ts`/`proof-dto.ts`): deterministic eligibility from real submitted attempts over verified bank questions only (STRONG band + ≥5 distinct + ≥80% + catalogue resolution); frozen claim + canonical content hash; revocation/supersession; pseudonymous `learnerRefFor`; five routes under `/api/learning/proofs/*`. **SU1 leaves proof eligibility byte-identical; a scenario completion never touches the proof path (pinned by test).**
- **DocumentTopicMapping** (`document-mapping*.ts` + model at `schema.prisma:2991`): RPLI1's verified document→curriculum contracts; truth states SUGGESTED/OWNER_CONFIRMED/CURATOR_VERIFIED/REJECTED/REVOKED/STALE; FK-less references with staleness anchors; nullable `activeKey` single-live-pair uniqueness. **This is the additive-model precedent SU1 follows** (FK-less refs survive catalogue edits; recorded human acts; bounded lists).

## 3. Run-lifecycle precedent — Riishe Interactive Learning Studio

`RiisheStudioActivity` (`schema.prisma:1783`) is the closest existing run lifecycle and the pattern SU1's persistence mirrors:

- `status IN_PROGRESS | COMPLETED | ABANDONED`; `activityVersion` + server-validated `activityJson` snapshot; separate `progressJson` (UI state) vs `responsesJson` (learner evidence); `resultJson` **recomputed server-side — client scores never trusted**; plain no-FK `documentId` + display snapshot that survives deletion; indexes on `(guestId, status, updatedAt)`, `(studentId, status)`.
- Its documented invariant — studio rows NEVER write Attempt, TopicMastery, RevisionScheduleItem, MistakeRecord or LearningAction rows — is exactly the invariant SU1 adopts for scenario runs.

## 4. Ownership, security, privacy patterns (to be reused verbatim)

- **Ownership**: learning rows carry required `guestId` + optional `studentId` (stamped by `/api/auth/claim-guest`, idempotent, never overwrites another student's claim). `assertLearningOwner(guestId)` (`src/lib/learning/scope.ts`) is fail-closed: session-resolution failure → 503 generic; session + foreign claimant → 403; no session → documented guest-bearer contract. No client-supplied `studentId` in any request schema.
- **CSRF**: `sameOrigin()` guard on every mutating handler (API-SURFACE convention, tested by `api-surface-csrf.test.ts`).
- **Rate limits**: learning routes use the scope-local fixed-window limiter (e.g. `mapping-create:${guestId}` 20/60s, `proof-issue:${guestId}` 20/60s, `plan-regen:${guestId}` 6/h). SU1 adds per-owner limits on run create / decision record / submit.
- **Validation**: zod schemas on every body/query; bounded takes with honest truncation flags; `{ error }` envelope; `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`, `Cache-Control: no-store` on private payloads.
- **Audit**: no learning-side AuditEvent table exists. In-repo precedents for recorded acts: (a) dedicated recorded-actor columns (DocumentTopicMapping's separate confirm/verify/reject/revoke actors), (b) `LearningAction` decision rows, (c) append-only evidence fields (CI-5 rubric inside `ClassroomPackReview`). SU1 records lifecycle acts as columns on the run row (startedAt, completedAt, per-decision recordedAt) — no new audit table, no conflation of human acts.
- **Privacy lifecycle**: `/api/auth/claim-guest` (15-table updateMany claim), `/api/auth/account/export` (studentId-scoped full export), `/api/auth/account/delete` (one interactive transaction), `DELETE /api/account` (guest purge, one array transaction). **SU1 must integrate scenario runs into all four points** — claim stamping, export section, deletion preview+transaction, guest purge — exactly like DocumentTopicMapping did in RPLI1.

## 5. Student experience surface

- **Hash routing**: one real page (`src/app/page.tsx`) + zustand store router (`src/lib/store.ts`): `Route` union, `parseHash`, `routeToHash`, `navigate`, legacy alias canonicalization; guestId = client uuid in `localStorage['bean_guest_id']`, store is the identity provider.
- **Navigation**: `src/lib/navigation.ts` is the single source of truth (`GUEST_NAV`, `SIGNED_IN_NAV`, `MY_LEARNING_MENU`, `NAV_ICONS`, `navItemIsActive`, `NAV_UNOWNED_VIEWS`); rendered by `header.tsx` (desktop + mobile Sheet) with a hardcoded gold "Practise" CTA to `#/practice`. `tests/unit/navigation.test.ts` pins structure invariants (disjoint `activeFor`, unique labels/hashes, lengths).
- **Learning hub** (`#/learning`, `learning-view.tsx`): sections in fixed order — Knowledge Map → Twin → Proofs → Document Mappings → plan/mastery/mistakes/actions/insights grid. SU1 adds no hub section (order preserved byte-for-byte); the Simulation Universe is its own hash view family with cross-links OUT to learning/practice.
- **Runner precedent** (`test-runner-view.tsx`, 483 lines): server-clock countdown, debounced autosave, question palette, submit AlertDialog, honest loading/empty/error states; `result-view.tsx` review with per-question accordion. Scenario runner mirrors these interaction conventions (without inventing a second timer system — scenarios are deliberately untimed).
- **Reusable components**: `EmptyState`, `SectionHeading`, `CountPill`, status badges, `TopicDurationDialog`, shadcn/ui set (48 components). Gaps (no generic timer / rubric display) are fine — scenario UI builds its own small, local presentation pieces.
- **API client**: all learner calls go through `src/lib/api.ts` functions carrying explicit `guestId`; `jsonFetch` conventions; this is also what makes routes `internalCaller: true` in the registry.

## 6. Existing simulation-like functionality — verified absent

Repo-wide search (src/, tests/, docs/, registry): **no simulation, scenario, branching-narrative, role-play, case-study, decision-tree or interactive-story learner feature exists.** All hits are incidental:

- `diagnostics.ts` comment explicitly disclaims simulation ("mastery probe, not exam simulation").
- `MULTISTEP` prompt template mentions "scenario analysis" as an MCQ question style — not a runner.
- `domain-rubric.ts` (CI-5) is the only structured rubric precedent — expert pack review, not learner-facing.
- `QualityFixture.scenario` strings — synthetic CI-2B fixtures.
- Homepage states "no simulated features" (trust copy).
- `docs/BEAN-EDUCATION-2031-STRATEGY.md` names Simulation Universe as capability #5 — planning language only.
- `docs/api-surface-registry.json` — zero scenario/simulation entries.

**No duplicate system exists; nothing to retire; no deferred simulation work found in the roadmap.**

## 7. Gap matrix — required capability → current state

| # | SU1 requirement | Current state at `1c050d1e` | Gap | SU1 approach |
|---|---|---|---|---|
| 1 | Discoverable Simulation Universe entry point | No nav item, no route, no view | Full gap | Nav item + `#/simulations` hash views registered via store/page/nav + honest test-pin updates |
| 2 | Scenario discovery + detail with objectives & curriculum alignment | Nothing | Full gap | Code-defined, versioned scenario registry (reviewable content, provenance labels); alignment via existing graph node-id grammar with read-time label resolution and honest unresolvable state |
| 3 | Structured decision points with contextual consequences | Nothing | Full gap | Sequential decision points; per-option consequence + tiered feedback revealed only after commitment |
| 4 | Complete run lifecycle (begin/progress/save-resume/submit/review/finish) | Studio precedent exists (different domain) | Gap | `SimulationRun` model mirroring studio lifecycle: IN_PROGRESS/COMPLETED/ABANDONED, progressJson vs decisionsJson, server-computed resultJson, resume not stacking, idempotent submit |
| 5 | Transparent criteria + server-authoritative evaluation | Rubric precedent only in CI-5 | Gap | Rubric published in scenario detail; pure deterministic evaluator over recorded decisions; client values never trusted |
| 6 | Evidence-backed outcome (demonstrated vs unproven) | Mastery/proof stack exists but is off-limits | Boundary gap | Scenario outcome DTO: per-decision tiers + criteria summary + explicit "what this does not prove" + routing into existing practice/diagnostics on aligned topics |
| 7 | Route back into learning/practice/revision | Existing routes work | Wiring gap | Outcome + detail pages deep-link to graph topic detail, `#/practice`, topic tests and diagnostics |
| 8 | Responsive + accessible UI | Conventions established | Gap | Same a11y bar as prior milestones (labels, focus, ≥44px, live regions, 390/768/1440 verification) |
| 9 | Evidence integrity (no mastery leak) | Protectable by construction | Risk to manage | Isolated contract; zero writes to Attempt/mastery/revision/mistake/proof/twin tables — pinned by dedicated tests |
| 10 | Lifecycle (claim/export/delete/purge) | Four integration points exist | Wiring gap | Join all four exactly like DocumentTopicMapping |
| 11 | API surface registration | Registry at 237 routes | Wiring gap | New `/api/simulations/*` entries + census bump + client functions |
| 12 | Durable checkpoint + ledger + gate | Tooling exists (`branch-health.mjs`, MANIFEST, bundles) | Wiring gap | SU1 gate registration and milestone bookkeeping at closeout |

## 8. Integrity commitments recorded before implementation

1. `AssessmentSource` stays `BANK | RIISHE | ACADEMIC`; the adapter is untouched.
2. No Attempt rows, no `TopicMastery`/`AcademicTopicMastery` rows, no `RevisionScheduleItem`, `MistakeRecord`, `LearningAction`, `LearningProof`, or twin-related writes from scenario runs — verified by tests that assert zero rows after a full run lifecycle.
3. Scenario evaluation is deterministic and server-authoritative; rubric tiers and per-option feedback are never sent to the client before the learner commits a choice; after commitment only the chosen option's feedback is revealed; full review unlocks at completion.
4. Submission is idempotent; re-submission returns the existing result with `duplicate: true`.
5. Ownership: required `guestId`, `assertLearningOwner` fail-closed on every owner-scoped route, cross-learner 404/403 isolation, `no-store` on private payloads.
6. Small-sample honesty: skipped decisions are honest gaps; partial runs cannot submit inflated outcomes; outcome labels never use mastery vocabulary ("STRONG", "mastered", "certified") — decision-quality language only.
7. Existing BANK/RIISHE/ACADEMIC behaviour, practice runner, diagnostics, graph, twin, proofs and mappings are untouched except the four documented lifecycle integration points and additive registry/nav pins.
8. Content provenance: every scenario is labelled BEAN-original practice content; no fabricated institutional or exam content is presented as verified; aligned curriculum nodes resolve against the real catalogue or are honestly marked unresolvable.

## 9. Environment note (session facts, no impact on product code)

- The sandbox workspace-sync daemon reverted the main working copy (`/home/z/my-project`) to its own snapshot branch mid-session (HEAD moved back to local `main` `2f364ca8`, a UUID-message sync commit stacked on stale pre-RPLI1 content). All milestone work therefore happens in a dedicated git worktree `/home/z/bean-su1` checked out on `feat/simulation-universe-1` at `1c050d1e`, where the full RPLI1 implementation (twin/proof/mappings) is verifiably present (`git cat-file` checks + on-disk verification). `/home/z/my-project` and its sandbox sync snapshots remain untouched (snapshot commits preserved at ref `sandbox-sync-snapshot-2f364ca`).
- First device-flow code `1615-73DC` expired unapproved; replacement `4034-3998` issued through the same owner-authorized official GitHub device flow (bounded, self-terminating poller; token captured to local secure storage only). Publication waits on a live credential facility; nothing is invented.
