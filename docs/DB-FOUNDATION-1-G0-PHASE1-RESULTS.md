# DB-FOUNDATION-1 G0 PHASE 1 — Local Backup Capability + Disposable Restore Verification

**Status:** LOCAL VERIFICATION COMPLETE — publication lifecycle PENDING (PR open for owner review; the overall DB-FOUNDATION-1 / G0 off-host objective remains PENDING until the real off-host repository has been initialized, backed up and independently restored).

**Milestone id:** `db-foundation-1-g0-phase1`
**Repository:** `mrjoker0471/bean-education`
**Starting main:** `acfb2ea947afc7dfb536f35b9c38337fcfe5f12c` (live-verified via `git ls-remote` before and after the work)
**Final main:** `acfb2ea947afc7dfb536f35b9c38337fcfe5f12c` — unchanged; main was never pushed to
**Evidence class:** every claim below is a [MEASURED] result produced in the actual environment during this phase, or a [CODE-VERIFIED] property read from the repository code at the recorded SHAs. Nothing is inferred.

---

## 1. Scope honesty

This phase authorized **only** local Restic dependency setup and disposable local verification. It did NOT authorize and did NOT perform: cloud account/bucket creation, credential creation, real Restic repository initialization, any real (cloud) backup, any modification of the configured database, migrations or baselining, `DATABASE_URL` changes, seeding, verification-status changes, retention, or database cutover. See §9.

Pre-phase context reused from the completed G0 preflight (not re-audited): live main reconciliation, 48-branch synchronization state, destination-option research and the G0 decision list (D1–D9) recorded in the G0 preflight deliverable of 2026-12-01.

## 2. Reconciliation performed before implementation

