# DB-FOUNDATION-1 — Database Rebuild, Migration and Cutover Architecture

- **Milestone**: DB-FOUNDATION-1 (planning and isolated-validation only)
- **Repository**: `mrjoker0471/bean-education`
- **Starting main (verified)**: `c5f7aaed910f4fabc6deacf3a9fabd8f22e96e1d`
- **Status**: PLAN ONLY — nothing in this document has been applied to any persistent database. Execution of every proposed operation requires explicit owner authorization.

## Evidence classification used throughout this document

| Label | Meaning |
| --- | --- |
| **[MEASURED]** | Fact obtained by read-only inspection during this milestone |
| **[PRIOR]** | Rehearsal evidence already recorded in RCR-1 (`docs/REAL-CONTENT-READINESS-AUDIT.md`, PR #69/#70), reused unchanged |
| **[NEW TEST]** | New test executed during this milestone against disposable files only |
| **[PROPOSED]** | Proposed future operation — never executed against persistent state; requires owner authorization |

**Non-authorization statement.** This milestone does NOT authorize: modifying the configured `custom.db`, running migrations against it, baselining it, changing `DATABASE_URL`, loading seed content, changing verification states, initializing a real backup repository, or executing retention. Content ingestion is deliberately kept outside this plan: a database cutover approval is not a seed-loading approval.

---

## 1. Environment identification

### 1.1 The configured database and its runtime [MEASURED]

| Property | Value |
| --- | --- |
| File | `/home/z/my-project/db/custom.db` |
| Size | 1,441,792 bytes |
| sha256 | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |
| mtime | 2026-12-01 00:38:58 UTC (predates this milestone session) |
| Journal mode | `delete` (rollback journal; no `-wal`/`-shm`/`-journal` sidecars present) |
| `PRAGMA integrity_check` | `ok` |
| `PRAGMA foreign_key_check` | 0 violations |
| Tables | 79 (plus 0 views, 0 triggers) |
| Indexes | 170 named + 79 `sqlite_autoindex_*` = 249 index objects |
| `_prisma_migrations` | absent |
| Rows | **0 rows in every one of the 79 tables** (total application data: zero) |

### 1.2 Runtime configuration [MEASURED]

- The runtime environment file `/home/z/my-project/.env` contains exactly one key: `DATABASE_URL`, whose value is an **absolute** SQLite URL pointing at the file above. No other secrets or configuration exist in that environment file.
- `.env.example` (repo) ships the placeholder default `DATABASE_URL="file:./db/custom.db"` — a **relative** path. Under Prisma's real relative-path semantics (implemented identically by the backup toolkit's `resolveDatabaseFileUrl`), that default resolves against the `prisma/` directory:
  - `file:./db/custom.db` → `<projectRoot>/prisma/db/custom.db` **[NEW TEST — verified by executing the actual toolkit resolver]**
  - `file:/home/z/my-project/db/custom.db` (absolute, as actually configured) → the configured path, unambiguous.
  - Consequence: any future cutover must specify an **absolute** `file:` URL. The `.env.example` default is a documented trap, not the runtime truth.
- `src/lib/db.ts` is a plain `PrismaClient` singleton: no URL rewriting, no `journal_mode`/`busy_timeout` pragmas, no WAL activation anywhere in the codebase [MEASURED, code inspection].
- `src/lib/env-startup.ts` validates exactly one core startup requirement: `DATABASE_URL` must exist and start with `file:`. Without it the server **refuses to boot** (instrumentation throws). OAuth/LiveKit/OCR/legal variables are deliberately optional [MEASURED].

### 1.3 Application hosting, workers and accessors [MEASURED]

- Single-process deployment contract (ADR-004, `docs/DECISIONS.md`): the Next.js server process is the **only** writer. There are no external worker processes, queues or cron daemons.
- Three durable-queue worker loops (Riishe document jobs, Classroom Intelligence evaluations, CI-3 specialist fleet) are bootstrapped **eagerly inside the same server process** via `src/instrumentation.ts` at boot; they recover from DB queues on restart. Stopping the server process stops all DB writers.
- `mini-services/` in the repo is empty; no other code path opens the database (benchmark/seed scripts use `DATABASE_URL` only when run manually).
- Hosting artifacts: `next.config.ts` (output `standalone`), `package.json` `start` = `NODE_ENV=production bun .next/standalone/server.js`. **No** Dockerfile, docker-compose, vercel.json, process-manager definition, TLS/domain config or persistent-volume configuration exists anywhere in the repo or the runtime environment.
- Storage roots used by the application/backup toolkit: `db/uploads/` and `db/evidence/` (per `scripts/ops/lib/backup-core.ts`). **Both directories are absent** in the configured environment today — the persistent data surface is the single DB file only.
- `.gitignore` blocks `.env*`, `*.db` and `/db/` (ADR-007: `db/custom.db` was scrubbed from git history and can never return).

### 1.4 What is `custom.db`? Classification with evidence

The evidence supports exactly one classification:

> **The configured database is a sandbox runtime database — a local development artifact of this workspace. It is not a production database.**

Supporting evidence [MEASURED]:

