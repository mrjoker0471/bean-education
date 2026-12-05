# LEARNING-INTELLIGENCE-FOUNDATION-1 — implementation record

Milestone: `learning-intelligence-foundation-1` — the first complete BEAN Learning Intelligence foundation.
Branch: `feat/learning-intelligence-foundation-1`, cut from verified `origin/main` `6248de3c8f2ae2ecdf84e968856990a0a200fe0e` (independently verified via `git ls-remote` on 2026-12-04).
Companion documents: `docs/LEARNING-INTELLIGENCE-FOUNDATION-1-AUDIT.md` (audit + dated correction) and `docs/BEAN-EDUCATION-2031-STRATEGY.md` (durable strategy).

---

## 1. What was built

The **BEAN Learning Intelligence Graph** — a read-only, domain-neutral graph layer that connects the real curriculum catalogues to the learner's real, already-persisted evidence, and the **Knowledge Map** experience inside the existing `#/learning` hub. It answers: what concepts exist in my curriculum, what have I actually attempted, what knowledge has been demonstrated, where is evidence thin, what is due for revision, what should I do next — and why.

Two catalogue domains, two adapters, one shared honesty machinery:

| | Exam domain | Academic domain |
|---|---|---|
| Catalogue | `Category → Exam → Stage → Subject → Unit → Topic` (Phase 2A) | `AcademicCourse → AcademicSemester → AcademicPaper → AcademicUnit → AcademicTopic` (ACADEMIC-CATALOG-1, PR #65) |
| Node id | `exam:<exam>:<stage>:<subject>:<unit>:<topic>` (slug chain) | `academic:<courseSlug>:<semesterNumber>:<paperId>:<unitId>:<topicId>` |
| Mastery table | `TopicMastery` (Phase 3B, untouched) | `AcademicTopicMastery` (new, additive migration `20261204090000`) |
| Evidence source | `Attempt.source = 'BANK'` | `Attempt.source = 'ACADEMIC'` |
| Revision ladder / mistake ledger / diagnostics | in scope (existing features) | deliberately **not** claimed — `mistakes.supported = false` + verbatim note |
| Visibility | public catalogue reads (established) | `canViewCourse` (PRIVATE owner / ORG members / PUBLIC when PUBLISHED) |

The domains are never merged. Identical ids cannot collide because node identity is domain-qualified; the UI keeps separate selectors, trees and coverage scopes; the exam catalog's government syllabus and the academic catalog's courses have different models, permissions and journeys by design.

## 2. Architecture

### 2.1 Pure engine — `src/lib/learning/graph.ts` (DB-free, fully unit-tested)

- **Node identity**: `buildExamNodeId` / `parseExamNodeId` / `buildAcademicNodeId` / `parseAcademicNodeId` — strict, validated, round-trip-tested. Slug segments reject `:` and malformed characters; malformed catalogue rows are skipped and counted (`skippedMalformedSlugs`), never allowed to corrupt the id space.
- **Edges**: `CONTAINS` only, generated from real hierarchy relations. No prerequisite, similarity or any other unsupported edge kind exists in the vocabulary, is generated, or is displayed. The edge list is deterministic (sorted).
- **Coverage aggregation** (`computeCoverage`): total topics, with/without evidence, insufficient-evidence, per-band counts, Σ distinct evidence, and one parent percentage — **evidence-weighted** (`Σ correctDistinct / Σ evidenceQuestions`), never the average of topic accuracies. Parents carry **no mastery band**; the type system makes averaging impossible.
- **Next steps** (`nextStepFor`): deterministic order — due revision → repeat-gap mistakes → mastery band → honest availability — gated by the verified question bank (practice needs ≥ 4 verified questions in both catalogues, the same minimum the practice-start routes enforce; diagnostics need ≥ `DIAGNOSTIC_MIN_BANK` = 6 and exist only in the exam domain). Every step carries a reason derived from the shown state.
- **Tree assembly** (`assembleExamTree` / `assembleAcademicTree`): deterministic ordering on real columns (`order`, then name/title), honest `NOT_ASSESSED` base states for untouched topics, dangling mastery references counted as `unresolvedTopicStateRefs` (never fabricated into the tree), defensive node cap (2000) with an honest `truncated` flag.

### 2.2 Service layer — `src/lib/learning/graph-service.ts`

Read-only aggregation with no N+1: the exam tree is four bounded queries (stages → subjects → units → topics, projected and ordered); learner state is five bounded queries (mastery rows, revision rows, two mistake `groupBy`s, verified-bank `groupBy`) plus a dangling-reference check; the academic tree mirrors this shape. Mastery rows are **read, never recomputed** here — graph routes cannot drift from assessment truth mid-request, and no client input can influence any number.

Academic specifics: courses are filtered through the established `canViewCourse` with `resolveAcademicViewer` (session identity + ACTIVE org memberships); another learner's private course is indistinguishable from a nonexistent one (empty selection / 404); learner state comes from `AcademicTopicMastery` only.

### 2.3 Deterministic academic mastery — `src/lib/learning/academic-mastery.ts` + migration `20261204090000_learning_intelligence_foundation_1`

`recomputeAcademicTopicMastery` reuses the exam engine's pure functions (`accumulateTopicEvidence`, `accuracyOf`, `mapMasteryStatus`) verbatim, streams `source='ACADEMIC'` submitted attempts oldest→newest in bounded `(startedAt, id)` cursor pages (200/page, chunked question metadata), and upserts `AcademicTopicMastery` rows. Semantics identical to Phase 3B exam mastery: distinct answered questions, latest answer wins, invalid/unanswered excluded, `< 5` distinct ⇒ `INSUFFICIENT_EVIDENCE`, ≥ 80 STRONG / ≥ 60 DEVELOPING / else LEARNING, real regression ⇒ `NEEDS_REVISION`, **no row ⇒ NOT_ASSESSED** (never persisted). The submit-time evidence hook (`evidence.ts`) now branches: BANK → exam mastery; ACADEMIC → academic mastery; RIISHE `t:` labels stay excluded from both. The new table joined **claim-guest** (with its aggregate count), **privacy export** (`learning.academicMastery`), **DELETE /api/account** and the **student account-deletion transaction** — the full dual-ownership lifecycle, proven by tests.

### 2.4 API — minimum necessary read surface

| Route | Contract |
|---|---|
| `GET /api/learning/graph` | `guestId` (validated, `assertLearningOwner` fail-closed 503 / foreign-claimant 403), `domain=EXAM|ACADEMIC` (default EXAM), `examSlug` / `courseSlug` (validated), `tz`. Returns `{ map }` — a domain-discriminated DTO including `exams`/`courses` lists, the assembled tree, coverage, unmapped document activity (exam domain), semantics strings and honesty counters. Unknown slugs yield an honest empty map, not an error. |
| `GET /api/learning/graph/topic/[nodeId]` | Domain prefix selects the adapter; strict server-side parsing; unknown/invisible topics are honest 404s; returns the topic detail DTO (curriculum chain, mastery, evidence numbers, revision state (exam), evidence-backed mistakes (exam), related existing actions (exam), verified bank, diagnostic availability (exam), deterministic next step). |

Both routes: `force-dynamic`, `runtime = 'nodejs'`, **`Cache-Control: no-store`** (private learner data), no new mutation surface, no client-supplied scores or ownership anywhere.

### 2.5 UI — Knowledge Map inside the existing `#/learning` hub (`src/components/bean/learning/knowledge-map.tsx`)

- **Domain selector**: Exam preparation / Academic learning as named-group `aria-pressed` buttons; an availability line states honestly that both domains are live, each with its own catalogue, evidence and rules.
- **Selectors**: deterministic exam list (category, name) and academic course list (visibility-filtered, with `visibility`/`published`/`yours` honesty badges); syllabus-status and content notes surfaced verbatim (PARTIAL/UNVERIFIED syllabuses say so).
- **Search + filters**: accessible search input with `sr-only` label; status chip group and evidence chip group (`role=group`, `aria-pressed`), result counts announced via a polite `aria-live` region; no matches is an explicit state.
- **Tree**: a real ARIA tree — `role=tree/treeitem`, `aria-level`, `aria-expanded`, `aria-selected`, roving tabindex, full keyboard map (←/→/↑/↓/Home/End/Enter/Space), row labels with readable status chips and inline evidence counts (`6 answered` / `no evidence`), status dots decorative only. Coverage chips show all counters plus the evidence-weighted accuracy with an `sr-only` explanation of the math.
- **Topic detail**: curriculum breadcrumb (exam chain or course/semester/paper/unit chain), status chip + reason, evidence grid (distinct questions, attempts, last activity, verified bank), revision state (exam), evidence-backed recent mistakes with repeat-gap counts (exam; academic shows the honest "not part of those features yet" note), related existing next-best actions (exam), and the deterministic next step with working CTAs wired to the **existing** routes: exam topics → `#/topic/<id>` and the diagnostic flow; academic topics → `#/academic/course/<slug>`. No answer keys, no private question data, no other learner's activity can appear.
- **Unmapped document activity** (exam map): RIISHE `t:` labels listed separately with a provenance string on every row ("free-text label from your own uploaded documents, not a curriculum concept") — never merged into the tree, never counted as mastery.
- **Empty/edge states**: no catalogue published, no courses visible, syllabus with no topics, filters matching nothing, map load failure with retry, topic load failure with retry, evidence records referencing deleted topics ("preserved untouched — it simply has nowhere to appear").
- **Mobile**: single column below `lg`, detail panel scrolls into view after selection on small screens, ≥ 44px touch targets everywhere. STATUS_META is shared with the existing mastery-map section via `status-meta.ts` so both surfaces render identical readable labels.
- Integration: the map is the first section of the existing learning hub (one dashboard; the Phase 3B sections are untouched below it).

## 3. Source-of-truth and honesty rules (enforced, tested)

1. Mastery truth: only `recomputeTopicMastery` (exam) and `recomputeAcademicTopicMastery` (academic) write mastery rows — the graph reads them and recomputes nothing.
2. Parents aggregate counters; the only parent percentage is evidence-weighted; no parent band exists anywhere in DTO or UI.
3. `t:` document labels never become curriculum concepts and never establish mastery; document reads and Studio completions are not evidence (existing studio isolation invariant preserved).
4. Unsupported claims are not generated: no prerequisites, no academic revision/mistakes/diagnostics, no cross-catalogue merges, no fabricated progress for zero-evidence learners (everything is `NOT_ASSESSED`).
5. `Attempt` history is immutable evidence; mastery rows are derived state, safe to recompute, never silently overwritten by the graph.
6. No sensitive-trait inference anywhere: the graph measures recorded learning evidence only; no inactivity-is-inability claims; no predictions of intelligence, personality or success are made or displayed.

## 4. Privacy, ownership, security

- Ownership: `guestIdSchema` + `assertLearningOwner` on both routes (fail-closed 503 on session/claim lookup failure; 403 for a signed-in account that did not claim the identity; unclaimed guests are bearers of their own opaque id — the established learning contract).
- Academic visibility: `resolveAcademicViewer` + `canViewCourse` — PRIVATE courses are owner-only, ORG courses need ACTIVE membership, PUBLIC require PUBLISHED; strangers receive the same 404/absence a nonexistent course gets.
- No client-supplied scores, mastery values, ownership or evidence anywhere; no unbounded queries (every read is projected, ordered, and `take`-bounded); no N+1.
- `AcademicTopicMastery` completed the full learner-lifecycle checklist (claim, export, delete, purge) with count aggregation preserved in both responses.
- Migration `20261204090000` is purely additive (one table, three indexes, zero alterations) and is proven on isolated disposable SQLite databases for both the empty path and the existing-data preservation path; no production database was touched.

## 5. Performance

Per-request cost is bounded and flat: 4 catalogue queries + 5–6 learner-state queries + the dangling check per domain; per-page attempt streaming in the mastery engines (200/page) with chunked question metadata (500); tree capped at 2000 nodes with an honest truncation flag; deterministic outputs (stable ids, stable ordering) — the same learner + catalogue state yields byte-identical maps, which is the foundation for the future Learning Digital Twin's reproducibility requirements.

## 6. Testing and evidence

- **2440 tests pass / 0 fail** across 169 files (`bun test --isolate`), including **new focused suites**:
  - `learning-graph.test.ts` (35): node-id identity/anti-collision (both domains), CONTAINS-only edges, deterministic assembly, weighted-aggregation math (explicitly not-the-average), honest absence/dangling refs, truncation, next-step determinism incl. domain gates and the DEVELOPING band, unmapped-activity shaping, semantics copy.
  - `learning-graph-service.test.ts` (14): real Prisma + SQLite; evidence beyond one 200-attempt evidence page (214 sentinels — no gap, no duplicate); exam map mirrors the existing mastery engine exactly; owner isolation; dangling refs; academic map + private-course visibility (owner sees own, stranger does not, direct requests honest-empty); academic topic detail incl. chain-integrity and honest exam-feature gaps.
  - `learning-graph-routes.test.ts` (16): guest validation, parameter validation, guest-bearer 200 + `no-store`, foreign-claimant 403, fail-closed 503, academic map/detail/private-course hiding, honest 404s.
  - `learning-graph-a11y.test.tsx` (16): mounted markup (named section, aria-pressed domain group, polite live region) + source-level pins (ARIA tree contract, keyboard map, roving tabindex, readable status text, touch targets, empty/retry paths, honest academic state).
  - `learning-graph-migration.test.ts` (3): empty-database deploy (columns + exact indexes), idempotent re-deploy, existing-data preservation (pre-migration rows byte-identical; claim stamps studentId; guestId never rewritten).
  - Updated: `learning-compat.test.ts` (claim/export/delete now assert the academic rows), `ci5-baseline-audit.test.ts` (corrected LIST-FILTER record), `ops2-restore.test.ts` (migration chain 31→32), phase3d preference stubs.
- `bun run lint` clean; `bunx tsc --noEmit` clean; production build PASS locally (3 GB heap).
- **Genuine browser evidence** (12 screenshots, `docs/screenshots/learning-intelligence-foundation-1/`): captured with agent-browser on the real app, an isolated throwaway SQLite database, and the repository's clearly-labelled QA fixture (`scripts/seed-learning-graph-qa.ts` — idempotent, everything deletable). Desktop 1440×900 and mobile 390×844; exam and academic domains; tree, filters/search with the live announcement, topic details with next steps, honest empty states, full-page hub.

## 7. Known limitations and future extension points

1. The mistake ledger, spaced-revision ladder and diagnostics remain exam-catalogue features; academic topics disclose this honestly (`mistakes.supported = false` + note) instead of faking equivalents. Extending them to the academic catalogue is the natural next increment (the mastery table is ready to feed them).
2. Unmapped document activity is attempt-derived (bounded 60-attempt scan of submitted/timed-out RIISHE tests) — orientation only, never evidence.
3. The exam catalogue's syllabus honesty (VERIFIED/PARTIAL/UNVERIFIED) is surfaced verbatim; coverage reflects what is published, not an official syllabus.
4. Prerequisite/similarity edges remain architecture-reserved: no curriculum source carries them, so none are generated or shown.
5. CI-run re-verification of the preceding LIST-FILTER closeout correction was blocked by the sandbox (unauthenticated GitHub API rate limit; the auth secret facility was not injected this session) — recorded with explicit provenance in the ledger JSON and re-verified when the facility became available (see the ledger).
6. The 2031 sequence this foundation enables — Learning Digital Twin, Proof-of-Mastery, teacher and institution intelligence — is documented (without claiming any of it exists yet) in `docs/BEAN-EDUCATION-2031-STRATEGY.md`.


## 8. Publication record (2026-12-05)

- Authorization: the owner's one-time GitHub device-flow authorization (official RFC 8628 flow, `repo` scope, account `mrjoker0471`) bridged into the established secure credential facility (`~/.config/bean-git/gh-token`, mode 600, never displayed or stored in the repository). No new GitHub App was created; the fail-closed helper remained armed until the facility verified ACTIVE (identity model A, push permission verified via the GitHub API).
- Push: the existing nine milestone commits (`931a6cf` → `fd35f89`) were pushed to `feat/learning-intelligence-foundation-1` as a normal fast-forward (no force, no history rewrite) over live main `6248de3c8f2ae2ecdf84e968856990a0a200fe0e` — the milestone was NOT rebuilt; it was restored from the verified durable bundle (SHA-256 `2000ecc460f9a116b9e4b753f175b3967dfb34dee00964affe7b6300b8dbf245`) whose checksum matched the checkpoint manifest byte-for-byte.
- Independent remote verification: `git ls-remote` returned exactly `fd35f89796c278dad52fd32b11f662b151d9fbd9` for the branch after the push.
- Pull request: [#90 — LEARNING-INTELLIGENCE-FOUNDATION-1 — Unified Evidence-Based Learning Graph](https://github.com/mrjoker0471/bean-education/pull/90) — base `main`, **OPEN and UNMERGED** for owner approval (state verified via the GitHub API: `open`, `merged: false`).
- CI: two runs on the exact head SHA completed SUCCESS — `47467231163` (push event) and `47467283837` (pull_request event); the `quality` check covers the full suite, lint, tsc and the authoritative production build. Run IDs recorded from the GitHub Actions API, not assumed.
- Ledger: `docs/milestone-ledger.json` entry set to `OPEN_REVIEW` with pr.state `OPEN`, the two CI run IDs, and this publication record; `docs/MILESTONE-LEDGER.md` table row updated in the same records commit. The milestone becomes COMPLETE only after owner merge and post-merge verification.
- Durable checkpoint: a new verified bundle of the publication head was created after the records commit (see `/home/sync/bean-education-checkpoints/MANIFEST.txt`, CP-17).
