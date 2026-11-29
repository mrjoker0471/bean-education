# BRANCH-SYNC-1 — Repository-wide remote branch audit and reconciliation

Milestone: `branch-sync-1` — repository-maintenance (no product changes).
Audit performed fresh at the start of the milestone, per docs/GIT-BRANCH-HYGIENE.md.

- **Verified starting `origin/main`**: `514c2a07fce5e31703e9f6315be132762d7d5566`
  (PR #60 completion-ledger merge; re-verified live via `git ls-remote origin refs/heads/main` immediately before this audit).
- **Audit timestamp**: 2026-11-29 (UTC), from a fresh full clone of
  `https://github.com/mrjoker0471/bean-education`.
- **Method**: `git ls-remote --heads origin` for the authoritative ref list;
  `git rev-list --count` for ahead/behind against the verified main SHA;
  `git merge-base --is-ancestor` for ancestry; `git cherry` + full commit/diff
  inspection for divergent branches; open-PR inventory via the authenticated
  GitHub REST API (result: **zero open PRs** at audit time). CI state sampled
  via the authenticated REST API (all recent runs completed/success).
- **The earlier report's headline numbers were re-derived, not assumed.**
  The fresh measurement happens to reproduce them exactly: 37 fast-forward
  candidates, 2 divergent, 2 in sync — but every count below is a live
  measurement against `514c2a07f`, with the branch SHAs recorded at audit time.

## 1. Classification summary

| Classification | Count |
|---|---|
| IN SYNC | 2 |
| AHEAD-ONLY | 0 |
| FAST-FORWARD CANDIDATE | 37 |
| DIVERGENT | 2 |
| UNPROVABLE | 0 |
| **Total feature branches** | **41** |

## 2. Complete branch table (audit-time state)

`Old remote SHA` = the tip GitHub served at audit time (`git ls-remote`).
`Main SHA` = the verified audit-time main. Classification per
docs/GIT-BRANCH-HYGIENE.md.

| Branch | Old remote SHA | Main SHA | Ahead | Behind | Classification | Open PR | Ledger milestones referencing |
|---|---|---|---|---|---|---|---|
| `chore/brand-redesign-ledger-sync` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | — |
| `chore/ci3-ledger-merge-record` | `5446f743d` | `514c2a07f` | 0 | 99 | FAST-FORWARD CANDIDATE | — | — |
| `chore/ci4-completion-ledger` | `6f6a90b74` | `514c2a07f` | 0 | 71 | FAST-FORWARD CANDIDATE | — | — |
| `chore/ci5-completion-ledger` | `1af3c372c` | `514c2a07f` | 0 | 47 | FAST-FORWARD CANDIDATE | — | — |
| `chore/exam-content-1-completion-ledger` | `514c2a07f` | `514c2a07f` | 0 | 0 | IN SYNC | — | — |
| `chore/git-branch-hygiene` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | branch-hygiene-reconciliation(COMPLETE) |
| `chore/phase3h-ledger-reconciliation` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | — |
| `feat/bean-auth-age-legal-consent-ux` | `4af279027` | `514c2a07f` | 1 | 75 | DIVERGENT | — | bean-auth-age-legal-consent-ux(COMPLETE) |
| `feat/bean-auth-institution-ux` | `c402902a3` | `514c2a07f` | 5 | 114 | DIVERGENT | — | — |
| `feat/bean-classroom-intelligence` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence(COMPLETE) |
| `feat/bean-classroom-intelligence-agent-fleet` | `c93cbd5a1` | `514c2a07f` | 0 | 100 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci3(COMPLETE) |
| `feat/bean-classroom-intelligence-ci2` | `479d5c579` | `514c2a07f` | 0 | 120 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci2(COMPLETE), bean-homepage-editorial-refresh(COMPLETE) |
| `feat/bean-classroom-intelligence-ci4` | `3f49f894a` | `514c2a07f` | 0 | 79 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci4(COMPLETE) |
| `feat/bean-classroom-intelligence-ci5` | `f92cf11d7` | `514c2a07f` | 0 | 49 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci5(COMPLETE) |
| `feat/bean-classroom-intelligence-ci6` | `0970ff27e` | `514c2a07f` | 0 | 35 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci6(COMPLETE) |
| `feat/bean-classroom-intelligence-ci7` | `141ac7346` | `514c2a07f` | 0 | 16 | FAST-FORWARD CANDIDATE | — | bean-classroom-intelligence-ci7(COMPLETE) |
| `feat/bean-education-exam-content-1` | `514c2a07f` | `514c2a07f` | 0 | 0 | IN SYNC | — | exam-content-1(COMPLETE) |
| `feat/bean-education-exam-lock-1` | `3228b3233` | `514c2a07f` | 0 | 7 | FAST-FORWARD CANDIDATE | — | exam-lock-1(COMPLETE) |
| `feat/bean-education-ops-1-staging-baseline` | `e98f9fc23` | `514c2a07f` | 0 | 15 | FAST-FORWARD CANDIDATE | — | — |
| `feat/bean-education-ops-2-backup-recovery` | `7c95f3c64` | `514c2a07f` | 0 | 12 | FAST-FORWARD CANDIDATE | — | — |
| `feat/bean-institution-career-phase-7` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase7-institution-career(COMPLETE) |
| `feat/bean-learn-phase-2a` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase2a-student-platform-foundation(COMPLETE) |
| `feat/bean-learn-phase-2b` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase2b-student-experience(COMPLETE) |
| `feat/bean-legal-pages-redesign` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | bean-legal-pages-redesign(COMPLETE) |
| `feat/bean-live-classroom-phase-5` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase5-live-classroom(COMPLETE) |
| `feat/bean-personal-learning-intelligence` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3b-personal-learning-intelligence(COMPLETE) |
| `feat/bean-phase7-ui-completion` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase7-ui-completion(COMPLETE) |
| `feat/bean-premium-brand-ui-redesign` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | bean-premium-brand-ui-redesign(COMPLETE) |
| `feat/bean-public-experience-auth-legal` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | public-experience-auth-legal(COMPLETE) |
| `feat/bean-riishe-phase3a-deep-research` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3a-deep-research(COMPLETE) |
| `feat/bean-riishe-phase3c-advanced-tutor` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3c-advanced-tutor(COMPLETE) |
| `feat/bean-riishe-phase3d-conversation-continuity` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3d-conversation-continuity(COMPLETE) |
| `feat/bean-riishe-phase3e-interactive-learning-studio` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3e-interactive-learning-studio(COMPLETE) |
| `feat/bean-riishe-phase3f-learning-continuity` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3f-learning-continuity(COMPLETE) |
| `feat/bean-riishe-phase3g-next-milestone` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3g-graded-recall(MERGED) |
| `feat/bean-riishe-phase3h-history-retention` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase3h-studio-history-retention(COMPLETE) |
| `feat/bean-teach-marketplace` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase4a-teach-marketplace(COMPLETE) |
| `feat/bean-trust-quality-phase-6` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | phase6-trust-quality(COMPLETE) |
| `fix/bean-education-ops-2-restore-path-symlink-safety` | `d44fdaf67` | `514c2a07f` | 0 | 9 | FAST-FORWARD CANDIDATE | — | — |
| `fix/bean-education-phase3b-hardening` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | — |
| `fix/branch-health-runtime-compat` | `d6ef91722` | `514c2a07f` | 0 | 131 | FAST-FORWARD CANDIDATE | — | branch-health-runtime-compat(COMPLETE) |

Every FAST-FORWARD CANDIDATE was additionally proven an ancestor of main with
`git merge-base --is-ancestor <tip> main` (ahead=0 with behind>0 already
implies it; the explicit proof is recorded here per policy).

## 3. Divergent branches — unique-work inventory

### 3.1 `feat/bean-auth-age-legal-consent-ux` — `4af279027`, ahead 1 / behind 75

Referenced by the ledger: milestone `bean-auth-age-legal-consent-ux`
(COMPLETE, PR #43 MERGED — the milestone's claimed commit `1da7371` IS an
ancestor of main; the milestone's work is fully integrated).

Unique commit inventory (`git cherry origin/main <branch>` + diff inspection):

| Commit | Content | Assessment |
|---|---|---|
| `4af279027` | `docs(auth)` — edits ONLY `docs/milestone-ledger.json` (7 insertions / 6 deletions), recording the branch's own 2026-11-25 sync state (merge `8ffcd83` brought the branch to zero-behind at main `a6c8d33`). | Documentation-only snapshot of a historical intermediate state. Superseded by main's later reconciled ledger entry for this milestone (now COMPLETE/SYNCHRONIZED with merge evidence). The commit itself, its message and its content remain preserved in the branch's history. |

Proposed safe action (executed in §5): merge `origin/main` into the branch
with an ordinary merge; resolve the single `docs/milestone-ledger.json`
conflict by keeping main's reconciled ledger (the branch's edit describes a
superseded intermediate state and is preserved in its own commit); verify JSON
validity + ledger tests; push normally (no force).

### 3.2 `feat/bean-auth-institution-ux` — `c402902a3`, ahead 5 / behind 114

NOT referenced by any ledger milestone on main. No open PR. Its commit
messages reference a "bean-public-experience-auth-institution" milestone
ledger entry that exists only in the branch's own (unintegrated) ledger edits
— main's ledger has no such entry, and none may be invented here.

Unique commit inventory (`git cherry origin/main <branch>` — all four carry
non-equivalent patches; `7c705c2`'s registry change is content-identical to
what already shipped via CI-3C PR #39):

| Commit | Content | Assessment |
|---|---|---|
| `dc3fd5ca` | `fix(auth)` — autofill consistency on dark glass inputs (`src/app/globals.css`, Chromium/Safari opaque-background override) + audience chip wording in `src/components/bean/auth-view.tsx`. | Genuine unique source work. Preserve. |
| `45f5ee0` | merge: synchronize with origin/main `d64df69` (CI-2 sync PR #36, CI-3A/B PR #38) — brought in the CI-3 fleet registry files that main has since superseded. | Historical merge commit. Preserved by the merge; no action needed. |
| `7c705c23` | `fix(ci3)` — registry `register()` accepts Zod INPUT type. Its content is already in main (main's `src/lib/ci/fleet/registry.ts` line 46 `FleetAgentSpecInput = z.input<...>`, shipped via CI-3C PR #39, whose commit message says "whichever PR merges first wins, the other dedupes cleanly on re-sync"). | Content deduped on merge; the commit object is preserved. |
| `45b8f121` | `feat(auth)` — institution-access closure: onboarding skip routed through `postOnboardingDestination` (single intent handoff; honest "Skip setup and continue" label), header desktop nav moved from `lg` to `xl` (measured 143px horizontal overflow at 1024×768, 0px verified at 1440/1280/1024/768/390/320), 9 genuine browser screenshots, milestone verification doc. | Genuine unique source work. Preserve. |
| `c402902a` | `docs(ledger)` — records `45b8f12` as the verified push tip on the branch's own ledger edits. | Documentation-only. Preserved in history. |

Post-audit semantic check performed before the merge: main's
`onboarding-view.tsx` imports and uses `postOnboardingDestination` from
`@/lib/teacher-intent` (line 28), so `45b8f12`'s skip-handoff change slots
into the current file cleanly (verified: trial merge auto-merges all five
source files; the only conflict is `docs/milestone-ledger.json`).

Proposed safe action (executed in §5): merge `origin/main` into the branch
with an ordinary merge; resolve the single ledger conflict by keeping main's
reconciled ledger; because source files were affected, run the affected test
suites (`auth-age-eligibility-consent`, `ci3-registry`, `ci5-baseline-audit`),
`bun x tsc --noEmit` and `bun run lint` on the merged result before pushing;
push normally (no force).

## 4. Fast-forward candidates — proposed action

All 37 FAST-FORWARD CANDIDATE branches (ahead = 0, behind > 0, ancestry
proven, zero unique unpublished commits) are advanced to the current verified
main SHA with a normal non-force fast-forward push:

```sh
git push origin <verified-main-sha>:refs/heads/<branch>
```

Rules honoured: no force, no `--force-with-lease`, no reset, no rebase, no
branch deletion, no overwriting of unique commits (there are none — that is
what makes these fast-forward candidates). Each branch is re-checked with
`git ls-remote` immediately before its push, and the new remote tip is
independently verified after the push. Pushes are processed in small batches
to avoid overwhelming GitHub Actions.

## 5. Reconciliation results

All reconciliation pushes were ordinary (non-force) pushes. No reset, no
rebase, no branch deletion, no `--force`/`--force-with-lease` was used
anywhere. Every push was preceded by a fresh `git ls-remote` check and
followed by an independent `git ls-remote` verification.

### 5.1 Round 1 — fast-forward candidates advanced to post-PR-#61 main (prior session, 2026-11-29 05:52–05:56 UTC)

After PR #61 merged (05:50:25Z, main `5b6c2361a3ae…`), all 40
FAST-FORWARD CANDIDATE branches (ahead = 0, ancestry proven) were advanced
to `5b6c2361a3ae…` with normal pushes (`git push origin
5b6c2361a3ae…:refs/heads/<branch>`):

- 32 `feat/**` / `fix/**` branches each triggered a push CI run
  (46230996555 … 46231129587 — every one completed **success**; run IDs in
  the §6 table).
- The 8 `chore/**` branches trigger no push CI by workflow design
  (`.github/workflows/ci.yml` `on.push.branches` covers only `main`,
  `feat/**`, `fix/**`); their content was validated by their PRs'
  `pull_request` runs when originally opened.

### 5.2 Divergent branches — reconciled, unique work preserved, then integrated through the authorized PR process (prior session)

Both divergent branches from §3 were reconciled by merging `origin/main`
(`5b6c2361a3ae…`) into each branch with an ordinary merge — exactly the
proposed action recorded in §3 — and every unique commit from §3's
inventory was preserved:

| Branch | Reconciled tip (merge of main into branch) | Push CI | Integration |
|---|---|---|---|
| `feat/bean-auth-age-legal-consent-ux` | `2aff3c696a1a…` (`4af279027` + main; single `docs/milestone-ledger.json` conflict resolved in favor of main's reconciled ledger) | 46231181987 **success** | PR #62 **MERGED** 2026-11-29T06:10:03Z, merge commit `692378bbf2d4…` |
| `feat/bean-auth-institution-ux` | `460fe690b9f9…` (`c402902a3` + main; single ledger conflict resolved in favor of main; the pushed result passed the full CI quality stack — lint, TypeScript, tests, build — in run 46231290187) | 46231290187 **success** | PR #63 **MERGED** 2026-11-29T06:10:33Z, merge commit `b5823259baae…` |

Integration disclosure (recorded for completeness): §3's proposed action
ended at "merge main into the branch and push normally." The owner account
additionally integrated both reconciled tips into `main` through the
repository's normal PR process (PRs #62/#63, both MERGED by `mrjoker0471`).
`feat/bean-auth-age-legal-consent-ux` carried the ledger-referenced
milestone's branch state (§3.1); `feat/bean-auth-institution-ux` carried the
genuine completed institution-UX source work inventoried in §3.2 (its
results doc `docs/BEAN-PUBLIC-EXPERIENCE-AUTH-INSTITUTION.md` documents that
work). Both merges passed through the authorized owner review process; no
unique work was discarded and no history was rewritten.

CI disclosure for PR #62: its own `pull_request` run 46232249637 (head
`2aff3c69`, started 06:09:57Z) completed **failure** six seconds after the
merge was executed — the failure is a flaky CI-4G timing assertion
(`ci4-classroom-operation.test.ts:88`, fire-and-forget dispatch, expected ≥ 4
`classroomFleetTask` rows, received 3) followed by a Bun 1.3.14 runner
segfault (exit 132, "bug in Bun, not your code"). The identical head SHA had
completed **success** 15 minutes earlier (push run 46231181987), PR #63's
`pull_request` run 46232276297 completed **success**, and the authoritative
post-merge main gate (46232301988 on `b5823259baae…`) completed **success**.
The failed run is recorded here verbatim rather than hidden or re-run into a
green screenshot; the flake is a pre-existing product-test timing issue and
is listed in §7 as a known limitation, out of scope for this
repository-maintenance milestone.

Main CI during the integration window: push run 46230862784 on the PR #61
merge commit `5b6c2361a3ae…` **success**; push run 46232261496 on the PR #62
merge commit `692378bbf2d4…` **cancelled** (the workflow's per-ref
concurrency group cancelled it 27 seconds into the run when the PR #63 merge
pushed to `main` again); push run 46232301988 on the final merge commit
`b5823259baae…` **success** — this is the post-merge main gate for the final
main SHA. No failed run was marked successful; the cancelled run is
superseded by the green run on the final main tip it was racing toward.

### 5.3 Round 2 — all branches re-synced to the FINAL main SHA (this session, 2026-11-29 06:14–06:21 UTC)

The two integration merges advanced `main` to `b5823259baae…`, making every
branch stale again — the documented lifecycle step "after the PR merge,
repeat the safe fast-forward synchronization for branches that became newly
stale because of the merge" (GIT-BRANCH-HYGIENE rule 13). A fresh complete
audit against `b5823259baae…` (live `git ls-remote --heads`, `rev-list
--count` ahead/behind, explicit `merge-base --is-ancestor` proof) measured:

| Classification | Count |
|---|---|
| FAST-FORWARD CANDIDATE | 42 |
| IN SYNC / AHEAD-ONLY / DIVERGENT / UNPROVABLE | 0 / 0 / 0 / 0 |

(40 branches at `5b6c2361a…` behind 4; `feat/bean-auth-age-legal-consent-ux`
at `2aff3c696…` behind 3; `feat/bean-auth-institution-ux` at `460fe690b…`
behind 1 — all ahead 0, all tips proven ancestors of `b5823259baae…`.)

All 42 branches were advanced to `b5823259baae…` in batches of 6 with 12-second
pauses, each push independently re-checked before (`git ls-remote` +
`merge-base --is-ancestor`) and verified after (`git ls-remote`):
**42 processed, 0 skipped, 0 anomalies**. Post-reconciliation reporter state:
**42 in sync, 0 ahead-only, 0 fast-forward candidates, 0 divergent,
0 unprovable — hygiene condition met.**

### 5.4 Branches intentionally left unchanged

None. Every one of the 42 remote branches was reconciled to the final main
SHA; there were no AHEAD-ONLY branches (no in-flight feature work was
touched) and no UNPROVABLE branches (no ancestry remained unprovable).

## 6. Final remote verification

Every updated branch's remote tip equals `b5823259baae96a0b813bf580aff0527895baf0a`
(final verified `origin/main`), confirmed by `git ls-remote origin
refs/heads/<branch>` immediately after each push. Re-checked as a whole with
the read-only reporter after the final main SHA was established:

```
42 feature branches: 42 in sync, 0 ahead-only, 0 fast-forward candidates,
0 divergent, 0 unprovable.
No branch is behind origin/main. Hygiene condition met.
```

Complete per-branch record. `Audit tip` = the tip recorded in §2;
`Round 1` = tip after the first reconciliation; `Round 2 old` = tip re-checked
live immediately before the final push; `Final` = independently verified
remote tip. CI columns record the push-event Actions runs for each update
(`chore/**` branches trigger no push CI by workflow design; their Round 2
content is identical to main and was validated on `feat/**`/`fix/**` twins
and by the main gate runs):

| Branch | Audit tip | Round 1 | Round 2 old | Final | Round 1 CI run | Round 2 CI run |
|---|---|---|---|---|---|---|
| `chore/bean-education-branch-sync-1` | n/a (branch created by this milestone from `514c2a07f`) | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/brand-redesign-ledger-sync` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/ci3-ledger-merge-record` | `5446f743d` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/ci4-completion-ledger` | `6f6a90b74` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/ci5-completion-ledger` | `1af3c372c` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/exam-content-1-completion-ledger` | `514c2a07f` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/git-branch-hygiene` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `chore/phase3h-ledger-reconciliation` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | — | none — `chore/**` excluded from push CI by workflow design |
| `feat/bean-auth-age-legal-consent-ux` | `4af279027` | `2aff3c696` (recon merge) | `2aff3c696` | `b5823259b` | 46231181987 success | `46232887850` success |
| `feat/bean-auth-institution-ux` | `c402902a3` | `460fe690b` (recon merge) | `460fe690b` | `b5823259b` | 46231290187 success | `46232891794` success |
| `feat/bean-classroom-intelligence` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46230996555 success | `46232895228` success |
| `feat/bean-classroom-intelligence-agent-fleet` | `c93cbd5a1` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231000106 success | `46232898738` success |
| `feat/bean-classroom-intelligence-ci2` | `479d5c579` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231003776 success | `46232915758` success |
| `feat/bean-classroom-intelligence-ci4` | `3f49f894a` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231007890 success | `46232919127` success |
| `feat/bean-classroom-intelligence-ci5` | `f92cf11d7` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231010948 success | `46232922800` success |
| `feat/bean-classroom-intelligence-ci6` | `0970ff27e` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231014614 success | `46232926257` success |
| `feat/bean-classroom-intelligence-ci7` | `141ac7346` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231018198 success | `46232931157` success |
| `feat/bean-education-exam-content-1` | `514c2a07f` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231020750 success | `46232934725` success |
| `feat/bean-education-exam-lock-1` | `3228b3233` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231024384 success | `46232953800` success |
| `feat/bean-education-ops-1-staging-baseline` | `e98f9fc23` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231038480 success | `46232957792` success |
| `feat/bean-education-ops-2-backup-recovery` | `7c95f3c64` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231042989 success | `46232961729` success |
| `feat/bean-institution-career-phase-7` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231046576 success | `46232965765` success |
| `feat/bean-learn-phase-2a` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231050242 success | `46232969742` success |
| `feat/bean-learn-phase-2b` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231054171 success | `46232973910` success |
| `feat/bean-legal-pages-redesign` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231057551 success | `46232993130` success |
| `feat/bean-live-classroom-phase-5` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231060738 success | `46232997406` success |
| `feat/bean-personal-learning-intelligence` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231064359 success | `46233001634` success |
| `feat/bean-phase7-ui-completion` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231068198 success | `46233006425` success |
| `feat/bean-premium-brand-ui-redesign` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231071910 success | `46233011229` success |
| `feat/bean-public-experience-auth-legal` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231075440 success | `46233015773` success |
| `feat/bean-riishe-phase3a-deep-research` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231078580 success | `46233038034` success |
| `feat/bean-riishe-phase3c-advanced-tutor` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231082045 success | `46233042149` success |
| `feat/bean-riishe-phase3d-conversation-continuity` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231095092 success | `46233046233` success |
| `feat/bean-riishe-phase3e-interactive-learning-studio` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231098080 success | `46233050141` success |
| `feat/bean-riishe-phase3f-learning-continuity` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231101354 success | `46233053960` success |
| `feat/bean-riishe-phase3g-next-milestone` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231105444 success | `46233058100` success |
| `feat/bean-riishe-phase3h-history-retention` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231108854 success | `46233075182` success |
| `feat/bean-teach-marketplace` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231112748 success | `46233080377` success |
| `feat/bean-trust-quality-phase-6` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231116677 success | `46233083942` success |
| `fix/bean-education-ops-2-restore-path-symlink-safety` | `d44fdaf67` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231120221 success | `46233087475` success |
| `fix/bean-education-phase3b-hardening` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231129587 success | `46233092030` success |
| `fix/branch-health-runtime-compat` | `d6ef91722` | `5b6c2361a` (FF) | `5b6c2361a` | `b5823259b` | 46231127869 success | `46233096533` success |

Round 1 CI runs listed above are the 32 `feat/**`/`fix/**` push runs
(2026-11-29 05:52–05:54 UTC); all completed **success**. Round 2 CI runs are
the 34 `feat/**`/`fix/**` push runs for the final pushes (06:18–06:21 UTC);
all 34 completed **success**, 0 failed. The Round 2 final pushes advanced
every branch to the same tree already validated on `main` by
run 46232301988 (success), so branch CI re-proves the identical commit.

## 7. Known limitations and follow-ups (honest record)

- The CI-4G dispatch-timing test (`tests/unit/ci4-classroom-operation.test.ts:88`)
  is intermittently flaky under CI load (failed once in run 46232249637;
  passed in every other observed run of the same code, including merged
  main's 46232301988). Fixing product-test timing is a product-code change
  and is explicitly out of scope for this repository-maintenance milestone.
- Bun 1.3.14 exhibited a runner-side segfault during that same failing run
  (exit 132; "bug in Bun, not your code"). Same scope exclusion.
- This close-out (§5–§7) is recorded by a follow-up documentation commit on
  the same dedicated branch `chore/bean-education-branch-sync-1`; per the
  ledger the gate is re-run against the final post-merge main SHA and its
  exact output is recorded in the milestone report.
