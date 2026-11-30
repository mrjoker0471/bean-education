# ACADEMIC-CATALOG-1 — Results & Verification Evidence

Status: IMPLEMENTED — fresh implementation executed under explicit owner
authorization ("Path B") after the original environment (bundle + handoff
artifacts) was unrecoverably lost. The lost commit `3979eb0a…` was never
published and is NOT claimed to be recovered.
Baseline: `main` @ `13281216b30e14ceef08cceff4570e16145dfa31`
Branch: `feat/bean-education-academic-catalog-1`
Design record: `docs/ACADEMIC-CATALOG-1-DESIGN.md`

## 1. What was built

Additive academic course system alongside the untouched government-exam
catalogue:

- **Catalogue**: `AcademicCourse → AcademicSemester → AcademicPaper →
  AcademicUnit → AcademicTopic` with course code, programme, language,
  credits, official paper configuration (duration / question count / marks /
  negative marking), syllabus provenance, visibility
  (`PRIVATE | ORG | PUBLIC`) and publication status (`DRAFT | PUBLISHED`).
- **Academic question bank**: `AcademicQuestion` with five-way provenance
  separation (`ORIGINAL | AI_GENERATED | IMPORTED` source types plus human
  `verificationStatus` `UNVERIFIED | VERIFIED | REJECTED`), content-hash
  deduplication (`academicHash`), per-row citations, question numbers, years
  and import-batch audit (`AcademicImportBatch`), append-only review audit
  (`AcademicReviewEvent`) and management audit (`AcademicAuditEvent`).
- **Assessment reuse (not a copy)**: a shared assessment-source adapter
  (`src/lib/assessment-source.ts`) extracted the per-source dispatch from the
  attempt lifecycle. `ACADEMIC` joins `BANK` and `RIISHE` as a third source;
  runner loading, autosave option-range merging, server-side scoring,
  server-authoritative timing + timeout, idempotent submission, and
  post-submission answer reveal are THE SAME code paths as before.
- **Practice**: official paper practice (paper's own authoritative config;
  `timingMode: 'OFFICIAL_PAPER'`) and locked topic practice (EXAM-LOCK-1
  presets 30/60/90/120 via the same `isTopicPracticeDuration` gate; runner
  masks the topic identity while `IN_PROGRESS` through the new additive
  `isLockedAcademicTopicPractice`). Resume semantics identical to the
  government flow.
- **Curation**: PYQ Studio gains an **Academic** tab (import / review /
  import history / coverage) — an extension of the existing studio. Imports
  are curator-only and land `UNVERIFIED`; verification requires a 10–400
  character human justification and is the ONLY writer of `VERIFIED` in the
  codebase; rejection only from `UNVERIFIED`; AI never self-reviews (no
  non-human verification path exists anywhere).
- **Coverage Intelligence (academic view)**: `src/lib/academic-coverage.ts`
  — aggregate-only counts per paper/unit/topic by source type and
  verification status plus practice eligibility (verified ≥ 4). Reported
  SEPARATELY from government-exam coverage; no merged cross-domain totals.
- **Learner surface**: `#/academic` course browse → `#/academic/course/:slug`
  (semesters → papers) → `#/academic/paper/:paperId` (units/topics →
  practice). Honest empty states, verified-count badges, no fabricated
  affiliations, obsidian + champagne-gold identity preserved, homepage and
  all existing routes unchanged.

## 2. Schema & migration (additive-only)

- New tables: `AcademicCourse`, `AcademicSemester`, `AcademicPaper`,
  `AcademicUnit`, `AcademicTopic`, `AcademicQuestion`,
  `AcademicImportBatch`, `AcademicReviewEvent`, `AcademicAuditEvent`.
- `Attempt` gains nullable plain-ref columns `academicCourseId`,
  `academicPaperId`, `academicTopicId` + one index. `source` gains the
  `ACADEMIC` value (string column; SQLite has no enums).