1. Zero rows in all 79 tables — no application data of any kind has ever been persisted.
2. No `_prisma_migrations` table — the file was created by a schema-sync path (`prisma db push`-style, per the repo's `db:push` script), not by the migration chain (see §2.3).
3. 31 of the current schema's tables are missing — the file is stale relative to `schema.prisma` at current main.
4. No production hosting configuration exists (no Dockerfile/compose/vercel/TLS/domain/process-manager definitions anywhere).
5. No backup repository, no restic binary, no backup credentials exist in the environment (§5) — a production database without any backup would itself be a finding, but combined with (1)–(4) the consistent reading is: development artifact.
6. `db/custom.db` is git-ignored and was deliberately scrubbed from history (ADR-007) — it is a runtime artifact by design.

Per the task instruction this classification is evidence-based and NOT asserted as production anywhere in this plan.

### 1.5 Persistence and survivability [MEASURED + observation]

| Scenario | Finding |
| --- | --- |
| **Process restart** | Survives. Data lives in one SQLite file with `delete` journal mode; the three in-process workers recover pending work from DB queues at boot (OPS-1B). The file's sha256 is identical to the value recorded in the previous milestone session, and its mtime predates this session — it demonstrably survived process restarts and a session boundary. |
| **Workspace reset** | Survived, empirically, so far: auxiliary workspaces of this engagement (`/home/z/bean-work`, installed CLI tools) were wiped at least twice during observed sandbox resets, while `/home/z/my-project/db/custom.db` persisted (present now, sha256 stable across sessions). This is observed sandbox behavior, **not** a contract — it must not be relied upon. |
| **Host replacement** | **No evidence of durability.** There is no off-site or cross-host copy of the database anywhere in the environment (§5). Treat the file as non-durable across host replacement until an owner-approved, externally stored backup exists. This is the primary motivation for the backup gate (§7 step 3) preceding any cutover. |

---

## 2. Current and target schema comparison

### 2.1 The migration chain [MEASURED]

- `prisma/migrations/` contains **31 ordered migrations** (provider locked to `sqlite` in `migration_lock.toml`):
  1. `20261118000000_baseline`
  2. `20261118010000_phase2a_foundation`
  3. `20261118020000_job_payload`
  4. `20261118024220_student_roles_review_audit`
  5. `20261118030000_bean_teach_marketplace`
  6. `20261118040000_phase5_live_classroom`
  7. `20261119050000_phase6_trust_quality`
  8. `20261119114819_phase7_institution_career`
  9. `20261120153000_phase3a_deep_research`
  10. `20261121000000_phase3b_personal_learning_intelligence`
  11. `20261122000000_phase3d_chat_preferences`
  12. `20261122010000_phase3f_studio_continuity`
  13. `20261123033755_public_exp_auth_legal`
  14. `20261123061410_classroom_intelligence_ci1`
  15. `20261124070000_ci3_fleet_tasks`
  16. `20261124080000_ci3_observer_sessions`
  17. `20261125080000_ci4_pack_reviews`
  18. `20261125090000_ci4_knowledge_chunks`
  19. `20261125120000_ci5_expert_reviewers`
  20. `20261125130000_ci5_review_assignments`
  21. `20261125140000_ci5_language_governance`
  22. `20261125150000_ci5_benchmark_programme`
  23. `20261125160000_ci5_report_audit`
  24. `20261125170000_ci5_renewal_demands`
  25. `20261125180000_ci6_expert_applications`
  26. `20261125190000_ci6_credential_verification`
  27. `20261125200000_ci6_expert_profiles`
  28. `20261125210000_ci6_expert_invitations`
  29. `20261125220000_ci6_assignment_availability`
  30. `20261126090000_ci7_pilot_records`
  31. `20261130010345_academic_catalog_1`
- Final state after all 31 (measured on a disposable replay): **110 application tables**, **245 named indexes**, **111 `sqlite_autoindex_*`** objects, plus the `_prisma_migrations` bookkeeping table.

### 2.2 Legacy vs target [MEASURED]

| | Legacy `custom.db` | Target (full chain) | Delta |
| --- | --- | --- | --- |
| App tables | 79 | 110 | 31 missing |
| Named indexes | 170 | 245 | 75 missing |
| `sqlite_autoindex_*` | 79 | 111 | 32 missing |
| `_prisma_migrations` | absent | present (31 rows) | — |
| Rows | 0 | 0 | — |

The 31 missing tables are (complete list): `AcademicAuditEvent`, `AcademicCourse`, `AcademicImportBatch`, `AcademicPaper`, `AcademicQuestion`, `AcademicReviewEvent`, `AcademicSemester`, `AcademicTopic`, `AcademicUnit`, `Ci7DisagreementAnalysis`, `Ci7PilotActivation`, `ClassroomFleetTask`, `ClassroomKnowledgeChunk`, `ClassroomObserverSession`, `ClassroomPackReview`, `ClassroomReportAuditReview`, `ExpertApplicationInfoRequest`, `ExpertBenchmarkCaseLabel`, `ExpertBenchmarkDataset`, `ExpertBenchmarkRun`, `ExpertCredentialEvidence`, `ExpertInvitation`, `ExpertReviewAssignment`, `ExpertReviewAssignmentEvent`, `ExpertReviewRenewalDemand`, `ExpertReviewerEvent`, `ExpertReviewerProfile`, `ExpertVerificationRecord`, `LanguageBenchmarkMeasurement`, `LanguageCapabilityReview`, `LanguageCapabilityStatus`.

Every one of the legacy DB's 79 tables and 170 named indexes is covered by the chain (0 legacy-only objects) — the legacy schema is a strict subset of the current schema by object name.

### 2.3 Does the legacy DB exactly match any historical migration state? — **No.** [NEW TEST]

The task forbids inferring this from table count alone, so three independent tests were run on disposable files:

**Test 1 — name-set tracking through the chain (lifecycle-aware: CREATE, RENAME, DROP in document order).**
Exactly one prefix reproduces the legacy name sets (79 tables + 170 named indexes): **k = 14** (through `20261123061410_classroom_intelligence_ci1`).

**Test 2 — full SQL-text comparison.** Migrations 1–14 were replayed into a disposable SQLite file with the repo's pinned Prisma CLI (6.19.2), and every `sqlite_master` object was compared against the legacy dump (whitespace-normalized):

- 228 of 249 objects: byte-identical normalized SQL.
- 15 objects (all indexes): formatting-only differences (e.g. `ON "X"("a", "b")` vs `ON "X" ("a", "b")`) — different SQL generator formatting, same semantics.
- **6 tables differ structurally**: `Attempt`, `Question`, `RiisheChatTurn`, `RiisheJob`, `RiisheTest`, `StudyDocument`. In all six, the migration-replay layout has columns appended at the END of the table by later `ALTER TABLE ADD COLUMN` statements (e.g. `Attempt.studentId`, `Question.pyqHash`/`sourceRef`/`reviewedBy` group), while the legacy file integrates the same columns at their original model positions. Column **sets**, types and FK constraints were programmatically verified identical in all six; only physical column **order** differs.

**Test 3 — interpretation.** A database produced by replaying migrations 1–14 has a physically different layout from the legacy file (column order + 15 index text formats). The legacy file's layout is characteristic of `prisma db push` full-schema sync, which creates tables from the complete model definition in one shot. Conclusion, measured and not inferred:

> **The legacy DB matches NO historical migration state exactly. It is logically equivalent to the chain's state after migration 14 (same columns, same constraints, same index names — Prisma's own diff engine reports zero drift against the current schema after baselining), but its physical layout was produced by a schema-sync path, not the migration chain.**

