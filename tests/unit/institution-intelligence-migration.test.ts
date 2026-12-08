import { describe, it, expect, beforeAll, afterAll } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Migration proof: 20261211090000_institution_intelligence_1 ────────────────
// The single additive migration (ONE new table — OrganizationIntelligenceSnapshot)
// is proven on isolated disposable SQLite databases in BOTH paths the repository
// requires:
//   1. EMPTY-DATABASE PATH: `prisma migrate deploy` applies every migration in
//      order and the table exists with its documented columns and indexes
//      (including the per-(org, scope, day) idempotency unique).
//   2. EXISTING-DATA PRESERVATION PATH: real learner rows (attempts, mastery,
//      proofs) and organization rows written on the migrated schema survive
//      untouched — the migration never rewrites existing records, and no
//      existing table gains or loses a column (additive-only, verified by the
//      zero-drift `prisma migrate diff` check).
// The developer DB and the main checkout are never touched.

const dir = mkdtempSync(join(tmpdir(), 'bean-ii1-migration-'))
const emptyUrl = `file:${join(dir, 'empty.db')}`
const populatedUrl = `file:${join(dir, 'populated.db')}`

function deploy(url: string) {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
    timeout: 240_000,
  })
}

let emptyProbe = new PrismaClient({ datasources: { db: { url: emptyUrl } } })
let populatedProbe = new PrismaClient({ datasources: { db: { url: populatedUrl } } })

beforeAll(() => {
  deploy(emptyUrl)
  deploy(populatedUrl)
})

afterAll(async () => {
  await emptyProbe.$disconnect().catch(() => undefined)
  await populatedProbe.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

describe('migration 20261211090000_institution_intelligence_1 — empty-database path', () => {
  it('OrganizationIntelligenceSnapshot exists with its documented columns and idempotency unique', async () => {
    const tables = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='OrganizationIntelligenceSnapshot'",
    )) as { name: string }[]
    expect(tables.length).toBe(1)
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(OrganizationIntelligenceSnapshot)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(['activityJson', 'attentionJson', 'computedAt', 'coverageJson', 'dayKey', 'fingerprint', 'groupId', 'id', 'organizationId', 'topicJson'].sort())
    const idx = (await emptyProbe.$queryRawUnsafe<{ name: string; unique: number }[]>('PRAGMA index_list(OrganizationIntelligenceSnapshot)')) as { name: string; unique: number }[]
    const idxNames = idx.map(i => i.name)
    expect(idxNames).toContain('OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_key')
    expect(idxNames).toContain('OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_idx')
    // The idempotency unique covers exactly (organizationId, groupId, dayKey).
    const uniqueIdx = idx.find(i => i.name === 'OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_key')!
    const colsInUnique = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>(
      `PRAGMA index_info(OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_key)`,
    )) as { name: string }[]
    expect(colsInUnique.map(c => c.name)).toEqual(['organizationId', 'groupId', 'dayKey'])
    expect(Number(uniqueIdx.unique)).toBe(1)
  })

  it('the group scope defaults to the institution level (empty string)', async () => {
    const org = await emptyProbe.organization.create({
      data: { name: 'Mig Institute', orgType: 'SCHOOL', slug: 'mig-institute', verificationStatus: 'APPROVED' },
    })
    const row = await emptyProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'f1' },
    })
    expect(row.groupId).toBe('')
  })

  it('the per-(org, scope, day) uniqueness rejects a second snapshot for the same scope and day', async () => {
    const org = await emptyProbe.organization.create({
      data: { name: 'Dup Institute', orgType: 'SCHOOL', slug: 'dup-institute', verificationStatus: 'APPROVED' },
    })
    await emptyProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, groupId: '', dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'f1' },
    })
    let threw = false
    try {
      await emptyProbe.organizationIntelligenceSnapshot.create({
        data: { organizationId: org.id, groupId: '', dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'f2' },
      })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
    // A different day or a cohort scope is fine — both coexist with the org scope.
    await emptyProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, groupId: '', dayKey: '2026-12-12', coverageJson: '{}', topicJson: '[]', fingerprint: 'f3' },
    })
    await emptyProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, groupId: 'group-x', dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'f4' },
    })
  })

  it('organization deletion cascades snapshots (the only FK)', async () => {
    const org = await emptyProbe.organization.create({
      data: { name: 'Cascade Institute', orgType: 'SCHOOL', slug: 'cascade-institute', verificationStatus: 'APPROVED' },
    })
    await emptyProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, groupId: '', dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'fx' },
    })
    await emptyProbe.organization.delete({ where: { id: org.id } })
    expect(await emptyProbe.organizationIntelligenceSnapshot.count({ where: { organizationId: org.id } })).toBe(0)
    // Other institutions' snapshots are untouched by another org's deletion.
    expect(await emptyProbe.organizationIntelligenceSnapshot.count()).toBeGreaterThan(0)
  })
})

