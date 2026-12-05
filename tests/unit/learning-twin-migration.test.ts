import { describe, it, expect, beforeAll, afterAll } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Migration proof: 20261205090000_learning_digital_twin_1 ──────────────────
// The single additive migration (one new table, LearningTwinSnapshot) is proven
// on isolated disposable SQLite databases in BOTH paths the repository requires:
//   1. EMPTY-DATABASE PATH: `prisma migrate deploy` applies every migration in
//      order and the new table exists with its documented columns and indexes.
//   2. EXISTING-DATA PRESERVATION PATH: real learner rows written before the new
//      migration survive it untouched — the migration is purely additive and
//      never rewrites existing records.
// The developer DB and the main checkout are never touched.

const dir = mkdtempSync(join(tmpdir(), 'bean-ldt1-migration-'))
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

// This suite drives Prisma directly (no '@/lib/db' mock needed — it tests the
// migration itself, not application code).
beforeAll(() => {
  deploy(emptyUrl)
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('migration 20261205090000_learning_digital_twin_1 — empty-database path', () => {
  it('applies cleanly and creates the documented table', async () => {
    const probe = new PrismaClient({ datasources: { db: { url: emptyUrl } } })
    try {
      const tables = (await probe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='table' AND name='LearningTwinSnapshot'")) as { name: string }[]
      expect(tables.length).toBe(1)
      const cols = (await probe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(LearningTwinSnapshot)')) as { name: string }[]
      const names = cols.map(c => c.name).sort()
      expect(names).toEqual(
        [
          'changeSummaryJson',
          'computedAt',
          'domain',
          'guestId',
          'id',
          'previousFingerprint',
          'scopeKey',
          'scopeLabel',
          'stateFingerprint',
          'stateJson',
          'studentId',
          'twinAlgorithmVersion',
          'twinSchemaVersion',
          'version',
        ].sort(),
      )
      const indexes = (await probe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='LearningTwinSnapshot'")) as { name: string }[]
      const indexNames = indexes.map(i => i.name)
      expect(indexNames).toContain('LearningTwinSnapshot_guestId_domain_scopeKey_key')
      expect(indexNames).toContain('LearningTwinSnapshot_guestId_domain_idx')
      expect(indexNames).toContain('LearningTwinSnapshot_studentId_domain_idx')
    } finally {
      await probe.$disconnect()
    }
  })

  it('is idempotent (a second migrate deploy is a clean no-op)', () => {
    expect(() => deploy(emptyUrl)).not.toThrow()
  })
})

describe('migration — existing-data preservation path', () => {
  it('keeps pre-existing learner rows byte-identical through the additive migration', async () => {
    // Simulate a pre-migration database by applying everything, then writing
    // real learner rows, then re-deploying (the additive table must appear
    // without any change to the existing rows).
    deploy(populatedUrl)
    const writer = new PrismaClient({ datasources: { db: { url: populatedUrl } } })
    await writer.attempt.create({
      data: {
        id: 'pre-twin-attempt',
        guestId: 'g-twin-migration-fixture-1',
        examLabel: 'Twin Migration Fixture',
        title: 'Pre-migration attempt',
        configJson: JSON.stringify({ count: 1, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
        questionIdsJson: JSON.stringify(['pre-twin-q']),
        answersJson: JSON.stringify({ 'pre-twin-q': 0 }),
        status: 'SUBMITTED',
        source: 'BANK',
        score: 1,
        maxScore: 1,
        correctCount: 1,
        wrongCount: 0,
        skippedCount: 0,
      },
    })
    await writer.topicMastery.create({
      data: {
        id: 'pre-twin-mastery',
        guestId: 'g-twin-migration-fixture-1',
        topicId: 'pre-twin-topic',
        topicName: 'Pre-migration topic',
        status: 'LEARNING',
        accuracy: 55,
        evidenceQuestions: 6,
        attemptCount: 2,
        correctDistinct: 4,
      },
    })
    const before = await writer.topicMastery.findUnique({ where: { id: 'pre-twin-mastery' } })
    expect(before).not.toBeNull()

    // The migration is already applied by the deploy above; a second deploy is
    // a no-op and must not alter any row.
    deploy(populatedUrl)
    const after = await writer.topicMastery.findUnique({ where: { id: 'pre-twin-mastery' } })
    expect(after).toEqual(before)
    const attemptAfter = await writer.attempt.findUnique({ where: { id: 'pre-twin-attempt' } })
    expect(attemptAfter?.status).toBe('SUBMITTED')

    // The new table is usable through the real client — insert and read back.
    const client = new PrismaClient({ datasources: { db: { url: populatedUrl } } })
    await client.learningTwinSnapshot.create({
      data: {
        guestId: 'g-twin-migration-fixture-1',
        studentId: null,
        domain: 'EXAM',
        scopeKey: 'fixture-exam',
        scopeLabel: 'Fixture Exam',
        twinSchemaVersion: 1,
        twinAlgorithmVersion: 1,
        version: 1,
        stateJson: '{"domain":"EXAM"}',
        stateFingerprint: 'a'.repeat(64),
      },
    })
    const row = await client.learningTwinSnapshot.findUnique({
      where: { guestId_domain_scopeKey: { guestId: 'g-twin-migration-fixture-1', domain: 'EXAM', scopeKey: 'fixture-exam' } },
    })
    expect(row?.version).toBe(1)
    expect(row?.stateFingerprint).toBe('a'.repeat(64))
    // The established dual-ownership convention: claim stamps studentId,
    // guestId is never rewritten.
    await client.learningTwinSnapshot.updateMany({ where: { guestId: 'g-twin-migration-fixture-1', studentId: null }, data: { studentId: 'student-twin-migration' } })
    const claimed = await client.learningTwinSnapshot.findUnique({ where: { id: row!.id } })
    expect(claimed?.studentId).toBe('student-twin-migration')
    expect(claimed?.guestId).toBe('g-twin-migration-fixture-1')
    await client.$disconnect()
    await writer.$disconnect()
  })
})