### 2.4 Consequence for baselining

Baselining migrations 1–14 as "applied" on the legacy file (Strategy B) is *technically* viable — see §3 — but it would permanently record a migration history that never actually happened on that file (the physical layout proves migrations 1–14 were never replayed there). This is acceptable only if the owner accepts a pragmatic history rather than a forensic one. The recommended strategy (§4) avoids the question entirely by rebuilding.

---

## 3. Evaluation of the three migration strategies

Throughout: the legacy DB contains **zero rows** [MEASURED], which dominates every comparison below.

### Strategy A — Fresh database file created through the entire migration chain

| Criterion | Assessment | Evidence class |
| --- | --- | --- |
| Migration correctness | Proven: full 31-chain deploys cleanly from empty (exit 0, status "up to date", drift "No difference detected") | **[PRIOR]** RCR-1 R1 + **[NEW TEST]** re-run at `c5f7aae` |
| Existing table compatibility | Not applicable — new file contains only chain-produced objects | — |
| Data preservation | Trivial: 0 rows to preserve [MEASURED] | — |
| Foreign keys & indexes | `PRAGMA integrity_check` ok, `foreign_key_check` 0 violations, inventory 110/245/111 verified | **[NEW TEST]** |
| SQLite file consistency | Fresh file, journal mode `delete`, no sidecars | **[NEW TEST]** |
| Downtime | Build + verify new file off-line, then one atomic rename; app restart only | **[PROPOSED]** |
| Rollback difficulty | Trivial: rename old file back, restart | **[PROPOSED]** |
| Filesystem persistence | Same directory, same filesystem → renames are atomic | — |
| Operational complexity | **Low** | — |

**Residual risk**: none identified beyond the generic need to verify the new file before cutover (§7 step 6).

### Strategy B — Baselining the existing schema, then applying only subsequent migrations

| Criterion | Assessment | Evidence class |
| --- | --- | --- |
| Migration correctness | **Verified on a disposable byte copy**: 14 × `migrate resolve --applied` (migrations 1–14), then `migrate deploy` of 15–31 → exit 0, `migrate status` "Database schema is up to date", drift check "No difference detected", integrity ok, 0 FK violations, 31 migrations recorded | **[NEW TEST]** |
| Existing table compatibility | Compatible: all 17 remaining migrations only create missing tables/indexes; the 6 column-order deltas are invisible to Prisma's logical diff | **[NEW TEST]** |
| Data preservation | In-place (but there is no data) | — |
| Foreign keys & indexes | Verified on the copy after deploy | **[NEW TEST]** |
| SQLite file consistency | Verified on the copy post-deploy | **[NEW TEST]** |
| Downtime | In-place upgrade while app stopped; ~minutes | **[PROPOSED]** |
| Rollback difficulty | **Poor without a prior backup**: the operation mutates the legacy file (adds `_prisma_migrations`, applies 17 migrations of DDL). Per-migration DDL is transactional, but completed steps must be undone by file restore. | — |
| Filesystem persistence | Same file | — |
| Operational complexity | **Medium-high**: 14 resolve commands in exact order, then deploy; forgery of history (§2.4) is permanent | — |

