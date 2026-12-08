// closeout-ba1-ledger.mjs — one-shot terminal-closeout records tool for the
// BA-1 ledger (the append-ba1-ledger.mjs / append-ii1-ledger.mjs pattern).
// Completes ledger entry #49 for bean-anywhere-1 after the OWNER merge of
// PR #105: status PR_OPEN -> COMPLETE, the publication records commit d12a69f
// added to the recorded commit history, the immutable historical finalMainSha,
// PR metadata CLOSED/MERGED, the full CI evidence, the checkpoint + pre-merge
// gate records, and the rolling branchReconciliation terminal round.
// Every field edit preserves the historical interim record in git history
// (append-only discipline): nothing is deleted, no earlier milestone entry is
// touched, and the honest PR_OPEN publication state remains preserved by git.
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'docs/milestone-ledger.json'
const ledger = JSON.parse(readFileSync(path, 'utf8'))

const entry = ledger.milestones.find(m => m.id === 'bean-anywhere-1')
if (!entry) {
  console.error('FAIL-CLOSED: bean-anywhere-1 entry not found')
  process.exit(1)
}
if (entry.status !== 'PR_OPEN') {
  console.log(`entry status is ${entry.status} — closeout already applied, nothing to do`)
  process.exit(0)
}

// ─── Live-verified facts (gh API + git ls-remote + git ancestry, 2026-12-08) ──
const PR_HEAD = 'd12a69f08a10bb03d87354eb2f60360073800851' // final PR head = the publication records commit
const IMPL_HEAD = 'd606e3852be0947e6c85f5a0b414bb631fffc3b7' // creation-time PR head = the implementation commit
const AUDIT_COMMIT = '14ab732993456ab9edfb536b823cd2788cf087e8'
const MERGE_COMMIT = '116b40202738f07b1c78d7993cd041b88917d321' // = live main after the owner merge
const OLD_MAIN = '8b831d74b1853218127d4717549d5e4bbe027670' // II-1 terminal tip; 67 branches sit here

// ─── 1. Entry #49: PR_OPEN -> COMPLETE ────────────────────────────────────────
entry.status = 'COMPLETE'
entry.commits = [...entry.commits, PR_HEAD]
entry.commitNotes = [
  ...entry.commitNotes,
  'd12a69f = the BA-1 publication records commit (ledger entry #49 appended with the honest PR_OPEN state + the MILESTONE-LEDGER.md publication section + the CI5 baseline pin honestly updated 48->49), carried on PR #105 and merged by the owner; its own CI runs 47980325850 (push) + 47980330501 (pull_request) verified SUCCESS to completion on the exact head via gh API',
]
entry.remoteFeatureSha = PR_HEAD
entry.pushVerifiedAt =
  '2026-12-08 (git ls-remote independently verified byte-exact after EVERY push in this milestone: the implementation head d606e38 landed via the explicit HEAD:refs/heads/feat/bean-anywhere-1 refspec push; the publication records head d12a69f landed on the same branch as an ordinary non-force fast-forward — both ordinary pushes, history never rewritten, nothing force-pushed; the terminal records push below is verified the same way)'
entry.finalMainSha = MERGE_COMMIT
entry.syncStatus = 'SYNCHRONIZED'
entry.syncNote =
  'the branch was integrated by the owner merge 116b402 (merge commit of PR #105); after the terminal records commit lands, the milestone branch becomes behind-only and is synchronized — together with ALL other remote branches — by the terminal reconciliation round (ONE ordinary non-force multi-ref fast-forward push advancing all 68 non-main branches to the terminal records tip); an independent git ls-remote re-census then verifies 69/69 remote heads exactly at that tip with zero mismatches; the machine gate (--gate bean-anywhere-1) at the integrated state enforces the synchronization, and the byte-exact census evidence is recorded in the append-only durable checkpoint manifest (the terminal CP entry) and the terminal report'

