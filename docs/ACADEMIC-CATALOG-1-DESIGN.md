# ACADEMIC-CATALOG-1 — Architecture Decision Record

Status: APPROVED for implementation
Milestone: `academic-catalog-1`
Baseline: `main` @ `13281216b30e14ceef08cceff4570e16145dfa31`
Branch: `feat/bean-education-academic-catalog-1`

> Provenance note: an earlier implementation of this milestone was lost with a
> wiped working environment (its bundle/handoff artifacts are unrecoverable).
> This is a **fresh implementation** executed under explicit owner
> authorization ("Path B"). The lost commit `3979eb0a…` was never published and
> is **not** claimed to be recovered. Every decision below was re-derived from
> the live repository at the verified baseline.

---

## 1. Problem

`docs/PHASE2B_PYQ_CURATOR.md` documents a standing limitation: the question
bank requires a catalogue `examSlug` because `Question.examId` is a hard
foreign key, and the catalogue only models government examinations (TNPSC,
CUET, JEE, …). College and university semester papers therefore **cannot be
represented honestly** — there is no institution → degree → course → semester
→ paper → unit → topic structure, no academic question bank, and no academic
practice surface.

ACADEMIC-CATALOG-1 must add that structure **without weakening anything**:
the government-exam model, the PYQ curation lifecycle, the assessment engine's
server-authoritative contracts, and every existing security mechanism must
survive byte-for-byte.

## 2. Options considered

### Option A — Additive academic catalogue + shared assessment-source adapter (CHOSEN)

New academic tables (`AcademicCourse → AcademicSemester → AcademicPaper →
AcademicUnit → AcademicTopic → AcademicQuestion` plus audit/batch tables) live
**alongside** the government catalogue. Practice reuses the existing attempt
engine by adding a third attempt source (`ACADEMIC`) behind a **shared
assessment-source adapter** (`src/lib/assessment-source.ts`) that the attempt
lifecycle routes call instead of their per-source inline branches.

### Option B — Generalised question container (REJECTED)

Relax `Question.examId` to nullable provenance and store academic questions in
the existing `Question` table. **Rejected — forbidden by the milestone
safeguards and bad engineering:**

- The milestone forbids relaxing the `Question.examId` foreign key and
  forbids synthetic exam records. Option B requires one or the other: either
  the FK is relaxed, or fake `Exam` rows are fabricated for universities —
  both corrupt the government-exam data model (`Exam` carries authority,
  official stage patterns, documents; a "B.Tech Semester 5" row is not that).
- `SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }` and every
  coverage/selection query in `exam-coverage.ts` assume the catalogue
  hierarchy; a generic container would force rewrites of the very queries the
  milestone promises to keep intact.
- Migration risk: altering an existing hot table's FK on a live dataset is a
  destructive-class operation; Option A creates tables and adds nullable
  columns only.

### Why the reuse is real, not a copy

The attempt lifecycle (`GET/PATCH/POST /api/attempts/[id]`, result reveal) is
**source-dispatched today** (`attempt.source === 'RIISHE' ? riisheQuestion :
question`). The adapter extracts that dispatch into one module; BANK and
RIISHE behaviour is preserved exactly, and `ACADEMIC` plugs in as a third
arm. Timing, autosave merging, option-range validity, server-side scoring,
timeout authority, idempotent submission, and post-submission answer reveal
are **the same code paths** — no engine duplication. Start-endpoints remain
catalogue-specific by design: `POST /api/tests/start` (government catalogue,
untouched) and a new `POST /api/academic/tests/start` (academic catalogue)
both produce `Attempt` rows consumed by the shared lifecycle.

## 3. Data model (additive only)

Plain-reference columns (no FK relations) are used where attempt/history rows
must survive catalogue edits — the established pattern in this repo
(`TopicMastery.topicId` is a plain ref for the same reason).

**New tables**

| Model | Purpose / key fields |
|---|---|
| `AcademicCourse` | `slug` (unique), `title`, `code?`, `programme?`, `description?`, `language`, `ownerId` (creating student), `organizationId?` (plain ref), `visibility` `PRIVATE\|ORG\|PUBLIC` (default `PRIVATE`), `publicationStatus` `DRAFT\|PUBLISHED` (default `DRAFT`), `publishedAt?`, `publishedBy?`, `syllabusProvenance?`, `isActive` |
| `AcademicSemester` | `courseId`, `semesterNumber`, `label` — `@@unique([courseId, semesterNumber])` |
| `AcademicPaper` | `semesterId`, `title`, `paperCode?`, `credits?`, `durationMin` (official), `totalQuestions`, `marksPerQuestion` (default 1), `negativeMark` (default 0), `language`, `syllabusProvenance?`, `order`, `isActive` |
| `AcademicUnit` | `paperId`, `title`, `order` |
| `AcademicTopic` | `unitId`, `title`, `order` |
| `AcademicQuestion` | `paperId`, `unitId?`, `topicId?`, `canonicalSlug` (unique), `text`, `optionsJson`, `correctIndex`, `explanation`, `difficulty`, `language`, `sourceType` `ORIGINAL\|AI_GENERATED\|IMPORTED`, `sourcePaper?`, `year?`, `questionNumber?`, `sourceRef?`, `importBatchId?`, `verificationStatus` `UNVERIFIED\|VERIFIED\|REJECTED` (default `UNVERIFIED`), `reviewedBy/At/Note?`, `academicHash`, `createdBy` |
| `AcademicImportBatch` | mirror of `PyqImportBatch` for academic papers (audit exists even if every row fails) |
| `AcademicReviewEvent` | append-only review audit (`APPROVE\|REJECT`, reviewer identity + note) |
| `AcademicAuditEvent` | append-only course/paper management audit (creation, publication) |