- Migration `20261130010345_academic_catalog_1` contains ONLY
  `CREATE TABLE` / `CREATE INDEX` / `ADD COLUMN` statements — no deletes,
  no alters of existing columns, no data changes.
- **Zero changes** to `Question`, `Exam`, or any government-catalogue model;
  `Question.examId` remains a hard FK; no synthetic exam rows exist.

### Migration verification (executed, real outputs)

| Check | Command | Result |
|---|---|---|
| Schema validity | `prisma validate` | PASS (0 errors) |
| Client generation | `prisma generate` | PASS |
| Migration generation | `prisma migrate dev` on throwaway `file:/tmp/academic-shadow.db` | PASS |
| Migration drift gate | `prisma migrate deploy` on fresh DB + `prisma migrate diff --from-url … --to-schema-datamodel prisma/schema.prisma --exit-code` | `No difference detected.` (exit 0) |
| Existing-data preservation | seeded synthetic government rows (category/exam/stage/question/attempt) into a pre-migration DB via raw SQL, applied the migration, re-verified | `PRESERVED: true` — all counts and row contents identical; academic columns added as `NULL`; academic tables created empty (`course:0 semester:0 paper:0 unit:0 topic:0 question:0`) |
| Fresh-database deploy | `prisma migrate deploy` onto empty DBs (drift check DB, browser-verification DB) | `All migrations have been successfully applied.` |

No production or shared database was touched; every migration operation ran
against throwaway `file:/tmp/…` SQLite databases.

## 3. Automated verification (this implementation, newly executed)

Environment: Bun 1.3.14, Prisma 6.19.2 (repo-pinned), Next.js 16.1.3.

| Check | Result |
|---|---|
| `bun install --frozen-lockfile` | PASS (895 packages) |
| `bun test --isolate` | **2,073 tests / 153 files / 12,733 assertions — 0 failures** (146 pre-existing files stay green incl. EXAM-LOCK-1, PYQ, CI1–CI7, teach, trust, career, ops; 7 new academic suites) |
| `bun run lint` | PASS (0 problems) |
| `bun x tsc --noEmit` | PASS (0 errors) |
| `bun run build` (production) | PASS (standalone output includes all `/api/academic/*` routes) |

New test suites (all in `tests/unit/`):

- `academic-pure.test.ts` (25) — pure authorization/validation matrix,
  hash normalization, visibility matrix, publication guards, additive
  exam-lock behaviour (BANK behaviour byte-identical, ACADEMIC added).
- `academic-import-route.test.ts` (13) — 401/403/curator chain, honest row
  failures, content-hash dedup, batch audit survival, IMPORTED-requires-
  citation, FK membership honesty, AI_GENERATED preservation.
- `academic-review-route.test.ts` (8) — curator-only queue, mandatory
  human justification, VERIFIED-writer exclusivity, no-downgrade (409),
  same-transaction audit events.
- `academic-practice-route.test.ts` (14) — guest/student visibility,
  eligibility threshold, verified-only selection, authoritative paper
  timing (client overrides ignored), EXAM-LOCK-1 presets, resume semantics.
- `academic-attempt-lifecycle.test.ts` (14) — runner without answers,
  masking on/off, autosave ranges, scoring + per-topic truth + evidence
  hook, timeout authority, idempotency, result-only-after-submit, and
  strict source isolation (academic ids never resolve against the bank).
- `academic-catalog-routes.test.ts` (17) — creation rules, listing
  visibility, aggregate-only learner responses, curator-only publication,
  structure management authorization, config bounds.
- `academic-coverage-sqlite.test.ts` (6) — real-SQLite aggregate proof
  (temp-dir DB, removed on exit; never touches any configured database).

## 4. Browser verification (genuine, newly executed)

Isolated throwaway DB (`file:/tmp/bean-browser.db`, synthetic fixtures
created outside the repository) + the repo's app served locally;
driven through a real headless browser (agent-browser). Screenshots in
`docs/screenshots/academic-catalog-1/`:

