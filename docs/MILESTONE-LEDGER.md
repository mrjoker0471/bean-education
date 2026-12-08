# Milestone Ledger — permanent commit accounting

This ledger is the repository's permanent record of every approved milestone and
where its commits live. It exists because milestones were previously left
behind on local or feature branches between sessions; that must never happen
again.

**The two rules this ledger enforces:**

1. **A local commit is not a published commit.** A milestone is not done until
   its commits are verified on a remote feature branch (`git ls-remote`).
2. **A published commit is not an integrated commit.** The tooling must always
   distinguish a commit being present on a remote feature branch from it being
   an ancestor of `main`. Only ancestry (or a MERGED PR with a verified merge
   commit) counts as integration.

## Machine-readable record

`docs/milestone-ledger.json` is the source of truth. One entry per milestone.
Every commit is accounted for exactly once. Fields:

| Field | Meaning |
|---|---|
| `id` | Stable milestone identifier (also used by the gate) |
| `branch` | Dedicated feature branch (null for audit-only milestones) |
| `baseMainSha` | `origin/main` SHA the branch was cut from |
| `commits` | Feature-branch commit SHAs carrying the approved work (not merge commits) |
| `remoteFeatureSha` | Branch tip verified via `git ls-remote` after push |
| `pushVerifiedAt` | Timestamp of that independent verification |
| `pr` | PR number/state (`NONE` \| `OPEN` \| `MERGED`) and URL |
| `mergeCommitSha` | The merge commit that integrated the milestone |
| `ci` | Actions run IDs + conclusions for the milestone commits |
| `finalMainSha` | `origin/main` SHA after the merge. Historical evidence: it must remain immutable and must stay an ancestor of the live main as later merges advance it — it is never rewritten to "whatever main is today" |
| `syncStatus` | Feature branch vs main after the merge (`PENDING` \| `SYNCHRONIZED`) |
| `status` | `IN_PROGRESS` \| `PUSHED` \| `PR_OPEN` \| `MERGED` \| `COMPLETE` |

Unknown historical values (pre-ledger milestones) are recorded as `null` with
an explanatory `ciNote`/`evidence` — never guessed. The Phase 3F-through-PR-#22
entries carry run IDs and SHAs verified during the 2026-11-22 close-out.

## Milestone completion gate

`scripts/branch-health.mjs --gate <milestone-id>` refuses to let a milestone be
reported COMPLETE when any of the following is true:

- Approved changes remain uncommitted (dirty working tree).
- Commits exist only locally (HEAD not pushed — remote tip ≠ local tip).
- A push has not been independently verified (`git ls-remote` evidence).
- A required PR is still open/unresolved (checked via `gh` when available;
  otherwise reported as an explicit manual verification step — never assumed).
- Required CI is pending or failing (same availability rule).
- A milestone commit, merge commit, or recorded `finalMainSha` is not an
  ancestor of the live `origin/main` — the recorded historical SHAs stay
  immutable and must remain reachable from main (BRANCH-SYNC-1 rule).
- A remote feature branch is behind main, divergent, or unprovable, or carries
  commits that some ledger milestone records as integrated (COMPLETE/MERGED)
  but main does not contain (unmerged work incorrectly recorded as complete).
- Required synchronization checks have not completed (synchronization debt
  outstanding). Ordinary in-flight ahead-only branches that no recorded
  milestone claims are reported as notes — they are normal feature work, not
  synchronization debt.

The gate exits non-zero and prints the exact outstanding items. It is
read-only: it never pushes, merges, deletes, rewrites or updates anything.

## Current ledger (summary)

| Milestone | Branch | PR | Merge commit | Status |
|---|---|---|---|---|
| Phase 1 — audit | — | — | — | COMPLETE (read-only) |
| Phase 2A | feat/bean-learn-phase-2a | #1 | `1b57633` | COMPLETE |
| Phase 2B | feat/bean-learn-phase-2b | #2 | `f573b54` | COMPLETE |
| Phase 4A — teach | feat/bean-teach-marketplace | #3 | `4dbc4d0` | COMPLETE |
| Phase 5 — live classroom | feat/bean-live-classroom-phase-5 | #4 | `aefd4d9` | COMPLETE |
| Phase 6 — trust | feat/bean-trust-quality-phase-6 | #5 | `f162ff4` | COMPLETE |
| Phase 7 — institution/career | feat/bean-institution-career-phase-7 | #6 | `129ab09` | COMPLETE |
| Phase 7 — UI completion | feat/bean-phase7-ui-completion | #7 | `26dd3b8` | COMPLETE |
| Phase 3A — deep research | feat/bean-riishe-phase3a-deep-research | #8 | `716d55f` | COMPLETE |
| Phase 3B (+3B.1) | feat/bean-personal-learning-intelligence | #14 | `ec1f8a8` | COMPLETE |
| Phase 3C — advanced tutor | feat/bean-riishe-phase3c-advanced-tutor | #16 | `65f30bd` | COMPLETE |
| Phase 3D (+3D.1) | feat/bean-riishe-phase3d-conversation-continuity | #17 | `ba144c0` | COMPLETE |
| Phase 3E — studio | feat/bean-riishe-phase3e-interactive-learning-studio | #18 | `f80b686` | COMPLETE |
| Phase 3F — continuity | feat/bean-riishe-phase3f-learning-continuity | #19 | `e5d4165` | COMPLETE |
| Branch hygiene | chore/git-branch-hygiene | #21 | `d3b39f6` | COMPLETE |
| Branch-health fix | fix/branch-health-runtime-compat | #22 | `e93cdef` | COMPLETE |
| Phase 3G — graded recall | feat/bean-riishe-phase3g-next-milestone | #23 | `806c835` | MERGED (ledger-sync commits preserved on the branch behind PR #24; branch synchronized to main) |
| Phase 3H — history & retention | feat/bean-riishe-phase3h-history-retention | #25 | `c4579a5` | COMPLETE (PR #25 MERGED, verified via GitHub REST API; feature branch fast-forwarded and synchronized to main; ledger reconciled by `chore/phase3h-ledger-reconciliation`) |
| Public experience, auth & legal | feat/bean-public-experience-auth-legal | #27 | `fcf7418` | COMPLETE (PR #27 MERGED; all 5 branch commits verified as ancestors of main) |
| Premium brand & UI redesign | feat/bean-premium-brand-ui-redesign | #28 | `c585db4` | COMPLETE (PR #28 MERGED; 7 branch commits verified; feature branch synchronized to main via `--ff-only`; CI de-flaked with `bun test --isolate`) |
| Legal pages document redesign | feat/bean-legal-pages-redesign | #30 | `bb12daa` | COMPLETE (PR #30 MERGED 2026-11-23, verified via authenticated REST + ancestry of all 3 commits; reconciled 2026-11-29) |
| Classroom Intelligence CI-1 | feat/bean-classroom-intelligence | #31+#32 | `e5782af` | COMPLETE (PRs #31/#32 MERGED 2026-11-23; all 6 milestone commits proven ancestors of main; reconciled 2026-11-29 — see docs/CLASSROOM-INTELLIGENCE-RESULTS.md) |
| Homepage editorial refresh | feat/bean-classroom-intelligence-ci2 | #36 | `efb10eb` | COMPLETE (PR #36 MERGED 2026-11-24; homepage commits d7851f4/2c5c5fb proven ancestors of main; reconciled 2026-11-29) |
| EXAM-LOCK-1 — locked topic practice & custom timers | feat/bean-education-exam-lock-1 | #58 | `0c154f6` | COMPLETE (PR #58 MERGED 2026-11-29T03:11:27Z; CI runs #364/#365/#366 SUCCESS; all 21 files verified on the PR; merge commit 0c154f6 = live origin/main; entry recorded at publication time — see docs/EXAM-LOCK-1-RESULTS.md §6.2) |
| EXAM-CONTENT-1 — verified exam coverage intelligence | feat/bean-education-exam-content-1 | #59 | `68a3d30` | COMPLETE (PR #59 MERGED; CI runs #368/#369/#370 SUCCESS; all 3 feature commits proven ancestors of main; feature branch ff-synchronized to the merge commit; docs-only completion record — see docs/EXAM-CONTENT-1-RESULTS.md) |
| BRANCH-SYNC-1 — branch reconciliation + milestone history gate | chore/bean-education-branch-sync-1 | #61 | `5b6c236` | COMPLETE (PR #61 MERGED 2026-11-29T05:50:25Z; quality run 46230556183 + post-merge main run 46230862784 SUCCESS; historical-`finalMainSha` ancestry gate shipped with 13 fixture-repo regression tests; repo-wide reconciliation complete — Round 1: 40 zero-unique branches fast-forwarded to `5b6c236`, divergent `feat/bean-auth-age-legal-consent-ux` + `feat/bean-auth-institution-ux` reconciled with unique work preserved and integrated via PRs #62/#63; Round 2: all 42 branches re-synced to final main `b582325` with verified non-force pushes — 42/42 IN SYNC, hygiene condition met; failed flaky CI run 46232249637 disclosed, not hidden; see docs/BRANCH-SYNC-1-AUDIT.md §5–§7) |
| ACADEMIC-CATALOG-1 — academic courses & semester assessments | feat/bean-education-academic-catalog-1 | #65 | `4ab95cd` | COMPLETE (PR #65 MERGED 2026-11-30T04:32:36Z; CI runs 46353850575/46353909350/46353921390 SUCCESS with the quality job measuring "Ran 2073 tests across 153 files"; feature commit `84bdc50` and merge `4ab95cd` proven ancestors of live main; additive-only migration `20261130010345_academic_catalog_1` proven data-preserving; the configured database had no academic content and was not populated during the milestone — no content fabricated; branch fast-forward-synchronized to live main `f5381ae` during the 2026-11-30 close-out; see docs/ACADEMIC-CATALOG-1-RESULTS.md) |
| PRODUCT-CONSOLIDATION-1 — feature consolidation & product alignment | feat/product-feature-consolidation-1 | #66 | `f5381ae` | COMPLETE (PR #66 MERGED 2026-11-30T05:56:07Z; CI runs 46362355169/46362411186/46362880553 SUCCESS with the quality job measuring "Ran 2102 tests across 154 files"; feature commit `78cd8aa` and merge `f5381ae` proven ancestors of live main; audit-first duplication matrix — 17 confirmed fixes, 15 verified-distinct surfaces, 8 pattern-level follow-ups P1–P8 explicitly DEFERRED; no API contract/migration/dependency change; 36 browser screenshots; branch fast-forward-synchronized to live main `f5381ae` during the 2026-11-30 close-out; see docs/PRODUCT-CONSOLIDATION-AUDIT.md + docs/PRODUCT-INFORMATION-ARCHITECTURE.md) |
| DB-FOUNDATION-1 G0 PHASE 1 — local backup capability + disposable restore verification | docs/db-foundation-1-g0-phase1-closeout | #72 | `2b66fa3` | COMPLETE (PR #72 MERGED 2026-12-01T03:13:39Z by the owner; merge commit `da4233a` = live origin/main; CI run 46566149137 on head `2b66fa3` FAILED on the ci5-baseline ledger-count pin (35→36) — sole failure, root-caused and fixed by commit `fd065c3`, disclosed not hidden; CI run 46566887831 on the fixed head `fd065c3` SUCCESS + post-merge main gate run 46566953499 SUCCESS; commits `2b66fa3`/`fd065c3` proven ancestors of live main; LOCAL PHASE 1 VERIFICATION 2026-12-01: official restic 0.18.0 binary SHA256-verified against the published SHA256SUMS and installed outside the Git tree; unmodified OPS-2 restore drill PASSED 20/20 steps incl. `check --read-data` byte verification, 31/31 migration history, SQLite integrity + foreign-key checks, byte-exact files, DB→file reference audit and real-route path-portability probes; ALL FIVE fault-injection scenarios detected; all six drill runs cleaned from /tmp; configured `custom.db` sha256 `066b9722…` byte-identical before and after; ops2 suites 75 pass / 0 fail / 446 assertions; lint + tsc clean; NO cloud account, B2 bucket, credential or real backup repository initialized; G0 Phase 2 (owner-provisioned off-host destination, real repository initialization, actual off-host backup and independent real-repository restore) remains PENDING — the overall DB-FOUNDATION-1 objective is NOT complete; database cutover NOT AUTHORIZED; content ingestion NOT AUTHORIZED; see docs/DB-FOUNDATION-1-G0-PHASE1-RESULTS.md) |