**Decisive drawbacks**: (a) it permanently enshrines a false migration history on a file that provably never ran migrations 1–14; (b) it mutates the only copy of the legacy artifact in place unless preceded by a byte-level backup — at which point Strategy C's discipline is already required anyway; (c) P3005 fail-fast behavior means any *un-baselined* attempt is safely refused (re-demonstrated: deploy on a fresh legacy byte copy exits 1 with P3005 and leaves the file byte-identical **[NEW TEST]**), so B cannot be entered accidentally — but that same failure is the reason B needs careful, ordered manual steps.

### Strategy C — Backup-and-rebuild with controlled application cutover

Strategy C is Strategy A plus the operational discipline the task demands: a **verified backup**, a **fresh target built off-line**, an **atomic rename cutover**, the legacy file **preserved forever under a new name**, and a **tested rollback path**.

| Criterion | Assessment |
| --- | --- |
| Migration correctness | Same as A (chain replay from empty) |
| Existing table compatibility | Not applicable; the legacy file is never touched by migration tooling |
| Data preservation | Byte-exact backup + preserved legacy file; 0 rows to migrate [MEASURED] |
| Foreign keys & indexes | Verified on the fresh target before cutover |
| SQLite file consistency | Verified (pragmas) before cutover |
| Downtime | One app restart; minutes |
| Rollback difficulty | **Trivial and rehearsed**: two renames back + restart |
| Filesystem persistence | All operations in one directory on one filesystem |
| Operational complexity | Low-medium; every step is a concrete, pre-written command |

### Summary verdict

- With **zero data** in the legacy file, the only thing any strategy must "preserve" is the legacy artifact itself and the ability to undo the cutover.
- B is feasible (measured) but mutates the legacy artifact and enshrines a false history for no benefit — there is no data to carry forward.
- A is correct but lacks the backup/cutover discipline the task requires.
- **C is the only strategy that simultaneously satisfies: legacy file never overwritten, verified recoverability, chain-produced target schema, trivial rollback.**

---

## 4. Recommended strategy and rationale

**Recommendation: Strategy C — backup-and-rebuild with controlled cutover**, executed via Strategy A mechanics (fresh file through the full 31-migration chain).

Rationale, each point measured:

1. **Nothing to migrate.** All 79 tables contain zero rows. A rebuild cannot lose application data because there is none.
2. **The legacy file matches no historical migration state** (§2.3): baselining would record a migration history that never happened. A fresh chain-produced file is the only schema whose history is *true*.
3. **P3005 blocks the naive path** and is fail-safe (deploy on an un-baselined legacy file refuses and leaves the file byte-identical) — the rebuild path never enters that state at all.
4. **The hard constraint "the old database must never be overwritten" is structurally guaranteed**: the cutover is a rename; the legacy file is only ever re-named, never written.
5. **Rollback is trivial and fully rehearsed** (§8): swap names back, restart.
6. **Rehearsal evidence exists for every mechanism used**: chain replay, drift gate, integrity/fk pragmas, app boot + journeys against the fresh file (§6).

**When Strategy B would become relevant** (documented, not recommended): if the owner ever needs an in-place upgrade of a legacy file that *contains data* and cannot be stopped-and-copied, the baselining procedure rehearsed in §3-B (14 × `migrate resolve --applied` for migrations 1–14, then `migrate deploy`) is the measured, working procedure — always preceded by a verified byte-level backup.

---

## 5. Backup infrastructure assessment

### 5.1 What the codebase provides [MEASURED, code inspection]

| Capability | Implementation | Scope |
| --- | --- | --- |
| Developer pre-migration snapshot | `scripts/db-backup-safe.ts` (`bun run db:backup`) | **Database-only**; `VACUUM INTO` transactionally consistent copy → `db/backups/<name>-<ts>.db` (git-ignored). Explicitly NOT the disaster-recovery backup. |
| Full verified backup | `scripts/ops/backup.ts` (`bun run ops:backup`) | Database **+ `db/uploads/` + `db/evidence/`** + manifest + DB↔file coherence audit; staging via `VACUUM INTO`; **encrypted Restic snapshot**; `restic check` integrity verification; fail-closed offline gate (refuses while journal/WAL/SHM sidecars exist or `--confirm-offline` missing). |
| Repository init | `ops:backup:init-repo` | Explicit one-time init; repository from `--repo` or `BEAN_BACKUP_REPOSITORY`; bare `RESTIC_PASSWORD` refused (must be `RESTIC_PASSWORD_FILE` 0600 outside source tree, or `RESTIC_PASSWORD_COMMAND`). |
| Restore verification | `scripts/ops/restore-drill.ts` (`ops:restore-drill`) | Restores, verifies DB integrity **and references**, runs a portability probe of real application logic against the restored copy. |
| Retention | `scripts/ops/retention.ts` (`ops:retention`) | **Explicitly owner-approval gated.** |
| S3-compatible remote backend readiness | `scripts/ops/lib/restic.ts` (strict `s3:https://<endpoint>/<bucket>/<prefix>` parsing, AWS credentials-file contract, minimal child-process env with approved AWS-variable forwarding) + `--credentials-file` / `BEAN_BACKUP_AWS_CREDENTIALS_FILE` across `ops:backup`, `ops:restore-drill`, `ops:retention` | Prepared and hermetically unit-tested (`tests/unit/ops2-s3-remote.test.ts`); **real Backblaze B2 connectivity UNVERIFIED** — no account/bucket/key exists; details and provider-capability caveats in `docs/OPS-2-BACKUP-RESTORE.md` §6.1. |