| # | File | Proves |
|---|---|---|
| 01 | `01-homepage-unchanged-brand.png` | Homepage/brand untouched by the milestone |
| 02 | `02-academic-catalog-guest-view.png` | Guest sees only PUBLIC+PUBLISHED courses; Academic nav entry present |
| 03 | `03-academic-course-detail.png` | Course → semesters → papers with official timing + verified counts |
| 04 | `04-academic-paper-detail-units-topics.png` | Units/topics tree; honest per-topic availability |
| 05 | `05-topic-practice-duration-dialog.png` | EXAM-LOCK-1 duration dialog (30/60/90/120, no preselection) |
| 06 | `06-locked-topic-practice-runner.png` | Locked academic topic runner — title masked to "Topic Practice Test" |
| 07 | `07-runner-answered-autosave.png` | Answers + autosave during a locked run |
| 08 | `08-submit-confirmation-dialog.png` | Explicit submit confirmation |
| 09 | `09-academic-topic-result-view.png` (+ `09b-…`) | Server-side score reveal with per-question review and restored topic context |
| 10 | `10-official-paper-practice-runner.png` | Official paper practice keeps the real title; API-verified config: `durationMin 120, marks 2, negative 0.5, timingMode OFFICIAL_PAPER, count 6` |
| 11 | `11-pyq-studio-academic-tab.png` | Studio's Academic tab (import section) |
| 12 | `12-pyq-studio-academic-review-queue.png` | Curator review queue; a real APPROVE was performed in-browser (verified count 6→7, `reviewedBy` recorded, audit event written) |
| 13 | `13-pyq-studio-academic-coverage.png` | Aggregate-only academic coverage, separate from government coverage |
| 14 | `14-pyq-studio-academic-history.png` | Import-history audit rows with per-row errors |
| 15/16/20 | `15-…`, `16-…`, `20-…` | Mobile (390×844) catalogue, course, and paper flows |
| 17 | `17-guest-private-course-isolated.png` | Guest direct-URL to a PRIVATE course → honest "Course not available"; listing API returns only the public course (asserted) |
| 18 | `18-academic-catalog-honest-empty-state.png` (+ `18b-…`) | Honest empty state on an empty database ("No courses published yet") |
| 19 | `19-academic-course-manage-dialog.png` | Curator structure-management surface |

Zero browser page errors and zero server 5xx occurred during the whole
walkthrough.

## 5. Honesty statement

- The configured real database contained **no academic content**; none was
  fabricated. All fixtures above are synthetic, marked as fixtures, and live
  outside the repository in throwaway databases.
- No fabricated papers, years, publishers, answers, citations, university
  affiliations or accreditation badges exist anywhere in the shipped code or
  documentation.
- All test/lint/type/build/browser numbers in this document come from
  commands executed during THIS implementation session; nothing is inherited
  from the lost implementation's report.

## 6. Remaining limitations

- The browser-verification instance ran in dev mode on an isolated DB; CI
  performs the authoritative migration-deploy/drift and production build.
- Org-scoped ORG courses: membership checks use the ACTIVE-membership
  guard (`requireActiveMembership`-equivalent via resolved viewer context);
  role-restricted org-admin checks reuse the pure matrix — deeper org
  hierarchy edge cases (multi-role members) remain covered by unit tests,
  not yet by browser walkthroughs.
- Academic practice is guest-capable but intentionally not linked into the
  revision/learning-intelligence systems yet (they remain government-catalogue
  scoped); per-topic mastery for academic topics is a follow-up.
- No bulk-file upload UI for academic imports yet (structured JSON paste /
  payload import mirrors the PYQ import contract; a file-picker wrapper is a
  follow-up).
- Course editing/deletion (beyond structure creation and publication) is
  deliberately minimal in this milestone.
