# CI-7 Transport & Authentication Verification (recovery unit R8)

Recorded 2026-11-27, at publication time for the recovery commits on
`feat/bean-classroom-intelligence-ci7`. This note contains no secrets, tokens
or private key material — only the verified authentication STATE and its
consequences.

## What was verified

| Check | Result |
|---|---|
| `gh` CLI | Installed in this sandbox at `/home/z/.local/bin/gh` (v2.62.0, downloaded from the official cli/cli release) — not on the default PATH |
| `gh auth status` | "You are not logged into any GitHub hosts." — no `~/.config/gh/hosts.yml` exists |
| Device-code flow (`gh auth login --web`) | Started in this session: one-time code `BCEA-9D3A` + `https://github.com/login/device` was presented to the owner in-session; the code expired unused (the owner did not complete authorization before expiry). The flow never modified git history. |
| `GITHUB_TOKEN` / `GH_TOKEN` environment variables | Unset (presence checked without printing any value) |
| `~/.ssh`, SSH client binary | Neither exists in this sandbox — `ssh: command not found` |
| The previously registered CI-7 deploy key | Registration on GitHub is owner-side state; its PRIVATE half was never present in any sandbox examined (verified: no key material anywhere under `/home/z`, `/tmp`, `/etc/ssh`) — per the standing rule, a deploy key whose private half is missing is never attempted, and no replacement keys were generated |
| Git transport | `origin` fetch = HTTPS (unauthenticated fetch works: `git fetch` + `git ls-remote` succeed); `origin` push URL = SSH (unusable — no SSH client/keys); no git credential helpers configured |

## Consequence (honest stop before publication)

At the time of this note there is **no usable GitHub write credential in this
sandbox**. Publication therefore stopped BEFORE the push, exactly as the
recovery instructions require ("if there is no usable write credential, stop
publication honestly while preserving completed local work"):

- The complete verified local chain is preserved (parent chain from
  `2b34e80c759d24553ef154f583fccea65655da56` through R1–R8; see
  `docs/BEAN-CLASSROOM-INTELLIGENCE-CI7-RESULTS.md` §8 and the ledger).
- Nothing was fabricated to look published: the ledger keeps
  `remoteFeatureSha`/`pushVerifiedAt` null, `pr.state` NONE, `ci` empty, and
  status IN_PROGRESS until a real push + owner-controlled PR exist.
- A failed authentication attempt did not modify git history: no push was
  attempted at all, because no credential existed to attempt one with.

## What the owner can do (one action)

1. **Push directly** from any authenticated environment:
   `git push <repo> feat/bean-classroom-intelligence-ci7` (normal, non-force
   fast-forward — the branch currently sits at
   `2b34e80c759d24553ef154f583fccea65655da56`, and this chain appends to it), or
2. **Complete a GitHub device-flow login in-session** (run
   `gh auth login --hostname github.com --git-protocol https --web`, open the
   printed URL, enter the printed one-time code) and ask for the push — the
   push itself is a normal fast-forward, verified afterwards with
   `git ls-remote origin refs/heads/feat/bean-classroom-intelligence-ci7`.

After the push: the owner-controlled compare link
`https://github.com/mrjoker0471/bean-education/compare/main...feat/bean-classroom-intelligence-ci7`
becomes the follow-up PR surface; CI runs on the push are recorded in the
ledger only from their actual conclusions; the PR is created and merged by the
owner; post-merge verification then promotes CI-7 to COMPLETE/SYNCHRONIZED.