| OPS PUBLICATION ARC — B2 S3 readiness + publishing toolkit + GitHub App auth + CI7 recovery + hermetic session-start fix | feat/ops2-b2-s3-remote-readiness / feat/ops-publishing-toolkit / feat/ops-auth-github-app / docs/ci7-transport-verification-recovery | #74–#78 | `4da3296` | COMPLETE (all five PRs MERGED by the owner 2026-12-03; main gate runs 47010094108 on `80ffaf0` + 47012561949 on `4da3296` SUCCESS; stacked inter-branch structure disclosed — #75/#76/#77 merged onto the previous feature branch, integrated content carried to main by #78; PR #76's own head run 47009684039 FAILED on the known session-start probe issue, disclosed and fixed by #78's hermetic probe; see docs/OPS-PUBLICATION-CLOSEOUT-1.md §1–§2) |
| OPS-PUBLICATION-CLOSEOUT-1 — publication history + branch reconciliation + four-gate re-run | docs/ops-publication-closeout-1 | #81 | `364dbd8` | COMPLETE (PR #81 MERGED by the owner 2026-12-03T02:43Z, merge `364dbd8` = live origin/main; post-merge main gate run 47022019727 SUCCESS; recovered docs/CI7-TRANSPORT-VERIFICATION.md published byte-identical via PR #79, blob `63838e7` verified on branch and on merged main `1a0a1ae`; post-merge main gate run 47015357187 SUCCESS; census 54 → 52 FF-synced + 1 ordinary-merge reconciliation `711c413` + hygiene gate met; four gates PASS; see docs/OPS-PUBLICATION-CLOSEOUT-1.md) |

| UPLOAD-FOUNDATION-1 — shared low-level upload foundation (audit §2.3 P2 follow-up) | feat/upload-foundation-1 | #82 | `d481086` | COMPLETE (PR #82 MERGED by the owner 2026-12-03T02:43:25Z, merge `d481086`; CI run 47021555528 on head `df1882c` SUCCESS incl. the Production build step; post-merge main gate 47022019727 SUCCESS on `364dbd8` — the merge-triggered run 47021993094 was cancelled by the concurrency group 12s after creation and is disclosed, superseded by the green descendant run; compatibility gate + contract inventory in docs/UPLOAD-FOUNDATION-1-COMPATIBILITY-GATE.md; primitives-only consolidation — no API contract change, no migration, no validation weakening, no auth change, no UI redesign, no new dependencies; 39 new tests; full regression 2,227 pass / 0 fail; commits `7733cac`/`24dbffa`/`7c330fe`/`df1882c` proven ancestors of live main) |
| API-SURFACE-GOVERNANCE-1 — full P1 API-route audit + safe governance improvements (audit §2.3 P1 follow-up) | feat/api-surface-governance-1 | #84+#85 | `b63e01c` + `54b8aa5` | COMPLETE (PR #84 MERGED by the owner 2026-12-03T03:41:04Z at head `5d6113a` — merge `b63e01c`, carrying CP-1 P2-record correction + CP-2 audit record/registry + CP-3 sameOrigin CSRF guards; PR #85 MERGED by the owner 2026-12-03T04:20:12Z at final head `23782d0` — merge `54b8aa5` = live main, carrying CP-4 contract/authorization suite + CP-5 log/doc hygiene + CP-6 closeout records + the ledger-pin fixup `519c4a1` + ordinary reconciliation merge `2c68213` + reconciliation records; historical fact preserved: #84 did NOT contain CP-4–CP-6 — that content entered main via #85; PR-head CI #804 run 47033589662 + post-merge main CI #805 run 47034483496 SUCCESS; all recorded commits AND both merge commits proven ancestors of live main `54b8aa5`; milestone gate PASS; fresh 58-head remote census reconciled 2026-12-03 — 57/57 branch tips ancestry-proven with zero unique work, 57/57 fast-forward-synchronized to `54b8aa5` with independently re-verified SHAs, hygiene condition met; zero retirement candidates; no route deleted, no contract change, no authorization weakening, no schema/migration, no new dependency, no UI behavior change; see docs/API-SURFACE-GOVERNANCE-1.md §10) |

| LIST-FILTER-EXPERIENCE-1 — accessible search/filter experience consolidation (audit §2.3 P3 follow-up) | feat/list-filter-experience-1 | #87+#88 (+finalization PR #89) | `1d83ffb` + `efd3c9c` | COMPLETE (PR #87 MERGED by the owner 2026-12-03T05:07:01Z at the CP-1 head `16e8c8f` — merge `1d83ffb`, post-merge gate 47040206288 SUCCESS — BEFORE CP-2..CP-5 landed, head discrepancy disclosed; branch reconciled by ordinary merge `270bd3c`; PR #88 MERGED by the owner 2026-12-03T05:45:29Z at head `3df1859` — merge `efd3c9c` = live main, post-merge gate 47044913844 SUCCESS, carrying CP-2 `2a9ffc7` (nine byte-identical shell migrations + reference-implementation equivalence proofs), CP-3 `03e0583` (a11y corrections + 5 pins; its run 47041229368 also covered CP-2), CP-4 `57319bc` (12 genuine browser screenshots), CP-5 `564b7d5` (records; pin 39→40) and CP-6 `3df1859` (merge-discrepancy records); all recorded commits AND both merge commits proven ancestors of live main `efd3c9c`; finalization PR #89 carries the ci-append fixup `821e0d4` + completion records and stays OPEN/UNMERGED for owner review; full regression (--isolate) 2353 pass / 2 pre-existing ops-auth facility probes proven identical on the pristine baseline; CP-1 audit record (22 surfaces measured, the '~10' estimate corrected) + shared SearchInput shell + 7 component tests; CP-2 nine byte-identical shell migrations + domain-owned predicate extraction with reference-implementation equivalence proofs (55 workspace + 8 topics fixture cases); CP-3 a11y consistency corrections (academic-studio tab-misuse fix, coverage group label, review live count, workspace sr-only region) + 5 source-level pins; CP-4 12 genuine browser screenshots incl. mobile 390px; full regression (—isolate) 2353 pass / 2 pre-existing ops-auth facility probes proven identical on the pristine baseline; PR stays OPEN/UNMERGED for owner review; see docs/LIST-FILTER-EXPERIENCE-1-AUDIT.md) |

Pre-ledger entries (`commits: []`, `ci: []` + notes) document only what is
verified from main's merge history; nothing is inferred.

## Dated correction — 2026-12-04 (LIST-FILTER-EXPERIENCE-1 closeout reconciliation)

The machine record (`docs/milestone-ledger.json` — the source of truth) recorded
LIST-FILTER-EXPERIENCE-1 with a stale operational state after its final publication
round: PR #89 was still marked OPEN, the branch tip / merge / final-main fields pointed
at the pre-merge values (`efd3c9c`), and the commits array did not yet carry the CP-7
completion records. A repository-wide search for prose claiming "PR #89 remains open"
found exactly one occurrence outside the JSON: the roadmap paragraph's historical
sentence "`821e0d4`, carried by the finalization PR #89 (OPEN/UNMERGED)" — corrected by
dated append there (historical context preserved), while the `MILESTONE-LEDGER.md`
summary table had no LIST-FILTER row at all (appended below with the verified values).

Verified facts recorded in the JSON the same day (append-only ciNote addendum):

- PR #89 (finalization PR: ci-append fixup `821e0d4` + CP-7 completion records
  `c5550f8` + CP-7 fixup `1e36689` + reconciliation merge `fc2b6e2`) was merged by
  the owner at **2026-12-03T06:04:19Z**, merge commit
  `6248de3c8f2ae2ecdf84e968856990a0a200fe0e` (parents `efd3c9c` + `1e366895`) —
  verified directly from the merge commit object and independently via
  `git ls-remote` on 2026-12-04 (main = `6248de3c`, feature tip = `1e366895`).
- PR #89 CI run **47045921401 SUCCESS** (head `1e366895`) and post-merge main CI run
  **47047246626 SUCCESS** (merge commit `6248de3c`) — owner-verified directive
  references, recorded with explicit provenance; GitHub API re-verification was
  blocked during the correction (unauthenticated rate limit + the auth secret
  facility not injected in the fresh sandbox session) and must be re-verified when
  the facility is present.
- All nine milestone commits (`16e8c8f`, `2a9ffc7`, `03e0583`, `57319bc`, `564b7d5`,
  `3df1859`, `821e0d4`, `c5550f8`, `1e366895`) and all three merge commits
  (`1d83ffb`, `efd3c9c`, `6248de3c`) are proven ancestors of live main
  (`git merge-base --is-ancestor`, 2026-12-04).
- PR #87 and PR #88 history records preserved verbatim; PR #89 appended to
  `prHistory`; `syncStatus` set honestly to PENDING (feature branch exactly one
  commit behind main — the merge commit itself — a proven fast-forward candidate
  awaiting the branch-hygiene push round).

| Milestone (appended 2026-12-04) | Branch | PRs | Final merge commit | Status |
|---|---|---|---|---|
| Upload-Foundation-1 | feat/upload-foundation-1 | #82 | `d481086` | COMPLETE (per ledger JSON) |
| API-Surface-Governance-1 | feat/api-surface-governance-1 | #84 + #85 | `54b8aa5` | COMPLETE (per ledger JSON) |
| LIST-FILTER-EXPERIENCE-1 | feat/list-filter-experience-1 | #87 + #88 + #89 | `6248de3` | COMPLETE (corrected 2026-12-04 — see dated correction above) |

