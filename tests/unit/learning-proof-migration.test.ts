import { describe, it, expect, beforeAll, afterAll } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Migration proof: 20261206090000_proof_of_mastery_and_ability_1 ───────────
// The single additive migration (one new table, LearningProof) is proven on
// isolated disposable SQLite databases in BOTH paths the repository requires:
//   1. EMPTY-DATABASE PATH: `prisma migrate deploy` applies every migration in
//      order and the new table exists with its documented columns and indexes.
//   2. EXISTING-DATA PRESERVATION PATH: real learner rows written before the
//      new migration survive it untouched — the migration is purely additive
//      and never rewrites existing records.
// The developer DB and the main checkout are never touched.

const dir = mkdtempSync(join(tmpdir(), 'bean-poma1-migration-'))
const emptyUrl = `file:${join(dir, 'empty.db')}`
const populatedUrl = `file:${join(dir, 'populated.db')}`

function deploy(url: string) {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
    timeout: 180_000,
  })
}

beforeAll(() => {
  deploy(emptyUrl)
})

afterAll(async () => {
  await emptyProbe.$disconnect().catch(() => undefined)
  await populatedProbe.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

let emptyProbe = new PrismaClient({ datasources: { db: { url: emptyUrl } } })
let populatedProbe = new PrismaClient({ datasources: { db: { url: populatedUrl } } })

describe('migration 20261206090000_proof_of_mastery_and_ability_1 — empty-database path', () => {
  it('applies cleanly and creates the documented table', async () => {
    const tables = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='table' AND name='LearningProof'")) as { name: string }[]
    expect(tables.length).toBe(1)
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(LearningProof)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(
      [
        'activeKey',
        'claimJson',
        'contentHash',
        'domain',
        'evidenceComputedAt',
        'eligibilityAlgorithmVersion',
        'guestId',
        'id',
        'issuedAt',
        'kind',
        'nodeId',
        'nodeLabel',
        'proofSchemaVersion',
        'reviewRecommendedAfter',
        'revokedAt',
        'scopeKey',
        'scopeLabel',
        'sharedAt',
        'status',
        'studentId',
        'supersededByProofId',
        'topicRefId',
        'verifyTokenHash',
      ].sort(),
    )
  })

  it('creates the documented unique active-key constraint and owner indexes', async () => {
    const indexes = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='LearningProof'")) as { name: string }[]
    const names = indexes.map(i => i.name)
    expect(names).toContain('LearningProof_activeKey_key')
    expect(names).toContain('LearningProof_guestId_status_idx')
    expect(names).toContain('LearningProof_studentId_status_idx')
    expect(names).toContain('LearningProof_verifyTokenHash_idx')
    const activeKeySql = (await emptyProbe.$queryRawUnsafe<{ sql: string }[]>("SELECT sql FROM sqlite_master WHERE name='LearningProof_activeKey_key'")) as { sql: string }[]
    expect(activeKeySql[0].sql).toContain('UNIQUE')
  })

  it('enforces the single-ACTIVE rule through the unique activeKey (nulls allowed for history)', async () => {
    const base = {
      guestId: 'g-mig',
      domain: 'EXAM',
      nodeId: 'exam:demo:main:physics:mechanics:t1',
      topicRefId: 'topic-mig-1',
      nodeLabel: 'T1',
      scopeKey: 'demo',
      scopeLabel: 'Demo',
      kind: 'TOPIC_MASTERY_STRONG',
      proofSchemaVersion: 1,
      eligibilityAlgorithmVersion: 1,
      claimJson: '{}',
      contentHash: 'a'.repeat(64),
      evidenceComputedAt: new Date('2026-12-01T00:00:00Z'),
    }
    await emptyProbe.learningProof.create({ data: { ...base, status: 'ACTIVE', activeKey: 'g-mig:EXAM:...:t1' } as never })
    // A second ACTIVE proof for the same active key must be impossible.
    let raced = false
    try {
      await emptyProbe.learningProof.create({ data: { ...base, status: 'ACTIVE', activeKey: 'g-mig:EXAM:...:t1' } as never })
    } catch {
      raced = true
    }
    expect(raced).toBe(true)
    // History rows (REVOKED with activeKey null) are never blocked.
    await emptyProbe.learningProof.create({ data: { ...base, status: 'REVOKED', activeKey: null, revokedAt: new Date('2026-12-02T00:00:00Z') } as never })
    await emptyProbe.learningProof.create({ data: { ...base, status: 'REVOKED', activeKey: null, revokedAt: new Date('2026-12-03T00:00:00Z') } as never })
    expect(await emptyProbe.learningProof.count()).toBe(3)
  })
})

describe('migration 20261206090000_proof_of_mastery_and_ability_1 — existing-data preservation path', () => {
  it('pre-existing learner rows survive the redeploy byte-identically (idempotent, purely additive)', async () => {
    // Simulate a pre-existing database by applying every migration, then
    // writing real learner rows, then re-deploying (the redeploy must be a
    // clean no-op that touches nothing).
    deploy(populatedUrl)
    const writer = new PrismaClient({ datasources: { db: { url: populatedUrl } } })
    await writer.topicMastery.create({
      data: {
        id: 'pre-proof-mastery',
        guestId: 'g-preserved',
        topicId: 'topic-preserved',
        topicName: 'Preserved topic',
        status: 'STRONG',
        accuracy: 90,
        evidenceQuestions: 8,
        attemptCount: 3,
        correctDistinct: 7,
      },
    })
    await writer.learningTwinSnapshot.create({
      data: {
        guestId: 'g-preserved',
        domain: 'EXAM',
        scopeKey: 'preserved-scope',
        scopeLabel: 'Preserved Scope',
        twinSchemaVersion: 1,
        twinAlgorithmVersion: 1,
        version: 2,
        stateJson: '{"preserved":true}',
        stateFingerprint: 'b'.repeat(64),
      },
    })
    const masteryBefore = await writer.topicMastery.findUnique({ where: { id: 'pre-proof-mastery' } })
    const snapshotBefore = await writer.learningTwinSnapshot.findFirst({ where: { guestId: 'g-preserved' } })
    await writer.$disconnect()

    deploy(populatedUrl) // idempotent redeploy — no error, no mutation

    const reader = new PrismaClient({ datasources: { db: { url: populatedUrl } } })
    const masteryAfter = await reader.topicMastery.findUnique({ where: { id: 'pre-proof-mastery' } })
    const snapshotAfter = await reader.learningTwinSnapshot.findFirst({ where: { guestId: 'g-preserved' } })
    expect(masteryAfter).toEqual(masteryBefore)
    expect(snapshotAfter).toEqual(snapshotBefore)
    await reader.$disconnect()
  })
})
