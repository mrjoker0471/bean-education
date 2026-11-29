# EXAM-CONTENT-1 — Verified Exam Coverage Intelligence — Results

**Branch:** `feat/bean-education-exam-content-1`
**Base:** `origin/main` at `0c154f690ac70d191d855e990d54f2ce9c99719e` (verified fresh; the PR #58 merge commit — unchanged as this milestone's base)
**Status:** implementation and full verification complete; the ledger entry records publication evidence as it is verified (see `docs/milestone-ledger.json`, id `exam-content-1`).

## 1. What was delivered

Curators get a reliable, aggregate-only view of what the question bank actually
contains, plus the strengthened EXAM-LOCK-1 record keeping this milestone is
built on. No existing examination, scoring, selection or curation behaviour was
changed.

### Coverage intelligence service (`src/lib/exam-coverage.ts` — NEW)

- Bounded aggregate queries only (counts, pages, groupBys) — never loads the
  question bank into memory. One bounded catalog-ancestry query selects topic
  id/name/order + parent ids (metadata, mirroring how the student-facing
  catalogue routes traverse the hierarchy).
- Contract fidelity, pinned by tests: a question is practice-eligible exactly
  when `verificationStatus === 'VERIFIED'` (the unchanged
  `SELECTABLE_QUESTION` gate of `/api/tests/start`), and a topic can start
  practice exactly at `PRACTICE_MIN_QUESTIONS = 4` (the unchanged 409
  threshold of `/api/tests/start`, mirrored by `/api/topics/[id]` hasTest).
- Separates ORIGINAL / PYQ_VERIFIED / PYQ_UNVERIFIED sources and VERIFIED /
  UNVERIFIED / REJECTED states; classifies every topic READY / INSUFFICIENT /
  EMPTY against the real threshold.
- Read-only by construction (no create/update/delete exists in the module);
  zero data in → honest zeros out; nothing invented or estimated.

### Curator coverage endpoint (`src/app/api/pyq/coverage/route.ts` — NEW)

- `GET` only; `requirePyqCurator()` — the same server-side guard as every
  other curation endpoint. `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`.
- Views: overall (summary + paginated exam rows) and exam drill-down
  (stage/subject breakdown + paginated topic rows) with optional
  `stage`/`subject` scoping, `source`/`status` count filters and
  `limit`/`offset` pagination (1..100 clamp, default 50 — the
  `/api/pyq/questions` convention). Invalid enums → 400; unknown exam → 404.
- Filters scope the COUNTS only; topic eligibility always reflects what
  students can practice now (documented in the UI copy itself).
- Responses are aggregate-only: no question text, options, answer keys,
  explanations, review notes or private user data (pinned by a deep-scan test).

### Coverage tab in PYQ Studio (`src/components/bean/pyq-coverage-tab.tsx` — NEW)

- Fifth tab (`Coverage`) in the existing studio — every previous tab and
  workflow preserved; the studio role gate is unchanged (the server remains
  the enforcement).
- Overall summary cards (catalogue, practice-eligible, original-vs-PYQ, topics
  blocked from practice), exam table with coverage bars and practice-ready
  counts, one-click drill-down to stage/subject breakdown and paginated topic
  rows, source/verification filter chips, honest empty states ("No exam
  catalogue or questions yet"), explicit "cannot start practice yet" /
  "No verified questions" chips with the n/4 threshold shown, pagination,
  and links into the existing Import workflow. Styling follows the existing
  obsidian/champagne-gold identity (glass cards, gold accents, existing
  typography and spacing).

### EXAM-LOCK-1 record reconciliation (docs)

- `docs/EXAM-LOCK-1-RESULTS.md`: pending-publication statements replaced with
  the verified publication record (bundle recovery → device-flow push → PR #58
  → CI runs #364/#365/#366 → merge `0c154f69`), with the original
  implementation-time evidence preserved verbatim in §6.1.
- `docs/milestone-ledger.json`: permanent `exam-lock-1` entry (COMPLETE /
  SYNCHRONIZED, PR #58, merge commit, three CI run IDs) added; the three
  ledger entries marked PUSHED (`bean-legal-pages-redesign`,
  `bean-classroom-intelligence`, `bean-homepage-editorial-refresh`) reconciled
  to COMPLETE strictly from GitHub evidence (merged PRs #30/#31+#32/#36,
  merge-commit SHAs via the REST API, every recorded commit proven an ancestor
  of `main` by `git merge-base --is-ancestor`; remote tips re-verified via
  `git ls-remote`). No historical values were rewritten.
- `docs/MILESTONE-LEDGER.md`, `README.md`, `CHANGELOG.md`,
  `docs/DEVELOPMENT_ROADMAP.md`, `docs/ARCHITECTURE.md` updated accordingly.
- `tests/unit/ci5-baseline-audit.test.ts` ledger-count baseline updated
  (30 → 31 at this milestone's ledger commit; 31 → 32 with the exam-content-1
  record) and STRENGTHENED with explicit exam-lock-1 assertions — no assertion
  weakened or removed.

## 2. Files changed

| File | Change |
|---|---|
| `src/lib/exam-coverage.ts` | NEW — coverage service (bounded aggregates, eligibility contract) |
| `src/app/api/pyq/coverage/route.ts` | NEW — curator-only GET endpoint |
| `src/components/bean/pyq-coverage-tab.tsx` | NEW — Coverage workspace tab |
| `src/components/bean/views/pyq-studio-view.tsx` | 5th tab wiring (union, TabsList, render, header comment) |
| `src/lib/types.ts` | Coverage DTOs (aggregate-only) |
| `src/lib/api.ts` | `api.pyqCoverage` client method + type imports |
| `tests/unit/exam-coverage.test.ts` | NEW — 23 in-memory tests (auth, aggregates, filters, pagination, anomalies, privacy, read-only, empty) |
| `tests/unit/exam-coverage-sqlite.test.ts` | NEW — 2 real-isolated-SQLite tests (zeros + ground-truth agreement) |
| `tests/unit/ci5-baseline-audit.test.ts` | ledger count 30 → 31 (+ exam-lock-1 assertions); 31 → 32 with the exam-content-1 record |
| `docs/EXAM-CONTENT-COVERAGE-1.md` | NEW — measured baseline, methodology, limitations |
| `docs/EXAM-CONTENT-1-RESULTS.md` | NEW — this document |
| `docs/EXAM-LOCK-1-RESULTS.md` | publication record §6.2 added; pending statements removed |
| `docs/milestone-ledger.json` | exam-lock-1 entry + 3 PUSHED→COMPLETE reconciliations + exam-content-1 entry |
| `docs/MILESTONE-LEDGER.md` | summary rows updated/added |
| `README.md`, `CHANGELOG.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/ARCHITECTURE.md` | milestone + coverage documentation |

No Prisma schema or migration changes. No changes to `src/app/api/tests/start`,
`/api/attempts/*`, scoring, timing, masking, or any intake route logic.

## 3. Test evidence (actual outputs)

### New targeted suites

```
tests/unit/exam-coverage.test.ts       23 pass  (route + service, in-memory)
tests/unit/exam-coverage-sqlite.test.ts 2 pass  (real isolated SQLite)
```

Coverage mapped to the milestone spec: exam/stage/subject/topic aggregates
(exact); empty database + zero-question states (honest zeros, both fakes and
real SQLite); original vs verified-PYQ vs unverified-PYQ separation;
VERIFIED vs UNVERIFIED vs REJECTED distinctions; the real eligibility
threshold (boundary 3 → INSUFFICIENT, 4 → READY, unit + real-DB level);
pagination/filter boundaries (1..100 clamp, defaults, invalid enums → 400,
orphan stage/subject → 400); cross-exam anomaly (counts follow the actual
`examId`/`topicId` fields — never silently re-pointed); guest 401 / student
403 / curator 200 / admin 200; client-side role claims ignored; no
question-text/option/answer-key/review-note leakage (deep JSON scan); no
write handlers and zero database writes; start-route selection contract
unchanged (source pin).

### Full regression suite (CI parity: `bun test --isolate`)

Local run on the feature commit `176767f`:

```
1961 pass
0 fail
12284 expect() calls
Ran 1961 tests across 145 files. [92.92s]
```

Preserved CI evidence (corrected 2026-11-29 during BRANCH-SYNC-1, after
inspecting the actual run logs): the CI runs for this milestone measured one
test more, because the ledger-sync commit `5afd439` (which added the
exam-content-1 ledger-record test to `ci5-baseline-audit.test.ts`) rode on
top of `176767f` before CI executed. CI-measured output, byte-identical in
run #368 (push, branch tip `a0a4e85`), run #369 (pull_request, PR #59, same
head) and run #370 (push, main at merge `68a3d30`):

```
1962 pass
0 fail
12289 expect() calls
Ran 1962 tests across 145 files.
```

The 1-test / 5-assertion delta between the local figure above and the CI
figure is exactly the ledger-record test introduced by `5afd439` — both
numbers are honest for the commits they measured, and the committed ledger
now records the CI-measured evidence (1962 / 12289, runs #368–#370) as the
authoritative suite result for this milestone.

All pre-existing suites pass unchanged — including `exam-lock.test.ts` (26
tests), `safeguard-alignment.test.ts`, the PYQ intake suites
(`pyq-import-route`, `pyq-review-route`, `pyq-candidates-route`,
`pyq-helpers`) and `ci5-baseline-audit` (updated baseline, assertions kept
and extended).

## 4. TypeScript, lint, production build

```
bun x tsc --noEmit   → exit 0 (no errors)
bun run lint         → exit 0 (no problems)
bun run build        → ✓ Compiled successfully; standalone server boots; /api/healthz → 200
```

`bunx prisma validate` → schema valid. `bunx prisma migrate deploy` against a
throwaway verification database → all migrations applied (no migration
needed for this milestone — none was added).

## 5. Browser verification (production standalone build, isolated verification database)

Environment: `file:/home/z/exam-content-verify/verification.db` (outside the
repository, clearly a verification fixture) — `prisma migrate deploy` + the
repository's idempotent seed + a synthetic, clearly-labelled PYQ paper
("SYNTHETIC VERIFICATION PAPER — EXAM-CONTENT-1 browser check (not real exam
content)") imported through the REAL `/api/pyq/import` endpoint and reviewed
through the REAL `/api/pyq/review` endpoint (4 APPROVE / 2 REJECT / 2 left
UNVERIFIED) by a curator account created via the app's own registration +
the operator CLI (`scripts/grant-role.ts`). Screenshots: `docs/screenshots/exam-content-1/`.

- **PYQ Studio opens; Coverage tab loads** (desktop 1440×900:
  `desktop-coverage-overview.png`): summary cards read 77 exams / 134 stages /
  226 subjects / 496 units / 1,992 topics; 9,491 of 9,495 questions
  practice-eligible; 9,487 original / 4 verified PYQ / 4 awaiting review;
  148 topics blocked (1,474 ready · 370 below the 4-question minimum · 148
  with no questions). Every number equals the direct database ground truth
  (`docs/EXAM-CONTENT-COVERAGE-1.md` methodology applied to the verification
  DB + the API JSON captured alongside).
- **Filters work** (`desktop-coverage-filter-pyq-verified.png`): source=Verified
  PYQ isolates the 4 synthetic approved rows (CUET 4/4 practice-eligible ·
  0 original · 4 verified PYQ; CTET honestly "No questions" under the filter);
  eligibility tallies stay unfiltered by design (1474 ready).
- **Exam/stage/subject/topic drill-down** (`desktop-coverage-drilldown.png`,
  `desktop-coverage-topic-rows.png`): CUET UG — 175 topics, 182 questions,
  178 eligible; stage/subject tables exact; the synthetic topic row shows
  "7/11 practice-eligible · 3 original · 4 verified PYQ · 4 unverified PYQ ·
  2 rejected — Ready for practice" while neighbours show honest "No questions"
  and "1/4 verified — cannot start practice yet" chips.
- **Empty states are honest** (`desktop-coverage-empty-state.png`, fresh
  `empty.db`): "No exam catalogue or questions yet — … counts only, never
  estimates." with a link to Import.
- **Import/review links navigate to the real workflows** (Go to import → the
  existing Import tab; candidates/review queues untouched).
- **Authorization**: guest → studio gate "Curators only"
  (`guest-denied-studio.png`); student → "Not authorised"
  (`student-denied-studio.png`); API evidence: `GET /api/pyq/coverage` as
  guest → 401 "Sign in required", as student → 403, as curator/admin → 200.
- **EXAM-LOCK-1 still works** (`exam-lock-1-regression-*.png`): the topic page
  shows the mandatory 30/60/90/120-min picker with the custom-timing note;
  starting with 30 min opens the locked runner — neutral "Topic Practice Test"
  title, "Topic hidden until submission", "Custom practice timing · 30 min",
  and a full-page scan confirms the topic name does NOT appear while active;
  the runner serves exactly the topic's 7 eligible questions (the 2 synthetic
  UNVERIFIED and 2 REJECTED rows are excluded from practice — real-runner
  proof of the intake policy); after submission the result restores the topic
  context with the custom-timing label.
- **No horizontal overflow from this milestone**: content region verified
  `MAIN-NO-OVERFLOW` at 1366×900 and page-level 390×390 (no overflow) at
  390×844 on both coverage views (`mobile-coverage-overview.png`,
  `mobile-coverage-drilldown.png`). One mobile overflow WAS introduced by this
  milestone's first markup (an `sr-only` span inside the exam-table header)
  and was fixed during verification; the fixed build was re-verified.
  Pre-existing (not from this milestone, documented not fixed): the global
  site header overflows wide desktop widths for guest and curator alike
  (scrollWidth 1566 at a 1366 viewport — identical on the homepage and every
  page of current `main`; content regions remain overflow-free).
- **No console errors / no failed requests** on the verified flows; the only
  non-2xx API responses observed were the intentional 401/403 authorization
  checks and a deliberate wrong-attempt-id 404 probe.

## 6. Coverage baseline (summary)

Measured, not estimated — full methodology and limitations in
`docs/EXAM-CONTENT-COVERAGE-1.md`: the repository's configured database
(`file:/home/z/my-project/db/custom.db`, read-only audit) contains **zero**
catalogue and content rows, so the honest deployed-state coverage is empty
everywhere; the repository's seed inventory (10 categories / 77 exams / 134
stages / 226 subjects / 496 units / 1,992 topics / 9,487 ORIGINAL VERIFIED
questions, no PYQ rows) was measured in a throwaway fixture only — 1,473
topics would be practice-ready, 371 insufficient, 148 empty. Nothing was
added to the real database to make the dashboard look populated.

## 7. Remaining limitations

- The browser verification used a seeded fixture catalogue plus a clearly
  labelled synthetic PYQ paper; no real historical question content exists in
  this environment, so verified-PYQ coverage beyond the synthetic rows is
  exercised by tests, not real content.
- The repository's configured database in this environment remains empty
  (measured, §6); coverage numbers appear there only after the owner seeds a
  deployment and imports content.
- The global site header's wide-desktop overflow is pre-existing on `main`
  (affects every page equally) and is intentionally untouched by this
  milestone — a separate branding/header fix would be unrelated refactoring.
- No scraping, no fabricated papers, no AI-generated content entered the
  verified bank; the intake workflow was audited and preserved unchanged.