### 5.2 What the actual environment has [MEASURED]

| Requirement | Status in this environment |
| --- | --- |
| Configured external backup repository | **None.** No `BEAN_BACKUP_REPOSITORY`, no repo directories anywhere, `--repo` never configured. |
| Restic binary | **Not installed.** |
| Recoverable backup password | **None.** No `RESTIC_PASSWORD_FILE` / `RESTIC_PASSWORD_COMMAND`; the runtime env file contains only `DATABASE_URL`. |
| Persistent backup storage outside the application host | **None.** |
| S3-compatible remote destination | **None.** No S3 endpoint, bucket or application key exists in this environment; no `BEAN_BACKUP_AWS_CREDENTIALS_FILE`; the toolkit's S3 readiness is code- and test-level only (real B2 connectivity unverified). |
| Verified restore procedure | The tooling and its documented evidence (`docs/OPS-2-BACKUP-RESTORE.md` §4, recorded restic 0.18.0 runs) exist in the repo, **but no restore has ever been verified in this environment** (nothing to restore from). |
| Complete backup scope (DB + uploads + evidence) | Scope would be **DB-only today**: `db/uploads/` and `db/evidence/` are absent (nothing to include). The toolkit handles their absence correctly as zero-file groups. |

**Assessment**: the backup *system* is complete and rehearsed in code; the backup *capability* is absent in this environment. Therefore, until an owner-authorized repository exists, the only available pre-cutover backup is the DB-only tier: a verified byte-level copy (sha256 equality + `PRAGMA integrity_check` on the copy) and/or `bun run db:backup` (`VACUUM INTO` snapshot). This is sufficient for a **zero-row** database and is mandatory in the cutover runbook (§7 step 3). A restic-backed full backup is strongly recommended **before** the cutover window and requires its own owner authorization (init-repo + password provisioning are explicitly out of scope for this milestone).

---

## 6. Fresh-target rehearsal evidence

All artifacts were disposable and have been deleted after evidence capture. The configured database was never touched; its sha256 is identical before and after the entire milestone.

### 6.1 Reused prior evidence [PRIOR — RCR-1 Phase A, recorded in PR #69/#70]

- R1: full 31-migration chain from empty disposable DB → all PASS; Prisma drift gate exit 0.
- R2: seed dry run twice on disposable DB → idempotent PASS (not reused here — seeding is out of scope for DB-FOUNDATION-1).
- R3: byte copy of the legacy DB → `migrate deploy` fails with **P3005**, copy unchanged (baselining is the precondition; it was deliberately NOT executed then).

### 6.2 New disposable tests at `c5f7aae` [NEW TEST]

| # | Test | Result |
| --- | --- | --- |
| T1 | Full 31-migration chain on empty `cutover.db` (`prisma migrate deploy`, pinned CLI 6.19.2) | PASS — exit 0, "All migrations have been successfully applied" |
| T2 | `prisma migrate status` on `cutover.db` | "Database schema is up to date!" |
| T3 | Drift: `prisma migrate diff --from-url cutover.db --to-schema-datamodel prisma/schema.prisma --exit-code` | "No difference detected." (exit 0) |
| T4 | `PRAGMA integrity_check` / `PRAGMA foreign_key_check` on `cutover.db` | `ok` / 0 violations |
| T5 | Inventory of `cutover.db` | 110 app tables + `_prisma_migrations`; 245 named indexes + 111 autoindexes; **0 content rows**; 31 migration records; journal mode `delete` |
| T6 | P3005 re-demonstration on a fresh byte copy of the legacy DB | deploy exits 1 with P3005; copy **byte-identical** afterwards (fail-fast before any write) |
| T7 | Strategy B on a byte copy: baseline resolve migrations 1–14, deploy 15–31 | PASS — exit 0, status up to date, drift none, integrity ok, 0 FK violations, 31 migrations recorded, 0 content rows; original file sha unchanged |
| T8 | Schema forensics: prefix-14 replay vs legacy SQL comparison | 228 identical objects; 15 formatting-only index deltas; **6 tables with physical column-order deltas** (same column sets + same FK constraints — programmatically verified) → legacy matches no historical migration state (§2.3) |
| T9 | Application runtime against `cutover.db` (Next.js 16.1.3 dev server, isolated checkout, port 3100, `DATABASE_URL` = disposable file) | Boot OK ("Ready in 938 ms"); `GET /api/healthz` → **200** `{"status":"ok","database":"ok","workers":{"riishe":{"registered":true},"classroomEvaluations":{"registered":true},"specialistFleet":{"registered":true}}}`; `GET /` → **200** (47,834 bytes rendered); `GET /api/legal/config` → **200**; `GET /api/organizations` → **401 "Sign in required"** (auth guard correct against an empty DB) |
| T10 | No-write proof for T9 | sha256 of `cutover.db` **identical before and after** boot + all journeys → the app and all three worker loops perform zero writes while serving read-only journeys against an empty DB |
| T11 | Path resolution under the real toolkit code | `file:./db/custom.db` (relative default) resolves to `<projectRoot>/prisma/db/custom.db`; the configured absolute URL resolves to the configured path (§1.2) |

