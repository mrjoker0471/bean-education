import { describe, it, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Coordinated AI Education Workforce 1 — lifecycle + boundary structural pins
// Source-level pins for the seams the workforce touches (the established
// structural-pin pattern used by futurepath/simulation/passport milestones):
//   L1  claim-guest stamps workforceStudyReview (transaction grows 22→23)
//   L2  account deletion removes the reviews + audit trail
//   L3  the delete preview counts the workforce categories
//   L4  bean-export-v2 carries the workforceStudyReviews section (no passwordHash)
//   L5  guest purge removes workforce rows by guestId
//   L6  OPS-2 migration pin updated 41→42 with the dated comment
//   B1  the workforce NEVER writes deterministic state (source scan)
//   B2  the specialist import graph is one-way (no cycles, no specialist→service)
//   B3  the UI section is wired into the learning hub
//   B4  the migration is purely additive (two CREATE TABLE, no DROP/ALTER)

const REPO = process.cwd()
const read = (p: string) => readFileSync(join(REPO, p), 'utf8')

describe('L: lifecycle seams', () => {
  it('L1: claim-guest stamps workforceStudyReview and counts it into learningRows (23 statements)', () => {
    const s = read('src/app/api/auth/claim-guest/route.ts')
    expect(s).toContain('db.workforceStudyReview.updateMany({ where: { guestId, studentId: null }')
    expect(s).toContain('+ workforceReviewRows.count')
    // The transaction now carries exactly 23 stamping statements.
    const stamps = s.match(/updateMany\(\{ where: \{ guestId, studentId: null \}/g) ?? []
    expect(stamps.length).toBe(23)
  })

  it('L2: account deletion removes the reviews and the workforce audit trail', () => {
    const s = read('src/app/api/auth/account/delete/route.ts')
    expect(s).toContain('tx.workforceStudyReview.deleteMany({ where: { studentId: student.id } })')
    expect(s).toContain('tx.workforceAuditEvent.deleteMany({ where: { actorId: student.id } })')
  })

  it('L3: the delete preview counts the workforce categories', () => {
    const s = read('src/app/api/auth/account/delete/route.ts')
    expect(s).toContain('db.workforceStudyReview.count({ where: { studentId: sid } })')
    expect(s).toContain('db.workforceAuditEvent.count({ where: { actorId: sid } })')
    expect(s).toContain("key: 'workforceReviews'")
  })

  it('L4: bean-export-v2 carries the workforceStudyReviews section (and never a passwordHash)', () => {
    const s = read('src/app/api/auth/account/export/route.ts')
    expect(s).toContain('db.workforceStudyReview.findMany({ where: { studentId: student.id }')
    expect(s).toContain('workforceStudyReviews:')
    expect(s).toContain('db.workforceAuditEvent.findMany({ where: { actorId: student.id }')
    expect(s).not.toContain('passwordHash: true')
    expect(s).not.toContain('passwordHash: profile')
  })

  it('L5: guest purge removes workforce rows by guestId', () => {
    const s = read('src/app/api/account/route.ts')
    expect(s).toContain('db.workforceStudyReview.deleteMany({ where: { guestId } })')
  })

  it('L6: the OPS-2 migration pin honestly updated 41→42 with the dated comment', () => {
    const s = read('tests/unit/ops2-restore.test.ts')
    expect(s).toContain('COORDINATED-AI-EDUCATION-WORKFORCE-1 added the 42nd')
    expect(s).toContain('expect(applied.expectedCount).toBe(42)')
    expect(s).toContain('expect(applied.appliedCount).toBe(42)')
  })
})

describe('B: workforce boundaries (source-level)', () => {
  it('B1: the workforce never writes deterministic learner state', () => {
    const files = [
      'src/lib/workforce/constants.ts',
      'src/lib/workforce/contracts.ts',
      'src/lib/workforce/digest.ts',
      'src/lib/workforce/registry.ts',
      'src/lib/workforce/model-adapter.ts',
      'src/lib/workforce/coordinator.ts',
      'src/lib/workforce/service.ts',
      'src/lib/workforce/specialists/evidence.ts',
      'src/lib/workforce/specialists/strategy.ts',
    ]
    for (const f of files) {
      const s = read(f)
      for (const forbidden of [
        'topicMastery.update', 'topicMastery.create', 'topicMastery.upsert', 'topicMastery.delete',
        'academicTopicMastery.update', 'academicTopicMastery.create', 'academicTopicMastery.upsert',
        'learningProof.create', 'learningProof.update', 'learningProof.upsert',
        'learningTwinSnapshot.update', 'learningTwinSnapshot.delete',
        'attempt.create', 'attempt.update',
        'studyPlanTask.create', 'revisionScheduleItem.create', 'mistakeRecord.create',
        'consentRecord.create', 'consentRecord.update',
      ]) {
        expect(s.includes(forbidden)).toBe(false)
      }
    }
    // The ONLY workforce write targets are its own two tables.
    const service = read('src/lib/workforce/service.ts')
    for (const allowed of ['workforceStudyReview.create', 'workforceAuditEvent.create']) {
      expect(service.includes(allowed)).toBe(true)
    }
  })

  it('B2: the specialist import graph is one-way — no cycles, no specialist→service', () => {
    const strategy = read('src/lib/workforce/specialists/strategy.ts')
    const evidence = read('src/lib/workforce/specialists/evidence.ts')
    const coordinator = read('src/lib/workforce/coordinator.ts')
    const service = read('src/lib/workforce/service.ts')
    // Specialists never import the coordinator, the service, or each other.
    for (const s of [strategy, evidence]) {
      expect(s).not.toContain("from '../coordinator'")
      expect(s).not.toContain("from '../service'")
      expect(s).not.toContain('specialists/')
    }
    // The coordinator never imports the service.
    expect(coordinator).not.toContain("from './service'")
    // The service composes the coordinator (the only downward edge).
    expect(service).toContain("from './coordinator'")
    // The model never reaches a write path: the strategy specialist imports
    // no db module at all.
    expect(strategy).not.toContain('@/lib/db')
    expect(strategy).not.toContain("from '../digest'")
  })

  it('B3: the UI section is wired into the learning hub', () => {
    const view = read('src/components/bean/views/learning-view.tsx')
    expect(view).toContain("import { WorkforceSection } from '@/components/bean/learning/workforce-study-review'")
    expect(view).toContain('<WorkforceSection guestId={guestId} />')
    const section = read('src/components/bean/learning/workforce-study-review.tsx')
    // Honest states are rendered, and the semantics notes are shown verbatim.
    for (const honest of ['Not enough evidence', 'model-generated suggestions', 'aria-live', 'min-h-[44px]']) {
      expect(section).toContain(honest)
    }
    // No mastery-score vocabulary in the UI copy.
    expect(section).not.toMatch(/mastery score/i)
  })

  it('B4: the CAEW-1 migration is purely additive (two CREATE TABLE, no destructive DDL)', () => {
    const s = read('prisma/migrations/20261214100000_coordinated_ai_education_workforce_1/migration.sql')
    expect((s.match(/CREATE TABLE/g) ?? []).length).toBe(2)
    expect(s).toContain('CREATE TABLE "WorkforceStudyReview"')
    expect(s).toContain('CREATE TABLE "WorkforceAuditEvent"')
    expect(s).not.toContain('DROP TABLE')
    expect(s).not.toContain('ALTER TABLE')
    expect(s).toContain('CREATE UNIQUE INDEX "WorkforceStudyReview_replayKey_key"')
  })
})