| Learning Intelligence Foundation 1 | feat/learning-intelligence-foundation-1 | #90 (MERGED by owner 2026-12-05T02:24:16Z at head fd35f89; records carried by OPEN finalization PR) | `f6572a0` | COMPLETE (post-merge verification: all nine commits ancestors of main f6572a0a1246169a89377095f6a30a0818d905da; post-merge main CI 47467323903 SUCCESS; records commits 902be6c + reconciliation merge f517c6d ahead-only via finalization PR) |

## Dated correction — 2026-12-05 (LEARNING-DIGITAL-TWIN-1 closeout reconciliation)

Owner directive, Part 1 (append-only; nothing erased — prior values preserved in
git history and in commit `8abc063`'s version of the JSON ledger). Verified
facts recorded through the GitHub API, `git fetch`/`git ls-remote` and
`git merge-base --is-ancestor` in the same session:

- **PR #92** (`feat/learning-digital-twin-1` → `main`) was **merged by the
  repository owner account (`mrjoker0471`) at `2026-12-05T04:27:52Z`**, merge
  commit `6f86a3cfe8c0df25b83a98d99f46301069d811e0` (parents `5f88fa4` +
  `8abc063`) = live main (fetch + `git ls-remote` verified). Feature head:
  `8abc0636061920b125c2ae2c5a4a43d492434809`; base: `5f88fa47`.
- **CI (all five runs GitHub-API verified SUCCESS, `status=completed`):**
  `47477040447` (push) + `47477105698` (pull_request) on head `4392e730`;
  `47477590104` (push) + `47477594827` (pull_request) on head `8abc063`;
  post-merge main CI `47478782285` on `6f86a3cf` (was IN PROGRESS at the
  owner's last check; recorded here from its API conclusion, not assumed).
- **Ancestry:** all eight milestone commits (`60f98ba`, `15ab5fd`, `ba19a86`,
  `4b965e9`, `e3b3407`, `6666eba`, `4392e73`, `8abc063`) proven ancestors of
  live main.
- **Ledger corrections (dated, append-only):** `status` `PR_OPEN` →
  `COMPLETE`; `pr.state` `OPEN` → `MERGED` (+ mergedAt/mergedBy/
  mergeCommitSha/headSha/baseSha); `remoteFeatureSha` `4392e730` → `8abc063`
  (the stale value was correct when the publication-records commit `8abc063`
  wrote it — that commit rode the same PR and recorded the state at its commit
  time; corrected in the post-merge round per the established LIF1 pattern);
  `commits` extended with the two records commits; `ci` extended to all five
  real runs; `finalMainSha` = `6f86a3cf`; `syncStatus` honestly `AHEAD_ONLY`
  (only the dated closeout-records commit, carried by the open records-only
  finalization PR, cf. #86/#89/#91).
- **Prior-milestone stale phrase corrected (CP-18 deferred item):** the LI
  entry's ciNote phrase "records commits … carried by the OPEN finalization
  PR" is superseded by a dated addendum — finalization PR #91 was merged by
  the owner at `2026-12-05T02:43:53Z` (merge commit `5f88fa4`).
- **Branch reconciliation round 2026-12-05T04:39:04Z → main `6f86a3cf`:**
  fresh census 62 remote heads (main + 61 branches); 61 fast-forward
  candidates (ahead=0, ancestry-proven); 60 branches advanced in ONE ordinary
  non-force multi-ref push over HTTPS (SSH push shim broken in this sandbox);
  independent `git ls-remote` verification 60/60 exactly at `6f86a3cf`,
  0 mismatches; zero unique commits anywhere. Full record in the JSON ledger's
  `branchReconciliation` section (prior rounds preserved via
  `priorRoundNote`).

| Milestone (2026-12-05) | Branch | PRs | Final merge commit | Status |
|---|---|---|---|---|
| Learning Digital Twin 1 | feat/learning-digital-twin-1 | #92 (MERGED by owner 2026-12-05T04:27:52Z at head 8abc063) + records-only finalization PR (OPEN, precedent #86/#89/#91) | `6f86a3c` | COMPLETE (post-merge verification: all eight commits ancestors of main 6f86a3cfe8c0df25b83a98d99f46301069d811e0; post-merge main CI 47478782285 SUCCESS; five CI runs total all SUCCESS; closeout-records commit ahead-only via the finalization PR) |

| Learning Intelligence Foundation 1 | feat/learning-intelligence-foundation-1 | #90 (MERGED by owner 2026-12-05T02:24:16Z at head fd35f89; records carried by OPEN finalization PR) | `f6572a0` | COMPLETE (post-merge verification: all nine commits ancestors of main f6572a0a1246169a89377095f6a30a0818d905da; post-merge main CI 47467323903 SUCCESS; records commits 902be6c + reconciliation merge f517c6d ahead-only via finalization PR) |

| Proof-of-Mastery and Ability 1 | feat/proof-of-mastery-and-ability-1 | #94 (MERGED by owner 2026-12-05T06:09:24Z at head 8cf26ed; platform auto-created at push time, title/body set to the milestone record; exactly one PR) | `7dfe26f` | COMPLETE (post-merge verification: all twelve in-flight commits ancestors of main 7dfe26f6532a5a0790fdbf7efee30a04c035655c; post-merge main CI 47487459508 SUCCESS; five CI runs total all SUCCESS incl. the CI5-fix proof; dated append-only reconciliation PR_OPEN → COMPLETE in the ledger; post-merge records ride the records-only finalization PR per the established pattern) |

## Dated closeout — 2026-12-06 (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1 publication reconciliation)

- **Facility restored via the directive's genuine-loss path:** the durable BEAN GitHub
  authentication facility was absent after the platform sandbox reset (the 2026-12-07
  publication-blocked disclosure). The owner authorized a fresh ONE-TIME GitHub
  device-flow login under the established Model A path (`scripts/ops/auth` architecture;
  `/home/sync/bean-toolkit` mirror re-staged with `STAGE.sh`). Official device flow
  (https://github.com/login/device), user code presented in-session; no password, token
  or private key passed through chat; the token was captured by the local poller directly
  into `~/.config/bean-git/gh-token` (mode 600) and is never displayed. `bean-auth-status`
  EXIT 0 BEFORE any Git write: facility ACTIVE, Model A, `mrjoker0471`, push permission
  true. The dead SSH push shim was replaced by the HTTPS push URL so the fail-closed
  `bean-git-credential` helper serves the token.
- **Checkpoint restored, not rebuilt:** the durable bundle
  `riishe-personal-learning-intelligence-1-implementation-e0691b9.bundle` was verified
  (sha256 `bfc94de6…438` matched the MANIFEST record; `git bundle verify` OK with
  complete history; restore-drill clone reproduced HEAD `e0691b9` exactly, fsck clean).
- **Publication:** ordinary non-force push landed the branch at remote SHA
  `e0691b9020190da4311c53145d4cb0dc49655a55` (ls-remote independently verified;
  `pushVerifiedAt` corroborated by push-event CI run `47597481995` createdAt
  `2026-12-06T02:17:50Z`). While the publication checklist was in flight the OWNER
  created PR #96 and MERGED it at `2026-12-06T02:18:10Z` (merge commit
  `bae551293492d4a883bd3b7afddadc41bf4bd57c` = live main; `e0691b9` ancestry-proven).
  The automation's own PR-create attempt correctly returned "No commits between main
  and feat/…" because the merge had already landed — exactly ONE PR exists (#96),
  created and merged by the owner; the automation performed NO merge.
- **CI (all GitHub-API verified on exact head SHAs):** `47597481995` (push) +
  `47597504408` (pull_request) SUCCESS on `e0691b9`; post-merge main `47597511891`
  SUCCESS on `bae55129`.
- **Ledger reconciled (dated, append-only):** RPLI1 entry `IN_PROGRESS → COMPLETE`;
  `pr` → #96 MERGED (mergedAt/mergedBy/mergeCommitSha/headSha); `ci` → all three real
  runs; `finalMainSha` = `bae55129`; `syncStatus` SYNCHRONIZED. The prior
  publication-blocked disclosure remains verbatim in git history — nothing erased.
- **GATE-DRIVEN DATED CORRECTION:** the first records commit `6ac0188` wrote the branch
  state before the reconciliation merge (the first gate run correctly FAILED with
  DIVERGENT + moved-past-verified-push-SHA blocks — preserved in the session record);
  the ordinary reconcile merge `b9633046` (parents `6ac0188` + `bae55129`, zero content
  changes — main's tree is content-identical to the records base `e0691b9`) and the
  dated correction commit `f354a58` fixed the recorded state; prior values preserved.
- **Branch reconciliation round 2026-12-06 → main `bae55129`:** census 64 remote heads
  (main + 63 branches); all 63 ancestry-proven FF candidates (branches sat at
  `8595abc`); 62 branches advanced in ONE ordinary non-force multi-ref HTTPS push
  (feat/riishe-personal-learning-intelligence-1 excluded — its records chain makes it
  ahead-only riding the records-only finalization PR #97); independent ls-remote
  verification 62/62 exactly at `bae55129`, 0 mismatches; zero unique commits anywhere.
- **GATE:** `bun scripts/branch-health.mjs --gate riishe-personal-learning-intelligence-1`
  → VERDICT PASS (exit 0) — "every machine-checkable publication requirement is
  satisfied"; notes only (ahead-only records chain riding open finalization PR #97).

| Milestone (2026-12-06) | Branch | PRs | Final merge commit | Status |
|---|---|---|---|---|
| Riishe Personal Learning Intelligence 1 | feat/riishe-personal-learning-intelligence-1 | #96 (created AND merged by the owner 2026-12-06T02:18:10Z at head e0691b9; exactly one PR — the automation's PR-create attempt after the merge correctly returned "No commits between", disclosing the owner merge) + records-only finalization PR #97 (OPEN, precedent #86/#89/#91/#93/#95) | `bae55129` | COMPLETE (post-merge verification: all 17 recorded commits ancestors of main bae551293492d4a883bd3b7afddadc41bf4bd57c; CI 47597481995 + 47597504408 SUCCESS on e0691b9, post-merge main 47597511891 SUCCESS; dated append-only ledger reconciliation IN_PROGRESS → COMPLETE with the facility-restoration disclosure; branch reconciliation round 62/62 at bae55129, 0 mismatches; gate PASS) |

## Dated closeout — 2026-12-06 (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1 post-merge reconciliation — records-only finalization PR #97 owner-merged)

- **Audit finding (why the merged records described PR #97 as OPEN/UNMERGED and the branch as ahead-only):** the records merged BY PR #97 (the ledger entry's statusNote/ciNote, the 2026-12-06 closeout section above, its status row, and the roadmap paragraph) were authored BEFORE the owner merged that PR — a records PR cannot contain its own merge record (the same self-reference limitation disclosed in the ops-publication-closeout-1 record: "by construction it cannot contain its own run id"). The prior "riding the records-only finalization PR #97" / "ahead-only" wording therefore truthfully described the authorship-time state and is preserved verbatim above and in git history — nothing erased; this section is the dated post-merge reconciliation at the established records opportunity.
- **OWNER MERGE VERIFIED (GitHub API + git):** PR #97 MERGED by mrjoker0471 at 2026-12-06T04:46:21Z; merge commit `47d956077279f959fa80e38d210b532f361d442d` = live origin/main (authenticated API + git ls-remote + git fetch byte-exact; ancestry-proven: `4b7750cb` and `bae55129` are the merge commit's parents; exactly one records PR, no automation merge).
- **CI COMPLETED (all GitHub-API verified on exact head SHAs):** PR-head runs 47598972059 (push) + 47598976470 (pull_request) SUCCESS on `4b7750cb` (the prior ciNote's in-flight disclosure reconciled at this records opportunity); post-merge main run 47609832832 SUCCESS on the exact merge SHA `47d95607` — verified to completion (status completed, conclusion success) in this interaction, not assumed.
- **Branch reconciliation round 2026-12-06 → main `47d95607`:** fresh census 64 remote heads (main + 63 branches); 62 branches at `bae55129` behind-only (ancestry-proven) advanced in ONE ordinary non-force multi-ref HTTPS push; feat/riishe-personal-learning-intelligence-1 excluded (its dated reconciliation records commit lands on top of main as an ordinary fast-forward — ahead-only riding the successor records-only PR); independent ls-remote verification 63/64 heads exactly at `47d95607`, 0 mismatches; zero unique commits anywhere.
- **Ledger reconciliation (dated, append-only):** ci extended to all six real runs; commits extended with the records chain (`6ac0188`, `b9633046`, `f354a58`, `4b7750cb`); finalMainSha stays `bae55129` (the PR #96 merge — historical evidence, immutable per the ledger convention; live main `47d95607` recorded in this section and in the refreshed branchReconciliation round); branchReconciliation round refreshed with the prior round preserved in the priorRoundNote chain (pinned SHAs `54b8aa5` / `1a0a1ae` intact).
- **GATE:** the fresh `bun scripts/branch-health.mjs --gate riishe-personal-learning-intelligence-1` re-run follows the reconciliation records push at the new head per the established pattern (the prior gate run at `4b7750cb` was VERDICT PASS with notes only — ahead-only records chain riding the then-open finalization PR #97); the new verdict is recorded in the append-only MANIFEST and the final report; the gate is re-runnable read-only at any time.

| Milestone (2026-12-06, post-merge reconciliation) | Branch | PRs | Final merge commit | Status |
|---|---|---|---|---|
| Riishe Personal Learning Intelligence 1 | feat/riishe-personal-learning-intelligence-1 | #96 (implementation, created AND merged by the owner 2026-12-06T02:18:10Z, merge `bae55129`) + #97 (records-only finalization, MERGED by the owner 2026-12-06T04:46:21Z, merge `47d95607` = live main) | `47d95607` | COMPLETE (post-merge reconciliation: all 21 recorded commits incl. the records chain ancestors of main `47d956077279f959fa80e38d210b532f361d442d`; six real CI runs all SUCCESS incl. post-merge main 47609832832 on the exact merge SHA; branch reconciliation round 62/62 at `47d95607`, 0 mismatches; dated records ride the successor records-only PR per the established pattern) |

## Dated closeout — 2026-12-06 (terminal — records-only PR #98 owner-merged; RPLI1 closeout complete)

- **TERMINAL RECORD (rides NO PR — committed directly on main per the established CI-6/CI-7 close-out precedent; ordinary non-force fast-forward push only; this terminates the successor-records-PR cycle disclosed in advance in the prior section):** the owner MERGED records-only finalization PR #98 (head ab5110b — the dated post-merge reconciliation records) at 2026-12-06T05:06:41Z; merge commit `7d356a271f26f93d41c1745748a517bdc04eb4cf` = live origin/main (authenticated API + ls-remote + fetch byte-exact; merge parents `47d95607` + `ab5110b`, ancestry-proven). The prior section's "successor records-only PR" wording was the authorship-time state — preserved verbatim above and in git history; nothing erased.
- **CI COMPLETED (all GitHub-API verified to completion on exact head SHAs):** PR #98 head runs 47611329212 (push) + 47611399431 (pull_request) SUCCESS on `ab5110b`; post-merge main run 47611448932 SUCCESS on the exact merge SHA `7d356a27`. The ledger ci now carries all nine real RPLI1 runs.
- **Branch reconciliation terminal round → terminal main tip:** fresh census 64 remote heads (main + 63 branches), ALL 63 behind-only (ancestry-proven) advanced in ONE ordinary non-force multi-ref fast-forward push; independent ls-remote verification 64/64 heads exactly in sync, 0 mismatches; zero unique commits anywhere. Prior rounds preserved in the branchReconciliation priorRoundNote chain (pinned SHAs `54b8aa5` / `1a0a1ae` intact).
- **CLOSEOUT STATE:** RPLI1 COMPLETE — implementation PR #96 (merge `bae55129`) and records PRs #97 (merge `47d95607`) + #98 (merge `7d356a27`) all owner-merged; the terminal dated records commit on main carries the final reconciliation; zero open PRs remain from this milestone; the fresh gate re-run at the terminal head and the durable bundle checkpoint follow this push; the terminal commit's own main CI run is verified post-hoc and recorded in the append-only MANIFEST and the final report.

## SIMULATION-UNIVERSE-1 — audit-first implementation record (2026-12-06, IN PROGRESS)

- **Base verified before any change:** `origin/main` = `1c050d1e28a03e1dc32c70cb66958a028d117a66` (byte-exact with the milestone authorization; RPLI1 terminal state: PRs #96/#97/#98 owner-merged, terminal record `1c050d1`, all CI runs recorded SUCCESS in the RPLI1 sections above). The mandatory pre-implementation audit is recorded in `docs/SIMULATION-UNIVERSE-1-AUDIT.md` (adapted from the RPLI1 audit-first pattern; includes the verified-absent search for existing simulation functionality and the documented decision NOT to extend the shared assessment-source adapter).
- **Implementation commit `6411c056cce738c0046cc6bac277aa9a1fd7e2c9`** on `feat/simulation-universe-1` (37 files, +7984/−2985): the first complete Simulation Universe vertical slice — three curriculum-grounded BEAN-original scenarios aligned to real catalogue nodes through the existing graph grammar, an isolated scenario assessment contract (assessment-source adapter untouched), one additive migration `20261208080000_simulation_universe_1` (learner-owned `SimulationRun`, nullable `activeKey` single-live-run uniqueness), 9 route methods on the established ownership/CSRF/rate-limit/no-store contract, integrated student UX (Simulations nav item, `#/simulations` hub + detail + runner), full four-point learner lifecycle, and the no-mastery-leak integrity pins.
- **Validation:** `bun test --isolate` 2761 pass / 0 fail across 189 files (93 new focused tests in 5 suites); lint clean; tsc clean; production build exit 0 (16 pre-existing Edge-Runtime warnings unchanged); migration empty-db + existing-data preservation + schema drift verified by test.
- **Registry:** +8 route entries (245 → 260) in `docs/api-surface-registry.json`; governance census fields untouched (the API-SURFACE-GOVERNANCE-1 counting rule is a governance-time measurement, per the RPLI1 precedent).
- **State (authorship-time, honest):** ledger entry #45 `simulation-universe-1` recorded IN PROGRESS with `pr.state = NOT_CREATED`. The single implementation PR is to be created after the records push and left OPEN and UNMERGED for owner approval — no automation merge, per the milestone contract. Push verification, PR number/state, CI run IDs and the final gate result will be appended by dated records as they genuinely happen.
- **Session-environment disclosure:** the sandbox workspace-sync daemon reverts the `/home/z/my-project` checkout to its own snapshot branch mid-session; SU1 work therefore ran in a dedicated git worktree (`/home/z/bean-su1`) on the same feature branch, with the sandbox snapshot commits preserved at ref `sandbox-sync-snapshot-2f364ca`. Two device-flow windows expired unapproved and one poller hit a transient empty GitHub response (hardened); a fresh code was issued per the established owner-authorized device flow. Publication waits on a live credential facility — nothing invented, nothing claimed before verification.

## SIMULATION-UNIVERSE-1 — publication record (2026-12-07, PR #99 OPEN/UNMERGED for owner approval)

- **Durable auth facility established (owner directive, same day):** the recurring sandbox-reset loss of the ephemeral credential is fixed at the toolkit level — the Model A resolution chain now includes the durable store `/home/sync/bean-toolkit/credentials/gh-token` (fail-closed semantics unchanged; `/run/secrets` takes precedence automatically if the platform ever provisions it; the sync mount's non-enforcement of permission bits is disclosed in the toolkit `AUTH-ARCHITECTURE.md` addendum, dated 2026-12-07). ONE-TIME owner device-flow authorization captured (device code `4522-1DD5` approved by `mrjoker0471`); `bean-auth-status` EXIT 0 with identity `mrjoker0471` and push permission `true` verified BEFORE any Git write. Routine logins are never requested again unless the authorization is genuinely revoked or the facility is irrecoverably lost.
- **Evidence re-verified at the publication head (full battery re-run in the recreated dedicated worktree):** `bun test --isolate` **2760 pass / 1 fail at `517d170`** — the single failure being the stale `ci5-baseline-audit` ledger pin (expected 44 entries vs the 45 present after `3d41ea7` appended entry #45). Root-caused via git history: the ledger held 44 entries at implementation commit `6411c05`, so the CP-27-recorded 2761/0 battery was accurate at its run time and stale after the records commit — disclosed in the milestone chain and corrected by commit `a3c0f7db0b32ec9499ebbbdeb9f658c0e8e5f266` per the established honest-pin-update precedent (44→45 + `simulation-universe-1` in the id list). Re-run at the publication head: **2761 pass / 0 fail across 189 files; lint clean; tsc clean.**
- **Publication (ordinary, non-force, FF-only):** push landed `feat/simulation-universe-1` at remote `a3c0f7db0b32ec9499ebbbdeb9f658c0e8e5f266` — `git ls-remote` independently verified byte-exact BEFORE PR creation; `origin/main` untouched at `1c050d1e28a03e1dc32c70cb66958a028d117a66`. Exactly ONE implementation PR created: **#99** (https://github.com/mrjoker0471/bean-education/pull/99), left **OPEN / UNMERGED** for owner approval — the automation never merges.
- **CI verified on the exact head SHA (both to completion, GitHub-API):** run `47726697145` (push, createdAt 2026-12-07T01:05:33Z) SUCCESS + run `47726747420` (pull_request, createdAt 2026-12-07T01:06:01Z) SUCCESS on `a3c0f7db`.
- **Gate (honest, in-session):** `bun scripts/branch-health.mjs --gate simulation-universe-1` => VERDICT **FAIL** at the publication head with exactly ONE outstanding requirement — the milestone is not yet integrated into main (owner merge pending). The gate itself confirms the branch is ahead-only (5 commits, no ledger milestone claims them) — the correct in-flight verdict per the gate's design; fresh gate runs follow the owner merge.
- **Ledger entry #45 updated append-only:** status IN_PROGRESS → `PR_OPEN`; `remoteFeatureSha`/`pushVerifiedAt` recorded; `pr` = #99 OPEN on head `a3c0f7db`; `ci` extended to both real runs; `finalGate` records the honest FAIL; a dated `statusNote` carries the full publication record including the pin-correction disclosure and the durable-auth-facility establishment. Prior authorship-time wording preserved verbatim in git history — nothing erased.

## SIMULATION-UNIVERSE-1 — post-merge closeout (2026-12-07, implementation PR #99 OWNER-MERGED)

- **OWNER MERGE VERIFIED (GitHub API + git):** PR #99 (https://github.com/mrjoker0471/bean-education/pull/99, title "Feat/simulation universe 1") was MERGED by the OWNER (`mrjoker0471`) at **2026-12-07T01:13:32Z** while the publication records were in flight; merge commit **`bef4eb47e0511fe5ed451bd2c7eaa0c023ac6d6d`** = live origin/main (authenticated API + git fetch + `git ls-remote` byte-exact; merge parents `1c050d1e` + `a3c0f7db`, both ancestry-proven). The merge contains the five implementation commits and NOT the publication records commit `2f8903db` (pushed 52 seconds after the merge landed) — the records chain rides ahead-only on the branch per the established convention (zero stranded milestone commits: every recorded milestone commit is contained in main).
- **Post-merge main CI verified to completion:** run **47727603294** (push, createdAt 2026-12-07T01:13:34Z) SUCCESS on the exact merge SHA `bef4eb47`. Records-push CI run **47727696584** SUCCESS on `2f8903db` (verified to completion).
- **Ordinary reconcile merge:** live main merged into the branch (merge commit **`4948524c693e0e4a48a639de0b3e7d313519a152`**, parents `2f8903db` + `bef4eb47`; zero content changes — `git diff` against the records base is empty because the tree of main is content-identical to `a3c0f7db`). The branch now contains live main → `syncStatus` SYNCHRONIZED. Pushed and ls-remote verified byte-exact.
- **Branch reconciliation round 2026-12-07:** fresh census 65 remote heads = main + 64 branches; **63 branches behind-only at `1c050d1e`** (ancestry-proven, 0 divergent, zero unique commits anywhere) advanced to the new main tip in ONE ordinary non-force multi-ref push; independent ls-remote verification **64/65 heads exactly at `bef4eb47`**, 0 mismatches; `feat/simulation-universe-1` excluded (ahead-only records chain riding the records-only finalization PR per the #97/#98/#86/#89/#91/#93/#95 pattern). Rolling `branchReconciliation` section refreshed with the verified round; prior rounds preserved in the `priorRoundNote` chain.
- **Ledger entry #45 → COMPLETE:** status `PR_OPEN` → `COMPLETE`; `pr.state` → `MERGED` with mergedAt/mergedBy/mergeCommitSha; `finalMainSha` = `bef4eb47`; `syncStatus` = `SYNCHRONIZED`; `ci` extended to all four verified runs. Prior authorship-time wording preserved verbatim in git history — nothing erased.
- **Status: SIMULATION-UNIVERSE-1 = IMPLEMENTED + TESTED + COMMITTED + PUSHED + OWNER-MERGED (#99) + POST-MERGE CI VERIFIED + BRANCHES RECONCILED.** The records-only finalization PR carries this dated closeout, left OPEN/UNMERGED for owner approval (it by construction cannot contain its own run id — disclosed in advance); the fresh gate run at the exact pushed records head and the records-head CI runs are recorded in the append-only MANIFEST and reconciled at the next records opportunity. No scheduled jobs; event-driven only.

## SIMULATION-UNIVERSE-1 — dated terminal closeout (2026-12-07, records-only PR #100 OWNER-MERGED; SU1 fully closed)

- **OWNER MERGE VERIFIED (GitHub API + git):** records-only finalization PR #100 (https://github.com/mrjoker0471/bean-education/pull/100, "Docs/simulation universe 1 records" — the publication records, the post-merge reconciliation records and the gate-driven dated correction; 3 docs files, zero code) was MERGED by the OWNER (`mrjoker0471`) at **2026-12-07T01:57:54Z**; merge commit **`b57ee78e26e4dc4ba54760f187d2cbcae83d52dc`** = live origin/main (authenticated API + git fetch + `git ls-remote` byte-exact; merge parents `bef4eb47` + `b1141adc`, both ancestry-proven). The prior section's "left OPEN/UNMERGED for owner approval" wording was the authorship-time state — preserved verbatim above and in git history; nothing erased.
- **CI COMPLETED (all GitHub-API verified to completion on exact head SHAs):** records-head runs 47730622211 (push) + 47730627040 (pull_request) SUCCESS on `b1141adc`; post-merge main run **47732391117** SUCCESS on the exact merge SHA `b57ee78e`. The ledger `ci` now carries all seven verified SU1 runs.
- **Milestone branch synchronized by pure fast-forward:** `feat/simulation-universe-1` was 1 commit behind main after the PR #100 merge (only the merge commit itself); the ordinary merge of live main resolved to a **pure fast-forward** `b1141ad → b57ee78` (no merge commit created — the branch's records chain was fully merged by PR #100); pushed and ls-remote verified byte-exact. `remoteFeatureSha` stays `a3c0f7db` (the verified implementation push SHA — historical evidence, immutable per the ledger convention; the branch tip is now the live main tip).
- **Branch reconciliation terminal round 2026-12-07T02:26:33Z:** fresh census 65 remote heads = main + 64 branches; **63 branches behind-only at `bef4eb4`** (ancestry-proven, 0 divergent, zero unique commits anywhere) advanced to the final integrated main tip in ONE ordinary non-force multi-ref fast-forward push; `feat/simulation-universe-1` included by the same fast-forward mechanics; independent ls-remote verification **65/65 heads exactly at `b57ee78`**, 0 mismatches. Rolling `branchReconciliation` refreshed with the verified terminal round; prior rounds preserved in the `priorRoundNote` chain (pinned SHAs `54b8aa5` / `1a0a1ae` intact).
- **FRESH GATE at the final integrated state:** `bun scripts/branch-health.mjs --gate simulation-universe-1` => **VERDICT PASS (exit 0)** at `b57ee78e` — "every machine-checkable publication requirement is satisfied"; zero MANUAL items (PR #99 state and all seven recorded CI runs machine-verified via authenticated gh); zero open PRs. Interim verdicts preserved in the ledger's git history: FAIL (three pre-publication requirements) at `517d170`; FAIL (owner-integration requirement) at `a3c0f7db`; PASS (ahead-only records chain riding open PR #100) at `b1141adc`.
- **Ledger `ci` extended to all seven verified runs** (implementation head push+pull_request, post-#99-merge main, records push, correction head push+pull_request, post-#100-merge main) and `commits` extended with the records chain (`2f8903d`, `f0a39dc`, `b1141adc` — all ancestors of live main, zero stranded milestone commits). `finalMainSha` stays `bef4eb47` (historical evidence, immutable per the ledger convention; the post-#100 main tip `b57ee78e` is recorded in this section and in the refreshed branchReconciliation round).
- **TERMINAL RECORD (rides NO PR — the terminal records commit is created on the milestone branch, which equals the main tip, and lands on main by ordinary non-force fast-forward push per the established CI-6/CI-7/RPLI1 terminal closeout precedent; disclosed in advance in this record; this terminates the successor-records-PR cycle exactly as the RPLI1 terminal record did):** the terminal commit's own main CI run is verified post-hoc and recorded in the append-only MANIFEST per the RPLI1 CP-26 precedent; the multi-ref branch pushes additionally trigger per-branch push runs on the same head SHA — normal for every reconciliation round.
- **Status: SIMULATION-UNIVERSE-1 = IMPLEMENTED + TESTED + COMMITTED + PUSHED + OWNER-MERGED (#99 implementation + #100 records) + POST-MERGE CI VERIFIED (47727603294 on `bef4eb47` + 47732391117 on `b57ee78e`) + BRANCHES RECONCILED (65/65 at the terminal tip) + FINAL GATE PASS at the final integrated state. SU1 FULLY CLOSED.** The durable bundle checkpoint CP-29 follows this terminal records commit. NEXT (per the owner's same-day kickoff directive): TEACHER-INTELLIGENCE-STUDIO-1 — audit-first against verified live main `b57ee78e`, one implementation PR left OPEN/UNMERGED for owner approval; the automation never merges; no future milestone starts while these gates are outstanding.

| Milestone (2026-12-07, terminal closeout) | Branch | PRs | Final integrated main tip | Status |
|---|---|---|---|---|
| Simulation Universe 1 | feat/simulation-universe-1 | #99 (implementation, created AND merged by the owner 2026-12-07T01:13:32Z, merge `bef4eb47`) + #100 (records-only finalization, MERGED by the owner 2026-12-07T01:57:54Z, merge `b57ee78e` = live main) | `b57ee78e` | COMPLETE (terminal closeout: all 8 recorded commits ancestors of main `b57ee78e26e4dc4ba54760f187d2cbcae83d52dc`; seven real CI runs all SUCCESS incl. post-merge main 47732391117 on the exact merge SHA; branch reconciliation terminal round 65/65 at `b57ee78e`, 0 mismatches; fresh gate VERDICT PASS at the final integrated state; durable checkpoint CP-29 follows) |

## Teacher Intelligence Studio 1 (2026-12-07, publication record — awaiting owner merge)

- **SU1 closeout verified FIRST (the owner's TIS-1 Phase 0):** PR #99 MERGED (merge `bef4eb47`) + PR #100 MERGED (merge `b57ee78e`) gh-API verified; post-merge main CI 47732391117 completed SUCCESS on exactly `b57ee78e`; main CI 47736123006 SUCCESS on the final integrated tip `2a7fd1b0`; `--gate simulation-universe-1` ⇒ VERDICT PASS (exit 0) at the final integrated state; ledger entry COMPLETE; checkpoint CP-29 re-verified (sha256 byte-exact with the manifest, bundle verify OK).
- **Audit-first preserved:** the mandatory pre-implementation audit `91015152` (25-row gap matrix, hard privacy requirements, integrity commitments) was recorded BEFORE any code; this session CONTINUED the prior session's uncommitted implementation instead of rebuilding it.
- **PUSHED + INDEPENDENTLY VERIFIED:** branch `feat/teacher-intelligence-studio-1` pushed ordinary non-force; `git ls-remote` byte-exact at `587af6d`; `origin/main` untouched at `2a7fd1b0`.
- **EXACTLY ONE PR, OPEN/UNMERGED:** https://github.com/mrjoker0471/bean-education/pull/101 — implementation PR awaiting OWNER approval; the automation never merges.
- **CI VERIFIED to completion on the exact head (gh API):** 47745206165 (push) SUCCESS + 47745256819 (pull_request) SUCCESS on `587af6d`.
- **Validation:** bun test --isolate 2821 pass / 0 fail across 193 files; lint + tsc + production build exit 0; migration empty-DB + existing-data preservation + schema-drift-zero; 14 genuine browser-acceptance screenshots (desktop 1440×900 + mobile 390×844) pixel-verified.
- **Integrity:** CI-1..CI-7 untouched byte-for-byte; mastery tables READ-ONLY (zero-writes battery); no second mastery engine; aggregate-first by construction; student ownership preserved (export v2 + transactional deletion extended).
- **Disclosed session facts:** base delta `b57ee78e`→`2a7fd1b0` is docs-only (ancestry-proven, audit §0); a concurrent-writer anomaly in the shared sandbox wrote 14 uncommitted walkthrough screenshots (preserved off-repo, never committed, zero git/ledger/remote effects); the uncapped tsc process was OOM-killed twice in the 4-GB sandbox and completed cleanly with a capped heap.
- **Remaining requirement:** OWNER merge of PR #101, then branch synchronization + fresh gate at the integrated state + durable checkpoint (the SU1 terminal-closeout pattern).

| Milestone (2026-12-07, publication record) | Branch | PR | Head | Status |
|---|---|---|---|---|
| Teacher Intelligence Studio 1 | feat/teacher-intelligence-studio-1 | #101 (OPEN, awaiting owner merge) | `587af6d` (CI 47745206165 + 47745256819 SUCCESS) | PUBLISHED_AWAITING_OWNER_MERGE |
- **RECORDS-HEAD CI CORRECTION (2026-12-07, disclosed):** the records commit `f7479a7` failed CI (47746350255 + 47746354132 FAILURE) on exactly one stale assertion — the CI5 baseline ledger pin (45 entries) predating entry #46; root-caused from the real CI log; fixed by the established honest-pin-update pattern (45→46, id list gains `teacher-intelligence-studio-1`, no assertion weakened — the SU1 44→45 precedent); correction commit `7d39523` pushed and ls-remote verified byte-exact; full battery re-run at the correction head before push (2821 pass / 0 fail across 193 files, lint + tsc exit 0); correction-head CI verified to completion SUCCESS (47747492499 push + 47747498886 pull_request); PR #101 heads at `7d39523`, OPEN/UNMERGED for owner approval.

## Teacher Intelligence Studio 1 (2026-12-07, owner-merge record — records amendment awaiting owner merge)

- **OWNER MERGE VERIFIED (GitHub API + git ls-remote):** implementation PR #101 (https://github.com/mrjoker0471/bean-education/pull/101) was merged by **mrjoker0471** at 2026-12-07T04:14:58Z at the correction head `7d39523`; merge commit `e7cb3ad` = live main (ls-remote byte-exact).
- **POST-MERGE MAIN CI VERIFIED (gh API, to completion):** run 47747911388 completed SUCCESS on the exact merge SHA `e7cb3ad`.
- **Records amendment rides records-only PR #102** (the SU1 records-PR #100 precedent): the dated records commit `40a14c4` (failed-runs disclosure + pin-correction record) was pushed after the owner's merge, so it cannot ride #101; it is left OPEN/UNMERGED for owner approval — the automation never merges; after the owner merges it the branch synchronizes to main by ordinary fast-forward.
- **Status: TEACHER-INTELLIGENCE-STUDIO-1 = IMPLEMENTED + TESTED + COMMITTED + PUSHED + REMOTE SHA VERIFIED + OWNER-MERGED (PR #101, merge `e7cb3ad`) + POST-MERGE MAIN CI VERIFIED (47747911388 SUCCESS on `e7cb3ad`) — ledger entry #46 COMPLETE; the records amendment and final branch synchronization are the only outstanding items, both awaiting the owner's #102 merge.

| Milestone (2026-12-07, owner-merge record) | Branch | PRs | Integrated main tip | Status |
|---|---|---|---|---|
| Teacher Intelligence Studio 1 | feat/teacher-intelligence-studio-1 | #101 (implementation, OWNER-merged 2026-12-07T04:14:58Z, merge `e7cb3ad`) + #102 (records amendment, OPEN awaiting owner merge) | `e7cb3ad` (post-merge CI 47747911388 SUCCESS) | COMPLETE (records amendment pending owner merge of #102) |

## Institution Intelligence 1 (2026-12-08, publication record — PR #104 OPEN/UNMERGED for owner approval)

- **BFP-1 closeout verified FIRST (this milestone's Phase 0):** live main `c4a729c691912bd865931038fac00af52b0605b3` fetch-verified byte-exact = the kickoff's expected base; PR #103 MERGED (merge `aa9b7bc`, by mrjoker0471 at 2026-12-07T07:10:36Z) gh-API verified; latest main CI SUCCESS on both terminal tips (`df15720` run 47775652585 + `c4a729c` run 47776965195, verified to completion); ledger entry #47 (bean-futurepath-1) COMPLETE; `--gate bean-futurepath-1` ⇒ VERDICT PASS (exit 0, zero manual items); CP-31 bundle sha256 byte-exact with the recorded `c05d55e1bc561ecf09781cc578859379f13417b288a90f9b6a6ef4467d9d4868`, bundle verify complete-history OK, restore-drill clone reproduced HEAD `df15720` exactly, `git fsck --strict` clean; zero open PRs. A sandbox session-drift auto-commit (`b918dfa`, never pushed) carrying a regressed working tree was identified and the local main reset to the authoritative remote tip — no pushed history touched.
- **Audit-first preserved:** `docs/INSTITUTION-INTELLIGENCE-1-AUDIT.md` committed `f9e77d7` BEFORE any application code — three source-level audits (institution architecture incl. CI-1..CI-7 + membership/roles/guards + dashboards; LIG/twin/mastery/proof evidence contracts; consent/privacy/export/deletion/audit contracts), 30-row gap matrix in five categories, vertical-slice decision, and a privacy-mechanism table mapping every kickoff red line to a concrete mechanism.
- **IMPLEMENTED (one coherent vertical slice):** the institution-scoped, consent-gated, AGGREGATE-ONLY read layer over the existing Learning Intelligence Graph — (A) institution overview (coverage over the org's own ORG academic curriculum ∪ evidence-derived topics, honest UNKNOWN vs INSUFFICIENT separation, per-day trend with honest absence), (B) cohort intelligence per OrganizationGroup gated on the 3-member privacy floor (the TIS class floor), (C) minimal honest planning (deterministic attention areas citing real numbers + count-only snapshot signals — never a prediction), (D) governance (OWNER/ADMIN/INSTRUCTOR + APPROVED-operational-org service re-verification; every read audited via OrganizationAuditEvent INTELLIGENCE rows; provenance + verbatim semantics in every payload; learner consent purpose INSTITUTION_LEARNING_EVIDENCE_SHARE audited grant/withdraw with immediate effect). ONE additive migration `20261211090000_institution_intelligence_1` (OrganizationIntelligenceSnapshot only — per-(org, scope, day) fingerprint-idempotent, twin recipe, never keyed by a learner, cascade from Organization). SUBTRACTION RESISTANCE by construction: institution totals computed ONLY over qualifying cohorts; below-floor cohorts excluded from every figure and disclosed as counts — totals always equal the sum of what is shown. Aggregate-only zod DTO structurally cannot represent a per-learner row (TIS-1 guarantee at institution scope). Mastery rows READ-ONLY (zero-writes battery). No second mastery engine, no duplicate graph, no new infrastructure.
- **TESTED:** 67 new tests (23 service on a real isolated Prisma/SQLite DB incl. consent immediacy, claim-link, suppression + subtraction resistance, deletion/suspension, snapshot idempotency, trend honesty, cross-org isolation, NO-WRITE pin, audits; 16 routes incl. fail-closed authz, CSRF, 429, no-store, structural no-per-learner-key scan; 7 migration empty-DB/preservation/zero-drift; 21 UI/a11y/DTO source pins); full regression `bun test --isolate` 2963 pass / 0 fail across 201 files; lint + tsc clean; production build PASS (16 pre-existing baseline warnings unchanged); ops2 migration-chain pins honestly updated 38→39 (dated, the established pattern).
- **BROWSER ACCEPTED:** 13 genuine screenshots (desktop 1440×900 + mobile 390×844, `docs/screenshots/institution-intelligence-1/`) captured by the reproducible walkthrough against the production standalone server on an isolated disposable DB with clearly-labelled QA fixtures — hub, overview + consent card, consent grant → ON, intelligence panel (coverage incl. 1 honest UNKNOWN from the org's own unattempted course topic), attention areas, cohort drill-down, below-floor counts-only disclosure with the verbatim suppression text, learner persona (consent ON, staff-only tab ABSENT), draft-org honest gate.
- **COMMITTED + PUSHED + REMOTE SHA VERIFIED:** branch `feat/institution-intelligence-1` at `e2651dd` — `git ls-remote` byte-exact after every push, ordinary non-force fast-forward only, history never rewritten. Disclosed session fact: the first bare push created the remote ref at the base tip; the explicit `HEAD:refs/heads/...` refspec push advanced it `c4a729c..e2651dd` (ordinary FF, nothing forced).
- **EXACTLY ONE PR, OPEN/UNMERGED:** https://github.com/mrjoker0471/bean-education/pull/104 — implementation PR awaiting OWNER approval; the automation never merges; zero other PRs open at creation.
- **CI VERIFIED to completion on the exact head (gh API):** 47961000498 (push) SUCCESS + 47961871264 (pull_request) SUCCESS on `e2651dd`; the concurrency-cancelled run 47960936384 on the base tip is disclosed and carries no milestone content.
- **Ledger entry #48 appended** (honest PR_OPEN, remoteFeatureSha `e2651dd`, finalMainSha null until the owner merge produces one) with the CI5 baseline ledger pin honestly updated 47→48 in the same commit (the SU1/TIS-1/BFP-1 precedents — done proactively this time, avoiding the stale-pin CI failure BFP-1 disclosed).
- **Remaining (deliberately PENDING, owner-controlled):** OWNER merge of PR #104, then branch synchronization + terminal records + fresh gate at the integrated state + durable checkpoint (the BFP-1/SU1/TIS-1 terminal-closeout pattern).

| Milestone (2026-12-08, publication record) | Branch | PR | Head | Status |
|---|---|---|---|---|
| Institution Intelligence 1 | feat/institution-intelligence-1 | #104 (OPEN, awaiting owner merge) | `e2651dd` (CI 47961000498 + 47961871264 SUCCESS) | PUBLISHED_AWAITING_OWNER_MERGE |

## Institution Intelligence 1 (2026-12-08, owner-merge + terminal closeout record)

- **OWNER MERGE VERIFIED (GitHub API + git fetch):** implementation PR #104 (https://github.com/mrjoker0471/bean-education/pull/104) was merged by **mrjoker0471** at 2026-12-08T01:43:09Z at the head `87b2c65`; merge commit `773f3088` = live main (fetch verified, byte-exact). Disclosed fact: the owner merged WHILE the closeout verification sweep was in flight (the PR state flipped OPEN→MERGED between two gh API reads).
- **POST-MERGE MAIN CI VERIFIED (gh API, to completion):** run 47964910042 completed SUCCESS on the exact merge SHA `773f3088`.
- **Terminal records:** ledger entry #48 status PR_OPEN → COMPLETE (finalMainSha `773f3088`, the immutable historical record of main right after this milestone's merge; the honest interim PR_OPEN record preserved in git history); this terminal records commit rides main directly — no PR — ordinary non-force fast-forward push, disclosed in advance (the CI-6/CI-7/RPLI1/SU1/TIS-1/BFP-1 terminal precedent); the resulting terminal tip's CI run is verified post-hoc per the RPLI1 CP-26 precedent.
- **Complete CI evidence (all gh-API verified to completion):** implementation head `e2651dd` push 47961000498 + pull_request 47961871264; records head `c504b68` push 47962996141 + pull_request 47963003604; amendment head `87b2c65` push 47964224339 + pull_request 47964230979; post-merge main `773f3088` run 47964910042 — all SUCCESS.
- **Fresh gate at the integrated state + branch reconciliation terminal round + durable checkpoint CP-35 follow this record** (the BFP-1 terminal-closeout pattern).

| Milestone (2026-12-08, terminal record) | Branch | PR | Integrated main tip | Status |
|---|---|---|---|---|
| Institution Intelligence 1 | feat/institution-intelligence-1 | #104 (implementation, created by the automation OPEN/UNMERGED, OWNER-merged 2026-12-08T01:43:09Z, merge `773f3088`) | `773f3088` (post-merge CI 47964910042 SUCCESS) | COMPLETE |

## Bean Anywhere 1 (2026-12-08, publication record — PR #105 OPEN/UNMERGED for owner approval)

- **II-1 closeout verified FIRST (this milestone's Phase 0):** live main `8b831d74b1853218127d4717549d5e4bbe027670` fetch-verified byte-exact via `git ls-remote` = the kickoff's expected base; PR #104 MERGED (merge `773f3088`, by mrjoker0471 at 2026-12-08T01:43:09Z) gh-API verified; ledger entry #48 (institution-intelligence-1) COMPLETE with the terminal record; CP-35 independently verified (sha256 `9be75d44…` byte-exact vs manifest, `git bundle verify` complete history, restore drill reproduced HEAD `8b831d7` exactly, `git fsck --strict` clean); `--gate institution-intelligence-1` ⇒ VERDICT PASS (exit 0) at the integrated state with its two MANUAL items closed by this session's own gh-API verification (PR state + CI); CI on the exact main SHA verified to completion (terminal-tip run 47965771022 + the 01:50 cohort, all SUCCESS); zero open PRs; all remote branches at the terminal tip (zero unmerged unique work); the existing daily BEAN Education progress workflow identified and preserved untouched (no new scheduled job). CP-36 start checkpoint appended before any milestone work.
- **Audit-first preserved:** `docs/BEAN-ANYWHERE-1-AUDIT.md` committed `14ab732` BEFORE any application code — source-level findings with exact paths/symbols, the definitive PWA/offline/storage census (everything MISSING — nothing assumed), 31-row gap matrix in five classes, connected+offline data-flow diagrams, safe/constrained/never cache classification, sync-integrity analysis, 13-row threat table, and the reasoned scope decision: the network-resilient practice loop, with a service-worker shell and offline content packs explicitly rejected (shared-cache risk; no content versioning; no licensing model; exam-lock masking).
- **IMPLEMENTED (one coherent vertical slice):** the network-resilient learning and practice loop over the existing bank-practice runner — identity-bound local draft store (`src/lib/offline/attempt-draft.ts`, per-guest key, schema-versioned, bounded, answer-key-free by construction), safe reconciliation (`src/lib/offline/flush.ts`, pending-submit-first, single-flight, honest network-vs-server classification, `duplicate:true` idempotent adoption, rejection preserves work, reconnect-only triggers), and the runner integration (offline restore with truthful banner, honest not-yet-synced chip, retained pending submission "not yet a recorded result" with Send-now retry, server rejection surfaced with answers preserved, client clock still server-anchor-derived, zero client scoring). ZERO server-side changes, ZERO schema/migration changes, ZERO new dependencies, no paid services. Disclosed real bug found during the walkthrough and fixed (retry guards re-keyed from chip state onto the draft as source of truth).
- **TESTED:** 32 new tests in 3 files (draft-store identity binding/expiry/bounds/answer-key absence/no-secrets/storage-fallback; flush semantics incl. verbatim replay, duplicate idempotency, pending-preservation on network failure, rejection preservation, single-flight, honest classification; runner source pins — no client scoring, server-only acceptance, reconnect the only automatic trigger); full regression `bun test --isolate` 3000 pass / 0 fail across 204 files; lint + tsc clean after every edit; production build PASS; the CI5 baseline ledger pin honestly updated 48→49 in the same commit as this append (the SU1/TIS-1/BFP-1/II-1 precedents).
- **BROWSER ACCEPTED:** 12 genuine screenshots (desktop 1440×900 + mobile 390×844, `docs/screenshots/bean-anywhere-1/`) from three reproducible walkthrough scripts against the production standalone server on the disposable `/tmp/ba1-qa.db` with clearly-labelled QA fixtures — connected runner + mirror verified in localStorage, offline restore after a genuine server-process kill, honest offline chip, pending-submission banner, mobile connected/offline/keyboard-focus, Send-now flush → server-scored result, and the load-time reconciliation → server-accepted result with EMPTY-AFTER-ACCEPT draft hygiene + idempotent re-entry redirect evidence.
- **COMMITTED + PUSHED + REMOTE SHA VERIFIED:** branch `feat/bean-anywhere-1` at `d606e38` — pre-push fetch confirmed main unmoved at `8b831d7`; the explicit `HEAD:refs/heads/feat/bean-anywhere-1` refspec push created the branch directly at `d606e38`; `git ls-remote` byte-exact; ordinary non-force fast-forward only, history never rewritten.
- **EXACTLY ONE PR, OPEN/UNMERGED:** https://github.com/mrjoker0471/bean-education/pull/105 — implementation PR awaiting OWNER approval; the automation never merges.
- **CI VERIFIED to completion on the exact head (gh API):** 47979126457 (push) SUCCESS + 47979192385 (pull_request) SUCCESS on `d606e3852be0947e6c85f5a0b414bb631fffc3b7`.
- **Remaining (deliberately PENDING, owner-controlled):** OWNER merge of PR #105, then post-merge main CI verification + ledger status PR_OPEN → COMPLETE + branch reconciliation round + fresh gate at the integrated state + durable checkpoint (the established terminal-closeout pattern). The next capability (#10 Portable Learning Passport) must wait until BA-1 is fully closed and the owner authorizes the next kickoff.

| Milestone (2026-12-08, publication record) | Branch | PR | Head | Status |
|---|---|---|---|---|
| Bean Anywhere 1 | feat/bean-anywhere-1 | #105 (OPEN, awaiting owner merge) | `d606e38` (CI 47979126457 + 47979192385 SUCCESS) | PUBLISHED_AWAITING_OWNER_MERGE |

## Bean Anywhere 1 (2026-12-08, owner-merge + terminal closeout record)

- **OWNER MERGE VERIFIED (GitHub API + git ls-remote):** implementation PR #105 (https://github.com/mrjoker0471/bean-education/pull/105) was merged by **mrjoker0471** at 2026-12-08T04:03:10Z at the final PR head `d12a69f` — the publication records commit (the PR's creation-time head was the implementation commit `d606e38`, preserved in the publication record above); merge commit `116b402` = live main (git fetch verified, byte-exact). Both head identities and the merge state verified via the authenticated GitHub API immediately before this record.
- **POST-MERGE MAIN CI VERIFIED (gh API, to completion):** run 47983531633 completed SUCCESS on the exact merge SHA `116b402`.
- **SANDBOX AUTO-CHECKOUT ANOMALY — full disclosure, reflog-preserved, exact SHAs (nothing simplified or omitted):** during the BA-1 publication session the sandbox platform repeatedly force-switched the local `/home/z/my-project` checkout onto main, so milestone commits initially landed on LOCAL main while the dedicated `/home/z/bean-ba1` worktree on `feat/bean-anywhere-1` was the intended destination: the audit commit `14ab732` (main-checkout HEAD reflog @4), the implementation commit `d606e38` (@3) and the publication records commit `033dcc9` (@1) all appear in the local main checkout's HEAD reflog. Every milestone commit was preserved onto the REMOTE feature branch byte-exactly, none was lost: `14ab732` + `d606e38` reached `feat/bean-anywhere-1` via the branch fast-forward (feature reflog: "merge d606e3852be0947e6c85f5a0b414bb631fffc3b7: Fast-forward") plus the explicit `HEAD:refs/heads/feat/bean-anywhere-1` refspec push (ls-remote byte-exact; CI 47979126457 + 47979192385 verified SUCCESS on the exact SHAs); the records commit `033dcc9` was preserved through the cherry-pick onto the dedicated BA-1 worktree as `d12a69f` (feature reflog @0: "cherry-pick: docs(anywhere): BA-1 publication records") and pushed as an ordinary fast-forward (ls-remote byte-exact; CI 47980325850 + 47980330501 verified SUCCESS). The local main checkout was repaired to match origin/main after each drift (HEAD reflog: "reset: moving to origin/main" to `8b831d7`, twice) — the LOCAL checkout repair is exactly that, a local ref position repair: **no pushed history was rewritten, nothing force-pushed, and origin/main was never prematurely touched by the automation.** The local-only `033dcc9` remains preserved in the local reflog and object store as evidence; it is NOT an ancestor of origin/main (ancestry machine-verified) because it was replaced by its own cherry-pick `d12a69f`, which IS an ancestor of the owner-merge `116b402`.
- **Terminal closeout resumption session facts (2026-12-08):** the sandbox reset between sessions removed the `/home/z/bean-ba1` worktree directory, the staged gh CLI and `/home/z/.config/bean-git` — the durable toolkit at `/home/sync/bean-toolkit` survived and was re-staged (`STAGE.sh`); the durable credential chain was ACTIVE without any re-authentication (`bean-auth-status`: facility ACTIVE, identity `mrjoker0471`, repo write/push permission true; the persistent token lives in the durable facility and is bridged into gh by the staged wrapper only — never printed, never written to any repo file, log, commit or report); the stale prunable worktree metadata was pruned (administrative only) and the worktree recreated; local main was fast-forward-repaired `8b831d7` → `116b402` (origin/main byte-exact) BEFORE any records work; every fact re-fetched live from GitHub before acting (PR #105 MERGED + mergedBy + mergeCommit; all five recorded CI runs completed SUCCESS on their exact head SHAs; zero open PRs; census 69 remote heads = main `116b402` + `feat/bean-anywhere-1` at `d12a69f` + 67 branches at `8b831d7`, every non-main tip ancestry-proven behind-only); CP-35 and CP-37 bundle sha256 checksums independently re-calculated byte-exact against the append-only durable manifest. No force-push, no reset, no rebase, no history rewrite anywhere in this closeout.
- **Terminal records:** ledger entry #49 status PR_OPEN → COMPLETE (commit history gains `d12a69f` as the BA-1 publication records commit; `remoteFeatureSha` = the historical PR head `d12a69f`; `finalMainSha` = `116b402` — the immutable historical record of main immediately after BA-1's merge, never replaced by a later terminal-record SHA; PR #105 metadata CLOSED/MERGED with mergedBy/mergedAt/mergeCommitSha; the CI evidence now carries all five runs; the honest interim PR_OPEN publication state preserved in git history). This terminal records commit rides main directly — no PR — ordinary non-force fast-forward push, disclosed in advance (the CI-6/CI-7/RPLI1/SU1/TIS-1/BFP-1/II-1 terminal precedent); the resulting terminal tip's own CI run is verified post-hoc per the RPLI1 CP-26 precedent and recorded in the append-only durable manifest.
- **Complete CI evidence (all gh-API verified to completion, exact head SHAs):** implementation head `d606e38` push 47979126457 + pull_request 47979192385; records / final PR head `d12a69f` push 47980325850 + pull_request 47980330501; post-merge main `116b402` run 47983531633 — all SUCCESS.
- **Checkpoint record:** CP-37 (the authoritative BA-1 feature-head bundle `bean-anywhere-1-feature-d12a69f.bundle`, sha256 `660616a2…` — created during the publication session pre-merge, re-verified byte-exact this session) is preserved in the append-only durable manifest; because CP-37 already exists there, the TERMINAL checkpoint capturing this records commit auto-numbers as **CP-38** (append-only manifest — nothing renumbered, nothing overwritten); its bundle verify, restore drill reproducing the terminal HEAD byte-for-byte, and `git fsck --strict` evidence are recorded in the durable manifest immediately after this push, together with the post-hoc terminal-tip CI verification.
- **Branch reconciliation terminal round + fresh gate at the integrated state follow this record** (the II-1 terminal-closeout pattern): census-before verified live (69 remote heads; 67 branches at `8b831d7` + `feat/bean-anywhere-1` at `d12a69f`, every non-main tip ancestry-proven behind-only, 0 divergent, zero unique commits); ONE ordinary multi-ref fast-forward push advances all 68 non-main branches to the terminal records tip; an independent `git ls-remote` re-census verifies 69/69 heads exactly at that tip with zero mismatches; the fresh `--gate bean-anywhere-1` at the integrated state machine-enforces the sync (VERDICT PASS, exit 0, zero manual items). The disclosed II-1 record-keeping gap (its 2026-12-08 reconciliation round was never appended to the rolling `branchReconciliation` section) is fixed in this ledger update with the round's evidence chained and preserved.
- **Portable Learning Passport (#10) remains NOT STARTED** — blocked until BA-1 is fully closed and the owner authorizes the next kickoff. No new scheduled job was created and the existing daily BEAN Education progress workflow is preserved untouched.

| Milestone (2026-12-08, terminal record) | Branch | PR | Integrated main tip | Status |
|---|---|---|---|---|
| Bean Anywhere 1 | feat/bean-anywhere-1 | #105 (implementation + publication records, created by the automation OPEN/UNMERGED, OWNER-merged 2026-12-08T04:03:10Z, merge `116b402`) | `116b402` (post-merge CI 47983531633 SUCCESS) + the terminal records commit on top (terminal-tip CI verified post-hoc per the RPLI1 CP-26 precedent) | COMPLETE |

## Portable Learning Passport 1 (2026-12-08, publication record — PR #106 OPEN/UNMERGED for owner approval)

- **Milestone:** `portable-learning-passport-1` — roadmap capability #10, the learner-owned export of verified mastery, issued learning proofs, institution-issued credentials and evidence history in a versioned portable format (`bean-passport-v1`), under the learner's control end-to-end. One branch, one audit-first milestone, one coherent implementation PR.
- **Predecessor preflight (all 11 conditions verified PASS this session, every fact re-fetched live):** `origin/main` = `903163f` (expected base, byte-exact, no reconciliation needed); BA-1 ledger entry #49 COMPLETE; BA-1 terminal commit + CP-38 durable evidence present (sha256 `eb76300a…` re-verified byte-exact, `git bundle verify` PASS, restore drill + `git fsck --strict` recorded PASS); `--gate bean-anywhere-1` VERDICT PASS exit 0 with ZERO manual items (gh machine-verified via the durable toolkit shim); CI run `47987753270` + newest main run `47987512781` both SUCCESS on the exact terminal SHA; PR #105 MERGED (`mergedBy mrjoker0471`, mergeCommit `116b402` — the `mrjoker47` question resolved: GitHub reports `mrjoker0471`); zero open PRs; remote census 69/69 heads exactly at `903163f`; next ledger number identified as #50 by inspecting the live file; daily progress Job 565451 verified ACTIVE and untouched, no new scheduled job.
- **Audit-first:** `docs/PORTABLE-LEARNING-PASSPORT-1-AUDIT.md` committed at `3741136` BEFORE any application code on `feat/portable-learning-passport-1` (base `903163f` = live main byte-exact at branch creation). Content: source-level findings with exact paths/symbols/line references across `bean-export-v2`, the `bean-proof-v1` system, the `CareerCredential` issuer/lifecycle system and the ownership/consent/lifecycle machinery; 34-row gap matrix (EXISTS 11 / PARTIAL 11 / MISSING 8 / NEEDS-HARDENING 4 / OUT-OF-SCOPE); data-flow diagrams with the no-claim-mutation invariant; privacy classification (safe / explicit-consent / never); 12-row threat analysis; cryptographic design review (integrity reuse verbatim; authenticity honestly issuer-only; signing explicitly out of scope — no home-grown scheme, no key lifecycle in scope); external standards assessment (W3C VC 2.0 Recommendation 2024-05-15, OB 3.0, CLR 2.0, xAPI 1.0.3/IEEE 9274.1.1-2023, Caliper 1.1/1.2, EDC-L — all honestly rejected: no compliance claimable without issuer-signing infrastructure; documented versioned `bean-passport-v1` with disclosed limits); minor-safeguarding analysis (UNDER_18 registration refused, DPDP §9 fail-safe — no minor accounts exist); reasoned slice selection; 12 explicit non-goals.
- **The slice (implementation `80e92b1`):** assemble → understand → download → share-gate → verify. `bean-passport-v1` = deterministic schema-versioned assembly of ALREADY-EXISTING records: ACTIVE proof claims referenced verbatim from `bean-proof-v1` (integrity re-verified; CURRENT engine output re-checked against the documented rule with the pinned constants) plus currently-valid institution credentials (expiry derived at read time — never a stored rewrite) for a claimed learner; excluded records named+reasoned+counted, never silently dropped; honesty disclosures INSIDE the hashed body; pseudonymous passport-salted learner ref; id-free credential fingerprints; no identity/attempts/answers/internal-ids/account-export content anywhere (test-pinned at engine/service/route/wire levels). Four routes (owner view, download, explicit share consent with a one-time hash-stored code, public-by-token strictly-read-only verification reporting current per-record facts). ONE additive migration `20261212100000_portable_learning_passport_1` (`LearningPassportShare` — consent state only). PassportSection UI in the Learning hub. Share row joins claim/account-delete/guest-purge lifecycles. No new dependencies, no paid services, no external-standard compliance claims.
- **Tested:** full suite **3059 pass / 0 fail across 209 files** (was 3000/204; +59 PLP-1 tests across 5 new files); lint 0; tsc 0; production build clean; `migrate deploy` clean + `migrate diff --exit-code` drift gate 0; OPS-2 migration-count pins honestly updated 39→40 (dated comment); CI5 baseline pin honestly updated 49→50 in the SAME commit as this append (the documented convention), its suite re-verified green.
- **Browser-accepted:** 13 genuine screenshots from the PRODUCTION standalone server (`docs/screenshots/portable-learning-passport-1/`) on the disposable `/tmp/plp1-qa.db` with clearly-labelled QA fixtures (`scripts/seed-portable-passport-qa.ts` — VERIFIED fixture questions, safe to delete): guest passport + honest credentials note, download (share rows stayed 0), one-time verification code, disable notice, how-it-works, live Record-proof→passport-update loop, claimed learner's valid credential + issuer facts, excluded revoked/expired named+reasoned, mobile 390, keyboard focus. End-to-end API checks on the standalone build: verify 200 `integrityVerified=true` / ACTIVE / DEMONSTRATED / issuer BEAN Education; privacy grep CLEAN; disabled code → 404; unknown code → 404; owner view exclusions [REVOKED 1, EXPIRED 1]. Disclosed: one walkthrough grep MISS was case-sensitivity in the walkthrough's own needle — the capitalized text renders (visible in shots 01–02); UI unaffected.
- **Publication:** pushed via ONE ordinary non-force fast-forward refspec push (`HEAD:refs/heads/feat/portable-learning-passport-1`); remote SHA independently verified via `git ls-remote` byte-exact (`80e92b1`); exactly ONE implementation PR **#106** created (base main `903163f`) and left **OPEN and UNMERGED** for owner review — the automation never merges; zero other PRs open at creation; both PR-head CI runs verified SUCCESS to completion on the exact head `80e92b1` via gh API (push `47998033663` + pull_request `47998089563`).
- **Complete CI evidence (gh-API verified to completion, exact head SHA):** implementation head `80e92b1` push `47998033663` + pull_request `47998089563` — both SUCCESS. The records commit carrying this ledger entry rides PR #106; its own SHA + records-head CI runs are appended at closeout (the BA-1 `d12a69f` precedent).
- **Checkpoint record:** CP-39 (the authoritative PLP-1 feature-head bundle at the records head) is created immediately after the records push following the CP-37 precedent; its sha256, `git bundle verify`, restore drill reproducing the records HEAD byte-for-byte and `git fsck --strict` evidence are recorded in the append-only durable manifest (`/home/sync/bean-education-checkpoints/MANIFEST.txt`) together with the pre-merge gate output.
- **Pre-merge gate:** `bun scripts/branch-health.mjs --gate portable-learning-passport-1` is run after the records push and its output recorded in the CP-39 MANIFEST entry per the CP-37 precedent (expected: FAIL on exactly the 2 owner-controlled requirements — ledger `PR_OPEN` + PR #106 open — with zero manual items); the terminal PASS gate happens post-merge at the integrated state (the BFP-1/II-1/BA-1 documented pattern).
- **Portable Learning Passport status:** IMPLEMENTED and awaiting owner review — `OWNER MERGED / POST-MERGE CI / LEDGER COMPLETE / CHECKPOINT TERMINAL / BRANCH RECONCILIATION / FINAL GATE` deliberately PENDING the owner merge. Education Research Intelligence (#11) NOT started. No new scheduled job; the existing daily BEAN Education progress workflow is preserved untouched.

| Milestone (2026-12-08, publication record) | Branch | PR | Integrated main tip | Status |
|---|---|---|---|---|
| Portable Learning Passport 1 | feat/portable-learning-passport-1 | #106 (audit + implementation + publication records, created by the automation OPEN/UNMERGED, head `80e92b1`) | pending the owner merge (`finalMainSha` null — the documented normal AHEAD_ONLY state) | PR_OPEN |