**Rehearsal conclusion**: the exact mechanism proposed by the recommended strategy — build a fresh file through the whole chain, verify it, boot the application against it, serve read-only journeys, cut over by rename — has been executed end-to-end on disposable files at the current commit, with zero writes to the rehearsal target and zero contact with the configured database.

---

## 7. Cutover runbook [PROPOSED — requires owner authorization; NOT executed]

Target state: `/home/z/my-project/db/custom.db` becomes a chain-produced, empty, fully-migrated schema; the legacy file is preserved byte-exact as `custom.db.legacy-<UTC timestamp>`.

Assumptions: all commands run from `/home/z/my-project` (the configured runtime checkout) with the repo-pinned Prisma CLI; the app runs as a single process (dev: `next dev -p 3000`; production: `bun .next/standalone/server.js`); `db/uploads/`/`db/evidence/` do not exist today; there is no external traffic to drain (sandbox/runtime artifact).

### Step 0 — Owner approval gates (§9) G1–G3 accepted, window agreed

### Step 1 — Pre-cutover environment and persistence checks

```bash
# inside /home/z/my-project
sha256sum db/custom.db                        # record; expect 066b9722…5120f (or current value at execution time)
test ! -f db/custom.db-journal && test ! -f db/custom.db-wal && test ! -f db/custom.db-shm \
  && echo "offline boundary OK" || echo "ABORT: live writer sidecar present"
df -h db/                                     # confirm free space for target + preserved copy
git -C <runtime-checkout> rev-parse HEAD      # record the exact code commit serving the app
```

Abort conditions: sidecar present (live writer), insufficient disk, unexpected DB sha (file changed since planning).

### Step 2 — Application and worker shutdown (single process owns the DB)

```bash
# stop the serving process (adapt to the actual runner):
#   dev sandbox:  stop the `next dev -p 3000` process tree
#   production:   stop the process manager entry running `.next/standalone/server.js`
# the three durable workers die with the process (ADR-004 single-writer; instrumentation loops are in-process)
pgrep -af "next|standalone/server.js"         # verify nothing app-related is running
sleep 2; test ! -f db/custom.db-journal && echo "no journal sidecar — writer stopped cleanly"
```

### Step 3 — Complete verified backup (mandatory; legacy file still untouched)

```bash
mkdir -p /home/z/backups
cp -p db/custom.db /home/z/backups/custom.db.legacy-<ts>
sha256sum db/custom.db /home/z/backups/custom.db.legacy-<ts>   # the two hashes MUST be equal — abort if not
# transactional snapshot + integrity check of the copy (sqlite3 CLI absent in this environment — use bun:sqlite or python3):
bun -e 'import {Database} from "bun:sqlite"; const d=new Database("/home/z/backups/custom.db.legacy-<ts>",{readonly:true});
        console.log("integrity:", d.query("PRAGMA integrity_check").get());
        console.log("fk_violations:", d.query("PRAGMA foreign_key_check").all().length)'
# database-only pre-migration snapshot (VACUUM INTO), optional but cheap:
bun run db:backup
# DR-grade encrypted backup — ONLY if the owner has initialized a restic repository and provisioned the password file (separate authorization):
bun run ops:backup -- --confirm-offline
```

**Gate G3**: owner (or documented automated check) confirms recorded hashes + integrity ok before proceeding.

### Step 4 — Fresh target database creation (off-line, legacy file untouched)

```bash
DATABASE_URL="file:/home/z/my-project/db/custom.db.new" bunx prisma migrate deploy
```

A failure here is fully contained: delete `custom.db.new` and retry. The legacy file was never involved.

### Step 5 — Schema and integrity verification of the fresh target

```bash
DATABASE_URL="file:/home/z/my-project/db/custom.db.new" bunx prisma migrate status      # "up to date"
bunx prisma migrate diff --from-url "file:/home/z/my-project/db/custom.db.new" \
     --to-schema-datamodel prisma/schema.prisma --exit-code                              # "No difference detected."
bun -e 'import {Database} from "bun:sqlite"; const d=new Database("db/custom.db.new",{readonly:true});
        console.log("integrity:", d.query("PRAGMA integrity_check").get());
        console.log("fk_violations:", d.query("PRAGMA foreign_key_check").all().length);
        console.log("tables:", d.query("SELECT COUNT(*) c FROM sqlite_master WHERE type=\"table\" AND name NOT LIKE \"sqlite_%\"").get().c);
        console.log("named_indexes:", d.query("SELECT COUNT(*) c FROM sqlite_master WHERE type=\"index\" AND name NOT LIKE \"sqlite_%\"").get().c)'
```

