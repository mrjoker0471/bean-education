# EXAM-CONTENT-1 — Verified Exam Coverage Baseline & Audit

**Milestone:** `exam-content-1`
**Branch:** `feat/bean-education-exam-content-1` (cut from `origin/main` `0c154f690ac70d191d855e990d54f2ce9c99719e` — the verified PR #58 merge commit)
**Audit executed:** 2026-11-29T04:11:38Z (2026-11-29T09:41:38+05:30 IST), during the EXAM-CONTENT-1 implementation session.

This document records what the question bank ACTUALLY contains at the time of the
audit — measured, not estimated — plus the methodology and limitations. The
coverage intelligence shipped by this milestone (`GET /api/pyq/coverage`, PYQ Studio
Coverage tab) renders exactly these facts; nothing in the UI or service invents a
number that is not in the database.

## 1. Methodology

1. **Environment truth.** The repository's configured database is resolved through
   `DATABASE_URL`. In this environment it is `file:/home/z/my-project/db/custom.db`
   — the SQLite database the deployed app uses. It was opened **read-only**
   (`sqlite3.connect('file:...?mode=ro', uri=True)` — no write connection was made
   at any point) and inspected with direct SQL `COUNT`/`GROUP BY` queries.
2. **Schema and code contract inspection** (before any counting):
   - `prisma/schema.prisma` — catalogue chain `Exam → Stage → Subject → Unit → Topic`
     and `Question` with `sourceType` (`ORIGINAL | PYQ_VERIFIED | PYQ_UNVERIFIED`,
     schema lines 171/187) and `verificationStatus` (`VERIFIED | UNVERIFIED |
     REJECTED`, schema lines 174/188); no Prisma enums exist (SQLite provider —
     value sets are enforced in code).
   - `src/app/api/tests/start/route.ts` — the real practice-selection contract:
     `SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }` (lines 32–39,
     applied to every availability count) and the minimum-practice threshold
     literal `4` (409 response at lines 108/143/199/249), mirrored by
     `/api/topics/[id]` (`hasTest = _count.questions >= 4`, line 92). This
     milestone did NOT change these; `tests/unit/exam-coverage.test.ts` pins them.
   - PYQ workflow routes (`src/app/api/pyq/import|review|questions|batches|
     candidates|candidates/[id]/promote|candidates/[id]/discard`) — audited for
     defects (see §5).
   - `prisma/seed.ts` — the repository's idempotent catalogue seeder, used only to
     measure what the repository SHIPS (§3), never applied to the configured
     database.
3. **Timestamps and counts** are recorded verbatim from the tool outputs; every
   number below is reproducible from the recorded queries.

## 2. The real configured database (measured 2026-11-29T04:11:38Z)

`file:/home/z/my-project/db/custom.db` — 101 tables, schema fully migrated, but
**zero rows in every catalogue, content and user table**:

| Measure | Count |
|---|---|
| Categories | 0 |
| Exams | 0 |
| Stages | 0 |
| Subjects | 0 |
| Units | 0 |
| Topics | 0 |
| Questions (total) | 0 |
| Questions by source (ORIGINAL / PYQ_VERIFIED / PYQ_UNVERIFIED) | 0 / 0 / 0 |
| Questions by verification state (VERIFIED / UNVERIFIED / REJECTED) | 0 / 0 / 0 |
| Verified PYQ count | 0 |
| Original-question count | 0 |
| Rejected count | 0 |
| Import batches / review events / research candidates | 0 / 0 / 0 |
| Students (any role) / Attempts | 0 / 0 |
| Topics that can start practice (≥4 VERIFIED) | 0 |
| Topics that cannot start practice | 0 (no topics exist at all) |

**Honest conclusion:** the platform's configured database contains no exam
catalogue and no question content in this environment. Under the existing
selection contract, no topic can start practice, and the curator Coverage
workspace correctly reports a fully empty state. No data was invented to change
that, and this milestone adds no sample content to the real database.

## 3. What the repository ships (seed inventory — NOT applied to the configured DB)

To size the shipped catalogue honestly, the repository's documented idempotent
seeder (`bun prisma/seed.ts`, README Quick start) was run against a **throwaway
verification database outside the repository**
(`/home/z/exam-content-verify/seed-inventory.db`, created via `prisma migrate
deploy`); it is clearly a verification fixture and is never committed:

| Measure | Count |
|---|---|
| Categories | 10 |
| Exams | 77 |
| Stages | 134 |
| Subjects | 226 |
| Units | 496 |
| Topics | 1,992 |
| Notes | 1,801 |
| Resources | 1,514 |
| Test templates | 263 |
| Questions | 9,487 — every row `sourceType=ORIGINAL`, `verificationStatus=VERIFIED` (authored bank content; zero PYQ rows of any state) |

Topic practice-eligibility over that inventory, measured with the REAL selection
contract (`verificationStatus='VERIFIED'`, minimum 4):

| Classification | Topics |
|---|---|
| Can start practice today (≥4 verified) | **1,473** |
| Insufficient (1–3 verified — blocked by the threshold) | **371** |
| No verified questions (0 — incl. 148 topics with no questions at all) | **148** |

These numbers describe what becomes visible the moment the owner seeds a
deployment; they are NOT coverage of the configured database today.

## 4. Content-state policy restated (unchanged by this milestone)

- `ORIGINAL` — authored bank questions; seeded/created as author-verified.
- `PYQ_VERIFIED` — historical questions a human curator APPROVED in the review
  workflow (the only code path that writes this source type; pinned by
  `tests/unit/safeguard-alignment.test.ts`).
- `PYQ_UNVERIFIED` — imported/promoted rows awaiting curator review; never
  selectable for practice, never auto-promoted, AI generation can never mint one.
- `REJECTED` — excluded from practice outright; a verified row can never be
  downgraded to rejected (409).

## 5. Content-intake workflow audit (defects searched for, not created)

Audited routes and helpers: `src/app/api/pyq/import/route.ts` (row validation →
exam-membership FK resolution → normalized-content `pyqHash` duplicate detection
[counted, never re-inserted] → batch-first audit trail), `src/app/api/pyq/review/
route.ts` (curator-only, 10..400-char justification, APPROVE writes the audit
event in the same transaction as the status change, verified rows cannot be
rejected), `src/app/api/pyq/candidates/[id]/promote/route.ts` (only
SOURCE_CHECKED promotable, global duplicate 409, promoted as UNVERIFIED),
`src/lib/pyq.ts` validators, and `src/lib/riishe/research.ts` candidate
extraction (rights-gated, quota-limited).

**Result: no genuine defect requiring a code change was found.** The workflow
already enforces: precise provenance retention, human-only verification, honest
row-level failure reporting, duplicate counting, rejected/unverified exclusion
from practice, and the verified-row downgrade guard. All existing intake tests
(`pyq-helpers`, `pyq-import-route`, `pyq-review-route`, `pyq-candidates-route`,
`safeguard-alignment`) pass unchanged in this milestone's full regression
(1,961 pass / 0 fail). One documented catalogue limitation is preserved honestly:
imports must attach to an existing catalogue `examSlug` (no college/university
paper representation yet — `docs/PHASE2B_PYQ_CURATOR.md`).

## 6. Limitations of this audit

- The audit could only measure databases reachable in this environment: the
  configured `custom.db` (empty) and the throwaway seed-inventory fixture. Any
  staging/production deployment database was not reachable and is not claimed.
- No PYQ content exists anywhere in this environment, so verified-PYQ coverage
  paths are exercised by isolated-DB tests and the browser verification workflow
  (synthetic, clearly-labelled import through the REAL API), not by real
  historical content.
- Question-source statistics follow the question row's own `examId`; topic
  statistics follow `topicId`. A hypothetical data anomaly between the two is
  reported from the actual fields (covered by a dedicated test) — the service
  never silently re-points rows.