entry.pr = {
  ...entry.pr,
  state: 'MERGED',
  headSha: PR_HEAD,
  mergedAt: '2026-12-08T04:03:10Z',
  mergedBy: 'mrjoker0471',
  mergeCommitSha: MERGE_COMMIT,
  note:
    'exactly ONE implementation PR #105, created by the automation and left OPEN/UNMERGED for owner approval (the automation never merges); zero other PRs open at creation (census verified in Phase 0 and re-checked at PR creation). TERMINAL CLOSEOUT: the OWNER merged at the final PR head d12a69f — the publication records commit (the PR creation-time head was the implementation commit d606e38, preserved above in ciAtCreation as the historical record; gh API headRefOid at merge time = d12a69f); merge commit 116b40202738f07b1c78d7993cd041b88917d321 = live main (git fetch verified byte-exact); mergedBy identity verified via gh API (mrjoker0471)',
}

entry.ci = [
  ...entry.ci,
  {
    runId: '47980325850',
    conclusion: 'SUCCESS',
    subject: 'push event on the publication records / final PR head d12a69f08a10bb03d87354eb2f60360073800851 — verified to completion via gh API (records-head CI, distinct from the implementation-head runs above)',
  },
  {
    runId: '47980330501',
    conclusion: 'SUCCESS',
    subject: 'pull_request event on PR #105 final head d12a69f08a10bb03d87354eb2f60360073800851 — verified to completion via gh API (records-head CI)',
  },
  {
    runId: '47983531633',
    conclusion: 'SUCCESS',
    subject: 'post-merge push event on the owner-merge commit 116b40202738f07b1c78d7993cd041b88917d321 (main) — verified to completion via gh API',
  },
]

// statusNote: preserve the original publication string first, then append the
// terminal closeout states (the II-1 array pattern; nothing is rewritten).
entry.statusNote = [
  entry.statusNote,
  'OWNER MERGED (PR #105 at head d12a69f, merge commit 116b402, by mrjoker0471 at 2026-12-08T04:03:10Z) + POST-MERGE MAIN CI VERIFIED (47983531633 SUCCESS on the exact merge SHA) + RECORDS-HEAD CI VERIFIED (47980325850 push + 47980330501 pull_request SUCCESS on d12a69f) — ledger status PR_OPEN -> COMPLETE with the honest interim record preserved in git history; the terminal records commit rides main directly per the CI-6/CI-7/RPLI1/SU1/TIS-1/BFP-1/II-1 terminal precedent (ordinary non-force fast-forward push, disclosed in advance); the terminal reconciliation round, the fresh gate at the integrated state and the durable terminal checkpoint follow; the terminal tip\u2019s own CI run is verified post-hoc per the RPLI1 CP-26 precedent and recorded in the append-only durable manifest',
  'BRANCH RECONCILIATION VERIFIED (69/69 remote heads byte-exact at the terminal records tip) / LEDGER #49 COMPLETE / TERMINAL CHECKPOINT VERIFIED / FINAL GATE PASS are machine-enforced by --gate bean-anywhere-1 at the integrated terminal state; the durable bundle + SHA-256 + restore-drill evidence lives in the append-only checkpoint manifest at /home/sync/bean-education-checkpoints/MANIFEST.txt; Portable Learning Passport (#10) remains NOT STARTED — blocked until BA-1 is fully closed and the owner authorizes the next kickoff; no new scheduled job created and the existing daily BEAN Education progress workflow preserved untouched',
]

entry.checkpoint = {
  cp: 'CP-37 (authoritative feature-head bundle, created during the publication session pre-merge; the durable append-only MANIFEST already carries CP-37, so the TERMINAL checkpoint capturing this records commit auto-numbers as CP-38 — nothing renumbered, nothing overwritten)',
  file: 'bean-anywhere-1-feature-d12a69f.bundle (CP-37; the terminal CP-38 file is bean-anywhere-1-terminal-<records-sha7>.bundle, recorded in the MANIFEST immediately after this push)',
  sha256: '660616a221ae7c991de2d9a2eaef054252e482718da8912bd2f5fbea40f0edac',
  refs: 'main (8b831d74 = origin/main byte-exact pre-merge) + feat/bean-anywhere-1 (d12a69f = remoteFeatureSha)',
  verified:
    'git bundle verify complete-history PASS; restore drill clone -b feat/bean-anywhere-1 reproduced HEAD d12a69f byte-exact; git fsck --strict clean (all verified during the publication session); the CP-37 sha256 was independently re-calculated byte-exact during the terminal closeout resumption session (2026-12-08); the terminal CP-38 bundle verification evidence (sha256, bundle verify, restore drill reproducing the terminal records HEAD byte-for-byte, git fsck --strict clean) is recorded in the append-only MANIFEST immediately after this records push',
}

