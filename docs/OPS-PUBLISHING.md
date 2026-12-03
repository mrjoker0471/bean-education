# OPS-PUBLISHING — Permanent Publishing Workflow (BEAN)

Standing rule (owner directive): every coherent, tested change is published
immediately — no backlog accumulation, no batch dumps at milestone end.

## The 10-step loop

1. Inspect current remote state (`git ls-remote origin`).
2. Implement the targeted change.
3. Run the relevant tests and quality checks.
4. Create a meaningful commit on the appropriate feature branch.
5. Push immediately using a normal push:
   `scripts/ops/publish/push-verify.sh --tests 'bun test tests/unit/<relevant>.test.ts'`
6. Independently verify the exact remote SHA (the script compares `git ls-remote`
   against the pushed local SHA and fails on mismatch).
7. Open or update the PR: `scripts/ops/publish/pr-verify.sh --title '<title>' --body-file <f>`
8. Verify CI against that exact commit (the script polls the head SHA and fails
   on failure or timeout).
9. Save a durable checkpoint: `scripts/ops/publish/checkpoint.sh <stage> [note]`
10. Continue development.

## Hard rules

- Feature branches only. PRs stay OPEN and UNMERGED for owner approval; never
  merge without explicit owner authorization.
- Never force-push, rewrite history, delete branches, or push directly to main.
- Fast-forward-only synchronization where safe; verify every updated remote SHA
  independently with `git ls-remote` after each push.
- Never publish dirty worktrees or untested intermediate edits
  (`push-verify.sh` refuses without a passing `--tests` command).
- Authentication comes only from the platform secret facility and fails closed
  when absent or invalid (`lib.sh` gates every publish step on `bean-auth-status`).
- Never store or print credentials; never place them on `/home/sync`, world-
  writable mounts, repositories, bundles, or logs.
- Durable checkpoints: git bundle + `git bundle verify` + SHA-256 + append-only
  manifest entry (`checkpoint.sh`). Previous checkpoints are never deleted.
- Attribution (owner-approved 2026-12-02, Model B): commits remain authored as
  `mrjoker0471`; PR creation and automated GitHub actions display the BEAN
  GitHub App identity (bot) — accepted by the owner in exchange for one-time
  App setup and automatic 1-hour installation-token refresh. Routine GitHub
  logins are never requested; intervention is asked only when authorization is
  revoked, the App is uninstalled, permissions change, or the secret facility
  is lost. See `scripts/ops/auth/AUTH-ARCHITECTURE.md`.
- Repository gates (`branch-sync-1`, `academic-catalog-1`,
  `product-consolidation-1`, `db-foundation-1-g0-phase1`) run after
  synchronization and their actual command results are recorded as evidence.

## Completion standard

**IMPLEMENTED + TESTED + COMMITTED + DURABLY CHECKPOINTED + PUSHED + REMOTE SHA
VERIFIED + PR OPEN + CI VERIFIED** — every item backed by actual evidence;
nothing inferred, nothing claimed without the corresponding verification output.
