// ─── EXAM-CONTENT-1: coverage aggregates on a REAL isolated SQLite database ───
// The in-memory suite (exam-coverage.test.ts) proves route behavior, privacy
// and authorization against fakes; THIS suite proves the aggregate queries
// themselves are correct against a real Prisma + SQLite database, using the
// repo's canonical isolated-database pattern (temp dir, `prisma db push
// --skip-generate` into the temp file, PrismaClient bound to that URL,
// removed on exit). It never touches the repository's configured database.
//
// Checks:
//   • Empty database → honest zeros from the real aggregate path.
//   • Seeded catalog + question matrix → service aggregates equal direct
//     database queries (count/groupBy) computed independently in the test.
//   • The eligibility threshold boundary (4) behaves on real data.

import { describe, test, expect, mock, beforeAll, afterAll } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'

const dir = mkdtempSync(join(tmpdir(), 'bean-exam-content-coverage-'))
const isolatedUrl = `file:${join(dir, 'coverage.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { getCoverageSummary, listCoverageExams, getCoverageExamDetail, eligibilityFor } = await import(
  '@/lib/exam-coverage'
)

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
  })
})

afterAll(async () => {
  await client.$disconnect()
  rmSync(dir, { recursive: true, force: true })
})

async function seedCatalog() {
  const category = await client.category.create({ data: { slug: 'gov', name: 'Government Exams' } })
  const exam = await client.exam.create({
    data: { slug: 'cuet-ug', name: 'CUET Undergraduate', shortName: 'CUET', authority: 'NTA', categorySlug: category.slug, description: 'Verification fixture exam', status: 'CURRENT' },
  })
  const stage = await client.stage.create({ data: { examId: exam.id, slug: 'domain', name: 'Domain I', order: 1 } })
  const subject = await client.subject.create({ data: { stageId: stage.id, slug: 'physics', name: 'Physics', order: 1 } })
  const unit = await client.unit.create({ data: { subjectId: subject.id, slug: 'motion', name: 'Motion', order: 1 } })
  const topicReady = await client.topic.create({ data: { unitId: unit.id, slug: 'kinematics', name: 'Kinematics', order: 1 } })
  const topicShort = await client.topic.create({ data: { unitId: unit.id, slug: 'laws-of-motion', name: 'Laws of Motion', order: 2 } })
  const topicEmpty = await client.topic.create({ data: { unitId: unit.id, slug: 'thermo', name: 'Thermodynamics', order: 3 } })
  return { exam, stage, subject, unit, topicReady, topicShort, topicEmpty }
}

describe('coverage service on real SQLite (isolated)', () => {
  test('an empty database yields honest zeros', async () => {
    const summary = await getCoverageSummary()
    expect(summary.catalog).toEqual({ exams: 0, stages: 0, subjects: 0, units: 0, topics: 0 })
    expect(summary.questions.total).toBe(0)
    expect(summary.questions.bySource).toEqual({ ORIGINAL: 0, PYQ_VERIFIED: 0, PYQ_UNVERIFIED: 0 })
    expect(summary.questions.byStatus).toEqual({ VERIFIED: 0, UNVERIFIED: 0, REJECTED: 0 })
    expect(summary.questions.practiceEligible).toBe(0)
    expect(summary.topics).toEqual({ withQuestions: 0, withoutQuestions: 0, practiceReady: 0, insufficient: 0, noEligible: 0 })

    const exams = await listCoverageExams({ limit: 50, offset: 0 })
    expect(exams.items).toHaveLength(0)
    expect(exams.total).toBe(0)
  })

  test('aggregates equal direct database queries on seeded data', async () => {
    const { exam, stage, subject, unit, topicReady, topicShort, topicEmpty } = await seedCatalog()

    // topicReady: 4 VERIFIED ORIGINAL
    for (let i = 0; i < 4; i++) {
      await client.question.create({
        data: { examId: exam.id, stageId: stage.id, subjectId: subject.id, topicId: topicReady.id, text: `Q${i}`, optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'fixture explanation', sourceType: 'ORIGINAL', verificationStatus: 'VERIFIED', canonicalSlug: `orig-ready-${i}` },
      })
    }
    // topicShort: 2 VERIFIED ORIGINAL + 1 UNVERIFIED PYQ + 1 REJECTED PYQ
    for (let i = 0; i < 2; i++) {
      await client.question.create({
        data: { examId: exam.id, stageId: stage.id, subjectId: subject.id, topicId: topicShort.id, text: `S${i}`, optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'fixture explanation', sourceType: 'ORIGINAL', verificationStatus: 'VERIFIED', canonicalSlug: `orig-short-${i}` },
      })
    }
    await client.question.create({
      data: { examId: exam.id, stageId: stage.id, subjectId: subject.id, topicId: topicShort.id, text: 'U1', optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'fixture explanation', sourceType: 'PYQ_UNVERIFIED', verificationStatus: 'UNVERIFIED', canonicalSlug: 'pyq-short-u1' },
    })
    await client.question.create({
      data: { examId: exam.id, stageId: stage.id, subjectId: subject.id, topicId: topicShort.id, text: 'R1', optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'fixture explanation', sourceType: 'PYQ_UNVERIFIED', verificationStatus: 'REJECTED', canonicalSlug: 'pyq-short-r1' },
    })
    // topicEmpty: 3 UNVERIFIED PYQ only
    for (let i = 0; i < 3; i++) {
      await client.question.create({
        data: { examId: exam.id, stageId: stage.id, subjectId: subject.id, topicId: topicEmpty.id, text: `E${i}`, optionsJson: JSON.stringify(['a', 'b']), correctIndex: 0, explanation: 'fixture explanation', sourceType: 'PYQ_UNVERIFIED', verificationStatus: 'UNVERIFIED', canonicalSlug: `pyq-empty-${i}` },
      })
    }

    // Independent ground truth straight from the database:
    const [dbTotal, dbVerified, dbRejected] = await Promise.all([
      client.question.count({ where: { examId: exam.id } }),
      client.question.count({ where: { examId: exam.id, verificationStatus: 'VERIFIED' } }),
      client.question.count({ where: { examId: exam.id, verificationStatus: 'REJECTED' } }),
    ])
    expect(dbTotal).toBe(11)
    expect(dbVerified).toBe(6)
    expect(dbRejected).toBe(1)

    const summary = await getCoverageSummary()
    expect(summary.catalog).toEqual({ exams: 1, stages: 1, subjects: 1, units: 1, topics: 3 })
    expect(summary.questions.total).toBe(dbTotal)
    expect(summary.questions.practiceEligible).toBe(dbVerified)
    expect(summary.questions.byStatus.REJECTED).toBe(dbRejected)
    expect(summary.questions.bySource).toEqual({ ORIGINAL: 6, PYQ_VERIFIED: 0, PYQ_UNVERIFIED: 5 })
    expect(summary.topics.practiceReady).toBe(1)
    expect(summary.topics.insufficient).toBe(1)
    expect(summary.topics.noEligible).toBe(1)
    expect(summary.topics.withQuestions).toBe(3)

    const exams = await listCoverageExams({ limit: 50, offset: 0 })
    expect(exams.total).toBe(1)
    const row = exams.items[0]
    expect(row.id).toBe(exam.id)
    expect(row.topics).toBe(3)
    expect(row.practiceReadyTopics).toBe(1)
    expect(row.counts).toEqual({ total: 11, original: 6, pyqVerified: 0, pyqUnverified: 5, rejected: 1, practiceEligible: 6 })

    const detail = await getCoverageExamDetail('cuet-ug', { limit: 50, offset: 0 })
    expect(detail).not.toBeNull()
    expect(detail!.summary.total).toBe(11)
    expect(detail!.stages).toHaveLength(1)
    expect(detail!.stages[0].counts).toEqual({ total: 11, practiceEligible: 6 })
    expect(detail!.subjects).toHaveLength(1)
    const rows = detail!.topicsPage.items
    expect(rows).toHaveLength(3)
    expect(rows.find(r => r.id === topicReady.id)!.eligibility).toBe('READY')
    expect(rows.find(r => r.id === topicShort.id)!.eligibility).toBe('INSUFFICIENT')
    expect(rows.find(r => r.id === topicEmpty.id)!.eligibility).toBe('EMPTY')
    // Topic counts agree with direct per-topic counts:
    const readyDirect = await client.question.count({ where: { topicId: topicReady.id, verificationStatus: 'VERIFIED' } })
    expect(rows.find(r => r.id === topicReady.id)!.counts.practiceEligible).toBe(readyDirect)
    // Filter scoping on real data: source=PYQ_UNVERIFIED → 5 counted rows,
    // eligibility still judged from unfiltered verified rows.
    const filtered = await getCoverageExamDetail('cuet-ug', { limit: 50, offset: 0 }, { filter: { source: 'PYQ_UNVERIFIED' } })
    expect(filtered!.summary.total).toBe(11) // exam summary stays unfiltered
    const fRows = filtered!.topicsPage.items
    expect(fRows.find(r => r.id === topicReady.id)!.counts.total).toBe(0)
    expect(fRows.find(r => r.id === topicReady.id)!.eligibility).toBe('READY')
    expect(fRows.find(r => r.id === topicEmpty.id)!.counts.total).toBe(3)

    // Pagination on real rows:
    const page1 = await getCoverageExamDetail('cuet-ug', { limit: 2, offset: 0 })
    const page2 = await getCoverageExamDetail('cuet-ug', { limit: 2, offset: 2 })
    expect(page1!.topicsPage.items).toHaveLength(2)
    expect(page2!.topicsPage.items).toHaveLength(1)
    expect(page1!.topicsPage.total).toBe(3)

    // Threshold boundary on real data: exactly 4 verified = READY.
    expect(eligibilityFor(readyDirect)).toBe('READY')
    const shortDirect = await client.question.count({ where: { topicId: topicShort.id, verificationStatus: 'VERIFIED' } })
    expect(shortDirect).toBe(2)
    expect(eligibilityFor(shortDirect)).toBe('INSUFFICIENT')
  })
})