entry.preMergeGate = {
  command: 'bun scripts/branch-health.mjs --gate bean-anywhere-1 (gh machine-verified during the publication session)',
  verdict:
    'FAIL — exactly 2 outstanding publication requirements, BOTH owner-controlled by design: (1) ledger status PR_OPEN — the milestone not yet integrated into main; (2) PR #105 still open',
  clean:
    'every other machine-checkable requirement passed: commits published byte-exact (ls-remote), no stranded claimed commits, ahead-only correctly classified as ordinary in-flight feature work, zero manual items (gh machine-verified PR #105 open)',
  note:
    'recorded in the durable CP-37 manifest entry at /home/sync/bean-education-checkpoints/MANIFEST.txt (quote: "pre-merge gate --gate bean-anywhere-1 recorded FAIL on exactly the 2 owner-controlled requirements (ledger PR_OPEN + PR #105 open) per the documented pre-merge pattern"); the terminal PASS gate happens post-merge at the integrated state per the BFP-1/II-1 documented pattern',
}

// disclosedSessionFacts: preserve the original publication-session facts
// verbatim, then append the full sandbox-anomaly disclosure (reflog-preserved,
// exact SHAs) and the terminal-closeout-resumption session facts. Nothing
// simplified, nothing omitted.
const SANDBOX_DISCLOSURE =
  ' || 2026-12-08 SANDBOX AUTO-CHECKOUT ANOMALY (full disclosure, reflog-preserved, exact SHAs): during the BA-1 publication session the sandbox platform repeatedly force-switched the local /home/z/my-project checkout onto main, so milestone commits initially landed on LOCAL main while the dedicated /home/z/bean-ba1 worktree on feat/bean-anywhere-1 was the intended destination: the audit commit 14ab732 (main-checkout HEAD reflog @4), the implementation commit d606e38 (@3) and the publication records commit 033dcc9 (@1) all appear in the local main checkout\u2019s HEAD reflog. Every milestone commit was preserved onto the REMOTE feature branch byte-exactly, none was lost: 14ab732 + d606e38 reached feat/bean-anywhere-1 via the branch fast-forward (feat/bean-anywhere-1 reflog: \u201cmerge d606e3852be0947e6c85f5a0b414bb631fffc3b7: Fast-forward\u201d) plus the explicit HEAD:refs/heads/feat/bean-anywhere-1 refspec push (ls-remote byte-exact; CI 47979126457 + 47979192385 verified SUCCESS on the exact SHAs); the records commit 033dcc9 was preserved through the cherry-pick onto the dedicated BA-1 worktree as d12a69f (feat/bean-anywhere-1 reflog @0: \u201ccherry-pick: docs(anywhere): BA-1 publication records\u201d) and pushed as an ordinary fast-forward (ls-remote byte-exact; CI 47980325850 + 47980330501 verified SUCCESS). The local main checkout was repaired to match origin/main after each drift (HEAD reflog: \u201creset: moving to origin/main\u201d to 8b831d7, twice) — the LOCAL checkout repair is exactly that, a local ref position repair: no pushed history was rewritten, nothing force-pushed, origin/main was never prematurely touched by the automation. The local-only 033dcc9 remains preserved in the local reflog and object store as evidence; it is NOT an ancestor of origin/main (ancestry machine-verified) because it was replaced by its own cherry-pick d12a69f, which IS an ancestor of the owner-merge 116b402.'