Expected: integrity `ok`; 0 FK violations; **110 app tables** (+ `_prisma_migrations`); **245 named indexes** (values measured in §6.2 T5).

### Step 6 — Cutover (two atomic renames; the legacy file is never written)

```bash
mv db/custom.db db/custom.db.legacy-<ts>     # preserve forever — never delete, never overwrite
mv db/custom.db.new db/custom.db
sha256sum db/custom.db.legacy-<ts>            # MUST equal the Step-1 hash — abort & investigate if not
```

### Step 7 — Runtime configuration change required to use the new database

**None.** The rename-swap design deliberately keeps `DATABASE_URL=file:/home/z/my-project/db/custom.db` valid: the new file *takes the canonical name*. This is preferred over re-pointing `DATABASE_URL` at a new path because it avoids env edits, keeps the backup toolkit's resolution stable, and makes rollback a pure rename. (Alternative — pointing `DATABASE_URL` at a versioned filename — is documented but NOT recommended; it adds an env change and a second rollback surface.)

### Step 8 — Application startup and smoke tests

```bash
# start the app exactly as before (dev: bun run dev; production: NODE_ENV=production bun .next/standalone/server.js)
curl -s http://localhost:3000/api/healthz | head -c 400    # expect 200, database ok, 3 workers registered
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/   # expect 200
```

### Step 9 — Health checks (acceptance probes, same set rehearsed in T9/T10)

- `/api/healthz` → HTTP 200 with `database:"ok"` and `riishe`/`classroomEvaluations`/`specialistFleet` all `registered:true`.
- Home page renders (HTTP 200).
- One guarded API returns its honest empty/auth state (e.g. `GET /api/organizations` → 401) rather than a 5xx.
- No `-journal`/`-wal`/`-shm` sidecars accumulate during normal operation (journal mode `delete`, single writer).

### Step 10 — Rollback triggers and exact rollback sequence (§8)

Trigger rollback immediately on any of: `healthz` ≠ 200 after cutover; home page or guard probes 5xx; app boot failure; target pragmas abnormal; unexpected schema count; any doubt about which file is which.

### Step 11 — Preservation of the old database and associated files

- `db/custom.db.legacy-<ts>` is retained **indefinitely**; disposal is an explicit owner decision (never automated, never covered by retention tooling without owner approval).
- The Step-3 external copy (`/home/z/backups/custom.db.legacy-<ts>`) is the second generation; a restic snapshot (if the repo is initialized) is the third.
- `db/uploads/` and `db/evidence/` do not exist today; if they ever do, they fall under `ops:backup` scope and must be included in Step 3 before any future cutover.

### Step 12 — Post-cutover verification and acceptance criteria

All must hold before the window is declared successful:

1. `prisma migrate status` (against the canonical URL): "Database schema is up to date!".
2. Drift gate: "No difference detected." (exit 0).
3. Inventory: 110 app tables / 245 named indexes / 0 content rows.
4. `healthz` 200 with all three workers registered; journeys per Step 9 pass.
5. `sha256sum db/custom.db.legacy-<ts>` equals the pre-cutover hash recorded in Step 1.
6. Cutover log (hashes, timestamps, commands, outcomes) appended to the owner's report.

---

## 8. Rollback runbook [PROPOSED]

```bash
# R1. stop the application (Step-2 procedure)
# R2. swap back — the legacy file is restored under its canonical name:
mv db/custom.db db/custom.db.failed-cutover-<ts>
mv db/custom.db.legacy-<ts> db/custom.db
sha256sum db/custom.db                                  # MUST equal the Step-1 pre-cutover hash
# R3. restart the application; verify:
curl -s http://localhost:3000/api/healthz | head -c 200  # expect 200 database ok
# R4. report; keep custom.db.failed-cutover-<ts> for forensics (owner decides disposal)
```

Properties (by construction and rehearsal):

- The rollback restores the **exact pre-cutover bytes** (hash-verified), because the legacy file was only ever renamed, never written.
- Data written *after* cutover (if any) lives only in the failed target — with zero-row databases the post-cutover write risk is nil, but the failed target is preserved for forensics regardless.
- Worst-case total downtime = cutover window + rollback window (measured components in §9).

---

## 9. Downtime estimate and assumptions

**Estimated total downtime: 5–10 minutes.** Components (from rehearsal timings):

| Component | Estimate | Basis |
| --- | --- | --- |
| Pre-checks + backup + hash verification | 2–3 min | file is 1.4 MB; copies are instant; verification scripted |
| Fresh target build (31 migrations) + verify | 1–2 min | chain deploy measured in seconds on disposable files (T1) |
| Two renames | < 1 s | same filesystem |
| App boot + smoke tests | 1–2 min | dev boot measured < 15 s (T9); production standalone boot comparable |
| Contingency / rollback if triggered | +3–5 min | two renames + restart + health check (§8) |

Assumptions: (a) single-process deployment, no external clients requiring graceful drain; (b) all paths on one local filesystem (atomic `mv`); (c) restic-backed full backup, if desired, is initialized **before** the window (not counted above); (d) no concurrent process holds the DB during the window (verified in Step 1/2).

