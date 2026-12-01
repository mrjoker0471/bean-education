# REAL CONTENT READINESS 1 (RCR-1) — Audit-Only Report

> **Status:** AUDIT-ONLY DELIVERABLE — no content has been ingested, no verification
> state changed, no application code or schema modified. Every number in this document
> was measured directly from the environments identified below. Nothing is estimated
> or inherited from earlier sessions.
>
> **Audit history disclosure:** an earlier RCR-1 audit commit (`0c6b32f785841898d3419f74279aaef958ee6313`)
> existed only as a local, never-pushed commit and was destroyed by a sandbox
> environment reset before it could be published. The remote repository was checked
> (`git ls-remote`, every ref) and the commit does not exist there. This document is a
> complete re-derivation with fresh measurements taken on **2026-12-01**; no finding in
> this report is inherited from the lost commit.

- **Repository state audited:** `origin/main` = `254ed4a93f09738a310aff2ba07d1fe1dddf85af`
  (PR #68 merge; parents `6bfb52e` + `5c4f708`). Fresh anonymous clone, working tree clean.
- **Milestones verified in `docs/milestone-ledger.json` at `254ed4a`:** `exam-lock-1`,
  `exam-content-1`, `branch-sync-1`, `academic-catalog-1`, `product-consolidation-1` —
  all recorded **COMPLETE**. The owner's claim that EXAM-CONTENT-1 is complete is
  confirmed by the ledger.
- **Phase A safety rehearsal (this session):** migration compatibility checks and seed
  dry runs were executed **exclusively against disposable databases** that were deleted
  after the rehearsal (§6). The configured database was checksummed before and after;
  it is byte-identical (§6.5).

---

## 1. Environment identification (what was actually inspected)

| Item | Value |
|---|---|
| Repo (code/schema/migrations audited) | `mrjoker0471/bean-education` @ `254ed4a` |
| Configured runtime database | `file:/home/z/my-project/db/custom.db` |
| Configuration source | `/home/z/my-project/.env` → `DATABASE_URL=file:/home/z/my-project/db/custom.db` |
| Configured DB size / mtime at audit start | 1,441,792 bytes / 2026-12-01T00:38:58Z |
| Configured DB sha256 (baseline, unchanged at audit end) | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |
| Read access method | SQLite URI `mode=ro` (open-read-only at the driver level; writes impossible) |
| Prisma provider (schema @ `254ed4a`) | `sqlite`, url = `env("DATABASE_URL")` |
| Migration chain @ `254ed4a` | 31 migrations, `20261118000000_baseline` → `20261130010345_academic_catalog_1` |

The configured database is a **live runtime artifact** of the sandbox application
environment. It was inspected read-only only. No seed, migrate, push, or delete was run
against it at any point in this audit.

---

## 2. Phase 1 — Read-only database audit (real measurements)

### 2.1 The configured database is completely empty of learning content

Measured directly from `/home/z/my-project/db/custom.db` (mode=ro):

| Measure | Result |
|---|---|
| Categories | **0** |
| Exams | **0** |
| Stages | **0** |
| Subjects | **0** |
| Units | **0** |
| Topics | **0** |
| Questions (all types) | **0** (ORIGINAL 0, PYQ_VERIFIED 0, PYQ_UNVERIFIED 0) |
| Notes / Resources / TestTemplates | **0 / 0 / 0** |
| PYQ import batches / PYQ review events | **0 / 0** |
| Research sessions / sources / PYQ candidates | **0 / 0 / 0** |
| RIISHE (AI) tests / questions / explanations / chat turns | **0 / 0 / 0 / 0** |
| Students / Sessions / Attempts | **0 / 0 / 0** |
| Academic institutions / courses / semesters / papers | **table does not exist** (schema not yet migrated on this DB) |
| Academic units / topics / questions | **table does not exist** |
| Practice-ready topics under VERIFIED-only + min-4 rule | **0** |

**Conclusion of Phase 1:** the database the running application is configured to use
contains zero genuine learning content of any kind. Every practiceable-topic count
under the production eligibility rules (VERIFIED-only, `PRACTICE_MIN_QUESTIONS = 4`,
`src/lib/exam-coverage.ts`) is zero.

### 2.2 Schema state of the configured database (measured, read-only)

- The configured DB holds **79 tables** and **no `_prisma_migrations` table** — it was
  provisioned by schema push, not by the migration chain, and carries **no migration
  history at all**.
- Its table set matches the schema state of roughly the
  `20261123061410_classroom_intelligence_ci1` era: CI-1 tables exist; CI-3 through CI-7
  tables and **all 9 `Academic*` tables are absent**.
- Relative to `prisma/schema.prisma` @ `254ed4a` the configured DB is missing **31
  table references** (23 never-created tables — CI-3 fleet/observer, CI-4 pack/knowledge,
  CI-5 governance set, CI-6 expert set, CI-7 pilot set, and the 9 `Academic*` tables —
  plus column-level changes on `Attempt` and index differences on tables it does have).
- Consequence: the ACADEMIC assessment arm (`AcademicQuestion` etc.) and CI-3+ features
  cannot run against the configured DB today; a `prisma migrate deploy` against it
  fails by design (P3005 — not under migration management). See §6.3 for the rehearsed
  failure mode and the documented (not executed) remediation path.

### 2.3 What the repository's migration chain produces when actually applied

Rehearsed on a disposable database (deleted after the rehearsal; see §6.1): the full
31-migration chain applies cleanly to an empty SQLite file and produces a schema that
`prisma migrate diff` finds **identical to `schema.prisma` @ `254ed4a`** (exit code 0,
CI-identical drift gate), including all 9 `Academic*` tables and `_prisma_migrations`
with 31 tracked rows.

---

## 3. Phase 2 — Content quality, provenance and licensing audit

The only genuine content that exists anywhere in this project today is the **bundled
original bank** committed in the repository under `src/data/` and installed by the
idempotent seeder (`prisma/seed.ts`). It was measured both from the source data modules
(via direct import) and, for DB-level behaviour, on the disposable rehearsal database
(§6.2). All findings below are measurements, not assumptions.

### 3.1 Bundled question bank — inventory

| Measure | Result |
|---|---|
| Distinct authored questions (source data) | **347** (`src/data/questions.ts` 278 + `src/data/questions-cuet.ts` 69) |
| Distinct canonical topic pools | **100** |
| DB rows the seed materialises | **9,487** `Question` rows (each canonical question re-attached per exam-topic pairing) |
| DB-level distinct question texts | **347** (confirming full re-attachment; no new content) |
| Duplicate question texts / tuples within the bundle | **0 / 0** |
| Questions missing an explanation | **0** |
| Explanations shorter than 30 characters | **77** of 347 (quality flag, not a defect) |
| Difficulty mix (source) | EASY 166 / MEDIUM 157 / HARD 24 (DB rows: EASY 4,447 / MEDIUM 4,144 / HARD 896) |
| Language | **100% English** (seed sets no language; Prisma default `English`) |
| `pyqHash` on bundled rows | **0** (PYQ provenance fields deliberately unused for originals) |

**Honesty note on breadth:** 9,487 rows is a re-attachment artefact. The genuine
distinct content behind every READY topic is the same **347 authored questions**
organised into **100 canonical pools**. A student practicing TNPSC Group 1 polity and
UPSC CSE polity meets identical questions. The catalog is wide; the bank is narrow.

### 3.2 Bundled question bank — provenance claims (audited against the data files)

- **What the repository DECLARES:** the `src/data/questions.ts` header states: *"Every
  question is an ORIGINAL BEAN Education practice question with an author-verified
  answer and explanation. sourceType stays ORIGINAL — no previous-year provenance is
  claimed anywhere in this build."* The seed writes `sourceType: 'ORIGINAL'`,
  `verificationStatus: 'VERIFIED'` for these rows only; **no PYQ provenance, no
  external source citation, and no third-party question text is claimed or visible in
  the bundled bank**.
- **What was measured:** internal duplicate checks over the 347 bundled questions
  found **0 duplicate texts and 0 duplicate text+options+answer tuples** (§3.1).
- **What this audit has NOT established:** independent ownership, contributor
  attribution, and third-party originality of the bundled bank have **not been legally
  verified or documented** by this audit. The bank's rights position rests entirely on
  the in-repo declaration above; no "independently verified ownership" or
  "unrestricted public reuse" claim is made or warranted here. Until ownership and
  originality are independently established and documented, the bank remains in the
  **unknown-rights pending documentation** position of §5.1 — with the mitigating
  measured fact that no third-party source is cited or visible in its data.
- The seed creates **no RIISHE rows, no Academic rows, no PYQ rows** — verified on the
  rehearsal DB (`RiisheQuestion = 0`, `AcademicQuestion = 0`, `PyqImportBatch = 0`,
  `sourceType != 'ORIGINAL'` count = 0).

### 3.3 Verification-state discipline (AI content can never auto-become VERIFIED)

**Two distinct verification semantics exist in this codebase — conflating them would
be inaccurate:**

1. **Seeder author-verified policy (bundled ORIGINAL bank).** `prisma/seed.ts`
   automatically writes `verificationStatus: 'VERIFIED'` for its own authored ORIGINAL
   rows (schema comment: *"for ORIGINAL: author-verified answer"*). This is a
   **declaration-based, automatic** policy applied at seed time — it is NOT human
   curator verification: it carries no reviewer identity and no per-question review
   trail.
2. **Human curator verification (imported content only).** PYQ imports
   (`PYQ_UNVERIFIED` → `PYQ_VERIFIED` via the review workflow, `reviewedBy` = human
   reviewer identity) and academic imports (`AcademicQuestion` UNVERIFIED →
   VERIFIED/REJECTED via the review route, `reviewedBy` documented as *"human curator
   session identity (never an AI actor)"*) require an explicit human review act. No
   automatic or AI path sets VERIFIED for imported content.

Code-level evidence for the gates:

- `AcademicQuestion` schema @ `254ed4a`: `verificationStatus` default **UNVERIFIED**;
  comment: *"UNVERIFIED | VERIFIED | REJECTED — practice selects VERIFIED only"*;
  `reviewedBy` is documented as *"human curator session identity (never an AI actor)"*.
- The academic import route creates rows UNVERIFIED; the review route is the only path
  to VERIFIED/REJECTED; practice routes select with
  `ACADEMIC_SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }`
  (`src/lib/academic.ts`).
- The government-bank gate is identical:
  `SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }`
  (`/api/tests/start/route.ts`), minimum 4 (`PRACTICE_MIN_QUESTIONS = 4`).
- RIISHE (AI-generated) questions are consumed only inside RIISHE-sourced attempts and
  never enter the VERIFIED bank pipeline.
- **No AI-generated content existed anywhere at audit time** (RIISHE tables zero rows
  in the configured DB; the seed writes none). No content was marked VERIFIED by this
  audit; the only VERIFIED rows produced during this session lived in disposable
  rehearsal databases that were deleted (§6.2, §6.4).

### 3.4 Exam catalog metadata — source attribution and syllabus honesty

Measured from `src/data/exams.ts` (77 exams across 10 categories):

| Measure | Result |
|---|---|
| Exams with `sourceRefs` (official syllabus/portal citations) | **77 of 77** (79 refs total) |
| Exams with an honest `contentNote` | **77 of 77** |
| `syllabusStatus` distribution | VERIFIED 1 / PARTIAL 22 / UNVERIFIED 54 |

The catalog is honest about its own unverified syllabi. This is good practice, but it
also means **54 of 77 exams have explicitly unverified syllabus trees**.

### 3.5 Notes, resources and official documents

| Measure | Result (source data → DB rows after seed, rehearsal DB) |
|---|---|
| Distinct notes (canonical) | 65 → 1,801 rows (re-attached per topic) |
| Resource SOURCE entries (three arrays) | RESOURCES 45 + EXAM_RESOURCES 8 + OFFICIAL_DOCS 80 = **133 entries** (2 official docs also carry topic canonicals) |
| Resource DB rows persisted | **1,475** — `res_` topic-attached 1,389 + `resx_` exam-level 8 + `resd_` official-doc 78 |
| Seeder `resources` stat | **1,514 upsert OPERATIONS — not a row count** (reconciled exactly below) |
| Official document links (government portals) | 80 (2 carry canonical links) |
| Resource access types (DB rows) | FREE 1,434 / REGISTRATION 41 |
| Resource link-check states (DB rows, from `resource-verification.json`) | VERIFIED 1,411 / UNREACHABLE 64 |
| Source-level types | RESOURCES: ARTICLE 38 / STUDY_NOTES 4 / VIDEO 2 / TEXTBOOK_PDF 1; EXAM_RESOURCES: STUDY_NOTES 8; OFFICIAL_DOCS: OFFICIAL_SUBJECT_SYLLABUS 37 / OFFICIAL_PORTAL 28 / OFFICIAL_NOTICE 7 / OFFICIAL_SYLLABUS 4 / OFFICIAL_BULLETIN 4 |

**Reconciling 1,514 vs 1,475 (exact mechanism, measured with an instrumented copy of
the seeder run on a disposable DB):** the seeder's `stats.resources` counter
increments once per upsert **call**. Its exam-level resource blocks sit inside the
**per-stage** loop, so for multi-stage exams the same deterministic id
(`resx_<examSlug>_<urlhash>` / `resd_<examSlug>_<urlhash>`) is re-upserted once per
stage: 125 exam-level calls (weighted by stage count) collapse to 86 persisted rows.
Measured: **1,514 calls → 1,475 distinct ids → 39 duplicate calls, all `resx_`/`resd_`
ids of multi-stage exams** (upsc-cse: 4 stages, tnpsc-group-1/capf-ac/uppsc-pcs: 3,
ssc-cgl/ibps-po/sbi-po/rrb-ntpc/ctet/upsc-ifs/nda/cds/rbi-grade-b/rbi-assistant/
lic-aao/ugc-net/kpsc-kas/tnpsc-group-2-2a: 2). Arithmetic check: 1,389 topic-level
ops + 125 exam-level ops = 1,514; 1,389 + 86 = 1,475 rows; 125 − 86 = 39. The
upserts are idempotent and rewrite identical values (no data difference), so the
collapse is lossless. Every other entity's counter equals its persisted row count
exactly.

- Resources are **links out** to external material with link-check states — not copied
  third-party text. Official docs point at NTA/JEE-style `.nic.in` portals. Linking
  to a public page is not the same as reproducing its content; any future ingestion
  of linked material requires the per-source legal-basis check described in §5.1.
- 64 UNREACHABLE rows are an honest link-rot signal and a maintenance liability.

### 3.6 Missing information and unreliable content (explicit list)

1. **No real PYQ content anywhere.** The entire PYQ pipeline (import batches, hash
   dedup, review events) is implemented code with **zero rows** of real data.
2. **No academic content anywhere.** ACADEMIC-CATALOG-1 delivered schema + APIs +
   curator UI; the `Academic*` tables do not even exist on the configured DB, and no
   academic seed data exists in the repo.
3. **No language diversity.** 100% English questions; no Hindi/Tamil content exists
   despite language-governance scaffolding (CI-5) being merged.
4. **Syllabus verification is mostly absent** (54 UNVERIFIED, 22 PARTIAL, 1 VERIFIED).
5. **77 short explanations** (<30 chars) — flagged for expansion, not a defect.
6. **64 UNREACHABLE resource links** — needs a link-maintenance pass.
7. **Verification history for the bundled bank** rests on the in-repo authorship
   declaration ("author-verified"); there is no per-question reviewer identity or
   timestamp trail for the bundled originals (the fields exist for PYQ/academic rows
   only). This is a provenance gap the owner should acknowledge; independent
   ownership, contributor attribution and third-party originality have not been
   legally established by this audit (§3.2).
8. **Question-to-source traceability for originals is by design null** (`sourceRef`,
   `sourceUrl`, `answerKeyRef`, `year` are all empty for ORIGINAL rows) — acceptable
   for authored originals, but it means cross-checking against official answer keys
   only becomes possible once real PYQ ingestion starts.

---

## 4. Phase 3 — Real student journey readiness

Eligibility rules applied exactly as the code enforces them: practice draws only from
`verificationStatus = 'VERIFIED'` rows, and a topic needs at least
`PRACTICE_MIN_QUESTIONS = 4` of them. All counts below are **measured**.

| # | Journey | Technically implemented? | Servable today on configured DB? | Verdict |
|---|---|---|---|---|
| 1 | Browse the exam catalog | Yes (77-exam catalog ships in repo) | **No — DB has 0 exams** | BLOCKED (no content) |
| 2 | Choose an exam / topic | Yes | **No — DB has 0 topics** | BLOCKED (no content) |
| 3 | Start practice on a topic | Yes (VERIFIED-only, min-4 gate) | **No — 0 practice-ready topics** | BLOCKED (no content) |
| 4 | Complete a timed assessment | Yes (attempt lifecycle, autosave, timeout) | **No — no questions to attempt** | BLOCKED (no content) |
| 5 | Get score + explanations | Yes | **No — no attempts possible** | BLOCKED (no content) |
| 6 | Review mistakes | Yes (MistakeRecord pipeline) | **No — no attempts exist** | BLOCKED (no content) |
| 7 | Strengthen weak topics | Yes (TopicMastery / revision scheduling) | **No — no mastery data can form** | BLOCKED (no content) |
| 8 | Track learning progress | Yes | **No — nothing to track** | BLOCKED (no content) |

**Technically available but with no genuine content to serve (the honest gap list):**
every one of the eight journeys is fully implemented in code at `254ed4a` and none is
servable: the configured database contains zero content and zero users. The same holds
for the academic arm (schema not even migrated on the configured DB) and the PYQ arm
(zero pipeline rows). Additionally, **if** the bundled bank were seeded (§6.2 proves it
seeds cleanly and idempotently), journeys 1–6 would work for the READY subset — 1,473
of 1,992 topics — but journeys 7–8 would still have no real learner data until real
students use the system. Seeding is an owner-authorized operation and was **not**
performed.

---

## 5. Phase 4 — Content acquisition and fill plan (evidence-based, for owner authorization)

No content in this section exists yet; nothing below has been ingested. The plan
distinguishes rights classes and names concrete public sources. **No questions, answers
or sources have been fabricated — every listed source is a real, checkable public
origin.**

### 5.1 Rights classes (four-way, per the audit contract)

**Governing distinction: official publication ≠ permission to reproduce.** A document
being published by a government or exam authority — or merely hosted on a `.gov.in`
/ `.nic.in` server — does NOT by itself place it in the "publicly reusable" class.
Placement in any reuse-permitting class requires a **source-specific check** of the
publisher's terms, copyright notice, licence, or other documented legal basis,
recorded per source before any reproduction or ingestion. As of this audit **no
external source has been cleared**: the 80 official-doc links and 77 exam `sourceRefs`
are pointers and citations, not clearance evidence.

| Class | What it covers | Examples already referenced by the repo |
|---|---|---|
| **Publicly reusable** | Sources whose terms/licence affirmatively permit reuse — verified per source and recorded (e.g. open-licence government works) | **None cleared yet.** Candidate pool: official syllabi, bulletins, answer keys on `.nic.in`/`.gov.in` portals — each requires its own terms check before ingestion |
| **Licensed** | Material usable under a specific, documented licence agreement (to be negotiated): coaching-publisher question banks, textbook extracts | None present today |
| **Restricted** | Copyrighted material that must not be ingested: commercial question banks, newspaper archives, coaching PDFs circulating on Telegram/file-sharing sites | Must stay out of the pipeline; the hash-dedup + provenance fields exist precisely to reject these |
| **Unknown-rights** | Everything whose origin cannot be proven or whose reuse basis is not yet documented: pasted PYQ text from forums, OCR scans without a document reference — and, pending independent ownership/originality documentation, the bundled authored bank itself (§3.2) | Default class until a documented legal basis exists; treat as restricted until then |

### 5.2 Acquisition roadmap (priority order; each step is a future, separately-authorized milestone)

1. **Phase B — seed the authored bank (smallest unblock, owner-authorized operation).**
   The rehearsal proved the seeder is deterministic and idempotent (§6.2). Seeding the
   bundled bank would make journeys 1–6 live for 1,473 READY topics using content the
   repository declares as its own authored work — ownership and originality are not
   yet independently established or documented (§3.2), so rights documentation should
   accompany this step. Known consequence to accept: rows are 100% English and
   re-attach 347 originals across 77 exams (documented breadth-vs-depth gap).
2. **Phase C — real PYQ acquisition through the existing import pipeline.**
   Candidate sources, in preference order: (a) question papers + final answer keys
   published on authority portals (UPSC, SSC, RRB, NTA, state PSCs) — official
   publication makes them citable references, but it is NOT by itself a reproduction
   licence: each authority's copyright/terms page must be checked and a per-source
   legal basis recorded before any paper is ingested; (b) RTI-obtained papers where
   portals lack archives — same per-source basis requirement plus RTI-specific use
   constraints; (c) licensed publisher content only under signed agreements. Every
   import row enters as PYQ_UNVERIFIED with `pyqHash`, `sourceRef`/`sourceUrl`, batch
   id; only human curator review flips it to PYQ_VERIFIED. **AI must never
   auto-verify; the schema and routes already enforce this and were audited (§3.3).**
3. **Phase D — academic content acquisition.** Requires first migrating the configured
   DB to the current chain (baseline decision per §6.3) and owner-authorized ingestion
   of institution/paper/topic trees from public university sources (public syllabi,
   officially published question papers) — each source subject to the same per-source
   legal-basis check as Phase C (official publication ≠ reproduction permission,
   §5.1) — through `AcademicImportBatch`, all UNVERIFIED until human review.
4. **Phase E — verification operations & language.** Curator capacity plan for the
   review queue (human-only verification), syllabus-status upgrade drive for the 54
   UNVERIFIED exams using the same official sources, and Hindi/Tamil language targets
   only after an English pipeline is stable.
5. **Coverage targets (proposal, not measurement):** per-exam READY-topic floor of 60%,
   minimum 12 distinct verified questions per READY topic before student-facing GA.

### 5.3 Source & licence risk register (initial)

| Risk | Severity | Mitigation already in repo | Residual action needed |
|---|---|---|---|
| Third-party copyrighted PYQ text entering via import | High | hash dedup (`pyqHash`, `academicHash`), provenance fields, UNVERIFIED-by-default, human review gate | Curator SOP for rejecting unknown-rights material |
| Government/authority content reproduced without a documented per-source legal basis (citation alone is not clearance) | Medium | `sourceRef` / `sourceUrl` / `sourcePublisher` fields + per-exam `sourceRefs` | Record per-source terms/legal basis BEFORE ingestion; curator SOP rejects sources without a documented basis |
| Link rot (64 UNREACHABLE resources) | Low | resource-verification link-check JSON | Periodic re-check job |
| Bundled-bank verification rests on authorship declaration; ownership/originality not independently established | Low | in-repo provenance statement | Document ownership/contributor attribution; optional reviewer-signoff audit trail for originals |
| Legacy DB not under migration management (P3005) | High (ops) | CI gate proves chain correctness on fresh DBs | Baselining decision — rehearsed, documented, **not executed** (§6.3) |

---

## 6. Phase A safety rehearsal — evidence (disposable databases only)

All rehearsal artifacts lived in `/home/z/bean-work/rcr1-rehearsal/` and were **deleted
after evidence collection**. Nothing below touched the configured database.

### 6.1 R1 — Full migration chain on an empty disposable DB

- `bunx prisma migrate deploy` with `DATABASE_URL=file:.../rehearsal-empty.db`:
  **all 31 migrations applied successfully** (exit 0).
- CI-identical drift gate `bunx prisma migrate diff --from-url <db> --to-schema-datamodel
  prisma/schema.prisma --exit-code`: **"No difference detected."** (exit 0).
- All 9 `Academic*` tables created; `_prisma_migrations` tracked 31 rows.
- **Verdict: the migration chain is compatible and reproducible from empty state.**

### 6.2 R2 — Seed dry run (twice, on the same disposable DB)

- Run 1 and Run 2 both exited 0 with **identical stats** —
  categories 10, exams 77, stages 134, subjects 226, units 496, topics 1992,
  notes 1801, questions 9487, resource upsert operations 1,514 (→ 1,475 persisted
  rows; the 39-call delta is exam-level re-upserts across multi-stage exams — exact
  mechanism reconciled in §3.5), templates 263 — **idempotency proven**.
- Post-seed DB state (read-only inspection): `Question` = 9,487 rows, **all**
  `sourceType='ORIGINAL'`, **all** `verificationStatus='VERIFIED'`, **all**
  `language='English'`; PYQ rows 0; `pyqHash` non-null 0; `RiisheQuestion` 0;
  `AcademicQuestion` 0; `PyqImportBatch` 0; students 0; attempts 0.
- Practice-ready topics under the production rule (VERIFIED-only, min 4):
  **READY 1,473 / INSUFFICIENT 371 / EMPTY-or-unlinked 148** of 1,992 topics.
  Top READY exams: tnpsc-group-1 (44), upsc-cse (41), tnpsc-group-2-2a (41),
  wbpsc-wbcs (39), ssc-cgl (39), uppsc-pcs (37), ssc-cpo (36), mppsc-sse (36),
  kerala-psc-degree (36), rrb-ntpc (34).
- **Transparency note on the VERIFIED restriction:** the seeder's designed, documented
  behaviour automatically marks its own authored ORIGINAL bank rows VERIFIED — the
  **author-verified policy** of §3.3 (declaration-based, no reviewer identity), which
  is semantically distinct from human curator verification of imported PYQs and
  academic questions. The rehearsal exercised this behaviour **only inside the
  disposable database, which was deleted after evidence collection**; no VERIFIED row
  exists in the configured database or anywhere persistent. No AI-generated or
  imported content was marked VERIFIED at any point, anywhere — that content class can
  only reach VERIFIED through explicit human curator review.

### 6.3 R3 — Migration compatibility against a disposable copy of the legacy configured DB

- A byte-identical copy of the configured DB (`sha256 066b97…5120f` verified before
  use) was placed at `/home/z/bean-work/rcr1-rehearsal/legacy-copy.db` and
  `prisma migrate deploy` was run against **the copy**.
- Result: **exit 1, `P3005` — "The database schema is not empty"** — the exact,
  expected failure: the configured DB has tables but no `_prisma_migrations` history,
  so the chain cannot be applied without a baselining procedure
  (https://pris.ly/d/migrate-baseline).
- The failed attempt left the copy **byte-identical** (sha256 re-verified).
- Schema diff (copy → current schema): 31 missing table references (all CI-3..CI-7 and
  `Academic*` tables) plus column changes on `Attempt` and index additions.
- Documented remediation path (**requires separate owner authorization; NOT executed**):
  standard Prisma baselining on a copy, verify with the drift gate, then swap in.
- **Verdict: the configured DB is NOT directly migration-compatible; a baselining
  decision is a prerequisite for any future schema work on it.**

### 6.4 Cleanup

The entire `/home/z/bean-work/rcr1-rehearsal/` directory (empty-chain DB, seeded DB,
legacy copy) was deleted after evidence collection. No disposable artifact persists.

### 6.5 Configured-database integrity proof

| Check | Result |
|---|---|
| sha256 before all work | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |
| sha256 after all work (incl. rehearsal) | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |
| Verdict | **Byte-identical — untouched** |

---

## 7. Exact blockers preventing real student use (ordered)

1. **B-1 (absolute):** The configured database contains zero content of any kind —
   no exams, no topics, no questions, no users. Nothing can be browsed, practiced,
   attempted, scored, reviewed, or tracked.
2. **B-2:** The configured database predates the academic schema; `Academic*` and
   CI-3+ tables do not exist on it, and it is not under migration management
   (P3005 on `migrate deploy`). No academic or CI-3+ feature can run until a
   baselining + migrate path is authorized and executed.
3. **B-3:** The bundled authored bank (347 originals / 100 pools) is committed but
   **not seeded** — seeding is an owner-authorized operation that has not occurred.
4. **B-4:** Zero real PYQs ingested; the entire PYQ pipeline is empty of data.
5. **B-5:** Zero academic questions ingested; no academic seed data exists in the repo.
6. **B-6:** Syllabus verification is mostly unverified (54 UNVERIFIED / 22 PARTIAL /
   1 VERIFIED) — even where practice could run, catalog trustworthiness is incomplete.
7. **B-7:** Single-language content (100% English) — non-English student journeys are
   unservable.
8. **B-8:** No verification operations workforce/process in place yet for PYQ/academic
   review at any scale (fields and routes exist; no curation has occurred).

## 8. Explicit non-claims

- **No production readiness is claimed.** The application code is complete and CI-
  verified at `254ed4a`; the content layer is empty. "Works in CI" is not "ready for
  students".
- No content was ingested, seeded, verified, or deleted by this audit.
- No application code, UI, navigation, or schema was modified by this audit.
- The bundled bank's 347 originals are DECLARED by the repository to be its own
  authored content; the audit did not independently establish ownership, contributor
  attribution, or third-party originality, and makes no ownership or
  unrestricted-reuse claim (see §3.2 and §3.6 item 7).

## 9. What requires owner authorization next (STOP point)

This audit ends here. The following were deliberately **not** done and require
separate, explicit owner authorization:

1. Baselining + migrating the configured database (§6.3 remediation path).
2. Seeding the bundled authored bank into the configured database (Phase B, §5.2).
3. Real PYQ acquisition/ingestion through the import pipeline (Phase C).
4. Academic content ingestion (Phase D).
5. Any verification-state change on any row by any actor.

---

*Audit performed 2026-12-01 against `origin/main@254ed4a` and the configured runtime
database, read-only throughout. Rehearsal evidence in §6 was collected on disposable
databases that no longer exist.*