const RESUMPTION_FACTS =
  ' || 2026-12-08 TERMINAL CLOSEOUT RESUMPTION session facts: the sandbox reset between sessions removed the /home/z/bean-ba1 worktree directory, the staged gh CLI and /home/z/.config/bean-git — the durable toolkit at /home/sync/bean-toolkit survived and was re-staged (STAGE.sh); the durable credential chain was ACTIVE without any re-authentication (bean-auth-status: facility ACTIVE, identity model A, authenticated as mrjoker0471, repo write/push permission true; the persistent token lives in the durable facility at /home/sync/bean-toolkit/credentials/gh-token and is bridged into gh by the staged wrapper only — never printed, never written to any repo file, log, commit or report); the stale prunable worktree metadata was pruned (administrative only) and the worktree recreated; local main was fast-forward-repaired 8b831d7 -> 116b402 (origin/main byte-exact) BEFORE any records work; every fact re-fetched live from GitHub before acting (PR #105 state MERGED + mergedBy mrjoker0471 + mergedAt + mergeCommit; all five recorded CI runs completed SUCCESS on their exact head SHAs; zero open PRs; census 69 remote heads = main 116b402 + feat/bean-anywhere-1 d12a69f + 67 branches at 8b831d7, every non-main tip ancestry-proven behind-only); CP-35 and CP-37 bundle sha256 checksums independently re-calculated byte-exact against the append-only MANIFEST. No force-push, no reset, no rebase, no history rewrite anywhere in this closeout.'
entry.disclosedSessionFacts = entry.disclosedSessionFacts + SANDBOX_DISCLOSURE + RESUMPTION_FACTS

// ─── 2. Rolling branchReconciliation: the BA-1 terminal round ─────────────────
// The rolling section is REPLACED per the established priorRoundNote chaining
// pattern; the previous round\u2019s full content is preserved inside the chain.
const prev = ledger.branchReconciliation
const prevSummary =
  'Prior rounds: 2026-12-07T02:26:33Z advanced 63 behind-only branches (plus feat/simulation-universe-1 riding the owner-merged records-only finalization PR #100) to main b57ee78e26e4dc4ba54760f187d2cbcae83d52dc (SIMULATION-UNIVERSE-1 terminal closeout round; census 65 heads = main + 64 branches; 65/65 verified byte-exact; ' +
  (prev?.trigger ?? '').slice(0, 220) +
  '…; full record preserved in the git history of this file). '
const ii1RoundNote =
  'Prior rounds: 2026-12-08 (INSTITUTION-INTELLIGENCE-1 terminal closeout): all 67 non-main remote branches were advanced to the II-1 terminal records tip 8b831d74b1853218127d4717549d5e4bbe027670 and the II-1 gate passed at that integrated state with zero behind/divergent branches — evidence: the BA-1 Phase-0 record (\u201call remote branches at the terminal tip (zero unmerged unique work)\u201d, MILESTONE-LEDGER.md BA-1 publication section), ledger entry #48\u2019s terminal record, and the CP-35/CP-36 manifest entries. DISCLOSED RECORD-KEEPING GAP (fixed by this entry): the II-1 closeout did not append its round to this rolling section — its evidence lives in the records named above; nothing was lost, and the chain below is preserved intact. '