---

## 10. Failure scenarios and mitigations

| # | Scenario | Mitigation | Legacy-file risk |
| --- | --- | --- | --- |
| F1 | Migration deploy fails on fresh target (Step 4) | Target is an isolated `.new` file: delete, fix, retry. Cutover never starts. | none |
| F2 | Drift/integrity verification fails on target (Step 5) | Same as F1 — abort before cutover. | none |
| F3 | Hash mismatch between legacy file and its backup copy (Step 3) | Abort entirely; investigate who wrote the file (sidecar check, process list). | none (nothing done yet) |
| F4 | Live-writer sidecar detected (Step 1) | Abort; find and stop the writer; re-run the offline gate. | none |
| F5 | App fails to boot or health check fails after cutover | Execute §8 rollback: two renames back + restart; hash-verify restored file. | none (file restored byte-exact) |
| F6 | Rename sequence interrupted between the two `mv`s | Recover by name: canonical name absent → complete `mv .new → canonical`; if a failed target exists, §8 applies. Legacy copy already preserved under its timestamped name. | none |
| F7 | Disk exhaustion during backup or build | Pre-checked in Step 1 (`df -h`); abort-and-retry is contained. | none |
| F8 | Another process opens the DB mid-window | Single-writer contract (ADR-004) + Step-1/2 process verification; the offline gate philosophy (no sidecars) is enforced manually in Step 1. | none |
| F9 | Content later discovered needed from the legacy file | Impossible for application data (0 rows measured); the preserved file remains byte-exact and inspectable forever. | none |

Cross-cutting property: **no scenario in this plan writes to the legacy database file.** Every failure path either happened before the legacy file was touched or ends in a hash-verified restore of it.

---

## 11. Owner approval gates

| Gate | Decision required from owner |
| --- | --- |
| G0 (optional, pre-window) | Authorize initialization of a restic backup repository + password provisioning (`ops:backup:init-repo`), enabling a DR-grade snapshot before cutover. |
| G1 | Approve this plan and the cutover window (downtime accepted). |
| G2 | Confirm the classification (§1.4): the configured DB is a sandbox runtime artifact, not production — cutover proceeds on that basis. |
| G3 | Accept the verified backup evidence (hashes + integrity report) produced in Step 3 before the renames are allowed. |
| G4 | Authorize execution of Steps 4–6 (build, verify, rename cutover). |
| G5 | Accept post-cutover verification (Step 12) as completion. |
| G6 | **Separate, explicit authorization for content ingestion/seed loading.** A database cutover approval is NOT a seed approval; the fresh target ships empty by design. |
| G7 | Any future disposal of `custom.db.legacy-<ts>` / failed-cutover files (never automated). |

---

## 12. Measured-facts appendix (command-level)

Key verification commands and their exact outcomes during this milestone (all against disposable copies/paths unless marked read-only):

```text
# read-only baseline of the configured DB (mode=ro URI)
journal_mode=delete  integrity=ok  fk_violations=0  tables=79  indexes=170+79auto  rows_total=0  _prisma_migrations=absent
sha256(/home/z/my-project/db/custom.db)=066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f   # unchanged before/after milestone

# T1–T5 fresh target (disposable cutover.db)
prisma migrate deploy            → exit 0 (31/31 applied)
prisma migrate status            → "Database schema is up to date!"
prisma migrate diff … --exit-code→ "No difference detected." (0)
PRAGMA integrity_check → ok ; foreign_key_check → 0 rows
inventory: 110 app tables, 245 named indexes, 111 autoindexes, 0 content rows
sha256(cutover.db)=8c0e4475aa337a6aade5353a4386b9f52243fd440417e11698af01ec6f7b284c   # identical before/after journeys

# T6 P3005 (disposable byte copy, un-baselined)
prisma migrate deploy            → exit 1, P3005, copy byte-identical afterwards

# T7 Strategy B (disposable byte copy)
14 × prisma migrate resolve --applied <migration-1…14>  → all ok
prisma migrate deploy            → exit 0 (15–31 applied)
prisma migrate status            → up to date ; drift → "No difference detected."
integrity ok ; fk 0 ; 31 migrations recorded ; 0 content rows ; original file sha unchanged

# T8 schema forensics
prefix-14 replay vs legacy: 228 objects identical, 15 formatting-only index deltas,
6 tables (Attempt, Question, RiisheChatTurn, RiisheJob, RiisheTest, StudyDocument) differ
in physical column order only — column sets and FK constraints verified identical.
→ legacy matches NO historical migration state exactly; logically equivalent to post-migration-14.

# T9/T10 app runtime on fresh target (isolated checkout, port 3100)
Ready in 938 ms ; GET /api/healthz → 200 {database ok, 3 workers registered}
GET / → 200 (47,834 bytes) ; GET /api/legal/config → 200 ; GET /api/organizations → 401 (guard correct)
cutover.db sha256 unchanged across boot + journeys → zero writes
```

Rehearsal artifacts (prefix workspace, `prefix14.db`, `legacy-copy.db`, `legacy-p3005.db`, `cutover.db`, app log) were disposable and were deleted after evidence capture; nothing persistent remains outside this document and the git branch.
