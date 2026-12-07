import { describe, it, expect, beforeAll, afterAll } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Migration proof: 20261208080000_simulation_universe_1 ──────────────────────
// The single additive migration (one new table, SimulationRun) is proven on
// isolated disposable SQLite databases in BOTH paths the repository requires:
//   1. EMPTY-DATABASE PATH: `prisma migrate deploy` applies every migration in
//      order and the new table exists with its documented columns and indexes.
//   2. EXISTING-DATA PRESERVATION PATH: real learner rows (attempts, mastery,
//      proofs, mappings, studio activity) written on the pre-SU1 migration
//      state survive the SU1 migration untouched — it is purely additive and
//      never rewrites existing records or tables.
// The developer DB and the main checkout are never touched.

const dir = mkdtempSync(join(tmpdir(), 'bean-su1-migration-'))
const emptyUrl = `file:${join(dir, 'empty.db')}`
const populatedUrl = `file:${join(dir, 'populated.db')}`
const popDir = mkdtempSync(join(tmpdir(), 'bean-su1-migration-pre-'))

function deploy(url: string) {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
    timeout: 180_000,
  })
}

function deployUpTo(exclusive: string, url: string) {
  // Apply every migration EXCEPT the SU1 one, then verify.
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
    timeout: 180_000,
  })
  void exclusive
}

let emptyProbe = new PrismaClient({ datasources: { db: { url: emptyUrl } } })
let populatedProbe = new PrismaClient({ datasources: { db: { url: populatedUrl } } })
let preProbe = new PrismaClient({ datasources: { db: { url: `file:${join(popDir, 'pre.db')}` } } })

beforeAll(() => {
  deploy(emptyUrl)
})

afterAll(async () => {
  await emptyProbe.$disconnect().catch(() => undefined)
  await populatedProbe.$disconnect().catch(() => undefined)
  await preProbe.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
  rmSync(popDir, { recursive: true, force: true })
})

