// ─── BRANCH-SYNC-1: milestone-completion gate regression tests ────────────────
// Machine-proves the historical-record rule of scripts/branch-health.mjs:
// the ledger's `finalMainSha` is the main SHA as it stood right after THAT
// milestone's merge — historical evidence that must stay immutable. The gate
// therefore validates history by ANCESTRY against the live origin/main, never
// by equality with today's main, and never by rewriting recorded SHAs.
//
// Also proves the synchronization protections are NOT weakened:
//   • behind / divergent branches always block;
//   • an AHEAD-ONLY branch blocks when it carries commits a ledger milestone
//     records as integrated (COMPLETE/MERGED) but main does not contain;
//   • an ordinary in-flight AHEAD-ONLY branch (no recorded milestone claims
//     its commits) never blocks another milestone's gate — it is reported,
//     per docs/GIT-BRANCH-HYGIENE.md's own classification table.
//
// Every scenario runs the REAL script (node scripts/branch-health.mjs --gate)
// inside a disposable fixture repository: a bare local `origin`, a work clone,
// a feature commit, a real --no-ff merge into main, optional unrelated main
// advancement, and a docs/milestone-ledger.json shaped exactly like the real
// one. Nothing here touches the actual repository refs or remote.

import { describe, expect, test, afterAll } from 'bun:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SCRIPT = join(import.meta.dir, '..', '..', 'scripts', 'branch-health.mjs')
const ROOTS: string[] = []

afterAll(() => {
  for (const r of ROOTS) rmSync(r, { recursive: true, force: true })
})

// ─── fixture helpers ──────────────────────────────────────────────────────────

function sh(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commitFile(cwd: string, relPath: string, content: string, message: string): string {
  const abs = join(cwd, relPath)
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content)
  sh(cwd, ['add', relPath])
  sh(cwd, ['commit', '-m', message])
  return sh(cwd, ['rev-parse', 'HEAD'])
}

/** Run the gate script inside the fixture and parse its JSON report. */
function runGate(work: string, gateId: string): { status: number; report: any } {
  // Isolate gh (no tokens, empty config dir) so PR/CI checks degrade to the
  // documented MANUAL path instead of touching any real GitHub host.
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue
    if (/^(GH_|GITHUB_|HUB_)/.test(k)) continue
    env[k] = v
  }
  const ghDir = join(work, '..', 'gh-config')
  mkdirSync(ghDir, { recursive: true })
  env['GH_CONFIG_DIR'] = ghDir
  env['XDG_CONFIG_HOME'] = ghDir
  const res = spawnSync('node', [SCRIPT, '--gate', gateId, '--json'], { cwd: work, env, encoding: 'utf8' })
  let report: any = null
  try {
    report = JSON.parse(res.stdout)
  } catch {
    report = { parseError: res.stdout, stderr: res.stderr }
  }
  return { status: res.status ?? -1, report }
}

function readLedger(work: string): any {
  return JSON.parse(readFileSync(join(work, 'docs', 'milestone-ledger.json'), 'utf8'))
}

function writeLedger(work: string, ledger: any): void {
  writeFileSync(join(work, 'docs', 'milestone-ledger.json'), JSON.stringify(ledger, null, 2))
}

/** Commit + push a modified ledger and keep feat/mile synchronized (repo policy). */
function commitLedger(work: string, message: string): void {
  sh(work, ['add', 'docs/milestone-ledger.json'])
  sh(work, ['commit', '-m', message])
  sh(work, ['push', 'origin', 'main'])
  sh(work, ['push', 'origin', 'main:refs/heads/feat/mile'])
}

type FixtureOptions = {
  /** Add unrelated commits on main after the milestone merge (main advances past finalMainSha). */
  advanceMain?: number
  /** Record this SHA as the ledger's finalMainSha (default: the real merge commit). */
  finalMainSha?: string | null
  /** Record this SHA as the ledger's mergeCommitSha (default: the real merge commit). */
  mergeCommitSha?: string | null
  /** Record these commits as the ledger's milestone commits (default: the real feature commit). */
  commits?: string[]
  /** Additional ledger milestone entries (used for claimed-branch scenarios). */
  extraEntries?: unknown[]
  /** Leave the working tree dirty. */
  dirty?: boolean
  /** Add an unpushed local commit on main. */
  unpushed?: boolean
}