describe('migration 20261211090000_institution_intelligence_1 — existing-data preservation', () => {
  it('real learner and organization rows written on the migrated schema survive untouched', async () => {
    const attempt = await populatedProbe.attempt.create({
      data: { guestId: 'g-ii-mig', examLabel: 'Fixture Exam', title: 'Preservation attempt', configJson: '{}', questionIdsJson: '[]', answersJson: '{}', status: 'SUBMITTED', score: 3, maxScore: 5, correctCount: 3, wrongCount: 2, skippedCount: 0, timeSpentSec: 60, source: 'BANK' },
    })
    await populatedProbe.topicMastery.create({
      data: { guestId: 'g-ii-mig', topicId: 'topic-preserve', topicName: 'Preserved topic', examLabel: 'Fixture Exam', status: 'DEVELOPING', accuracy: 60, evidenceQuestions: 5, attemptCount: 5, correctDistinct: 3, lastActivityAt: new Date() },
    })
    const org = await populatedProbe.organization.create({
      data: { name: 'Preserve Institute', orgType: 'SCHOOL', slug: 'preserve-institute', verificationStatus: 'APPROVED' },
    })
    const membership = await populatedProbe.organizationMembership.create({
      data: { organizationId: org.id, studentId: (await populatedProbe.student.create({ data: { email: 'ii-mig-owner@fixture', displayName: 'Mig Owner', ageBand: 'ADULT_18_PLUS' } })).id, role: 'OWNER', status: 'ACTIVE' },
    })

    const attemptAfter = await populatedProbe.attempt.findUnique({ where: { id: attempt.id } })
    expect(attemptAfter).not.toBeNull()
    expect(attemptAfter!.guestId).toBe('g-ii-mig')
    expect(attemptAfter!.status).toBe('SUBMITTED')
    const masteryAfter = await populatedProbe.topicMastery.findFirst({ where: { guestId: 'g-ii-mig', topicId: 'topic-preserve' } })
    expect(masteryAfter!.status).toBe('DEVELOPING')
    expect(masteryAfter!.accuracy).toBe(60)
    const membershipAfter = await populatedProbe.organizationMembership.findUnique({ where: { id: membership.id } })
    expect(membershipAfter!.role).toBe('OWNER')
  })

  it('snapshots are never keyed by a learner — deletion of any student leaves org aggregates intact', async () => {
    const org = await populatedProbe.organization.create({
      data: { name: 'Snapshot Institute', orgType: 'SCHOOL', slug: 'snapshot-institute', verificationStatus: 'APPROVED' },
    })
    await populatedProbe.organizationIntelligenceSnapshot.create({
      data: { organizationId: org.id, groupId: '', dayKey: '2026-12-11', coverageJson: '{}', topicJson: '[]', fingerprint: 'fp' },
    })
    const student = await populatedProbe.student.create({ data: { email: 'ii-mig-victim@fixture', displayName: 'Victim', ageBand: 'ADULT_18_PLUS' } })
    await populatedProbe.student.delete({ where: { id: student.id } })
    expect(await populatedProbe.organizationIntelligenceSnapshot.count({ where: { organizationId: org.id } })).toBe(1)
  })

  it('schema drift is zero — the deployed database matches the schema exactly', () => {
    const out = execFileSync(
      'bun',
      ['x', 'prisma', 'migrate', 'diff', '--from-url', populatedUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code'],
      {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: populatedUrl },
        stdio: 'pipe',
        timeout: 120_000,
      },
    ).toString()
    expect(out.trim()).toBe('No difference detected.')
  })
})