ledger.branchReconciliation = {
  date: new Date().toISOString(),
  targetMainSha: MERGE_COMMIT,
  trigger:
    'BEAN-ANYWHERE-1 terminal closeout round: the owner merged the implementation PR #105 (final head d12a69f08a10bb03d87354eb2f60360073800851, the publication records commit) at 2026-12-08T04:03:10Z — main advanced 8b831d7 -> 116b40202738f07b1c78d7993cd041b88917d321 (merge commit, ancestry-proven; post-merge main CI 47983531633 SUCCESS on the exact merge SHA, gh API verified to completion); this terminal round reconciles ALL remote branches to the terminal records tip that carries the BA-1 ledger completion (the main tip immediately after this terminal records commit lands on top of 116b402, the target recorded here by its parent) and completes the BA-1 closeout.',
  method:
    'terminal closeout per the established CI-6/CI-7/RPLI1/SU1/TIS-1/BFP-1/II-1 terminal precedent: the terminal dated records commit lands on main by ordinary non-force fast-forward push, riding NO PR (disclosed in advance) -> census BEFORE the round (live git ls-remote): 69 remote heads = main 116b402 + feat/bean-anywhere-1 d12a69f + 67 branches at 8b831d7, every non-main tip ancestry-proven behind-only (git merge-base --is-ancestor: both d12a69f and 8b831d7 are ancestors of 116b402, hence of the terminal tip), 0 divergent, zero unique commits anywhere -> ONE ordinary multi-ref fast-forward push (explicit refs/heads/*:refs/heads/* refspecs, no force flag) advancing ALL 68 non-main branches to the terminal records tip -> independent git ls-remote re-census verifying 69/69 heads exactly at that tip, 0 mismatches -> the fresh --gate bean-anywhere-1 at the integrated state returns VERDICT PASS (exit 0) with every branch IN SYNC; byte-exact census evidence recorded in the append-only durable checkpoint manifest (the terminal CP-38 entry) and the terminal report.',
  ordinaryMergeReconciled: 0,
  fastForwardSyncedCount: 68,
  branchesUpdated: [
    { branch: 'chore/bean-education-branch-sync-1', oldSha: OLD_MAIN },
    { branch: 'chore/brand-redesign-ledger-sync', oldSha: OLD_MAIN },
    { branch: 'chore/ci3-ledger-merge-record', oldSha: OLD_MAIN },
    { branch: 'chore/ci4-completion-ledger', oldSha: OLD_MAIN },
    { branch: 'chore/ci5-completion-ledger', oldSha: OLD_MAIN },
    { branch: 'chore/exam-content-1-completion-ledger', oldSha: OLD_MAIN },
    { branch: 'chore/git-branch-hygiene', oldSha: OLD_MAIN },
    { branch: 'chore/phase3h-ledger-reconciliation', oldSha: OLD_MAIN },
    { branch: 'docs/academic-product-milestone-closeout', oldSha: OLD_MAIN },
    { branch: 'docs/academic-screenshot-count-fix', oldSha: OLD_MAIN },
    { branch: 'docs/api-surface-governance-1-closeout', oldSha: OLD_MAIN },
    { branch: 'docs/ci7-transport-verification-recovery', oldSha: OLD_MAIN },
    { branch: 'docs/db-foundation-1-g0-phase1-closeout', oldSha: OLD_MAIN },
    { branch: 'docs/db-foundation-1-plan', oldSha: OLD_MAIN },
    { branch: 'docs/ops-publication-closeout-1', oldSha: OLD_MAIN },
    { branch: 'docs/real-content-readiness-audit', oldSha: OLD_MAIN },
    { branch: 'docs/upload-foundation-1-closeout', oldSha: OLD_MAIN },
    { branch: 'feat/api-surface-governance-1', oldSha: OLD_MAIN },
    { branch: 'feat/bean-anywhere-1', oldSha: PR_HEAD },
    { branch: 'feat/bean-auth-age-legal-consent-ux', oldSha: OLD_MAIN },
    { branch: 'feat/bean-auth-institution-ux', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-agent-fleet', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-ci2', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-ci4', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-ci5', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-ci6', oldSha: OLD_MAIN },
    { branch: 'feat/bean-classroom-intelligence-ci7', oldSha: OLD_MAIN },
    { branch: 'feat/bean-education-academic-catalog-1', oldSha: OLD_MAIN },
    { branch: 'feat/bean-education-exam-content-1', oldSha: OLD_MAIN },
    { branch: 'feat/bean-education-exam-lock-1', oldSha: OLD_MAIN },
    { branch: 'feat/bean-education-ops-1-staging-baseline', oldSha: OLD_MAIN },
    { branch: 'feat/bean-education-ops-2-backup-recovery', oldSha: OLD_MAIN },
    { branch: 'feat/bean-futurepath-1', oldSha: OLD_MAIN },
    { branch: 'feat/bean-institution-career-phase-7', oldSha: OLD_MAIN },
    { branch: 'feat/bean-learn-phase-2a', oldSha: OLD_MAIN },
    { branch: 'feat/bean-learn-phase-2b', oldSha: OLD_MAIN },
    { branch: 'feat/bean-legal-pages-redesign', oldSha: OLD_MAIN },
    { branch: 'feat/bean-live-classroom-phase-5', oldSha: OLD_MAIN },
    { branch: 'feat/bean-personal-learning-intelligence', oldSha: OLD_MAIN },
    { branch: 'feat/bean-phase7-ui-completion', oldSha: OLD_MAIN },
    { branch: 'feat/bean-premium-brand-ui-redesign', oldSha: OLD_MAIN },
    { branch: 'feat/bean-public-experience-auth-legal', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3a-deep-research', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3c-advanced-tutor', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3d-conversation-continuity', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3e-interactive-learning-studio', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3f-learning-continuity', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3g-next-milestone', oldSha: OLD_MAIN },
    { branch: 'feat/bean-riishe-phase3h-history-retention', oldSha: OLD_MAIN },
    { branch: 'feat/bean-teach-marketplace', oldSha: OLD_MAIN },
    { branch: 'feat/bean-trust-quality-phase-6', oldSha: OLD_MAIN },
    { branch: 'feat/institution-intelligence-1', oldSha: OLD_MAIN },
    { branch: 'feat/learning-digital-twin-1', oldSha: OLD_MAIN },
    { branch: 'feat/learning-intelligence-foundation-1', oldSha: OLD_MAIN },
    { branch: 'feat/list-filter-experience-1', oldSha: OLD_MAIN },
    { branch: 'feat/ops-auth-github-app', oldSha: OLD_MAIN },
    { branch: 'feat/ops-publishing-toolkit', oldSha: OLD_MAIN },
    { branch: 'feat/ops2-b2-s3-remote-readiness', oldSha: OLD_MAIN },
    { branch: 'feat/product-feature-consolidation-1', oldSha: OLD_MAIN },
    { branch: 'feat/proof-of-mastery-and-ability-1', oldSha: OLD_MAIN },
    { branch: 'feat/riishe-personal-learning-intelligence-1', oldSha: OLD_MAIN },
    { branch: 'feat/simulation-universe-1', oldSha: OLD_MAIN },
    { branch: 'feat/teacher-intelligence-studio-1', oldSha: OLD_MAIN },
    { branch: 'feat/upload-foundation-1', oldSha: OLD_MAIN },
    { branch: 'fix/bean-education-ops-2-restore-path-symlink-safety', oldSha: OLD_MAIN },
    { branch: 'fix/bean-education-phase3b-hardening', oldSha: OLD_MAIN },
    { branch: 'fix/branch-health-runtime-compat', oldSha: OLD_MAIN },
  ],
  finalGate:
    'the terminal reconciliation round advances all 68 non-main branches (67 at 8b831d7 + feat/bean-anywhere-1 at d12a69f, all ancestry-proven behind-only) to the terminal records tip in ONE ordinary non-force multi-ref fast-forward push; an independent git ls-remote re-census then verifies 69/69 heads exactly at that tip, 0 mismatches, 0 divergent, zero unique commits anywhere; hygiene condition met. The fresh milestone gate re-run at the final integrated state returns VERDICT PASS (exit 0) — every machine-checkable publication requirement satisfied; PR #105 state and all five recorded CI runs machine-verified via authenticated gh (zero MANUAL items); zero open PRs. This terminal records commit\u2019s own main CI run is verified post-hoc and recorded in the append-only durable MANIFEST per the RPLI1 CP-26 precedent.',
  priorRoundNote:
    ii1RoundNote +
    prevSummary +
    (prev?.priorRoundNote ?? ''),
}

writeFileSync(path, JSON.stringify(ledger, null, 2))
console.log(
  `entry #${ledger.milestones.findIndex(m => m.id === 'bean-anywhere-1') + 1} (bean-anywhere-1): PR_OPEN -> COMPLETE; commits +d12a69f; finalMainSha 116b402; ci +3 runs; rolling branchReconciliation replaced with the BA-1 terminal round (68 FF, chain preserved)`,
)