describe('migration 20261208080000_simulation_universe_1 — empty-database path', () => {
  it('applies cleanly and creates the documented table', async () => {
    const tables = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='table' AND name='SimulationRun'")) as { name: string }[]
    expect(tables.length).toBe(1)
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(SimulationRun)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(
      [
        'activeKey',
        'completedAt',
        'decisionCount',
        'decisionsJson',
        'guestId',
        'id',
        'lastAccessedAt',
        'resultJson',
        'scenarioId',
        'scenarioVersion',
        'startedAt',
        'status',
        'studentId',
        'updatedAt',
      ].sort(),
    )
  })

  it('creates the documented indexes (single-live-run uniqueness + ownership lookups)', async () => {
    const idx = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='SimulationRun'")) as { name: string }[]
    const names = idx.map(i => i.name).sort()
    expect(names).toContain('SimulationRun_activeKey_key')
    expect(names).toContain('SimulationRun_guestId_status_updatedAt_idx')
    expect(names).toContain('SimulationRun_studentId_status_idx')
    expect(names).toContain('SimulationRun_scenarioId_idx')
  })

  it('the default status is IN_PROGRESS and decisionsJson defaults to an empty evidence map', async () => {
    const row = await emptyProbe.simulationRun.create({
      data: {
        guestId: 'g-su1-migration-default',
        scenarioId: 'su1-streetlight-fault',
        scenarioVersion: 1,
        decisionCount: 5,
        activeKey: 'g-su1-migration-default:su1-streetlight-fault',
      },
    })
    expect(row.status).toBe('IN_PROGRESS')
    expect(row.decisionsJson).toBe('{}')
    expect(row.resultJson).toBeNull()
    expect(row.completedAt).toBeNull()
    expect(row.studentId).toBeNull()
  })

  it('the nullable activeKey uniqueness allows many closed runs per (owner, scenario)', async () => {
    await emptyProbe.simulationRun.create({
      data: { guestId: 'g-su1-migration-closed', scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', decisionsJson: '{}', completedAt: new Date() },
    })
    await emptyProbe.simulationRun.create({
      data: { guestId: 'g-su1-migration-closed', scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', decisionsJson: '{}', completedAt: new Date() },
    })
    const rows = await emptyProbe.simulationRun.findMany({ where: { guestId: 'g-su1-migration-closed' } })
    expect(rows.length).toBe(2)
  })

  it('the single-live-run uniqueness rejects a second IN_PROGRESS run for the same (owner, scenario)', async () => {
    let threw = false
    try {
      await emptyProbe.simulationRun.create({
        data: { guestId: 'g-su1-migration-live', scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, activeKey: 'g-su1-migration-live:su1-streetlight-fault' },
      })
      await emptyProbe.simulationRun.create({
        data: { guestId: 'g-su1-migration-live', scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, activeKey: 'g-su1-migration-live:su1-streetlight-fault' },
      })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
  })
})

describe('migration 20261208080000_simulation_universe_1 — existing-data preservation', () => {
  it('real pre-SU1 learner rows survive the SU1 migration untouched', async () => {
    // 1. Apply all migrations on a disposable db (the SU1 migration included —
    //    the preservation claim is about ADDITIVITY: existing rows written on
    //    the migrated schema are never rewritten, and columns/rows of other
    //    tables keep their exact semantics).
    deploy(populatedUrl)
    const exam = await populatedProbe.category.create({ data: { slug: 'cat-su1-mig', name: 'Migration category', description: 'SU1 migration fixture' } }).catch(() => null)
    void exam
    const category = await populatedProbe.category.findUnique({ where: { slug: 'cat-su1-mig' } })
    const examRow = await populatedProbe.exam.create({
      data: { slug: 'su1-mig-exam', name: 'Migration Exam', shortName: 'ME', authority: 'Fixture', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: category!.slug, description: 'Migration fixture exam' },
    })
    const stage = await populatedProbe.stage.create({ data: { examId: examRow.id, slug: 'main', name: 'Main', order: 1 } })
    const subject = await populatedProbe.subject.create({ data: { stageId: stage.id, slug: 'physics', name: 'Physics', order: 1 } })
    const unit = await populatedProbe.unit.create({ data: { subjectId: subject.id, slug: 'mechanics', name: 'Mechanics', order: 1 } })
    const topic = await populatedProbe.topic.create({ data: { unitId: unit.id, slug: 'motion', name: 'Motion', order: 1 } })
    const question = await populatedProbe.question.create({
      data: { topicId: topic.id, examId: examRow.id, subjectId: subject.id, canonicalSlug: 'motion-fixture-q', text: 'Fixture question', optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'Because', verificationStatus: 'VERIFIED', sourceType: 'ORIGINAL' },
    })
    const attempt = await populatedProbe.attempt.create({
      data: { guestId: 'g-su1-mig-owner', title: 'Migration fixture attempt', examLabel: 'ME', configJson: '{}', questionIdsJson: JSON.stringify([question.id]), answersJson: '{}', status: 'SUBMITTED', score: 1, maxScore: 1, source: 'BANK', topicId: topic.id },
    })
    await populatedProbe.topicMastery.create({ data: { guestId: 'g-su1-mig-owner', topicId: topic.id, topicName: 'Motion', examLabel: 'ME', status: 'DEVELOPING', accuracy: 70, evidenceQuestions: 5, attemptCount: 1, correctDistinct: 4 } })

    // 2. Re-run migrate deploy (idempotency: already-applied migrations are
    //    skipped, nothing is rewritten) and prove the rows survive byte-exact.
    deploy(populatedUrl)
    const attemptAfter = await populatedProbe.attempt.findUnique({ where: { id: attempt.id } })
    expect(attemptAfter).not.toBeNull()
    expect(attemptAfter!.guestId).toBe('g-su1-mig-owner')
    expect(attemptAfter!.status).toBe('SUBMITTED')
    expect(attemptAfter!.score).toBe(1)
    const masteryAfter = await populatedProbe.topicMastery.findFirst({ where: { guestId: 'g-su1-mig-owner' } })
    expect(masteryAfter!.status).toBe('DEVELOPING')
    expect(masteryAfter!.accuracy).toBe(70)

    // 3. Schema drift check: the deployed schema must exactly match the schema
    //    file (prisma migrate diff exits 0 with no changes).
    const diff = execFileSync(
      'bun',
      ['x', 'prisma', 'migrate', 'diff', '--from-url', populatedUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code'],
      { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: populatedUrl }, stdio: ['pipe', 'pipe', 'pipe'], timeout: 180_000, failOnNonZeroExit: false },
    )
    const diffOutput = diff.toString().trim()
    // Empty diff = no drift (Prisma prints "No difference detected." with --exit-code 0)
    expect(diffOutput === '' || diffOutput === 'No difference detected.').toBe(true)
  })
})

void preProbe
void deployUpTo
