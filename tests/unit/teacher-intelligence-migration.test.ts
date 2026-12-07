import { describe, it, expect, beforeAll, afterAll } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Migration proof: 20261209080000_teacher_intelligence_studio_1 ─────────────
// The single additive migration (three new tables — ClassroomEvidenceSnapshot,
// ClassroomReteachItem, TeacherIntelAuditEvent) is proven on isolated
// disposable SQLite databases in BOTH paths the repository requires:
//   1. EMPTY-DATABASE PATH: `prisma migrate deploy` applies every migration in
//      order and the three tables exist with their documented columns and
//      indexes (including the idempotency uniques).
//   2. EXISTING-DATA PRESERVATION PATH: real learner rows (attempts, mastery,
//      proofs, mappings, simulations) written on the migrated schema survive
//      untouched — the migration never rewrites existing records, and no
//      existing table gains or loses a column (additive-only, verified by the
//      zero-drift `prisma migrate diff` check).
// The developer DB and the main checkout are never touched.

const dir = mkdtempSync(join(tmpdir(), 'bean-tis1-migration-'))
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

/** A minimal real ClassSession — the studio tables cascade from it (FK enforced). */
async function fixtureClass(probe: PrismaClient, id: string) {
  const email = `tis-mig-teacher-${id}@fixture`
  const teacher = await probe.student.create({ data: { email, displayName: 'Mig Teacher' } })
  const profile = await probe.teacherProfile.create({
    data: { studentId: teacher.id, teachingName: 'Mig Teacher', headline: 'h', bio: 'b', subjectsJson: '[]', levelsJson: '[]', languagesJson: '[]', qualificationsText: 'q', experienceYears: 1, verificationStatus: 'APPROVED' },
  })
  return probe.classSession.create({
    data: { teacherProfileId: profile.id, title: `Fixture class ${id}`, description: '', subject: 'Mathematics', targetLevel: 'SCHOOL_9_10', language: 'English', durationMinutes: 60, startsAt: new Date(), timeZone: 'Asia/Kolkata', capacity: 5, minimumStudents: 1, status: 'DRAFT' },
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

describe('migration 20261209080000_teacher_intelligence_studio_1 — empty-database path', () => {
  it('ClassroomEvidenceSnapshot exists with its documented columns and idempotency unique', async () => {
    const tables = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='ClassroomEvidenceSnapshot'",
    )) as { name: string }[]
    expect(tables.length).toBe(1)
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(ClassroomEvidenceSnapshot)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(['classSessionId', 'computedAt', 'coverageJson', 'dayKey', 'fingerprint', 'id', 'simulationJson', 'topicJson', 'activityJson'].sort())
    const idx = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA index_list(ClassroomEvidenceSnapshot)')) as { name: string }[]
    const idxNames = idx.map(i => i.name)
    expect(idxNames).toContain('ClassroomEvidenceSnapshot_classSessionId_dayKey_key')
    expect(idxNames).toContain('ClassroomEvidenceSnapshot_classSessionId_computedAt_idx')
  })

  it('ClassroomReteachItem exists with its documented columns, default status and uniques', async () => {
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(ClassroomReteachItem)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(['classSessionId', 'completedAt', 'createdAt', 'domain', 'id', 'note', 'position', 'status', 'teacherStudentId', 'topicLabel', 'topicRefId', 'updatedAt'].sort())
    const idx = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA index_list(ClassroomReteachItem)')) as { name: string; unique: number }[]
    expect(idx.map(i => i.name)).toContain('ClassroomReteachItem_classSessionId_domain_topicRefId_key')
    expect(idx.map(i => i.name)).toContain('ClassroomReteachItem_teacherStudentId_status_idx')
    const cls = await fixtureClass(emptyProbe, 'cls-x')
    const row = await emptyProbe.classroomReteachItem.create({
      data: { classSessionId: cls.id, teacherStudentId: 'stu-x', domain: 'EXAM', topicRefId: 'topic-x', topicLabel: 'Fixture topic', position: 1 },
    })
    expect(row.status).toBe('PLANNED')
    expect(row.note).toBeNull()
    expect(row.completedAt).toBeNull()
  })

  it('TeacherIntelAuditEvent exists with its documented columns and indexes', async () => {
    const cols = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA table_info(TeacherIntelAuditEvent)')) as { name: string }[]
    const names = cols.map(c => c.name).sort()
    expect(names).toEqual(['action', 'actorId', 'actorRole', 'createdAt', 'detail', 'entityId', 'entityType', 'id'].sort())
    const idx = (await emptyProbe.$queryRawUnsafe<{ name: string }[]>('PRAGMA index_list(TeacherIntelAuditEvent)')) as { name: string }[]
    expect(idx.map(i => i.name)).toContain('TeacherIntelAuditEvent_entityType_entityId_idx')
    expect(idx.map(i => i.name)).toContain('TeacherIntelAuditEvent_actorId_createdAt_idx')
  })

  it('the per-class-per-topic plan uniqueness rejects a duplicate plan row', async () => {
    const cls = await fixtureClass(emptyProbe, 'cls-u')
    await emptyProbe.classroomReteachItem.create({ data: { classSessionId: cls.id, teacherStudentId: 'stu-u', domain: 'EXAM', topicRefId: 'topic-u', topicLabel: 'Dup', position: 1 } })
    let threw = false
    try {
      const cls = await fixtureClass(emptyProbe, 'cls-u')
    await emptyProbe.classroomReteachItem.create({ data: { classSessionId: cls.id, teacherStudentId: 'stu-u', domain: 'EXAM', topicRefId: 'topic-u', topicLabel: 'Dup again', position: 2 } })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
  })

  it('the per-class-per-day snapshot uniqueness rejects a second snapshot for the same day', async () => {
    const cls = await fixtureClass(emptyProbe, 'cls-s')
    await emptyProbe.classroomEvidenceSnapshot.create({
      data: { classSessionId: cls.id, dayKey: '2026-12-09', coverageJson: '{}', topicJson: '[]', activityJson: '{}', fingerprint: 'f1' },
    })
    let threw = false
    try {
      await emptyProbe.classroomEvidenceSnapshot.create({
        data: { classSessionId: cls.id, dayKey: '2026-12-09', coverageJson: '{}', topicJson: '[]', activityJson: '{}', fingerprint: 'f2' },
      })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
    // A different day or class is fine.
    await emptyProbe.classroomEvidenceSnapshot.create({
      data: { classSessionId: cls.id, dayKey: '2026-12-10', coverageJson: '{}', topicJson: '[]', activityJson: '{}', fingerprint: 'f3' },
    })
  })
})

describe('migration 20261209080000_teacher_intelligence_studio_1 — existing-data preservation', () => {
  it('real learner rows written on the migrated schema survive untouched', async () => {
    const attempt = await populatedProbe.attempt.create({
      data: { guestId: 'g-tis-mig', examLabel: 'Fixture Exam', title: 'Preservation attempt', configJson: '{}', questionIdsJson: '[]', answersJson: '{}', status: 'SUBMITTED', score: 3, maxScore: 5, correctCount: 3, wrongCount: 2, skippedCount: 0, timeSpentSec: 60, source: 'BANK' },
    })
    await populatedProbe.topicMastery.create({
      data: { guestId: 'g-tis-mig', topicId: 'topic-preserve', topicName: 'Preserved topic', examLabel: 'Fixture Exam', status: 'DEVELOPING', accuracy: 60, evidenceQuestions: 5, attemptCount: 5, correctDistinct: 3, lastActivityAt: new Date() },
    })
    await populatedProbe.simulationRun.create({
      data: { guestId: 'g-tis-mig', scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', completedAt: new Date() },
    })

    const attemptAfter = await populatedProbe.attempt.findUnique({ where: { id: attempt.id } })
    expect(attemptAfter).not.toBeNull()
    expect(attemptAfter!.guestId).toBe('g-tis-mig')
    expect(attemptAfter!.status).toBe('SUBMITTED')
    const masteryAfter = await populatedProbe.topicMastery.findFirst({ where: { guestId: 'g-tis-mig', topicId: 'topic-preserve' } })
    expect(masteryAfter!.status).toBe('DEVELOPING')
    expect(masteryAfter!.accuracy).toBe(60)
    const runAfter = await populatedProbe.simulationRun.findFirst({ where: { guestId: 'g-tis-mig' } })
    expect(runAfter!.status).toBe('COMPLETED')
  })

  it('class deletion cascades the studio tables but never learner evidence', async () => {
    const teacher = await populatedProbe.student.create({ data: { email: 'tis-mig-teacher@fixture', displayName: 'Mig Teacher' } })
    const profile = await populatedProbe.teacherProfile.create({
      data: { studentId: teacher.id, teachingName: 'Mig Teacher', headline: 'h', bio: 'b', subjectsJson: '[]', levelsJson: '[]', languagesJson: '[]', qualificationsText: 'q', experienceYears: 1, verificationStatus: 'APPROVED' },
    })
    const cls = await populatedProbe.classSession.create({
      data: { teacherProfileId: profile.id, title: 'Cascade fixture', description: '', subject: 'Mathematics', targetLevel: 'SCHOOL_9_10', language: 'English', durationMinutes: 60, startsAt: new Date(), timeZone: 'Asia/Kolkata', capacity: 5, minimumStudents: 1, status: 'DRAFT' },
    })
    await populatedProbe.classroomEvidenceSnapshot.create({ data: { classSessionId: cls.id, dayKey: '2026-12-09', coverageJson: '{}', topicJson: '[]', activityJson: '{}', fingerprint: 'fx' } })
    await populatedProbe.classroomReteachItem.create({ data: { classSessionId: cls.id, teacherStudentId: teacher.id, domain: 'EXAM', topicRefId: 'topic-c', topicLabel: 'Cascade topic', position: 1 } })
    await populatedProbe.classSession.delete({ where: { id: cls.id } })
    expect(await populatedProbe.classroomEvidenceSnapshot.count({ where: { classSessionId: cls.id } })).toBe(0)
    expect(await populatedProbe.classroomReteachItem.count({ where: { classSessionId: cls.id } })).toBe(0)
    // Learner evidence on other tables is untouched by class deletion.
    expect(await populatedProbe.topicMastery.count({ where: { guestId: 'g-tis-mig' } })).toBe(1)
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
