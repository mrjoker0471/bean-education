# OPS PUBLICATION CLOSEOUT 1 — verified publication history (PRs #74–#79)

Status: evidence record for ledger id `ops-publication-closeout-1`
Date: 2026-12-03 (UTC)
Base: `origin/main` @ `4da3296a7352be5647ad25461087efcf38707fea` (PR #78 merge; run #697 = `47012561949` SUCCESS on that exact SHA)
New main after the owner merged the CI7 documentation PR: `1a0a1ae89716ab306587b101d124b01c6700525a`

---

## 1. Publication history — PRs #74–#79 (all MERGED by the owner)

| PR | Title | Head branch | Head SHA (at merge) | Merge commit | Reachable from main `1a0a1ae` |
|---|---|---|---|---|---|
| #74 | feat(ops2): B2 S3-compatible remote backend readiness | feat/ops2-b2-s3-remote-readiness | `b110e14b` | `80ffaf02c57887fca74d389729a5101863ac092a` | yes (main first-parent) |
| #75 | feat(ops): permanent publishing workflow toolkit | feat/ops-publishing-toolkit | (stacked PR, base = #74 branch) | `5893ce92ca4f74ff40b4007e6bc25b2ed0532dbd` | no (inter-branch merge commit; content integrated via the stacked chain) |
| #76 | feat(ops): GitHub App Model B authentication + manifest exchange tooling | feat/ops-auth-github-app | `bc015b31` | `82f8ee778dd46fa627796f554cdb1e4f0dd25f9e` | yes (parent of `1a0a1ae`) |
| #77 | docs(ci7): transport and authentication verification record recovery | docs/ci7-transport-verification-recovery | `ace9f675` | `1db64b2aa3c817c9fbd89de24fef098fcc7852bb` | yes (via `82f8ee7` parent chain) |
| #78 | fix(ops): hermetic session-start probe + auth toolkit onto main | feat/ops-auth-github-app | `f88754ab` | `4da3296a7352be5647ad25461087efcf38707fea` | yes (main first-parent) |
| #79 | docs(ci7): publish recovered transport verification record | feat/ops-publishing-toolkit | `82f8ee778dd46fa627796f554cdb1e4f0dd25f9e` | `1a0a1ae89716ab306587b101d124b01c6700525a` | yes (= live main) |

The stacked structure is real and disclosed: #75/#76/#77 were inter-branch merges
(each PR's base was the previous feature branch; the final `#78`/`#79` merges carried
the integrated content into `main`). GitHub records all six as MERGED; every
feature commit's CONTENT is in `main`, proven by the pre-publication three-dot
diffs (`git diff origin/main...origin/feat/ops-publishing-toolkit` returned exactly
`A docs/CI7-TRANSPORT-VERIFICATION.md` immediately before PR #79 was opened).

### CI7 document publication (PR #79) — byte-verification

- Recovered document: `docs/CI7-TRANSPORT-VERIFICATION.md`
- Blob SHA-1 on the feature branch head: `63838e7f88d81f3af6fc6d88e9a12a936e9a3194`
- Blob SHA-1 on `main` after the owner's merge: `63838e7f88d81f3af6fc6d88e9a12a936e9a3194` — **byte-identical**
- Merge commit `1a0a1ae` parents: `4da3296` + `82f8ee7` (verified via `git cat-file -p`)

## 2. CI evidence (exact run identifiers)

| Subject | Run ID | Event | Conclusion |
|---|---|---|---|
| PR #74 head `b110e14` | `47009648007` | pull_request | SUCCESS |
| PR #74 head `b110e14` | `47009812760` | pull_request | SUCCESS |
| PR #74 merge on main `80ffaf0` | `47010094108` | push (post-merge main gate) | SUCCESS |
| PR #76 head `bc015b3` | `47009684039` | pull_request | **FAILURE** (quality/Tests — the known session-start probe issue; disclosed, not hidden; fixed by the hermetic probe shipped in #78) |
| Push on branch tip `82f8ee7` (pre-fix) | `47010171112` | push | **FAILURE** (same root cause; disclosed) |
| PR #75/#79 head `82f8ee7` (merge ref incl. main's fix) | `47013954030` | pull_request | SUCCESS |
| PR #78 head `f88754ab` | `47010752137` | pull_request | SUCCESS |
| PR #78 head `f88754ab` | `47011441292` | pull_request | SUCCESS |
| PR #78 merge on main `4da3296` (run #697) | `47012561949` | push (post-merge main gate) | SUCCESS |
| PR #79 merge on main `1a0a1ae` | `47015357187` | push (post-merge main gate) | SUCCESS |
| PR #77 (docs/**) | — | — | no CI by workflow design (`docs/**` excluded from push triggers; docs-only PR) |

**Main is green at every publication merge commit**: `80ffaf0`, `4da3296`, `1a0a1ae`.

## 3. Branch census and synchronization (2026-12-03)

Method (per `docs/GIT-BRANCH-HYGIENE.md` and the branch-sync-1 convention):
fresh `git ls-remote` → per-branch `git merge-base --is-ancestor` proof →
ordinary fast-forward push of the main SHA (no force, no reset, no rebase, no
deletion) → fresh `git ls-remote` verification → `node scripts/branch-health.mjs`.

- Census before: 54 remote branches — 48 at `da4233ae`, main `1a0a1ae`, and 5
  publication-arc branches at their own tips.
- Ancestry proofs: `da4233ae`, `ace9f67`, `21f2407`, `f88754a`, `82f8ee7` — all
  ANCESTORS of `1a0a1ae` (FF-legal). `5893ce9` (feat/ops2-b2-s3-remote-readiness)
  — **NOT an ancestor** (its inter-branch merge lineage never entered main).
- **52 branches fast-forward-synchronized to `1a0a1ae`** with verified non-force
  pushes (48 stale + the 4 publication-arc branches; verified by post-push
  ls-remote: 53/54 refs at `1a0a1ae`).
- The one FF-impossible branch (`feat/ops2-b2-s3-remote-readiness`) was
  reconciled with an ORDINARY merge of `origin/main` into the branch (merge
  commit `711c413cdc71e387468fcaf4af3f1bcbd81fed64`, parents `5893ce9` + `1a0a1ae`)
  — exactly the procedure rules 4/5 of docs/GIT-BRANCH-HYGIENE.md and the
  branch-health gate prescribe for divergent branches ("merge, don't discard";
  unique commits preserved; no force/reset/rebase/deletion). Conflicts: none;
  the two stale files (`scripts/ops/auth/bean-session-start`,
  `tests/unit/ops-auth-model-b.test.ts`) resolved to main's shipped hermetic-fix
  versions. Push verified via ls-remote (`711c413`).
- Final gate result: `53 feature branches: 52 in sync, 1 ahead-only, 0
  fast-forward candidates, 0 divergent, 0 unprovable. No branch is behind
  origin/main. Hygiene condition met.` (the ahead-only branch is the B2
  branch's preserved unique merge-commit lineage — by design, rule 5).

## 4. Four repository gates — re-run results (2026-12-03)

1. **branch-sync-1** — PASS: census + ancestry proofs + 52 FF pushes verified +
   1 documented ordinary-merge reconciliation; `node scripts/branch-health.mjs`
   exit 0, "Hygiene condition met".
2. **academic-catalog-1** — PASS: PR #65 MERGED; merge commit `4ab95cd` proven
   ancestor of `1a0a1ae`.
3. **product-consolidation-1** — PASS: PR #66 MERGED; merge commit `f5381ae`
   proven ancestor of `1a0a1ae`.
4. **db-foundation-1-g0-phase1** — PASS: PR #72 MERGED; merge commit `da4233ae`
   proven ancestor of `1a0a1ae`.

Gate consistency suite: `bun test --isolate tests/unit/ci5-baseline-audit.test.ts`
— 23 pass / 0 fail (pre-closeout ledger state).

## 5. Scope honesty

- This record documents PUBLICATION and synchronization only. It does not
  re-open the audited scope of the merged milestones.
- DB-FOUNDATION-1 G0 Phase 2 remains PENDING (owner-gated); database cutover
  NOT AUTHORIZED; content ingestion NOT AUTHORIZED — unchanged.
- The UPLOAD-FOUNDATION-1 build (audit §2.3 P2 follow-up) is started on
  `feat/upload-foundation-1` from post-closeout main `1a0a1ae` under its own
  compatibility gate (docs/UPLOAD-FOUNDATION-1-COMPATIBILITY-GATE.md).