- Fresh `git fetch origin --prune` → live `origin/main` = `acfb2ea947afc7dfb536f35b9c38337fcfe5f12c` — identical to the owner-stated starting SHA [MEASURED].
- Branch synchronization re-verified: `scripts/branch-health.mjs` → 48 branches, 48 IN SYNC, 0 ahead-only, 0 divergent, 0 unprovable [MEASURED].
- `docs/DB-FOUNDATION-1-PLAN.md` (PR #71) and `docs/OPS-2-BACKUP-RESTORE.md` confirmed present on main [MEASURED].
- Working tree clean; no pre-existing closeout branch or PR existed on the remote (checked via `git ls-remote` + PR list) [MEASURED].

## 3. Restic 0.18.0 host dependency

| Item | Recorded evidence |
|---|---|
| Version installed | `restic 0.18.0 compiled with go1.24.1 on linux/amd64` — exactly the toolkit's `RESTIC_TESTED_VERSION` (0.18.0; supported floor 0.17.0 per `scripts/ops/lib/restic.ts`) [MEASURED + CODE-VERIFIED] |
| Download source | Official restic GitHub release only: `https://github.com/restic/restic/releases/download/v0.18.0/restic_0.18.0_linux_amd64.bz2` plus the release's published `SHA256SUMS` (asset-name mismatch on the first guess was resolved via the authenticated GitHub API before any verification step) [MEASURED] |
| Official checksum verification | `98f6dd8bf5b59058d04bfd8dab58e196cc2a680666ccee90275a3b722374438e  restic_0.18.0_linux_amd64.bz2` — `sha256sum -c` against the published `SHA256SUMS` → **OK** (byte-for-byte match). Work would have stopped here on any mismatch [MEASURED] |
| Installed binary SHA256 | `a77b8f59af4da23256edf1f768bc363c224b259082da8f6cc7fc7913535626d3` (informational record of the decompressed binary) [MEASURED] |
| Installation path | `/home/z/.local/bin/restic` — **outside the Git repository**; mode 755; never committed (repo tree remained clean throughout — no binary in Git) [MEASURED] |
| Overwrite safety | All common paths (`/usr/local/bin`, `/usr/bin`, `/home/z/.local/bin`, `/opt/restic`, `/snap/bin`) inspected BEFORE install — no pre-existing restic binary existed, so nothing was overwritten; `mv -n` used as an additional no-clobber guard [MEASURED] |

## 4. Disposable restore drill — PASSED (exit 0, 20/20 steps)

Command: `bun run ops:restore-drill` (the existing, unmodified OPS-2D implementation). Throwaway repository: `/tmp/bean-ops2-cli-x7NWh7/restic-repo`; snapshot id `2de43762`; random 0600 drill password generated outside the source tree. All steps PASS [MEASURED]:

1. `repo-init` — throwaway local restic repository initialized (temp password, temp location, AES256-encrypted).
2. `fixture` — disposable dataset built through the **real migration chain** (`prisma migrate deploy`; the drill overrides `DATABASE_URL` with its own temp path at `scripts/ops/lib/fixture.ts:83`, so the configured database is structurally unreachable); 3 uploads + 1 ACTIVE evidence + 1 orphan upload + 1 PURGED evidence row; known hashes recorded.
3. `backup:offline-gate` — database present, no journal/WAL sidecars, operator confirmed offline (journal mode `delete`).
4. `backup:staging` — DB snapshot 2,064,384 bytes via `VACUUM INTO` (transactionally consistent), 3 uploads (579 bytes), 1 evidence file (193 bytes), manifest sha256 recorded.
5. `backup:restic-backup` — snapshot `2de43762` saved into the encrypted repository.
6. `backup:restic-check` — repository structural integrity verified.
7. `backup:cleanup` — staging tree removed.
8. `backup:snapshot` — snapshot `2de43762`.
9. `repo-check` — `restic check` **and** `check --read-data` passed: every byte of the repository verified.
10. `post-backup-mutation` — original fixture mutated after backup (27 bytes appended to a document; new document + upload created) — the restored snapshot must NOT reflect these.
11. `restore` — snapshot `2de43762` restored into an isolated directory.
12. `restore-root` — restored staging tree located and scoped inside the isolated restore target.
13. `verify:manifest` — manifest present, schema-valid (`bean-backup-manifest/1`), sha sidecar matches.
14. `verify:db-location` — restored database is a real file inside the restored tree.
15. `verify:db-integrity` — SQLite `PRAGMA integrity_check` = `ok`.
16. `verify:db-foreign-keys` — SQLite `PRAGMA foreign_key_check` = 0 violations.
17. `verify:migration-history` — **31/31 migrations applied in order**, matching the real `prisma/migrations` chain.
18. `verify:restored-files` — restored file presence + sha256 + no unexpected files; 4 files byte-exact.
19. `verify:db-file-references` — DB references resolve to restored files: 2 uploads + 1 ACTIVE evidence verified against DB-stored hashes.
20. `verify:migrate-status` — `prisma migrate status` on the restored database: schema up to date with the migration chain.

Post-battery proofs [MEASURED]:

- `post-mutation-isolation` — restored snapshot contains exactly the backup-time upload set (3 entries); neither the appended bytes nor the post-backup document leaked in.
- `path-portability:canonical` — recorded absolute upload root materialised from the restored snapshot; child probe opened documents through the REAL `/api/materials/[id]/file` route (HTTP 200, sha256 = stored `contentHash`, HTTP 206 Range) and evidence through the app's own `evidenceFilePath()` resolution.
- `path-portability:remap` — validated remap onto a fresh recovery layout on the ISOLATED copy (integrity ok, 0 FK violations, migration history unchanged, references verified), re-probed through the real route.
- Final verdict: `RESTORE DRILL PASSED`.

## 5. Fault-injection — all five scenarios DETECTED (exit 0 each)

A detected fault exits 0; an UNDETECTED fault exits 1. Every injected fault was detected [MEASURED]:

| Scenario | Exit | Detection point |
|---|---|---|
| `corrupt-file` | 0 — DETECTED | `verify:restored-files` flagged sha256 corruption of `uploads/ops2doc_fixture_document_0001.pdf` |
| `corrupt-manifest` | 0 — DETECTED | `verify:manifest` flagged invalid manifest JSON |
| `missing-file` | 0 — DETECTED | `verify:restored-files` flagged the missing evidence file |
| `repo-corruption` | 0 — DETECTED | `fault-detection` gate: `restic check` caught the damaged pack (unexpected pack id error) |
| `incomplete-manifest` | 0 — DETECTED | drill asserted restored verification refuses a snapshot lacking its manifest |

## 6. Cleanup verification

- All six drill executions (one main drill + five fault drills) self-cleaned: post-run scan of `/tmp` found no `bean-ops2*` / `bean-*` directories [MEASURED].
- The installer working directory (downloaded `.bz2`, `SHA256SUMS`) was removed after the checksums were recorded [MEASURED].
- The only persistent artifact left by this phase is the restic binary at `/home/z/.local/bin/restic`, installed per authorization [MEASURED].

## 7. Configured database untouched — byte-identical before and after

| | sha256 of `/home/z/my-project/db/custom.db` |
|---|---|
| Before | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |
| After | `066b9722731fa8280177bce4bed8ac4f7dfc5e8a04700b5e8d79d23131c5120f` |

Byte-identical [MEASURED]. The drill never reads the configured database (own fixture DB via the documented env override — [CODE-VERIFIED] `scripts/ops/lib/fixture.ts`).

## 8. Quality gates run in this phase

| Gate | Command | Result |
|---|---|---|
| Targeted unit suites | `bun test tests/unit/ops2-backup.test.ts tests/unit/ops2-restore.test.ts tests/unit/ops2-path-portability.test.ts tests/unit/ops2-restore-symlink-safety.test.ts` | **75 pass / 0 fail, 446 expect() calls** [MEASURED] |
| Lint | `bun run lint` (eslint .) | **exit 0** [MEASURED] |
| TypeScript | `bunx tsc --noEmit` (project tsconfig) | **exit 0, zero errors** [MEASURED] (a bare-file tsc invocation without the project config produces misleading diagnostics; the project-config run is authoritative) |

## 9. Safety boundary confirmation

- NO cloud account, B2 bucket, or cloud credential was created [MEASURED — no provider was contacted for provisioning; the only network calls were the GitHub release download and read-only git/HTTP probes].
- NO real Restic repository was initialized; NO real (cloud) backup was made; NO repository password was created (the drill generates its own throwaway password internally and deletes it with the drill artifacts) [MEASURED + CODE-VERIFIED].
- NO retention was run; NO backups were deleted [MEASURED].
- The configured `custom.db` was not modified (§7); no migration, baseline, `DATABASE_URL` change, seed, verification-status change, or cutover occurred [MEASURED].

## 10. What this proves — and what it does NOT

**Proven (local G0 Phase 1):** the repository's existing OPS-2 backup/restore machinery, executed unmodified in this environment with an official checksum-verified restic 0.18.0 binary, performs an end-to-end disposable backup → integrity-check → restore → independent-verification cycle correctly, and detects every one of the five injected failure modes. The local capability required before any cloud provisioning exists and is verified.

**NOT proven / NOT done (G0 Phase 2, owner-gated):** no B2 account or bucket exists; no repository password exists; no real (off-host) Restic repository has been initialized; no real backup has been taken; no restore from the real repository has been verified. Per the G0 preflight recommendation, Phase 2 provisioning requires owner decisions D1–D7 (provider + region, account/billing, bucket + Object Lock, credential split, repository-password lifecycle, restic install authorization — satisfied by this phase, execution authorization sequence `init-repo` → first `ops:backup --confirm-offline --verify-data` → `ops:restore-drill --repo <real-repo>`).

**Overall DB-FOUNDATION-1 remains open:** database cutover is NOT AUTHORIZED and content ingestion is NOT AUTHORIZED. A database cutover approval is not a seed-loading approval (docs/DB-FOUNDATION-1-PLAN.md).
