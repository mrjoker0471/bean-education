// ─── ACADEMIC-CATALOG-1: coverage aggregates on a REAL isolated SQLite DB ────
// The route tests prove authorization/privacy against fakes; THIS suite proves
// the academic coverage aggregate queries themselves are correct against a
// real Prisma + SQLite database, using the repo's canonical isolated-database
// pattern (temp dir, `prisma db push --skip-generate`, PrismaClient bound to
// that URL, removed on exit). It never touches any configured database.
//
// Checks:
//   • Empty academic tables → honest zeros from the real aggregate path.
//   • Seeded course/semester/paper/unit/topic + question matrix → service
//     aggregates equal direct database queries computed independently.
//   • Eligibility boundary (4 verified) behaves on real data.
//   • Rejected rows never count toward eligibility; verified-only selection
//     mirrors the practice gate.

import { describe, test, expect, mock, beforeAll, afterAll } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'

const dir = mkdtempSync(join(tmpdir(), 'bean-academic-coverage-'))
const isolatedUrl = `file:${join(dir, 'coverage.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { listAcademicCoveragePapers, getAcademicCoveragePaperDetail, getAcademicPaperCounters, verifiedCountForPaper, verifiedCountForTopic } = await import(
  '@/lib/academic-coverage'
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

async function seedAcademicMatrix() {
  const course = await client.academicCourse.create({
    data: { slug: 'dsa-101', title: 'Data Structures & Algorithms', ownerId: 'cur-1', visibility: 'PUBLIC', publicationStatus: 'PUBLISHED' },
  })
  const semester = await client.academicSemester.create({
    data: { courseId: course.id, semesterNumber: 3 },
  })
  const paper = await client.academicPaper.create({
    data: {
      semesterId: semester.id, title: 'DSA End-Sem', paperCode: 'CS204', durationMin: 120,
      totalQuestions: 50, marksPerQuestion: 2, negativeMark: 0.5, order: 0,
    },
  })
  const paperB = await client.academicPaper.create({
    data: {
      semesterId: semester.id, title: 'DSA Mid-Sem', durationMin: 60,
      totalQuestions: 20, marksPerQuestion: 1, negativeMark: 0, order: 1,
    },
  })
  const unit = await client.academicUnit.create({ data: { paperId: paper.id, title: 'Unit 1 — Complexity', order: 0 } })
  const unitB = await client.academicUnit.create({ data: { paperId: paper.id, title: 'Unit 2 — Sorting', order: 1 } })
  const topic = await client.academicTopic.create({ data: { unitId: unit.id, title: 'Asymptotic notation', order: 0 } })
  const topicB = await client.academicTopic.create({ data: { unitId: unitB.id, title: 'Comparison sorts', order: 0 } })

  // Matrix: paper A — 5 verified (3 imported, 1 original, 1 AI) on topic; 3 unverified; 2 rejected.
  let n = 0
  const mk = async (paperId: string, unitId: string | null, topicId: string | null, verificationStatus: string, sourceType: string, hash: string) =>
    client.academicQuestion.create({
      data: {
        paperId, unitId, topicId,
        canonicalSlug: `academic:${paperId}:${n++}`,
        text: `Fixture question ${n} for coverage aggregation?`,
        optionsJson: JSON.stringify(['A', 'B', 'C', 'D']),
        correctIndex: 0, explanation: '', language: 'English',
        sourceType, verificationStatus, academicHash: hash, createdBy: 'cur-1',
      },
    })

  for (let i = 0; i < 3; i++) await mk(paper.id, unit.id, topic.id, 'VERIFIED', 'IMPORTED', `h-vi-${i}`)
  await mk(paper.id, unit.id, topic.id, 'VERIFIED', 'ORIGINAL', 'h-vo-0')
  await mk(paper.id, unit.id, topic.id, 'VERIFIED', 'AI_GENERATED', 'h-va-0')
  for (let i = 0; i < 3; i++) await mk(paper.id, unit.id, topic.id, 'UNVERIFIED', 'IMPORTED', `h-u-${i}`)
  for (let i = 0; i < 2; i++) await mk(paper.id, unit.id, topic.id, 'REJECTED', 'IMPORTED', `h-r-${i}`)
  // Unit-level question without a topic (counts under the unit, not any topic)
  await mk(paper.id, unitB.id, null, 'VERIFIED', 'IMPORTED', 'h-unit-direct')

  // Paper B: 2 verified only — below the practice threshold.
  for (let i = 0; i < 2; i++) await mk(paperB.id, null, null, 'VERIFIED', 'IMPORTED', `h-b-${i}`)

  return { course, semester, paper, paperB, unit, unitB, topic, topicB }
}

let cachedSeed: Awaited<ReturnType<typeof seedAcademicMatrix>> | null = null
async function getSeed() {
  if (!cachedSeed) cachedSeed = await seedAcademicMatrix()
  return cachedSeed
}

describe('academic coverage — real SQLite aggregates', () => {
  test('empty tables report honest zeros', async () => {
    const { rows } = await listAcademicCoveragePapers({})
    expect(rows).toEqual([])
  })

  test('paper rows aggregate per-source and per-status counts exactly', async () => {
    const seed = await getSeed()
    const { rows, total } = await listAcademicCoveragePapers({})
    expect(total).toBe(2)
    const endSem = rows.find(r => r.paperId === seed.paper.id)!
    expect(endSem.courseSlug).toBe('dsa-101')
    expect(endSem.courseTitle).toBe('Data Structures & Algorithms')
    expect(endSem.semesterNumber).toBe(3)
    expect(endSem.original).toBe(1)
    expect(endSem.aiGenerated).toBe(1)
    expect(endSem.imported).toBe(9) // 3 verified + 3 unverified + 2 rejected + 1 unit-direct
    expect(endSem.verified).toBe(6) // 5 on-topic + 1 topic-less unit-direct question
    expect(endSem.unverified).toBe(3)
    expect(endSem.rejected).toBe(2)
    expect(endSem.practiceEligible).toBe(true) // 6 ≥ 4

    const midSem = rows.find(r => r.paperId === seed.paperB.id)!
    expect(midSem.verified).toBe(2)
    expect(midSem.practiceEligible).toBe(false) // 2 < 4 — honest threshold
  })

  test('course-scoped listing returns only that course\u2019s papers', async () => {
    const { rows } = await listAcademicCoveragePapers({ courseSlug: 'dsa-101' })
    expect(rows.length).toBe(2)
    const empty = await listAcademicCoveragePapers({ courseSlug: 'no-such-course' })
    expect(empty.rows).toEqual([])
  })

  test('paper counters service matches an independent direct query', async () => {
    const seed = await getSeed()
    const counters = await getAcademicPaperCounters(seed.paper.id)
    const [directVerified, directRejected] = await Promise.all([
      client.academicQuestion.count({ where: { paperId: seed.paper.id, verificationStatus: 'VERIFIED' } }),
      client.academicQuestion.count({ where: { paperId: seed.paper.id, verificationStatus: 'REJECTED' } }),
    ])
    expect(counters.verified).toBe(directVerified)
    expect(counters.rejected).toBe(directRejected)
  })

  test('paper drill-down: unit-level counts include topic-less questions; topic counts stay exact', async () => {
    const seed = await getSeed()
    const detail = await getAcademicCoveragePaperDetail(seed.paper.id)
    expect(detail).not.toBeNull()
    const unit1 = detail!.units.find(u => u.id === seed.unit.id)!
    expect(unit1.verified).toBe(5) // 3 imported + 1 original + 1 AI, all on topic
    const unit2 = detail!.units.find(u => u.id === seed.unitB.id)!
    expect(unit2.verified).toBe(1) // the topic-less unit-direct question
    const topicRow = unit1.topics.find(t => t.topicId === seed.topic.id)!
    expect(topicRow.verified).toBe(5)
    expect(topicRow.unverified).toBe(3)
    expect(topicRow.rejected).toBe(2)
    expect(topicRow.practiceEligible).toBe(true)
  })

  test('learner verified-count helpers mirror the practice gate on real data', async () => {
    const seed = await getSeed()
    expect(await verifiedCountForPaper(seed.paper.id)).toBe(6)
    expect(await verifiedCountForPaper(seed.paperB.id)).toBe(2)
    expect(await verifiedCountForTopic(seed.topic.id)).toBe(5)
    expect(await verifiedCountForTopic(seed.topicB.id)).toBe(0)
  })
})
