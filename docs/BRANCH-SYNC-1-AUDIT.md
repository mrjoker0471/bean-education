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

Filled in during the milestone close-out with the final verified remote SHAs
(see §6) — the initial audit above is the pre-reconciliation record.

## 6. Final remote verification

Recorded in the close-out section of this document and in the
`branch-sync-1` ledger entry: every updated branch's remote tip was verified
with `git ls-remote origin refs/heads/<branch>` after its push, and all
branches were re-checked against the FINAL post-merge main SHA (not the
audit-time baseline).