type Fixture = {
  root: string
  work: string
  base: string
  feature: string
  merge: string
  advanced: string[]
  /** Final pushed main tip (the ledger commit). */
  mainTip: string
}

function buildFixture(opts: FixtureOptions = {}): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'bean-branch-gate-'))
  ROOTS.push(root)
  const origin = join(root, 'origin.git')
  const work = join(root, 'work')

  sh(root, ['init', '--bare', '-b', 'main', 'origin.git'])
  execFileSync('git', ['-c', 'init.defaultBranch=main', 'clone', origin, 'work'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  sh(work, ['config', 'user.email', 'fixture@bean.test'])
  sh(work, ['config', 'user.name', 'Bean Fixture'])
  sh(work, ['config', 'advice.detachedHead', 'false'])

  const base = commitFile(work, 'README.md', 'fixture base\n', 'base: fixture repository')
  sh(work, ['push', 'origin', 'main'])

  // The milestone: a feature commit merged into main with a real merge commit.
  sh(work, ['switch', '-c', 'feat/mile'])
  const feature = commitFile(work, 'feat.txt', 'milestone work\n', 'feat: milestone work')
  sh(work, ['push', 'origin', 'feat/mile'])
  sh(work, ['switch', 'main'])
  sh(work, ['merge', '--no-ff', '--no-edit', '-m', 'Merge pull request #1 from fixture/feat/mile', 'feat/mile'])
  const merge = sh(work, ['rev-parse', 'HEAD'])
  sh(work, ['push', 'origin', 'main'])
  // Repo policy: a merged branch must not drift — fast-forward it to main.
  sh(work, ['push', 'origin', 'main:refs/heads/feat/mile'])

  // Optional unrelated advancement: main moves past the milestone's finalMainSha.
  const advanced: string[] = []
  for (let i = 0; i < (opts.advanceMain ?? 0); i++) {
    advanced.push(commitFile(work, `unrelated-${i}.txt`, `unrelated work ${i}\n`, `chore: unrelated main advancement ${i}`))
    sh(work, ['push', 'origin', 'main'])
    sh(work, ['push', 'origin', 'main:refs/heads/feat/mile'])
  }

  const finalMainSha = opts.finalMainSha === undefined ? merge : opts.finalMainSha
  const mergeCommitSha = opts.mergeCommitSha === undefined ? merge : opts.mergeCommitSha
  const commits = opts.commits ?? [feature]
  const entry = {
    id: 'test-milestone',
    title: 'Fixture milestone for gate regression tests',
    branch: 'feat/mile',
    baseMainSha: base,
    commits,
    remoteFeatureSha: feature,
    pushVerifiedAt: '2026-01-01T00:00:00Z',
    pr: { number: 1, state: 'MERGED', url: 'https://github.com/fixture/repo/pull/1' },
    mergeCommitSha,
    ci: [],
    ciNote: 'fixture entry; PR/CI verification degrades to MANUAL in the sandbox by design',
    finalMainSha,
    syncStatus: 'SYNCHRONIZED',
    status: 'COMPLETE',
    evidence: 'fixture',
    updatedAt: '2026-01-01T00:00:00Z',
  }
  const ledger = { version: 1, description: 'fixture ledger', fieldNotes: {}, milestones: [entry, ...(opts.extraEntries ?? [])] }
  mkdirSync(join(work, 'docs'), { recursive: true })
  writeLedger(work, ledger)
  // The real gate demands a committed, pushed tree — commit the fixture ledger.
  commitLedger(work, 'chore: fixture ledger')
  const mainTip = sh(work, ['rev-parse', 'HEAD'])

  if (opts.dirty) writeFileSync(join(work, 'dirty.txt'), 'uncommitted\n')
  if (opts.unpushed) commitFile(work, 'local-only.txt', 'local only\n', 'chore: local commit never pushed')

  return { root, work, base, feature, merge, advanced, mainTip }
}

/** A commit that exists in the fixture repo but is NOT reachable from main. */
function orphanCommit(work: string, name: string): string {
  sh(work, ['checkout', '--orphan', `tmp-${name}`])
  const sha = commitFile(work, `orphan-${name}.txt`, `orphan ${name}\n`, `orphan: ${name}`)
  sh(work, ['switch', 'main'])
  return sha
}

// ─── 1–3. historical finalMainSha validation ──────────────────────────────────

describe('branch-health gate: historical finalMainSha validation (BRANCH-SYNC-1)', () => {
  test('a completed milestone remains valid after later unrelated PRs advance main (ancestor finalMainSha passes)', () => {
    const f = buildFixture({ advanceMain: 2 })
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('PASS')
    expect(status).toBe(0)
    expect(report.main).toBe(f.mainTip)
    // the historical record was NOT rewritten and the gate did not demand it
    expect(readLedger(f.work).milestones[0].finalMainSha).toBe(f.merge)
    expect(report.blocks).toHaveLength(0)
  })

  test('a finalMainSha that is NOT an ancestor of live main fails', () => {
    const f = buildFixture({ advanceMain: 1 })
    const stray = orphanCommit(f.work, 'stray')
    const ledger = readLedger(f.work)
    ledger.milestones[0].finalMainSha = stray
    writeLedger(f.work, ledger)
    commitLedger(f.work, 'chore: fixture ledger with unreachable finalMainSha')

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('finalMainSha')
    expect(report.blocks.join('\n')).toContain('NOT an ancestor')
  })

  test('a finalMainSha recorded but missing from the repository entirely fails', () => {
    const f = buildFixture({ advanceMain: 1 })
    const ledger = readLedger(f.work)
    ledger.milestones[0].finalMainSha = 'f'.repeat(40)
    writeLedger(f.work, ledger)

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('finalMainSha')
    expect(report.blocks.join('\n')).toContain('NOT an ancestor')
  })
})

// ─── 4. merge commit validation ───────────────────────────────────────────────

describe('branch-health gate: merge commit validation', () => {
  test('a merge commit object that is missing entirely fails', () => {
    const f = buildFixture({ advanceMain: 1, mergeCommitSha: 'f'.repeat(40) })
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('merge commit')
  })

  test('a merge commit that exists but is not an ancestor of main fails', () => {
    const f = buildFixture({ advanceMain: 1 })
    const stray = orphanCommit(f.work, 'stray-merge')
    const ledger = readLedger(f.work)
    ledger.milestones[0].mergeCommitSha = stray
    writeLedger(f.work, ledger)
    commitLedger(f.work, 'chore: fixture ledger with stray merge commit')
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('merge commit')
    expect(report.blocks.join('\n')).toContain('not an ancestor')
  })
})

// ─── 5. feature commits must be reachable from main ───────────────────────────

describe('branch-health gate: feature commit integration', () => {
  test('a milestone commit missing from main fails', () => {
    const f = buildFixture({ advanceMain: 1 })
    const stray = orphanCommit(f.work, 'stray-feature')
    const ledger = readLedger(f.work)
    ledger.milestones[0].commits = [stray]
    writeLedger(f.work, ledger)
    commitLedger(f.work, 'chore: fixture ledger with stray feature commit')
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('NOT an ancestor of origin/main')
  })
})

// ─── 6. existing publication and synchronization protections remain enforced ──

describe('branch-health gate: publication + synchronization protections stay enforced', () => {
  test('uncommitted approved changes still block', () => {
    const f = buildFixture({ advanceMain: 1, dirty: true })
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('uncommitted change(s)')
  })

  test('commits that exist only locally still block', () => {
    const f = buildFixture({ advanceMain: 1, unpushed: true })
    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('not published')
  })

  test('a branch left behind while main advanced still blocks (fast-forward candidate)', () => {
    const f = buildFixture({})
    sh(f.work, ['switch', '-c', 'feat/stale', f.base])
    commitFile(f.work, 'stale.txt', 'stale\n', 'feat: branch that will go behind')
    sh(f.work, ['push', 'origin', 'feat/stale'])
    sh(f.work, ['switch', 'main'])
    const unrelated = commitFile(f.work, 'unrelated.txt', 'unrelated\n', 'chore: unrelated advancement')
    sh(f.work, ['push', 'origin', 'main'])

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('feat/stale')
    expect(report.blocks.join('\n')).toContain('behind main')
    expect(report.main).toBe(unrelated)
  })

  test('a divergent branch still blocks', () => {
    const f = buildFixture({})
    sh(f.work, ['switch', '-c', 'feat/divergent', f.base])
    commitFile(f.work, 'divergent.txt', 'divergent\n', 'feat: unique divergent work')
    sh(f.work, ['push', 'origin', 'feat/divergent'])
    sh(f.work, ['switch', 'main'])
    const unrelated = commitFile(f.work, 'unrelated.txt', 'unrelated\n', 'chore: unrelated advancement')
    sh(f.work, ['push', 'origin', 'main'])

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('feat/divergent')
    expect(report.blocks.join('\n')).toContain('DIVERGENT')
    expect(report.main).toBe(unrelated)
  })

  test('an ahead-only branch carrying a milestone commit recorded as integrated but missing from main blocks', () => {
    const f = buildFixture({ advanceMain: 1 })
    // A second milestone claims commit X on branch feat/claimed, is marked
    // COMPLETE, but X was never merged into main. The branch was reconciled
    // with main by an ordinary merge (so its tip contains main — ahead-only,
    // not divergent) yet the claim is stranded off main.
    sh(f.work, ['switch', '-c', 'feat/claimed', 'origin/main'])
    const stranded = commitFile(f.work, 'claimed.txt', 'claimed work\n', 'feat: claimed milestone work')
    sh(f.work, ['push', 'origin', 'feat/claimed'])
    sh(f.work, ['switch', 'main'])
    const ledger = readLedger(f.work)
    ledger.milestones.push({
      id: 'claimed-milestone',
      title: 'Fixture claimed milestone',
      branch: 'feat/claimed',
      baseMainSha: f.advanced[0],
      commits: [stranded],
      remoteFeatureSha: stranded,
      pushVerifiedAt: '2026-01-01T00:00:00Z',
      pr: { number: 2, state: 'MERGED', url: 'https://github.com/fixture/repo/pull/2' },
      mergeCommitSha: null,
      ci: [],
      finalMainSha: null,
      syncStatus: 'SYNCHRONIZED',
      status: 'COMPLETE',
      evidence: 'fixture',
    })
    writeLedger(f.work, ledger)
    commitLedger(f.work, 'chore: fixture ledger with claimed milestone')
    // Reconcile feat/claimed with the advanced main (ordinary merge, no rewrite).
    sh(f.work, ['switch', 'feat/claimed'])
    sh(f.work, ['merge', '--no-ff', '--no-edit', '-m', 'merge: synchronize feat/claimed with origin/main', 'origin/main'])
    sh(f.work, ['push', 'origin', 'feat/claimed'])
    sh(f.work, ['switch', 'main'])

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('FAIL')
    expect(status).toBe(1)
    expect(report.blocks.join('\n')).toContain('feat/claimed')
    expect(report.blocks.join('\n')).toContain('unmerged milestone work')
    expect(report.blocks.join('\n')).toContain(stranded.slice(0, 9))
  })

  test('an ordinary in-flight ahead-only branch does NOT block another milestone', () => {
    const f = buildFixture({ advanceMain: 1 })
    sh(f.work, ['switch', '-c', 'feat/inflight', 'origin/main'])
    commitFile(f.work, 'inflight.txt', 'in-flight work\n', 'feat: ordinary in-flight work')
    sh(f.work, ['push', 'origin', 'feat/inflight'])
    sh(f.work, ['switch', 'main'])

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('PASS')
    expect(status).toBe(0)
    expect(report.notes.join('\n')).toContain('feat/inflight')
    expect(report.notes.join('\n')).toContain('ahead-only')
    expect(report.blocks).toHaveLength(0)
  })

  test('a completed milestone branch synchronized by an ordinary merge of main does not trip the moved-past check', () => {
    // The verified push SHA stays immutable; the branch later merged main in
    // (the documented reconciliation for divergent branches). The tip now
    // contains main — synchronized by definition — so the gate passes.
    const f = buildFixture({ advanceMain: 1 })
    sh(f.work, ['switch', 'feat/mile'])
    sh(f.work, ['merge', '--no-ff', '--no-edit', '-m', 'merge: synchronize feat/mile with origin/main', 'origin/main'])
    sh(f.work, ['push', 'origin', 'feat/mile'])
    sh(f.work, ['switch', 'main'])

    const { status, report } = runGate(f.work, 'test-milestone')
    expect(report.verdict).toBe('PASS')
    expect(status).toBe(0)
    expect(report.blocks).toHaveLength(0)
  })
})