**Attempt extensions (nullable, additive)**

- `academicPaperId`, `academicTopicId`, `academicCourseId` — plain string refs
  + index on `academicPaperId`.
- `source` gains the `ACADEMIC` value (string column comment; SQLite has no
  enums, all statuses in this repo are commented strings — no data change).

**Zero changes** to `Question`, `Exam`, `Stage`, `Subject`, `Unit`, `Topic`,
`PyqImportBatch`, `PyqReviewEvent`, `ResearchPyqCandidate`, or any selection
query.

## 4. Permission model (server-enforced)

| Action | Who | Enforcement |
|---|---|---|
| Create `PRIVATE` course | any signed-in student | `requireStudent()`; owner = session identity |
| Create `ORG` course | org OWNER/ADMIN of that organization | `requireOrgRole(studentId, orgId, ORG_ADMIN_ROLES)` — institution powers stay org-scoped, never global |
| Create `PUBLIC` course | PYQ_CURATOR / ADMIN only | `requirePyqCurator()` |
| Manage course structure (semesters/papers/units/topics) | course owner OR org admin (of the course's org) OR curator/admin | pure `canManageCourse()` + server guards, every mutation audited |
| Publish a course (`DRAFT → PUBLISHED`) | PYQ_CURATOR / ADMIN only | `requirePyqCurator()`; audited in `AcademicAuditEvent` |
| Import academic questions | PYQ_CURATOR / ADMIN only | same guard as `/api/pyq/import` — academic import is a curation action |
| Review academic questions | PYQ_CURATOR / ADMIN only, human session identity | `requirePyqCurator()`; note mandatory on APPROVE (10–400 chars); `AcademicReviewEvent` in the same transaction; **no AI/programmatic verification path exists anywhere** — the only writer of `verificationStatus='VERIFIED'` is this human route |
| Practice | guests + students, visibility-gated | see below |

**Visibility/read matrix** (pure helper `canViewCourse()` + DB-scoped queries):

- `PRIVATE` → owner only (curators/admins may read for moderation).
- `ORG` → ACTIVE members of the course's organization (and owner + curators).
- `PUBLIC` → everyone, **only when `publicationStatus='PUBLISHED'`**;
  DRAFT public courses remain owner/curator-visible.
- Guests (no session) → `PUBLIC` + `PUBLISHED` only.

Students and guests never see curator surfaces: import/review/batch/coverage
routes are role-gated, and the student-facing catalogue responses carry
counts only — never review metadata, curator identities, or answer keys.

## 5. Question provenance & lifecycle (PYQ rules carried over)

- Five-way separation: `sourceType` = `ORIGINAL` / `AI_GENERATED` /
  `IMPORTED`; human verification is `verificationStatus='VERIFIED'` with
  `reviewedBy` (a human curator session id); rejected rows are
  `verificationStatus='REJECTED'`. AI-generated rows can never be verified by
  an AI — no such code path exists; the review endpoint runs only inside a
  human curator session.
- Every imported row lands `UNVERIFIED` → invisible to practice until a
  curator verifies it (see selection below). Rejection is terminal for
  practice (verified rows are never downgraded; reject of a verified row →
  409, mirroring PYQ).
- Dedup: `academicHash` over normalized text + options + key; duplicates are
  counted, never re-inserted.
- Honesty: no fabricated papers, years, publishers, answers or citations;
  `sourceRef` required on `IMPORTED` rows so a second person can locate the
  source; rights-respecting imports only (no scraping of copyrighted papers).
- Batch audit: `AcademicImportBatch` row first, counts persisted after,
  per-row errors retained — identical to the PYQ contract.

## 6. Assessment reuse contracts

- **Selection gate**: `ACADEMIC_SELECTABLE_QUESTION = { verificationStatus:
  'VERIFIED' }`; practice eligibility requires `PRACTICE_MIN_QUESTIONS = 4`
  verified questions (shared constant from `exam-coverage.ts`). `REJECTED`
  and `UNVERIFIED` rows are never counted or selected.
- **Official paper practice**: timing/scoring come from the paper's own
  authoritative columns (`durationMin`, `marksPerQuestion`, `negativeMark`,
  `totalQuestions`) — the client cannot override them. `timingMode` =
  `OFFICIAL_PAPER`.
- **Locked academic topic practice**: EXAM-LOCK-1 presets (30/60/90/120 min)
  validated by the same `isTopicPracticeDuration()`; `timingMode` =
  `CUSTOM_TOPIC_PRACTICE`; the marking scheme still comes from the paper
  (only duration is custom).
- **Runner masking** (additive, existing behaviour untouched):
  `isLockedAcademicTopicPractice()` locks `ACADEMIC` + `academicTopicId` +
  `IN_PROGRESS` attempts — neutral runner title, per-question academic topic
  labels stripped while running; full topic context restored in results.
- **Server authority**: attempt `endsAt` computed server-side from
  `startedAt + config.durationMin`; auto-submit `TIMED_OUT` past the 120 s
  grace; autosave merges only this attempt's question ids and only
  in-range indexes (`isValidAnswerIndex`); submit recomputes timeout and
  filters foreign ids; duplicate submit is idempotent; answers/correct
  indices/explanations never leave the server before submission (`409` +
  redirect while `IN_PROGRESS`).
- **Guest model**: academic practice is guest-accessible (public published
  courses) and reuses the existing dual-ownership `Attempt` row —
  `claim-guest`, account export/delete and `ownedBy` scoping apply without
  any new owner-scoped table.

## 7. Coverage Intelligence (academic view)

`src/lib/academic-coverage.ts` mirrors `exam-coverage.ts`: aggregate-only
`groupBy`/`count` over `AcademicQuestion` scoped by paper/unit/topic, columns
`original / aiGenerated / imported / verified / unverified / rejected` +
`practiceEligible` (verified ≥ 4), pagination via the shared
`normalizePagination`. Government and academic coverage are reported
**separately** — the PYQ Studio workspace shows distinct sections; no merged
cross-domain totals are produced anywhere.

## 8. Migration strategy (additive-only, non-destructive)

1. New migration generated with `prisma migrate dev` **against a throwaway
   SQLite file** (`DATABASE_URL=file:/tmp/…`), never against any shared or
   production database. No `migrate reset`, no `db push --accept-data-loss`.
2. The migration contains only `CREATE TABLE` / `CREATE INDEX` /
   `ALTER TABLE … ADD COLUMN` statements.
3. Drift gate: `prisma migrate diff --from-url <freshly-migrated DB>
   --to-schema-datamodel prisma/schema.prisma --exit-code` must be empty —
   same gate CI runs.
4. Fresh-database verification: `prisma migrate deploy` onto a second empty
   DB, then exercise the app end-to-end against it.
5. Existing-data preservation check: seeded government data is migrated and
   re-verified (counts of exams/questions/attempts unchanged before/after).

## 9. Frontend (additive, brand-preserving)

- Hash routes appended: `#/academic` (course browse), `#/academic/course/:slug`
  (course → semesters → papers), `#/academic/paper/:paperId` (paper detail →
  units/topics → practice). Runner and result views are **reused unchanged** —
  they already render any `Attempt`.
- Existing obsidian + champagne-gold identity, honest empty states
  ("No courses published yet"), no fabricated university affiliations or
  accreditation badges, no homepage redesign.
- PYQ Studio gains an **Academic** tab (import / review / batches / coverage)
  — an extension of the existing studio, not a second system. Government PYQ
  tabs and flows are untouched.
- Header navigation gains one "Academic" entry; nothing else moves.

## 10. Test & verification plan

- New unit suites (bun test, `--isolate`): permission/visibility matrix,
  import validation + dedup + batch audit, review lifecycle + audit + no
  AI-verification path, practice start (visibility, eligibility, timing
  authority, presets), attempt lifecycle over the adapter (runner load
  without answers, autosave ranges, scoring, timeout, idempotency, source
  isolation), coverage aggregates (+ real-SQLite variant), security
  (cross-user isolation, org scoping, curator-only publication).
- Full existing regression: every prior suite stays green (EXAM-LOCK-1 and
  the government PYQ flows included).
- `bun install --frozen-lockfile`, `prisma generate/validate`, migration
  precision + drift gates, `bun run lint`, `bun x tsc --noEmit`, production
  build, and genuine browser verification with screenshots stored under
  `docs/screenshots/academic-catalog-1/`.
- The configured real database contains no academic content and none is
  fabricated: browser verification runs against an isolated throwaway DB with
  synthetic fixtures created outside the repository.

## 11. Explicit non-goals

- No changes to government exam flows, PYQ review semantics, EXAM-LOCK-1
  contracts, institution security, Riishe/learning intelligence, or CI
  subsystems beyond the single adapter refactor point.
- No cross-domain "total questions" reporting.
- No AI-generated academic content in the shipped database.
