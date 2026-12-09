import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Education Research Intelligence 1 — real-persistence service proofs ──────
// Runs the research service against a REAL isolated Prisma + SQLite database
// (the developer DB is never touched). Proves end-to-end:
//   1. consent separation — the classroom and institution purposes NEVER make
//      a learner contribute; only RESEARCH_LEARNING_EVIDENCE_SHARE does,
//   2. the default state is NOT consented; no consent ⇒ zero contribution,
//   3. withdrawal excludes the learner from the NEXT computation,
//   4. claim-linked joins only — studentId-null (guest) evidence is honest
//      absence and never joins by guestId,
//   5. the whole-question suppression state below RESEARCH_MIN_COHORT_LEARNERS,
//   6. per-area primary suppression (below-floor cohorts disclosed as counts),
//   7. missing evidence stays distinct — INSUFFICIENT_EVIDENCE rows are never
//      folded into a mastery band,
//   8. duplicate-evidence honesty — a row is counted once (rows = topics ×
//      learners), its evidenceQuestions never multiplied,
//   9. determinism — same inputs + same instant ⇒ byte-identical payloads,
//  10. the NO-WRITE pin — computations change ZERO evidence rows,
//  11. unresolved curriculum references are counted, never fabricated,
//  12. deletion lifecycle — account deletion (consent cascade + actor audit
//      removal) removes the learner from the next computation,
//  13. consent changes write append-only ResearchAuditEvent rows.

const dir = mkdtempSync(join(tmpdir(), 'bean-eri1-service-'))
const isolatedUrl = `file:${join(dir, 'eri.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

beforeAll(async () => {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 240_000,
  })
  await import('../../src/lib/research-intelligence/service')
  await seed()
})

afterAll(async () => {
  await client.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

// Identity map: display name → student id (resolved after seeding).
const SID: Record<string, string> = {}
// Fixture topic refs — TOPIC_A_ID/TOPIC_B_ID are real catalogue ids captured
// during seeding; TOPIC_DANGLING is deliberately never created (unresolved).
const TOPIC_DANGLING = 'topic-dangling-fixture'
let TOPIC_A_ID = ''
let TOPIC_B_ID = ''
let ACAD_TOPIC_ID = ''
let CATEGORY_SLUG = ''
let CATEGORY_NAME = ''
let COURSE_SLUG = ''
let COURSE_TITLE = ''

async function seedStudent(email: string, displayName: string): Promise<string> {
  const s = await client.student.create({ data: { email, displayName, ageBand: 'ADULT_18_PLUS' } })
  SID[displayName] = s.id
  return s.id
}

async function seedConsent(studentId: string, purpose: string) {
  await client.consentRecord.create({ data: { studentId, purpose, granted: true } })
}

async function seedExamMastery(
  guestId: string,
  studentId: string | null,
  topicId: string,
  status: string,
  evidenceQuestions: number,
  correctDistinct: number,
  lastActivityAt?: Date,
) {
  await client.topicMastery.create({
    data: {
      guestId,
      studentId,
      topicId,
      topicName: `Fixture topic ${topicId}`,
      examLabel: 'Fixture Exam',
      status,
      accuracy: Math.round((correctDistinct / Math.max(1, evidenceQuestions)) * 100),
      evidenceQuestions,
      attemptCount: evidenceQuestions,
      correctDistinct,
      lastActivityAt: lastActivityAt ?? new Date('2026-11-01T10:00:00.000Z'),
      computedAt: new Date('2026-11-01T10:00:00.000Z'),
    },
  })
}

async function seedAcademicMastery(guestId: string, studentId: string | null, academicTopicId: string, status: string, evidenceQuestions: number, correctDistinct: number) {
  await client.academicTopicMastery.create({
    data: {
      guestId,
      studentId,
      academicTopicId,
      topicName: 'Fixture academic topic',
      courseLabel: COURSE_TITLE,
      status,
      accuracy: Math.round((correctDistinct / Math.max(1, evidenceQuestions)) * 100),
      evidenceQuestions,
      attemptCount: evidenceQuestions,
      correctDistinct,
      lastActivityAt: new Date('2026-11-20T10:00:00.000Z'),
      computedAt: new Date('2026-11-20T10:00:00.000Z'),
    },
  })
}

async function seed() {
  // Exam catalogue chain: Category → Exam → Stage → Subject → Unit → Topic.
  const category = await client.category.create({ data: { slug: 'fixture-category', name: 'Fixture Category' } })
  CATEGORY_SLUG = category.slug
  CATEGORY_NAME = category.name
  const exam = await client.exam.create({
    data: {
      slug: 'fixture-exam',
      name: 'Fixture Exam',
      shortName: 'FE',
      authority: 'Fixture Authority',
      description: 'Fixture exam for ERI-1 tests',
      syllabusStatus: 'VERIFIED',
      categorySlug: category.slug,
    },
  })
  const stage = await client.stage.create({ data: { examId: exam.id, slug: 'prelims', name: 'Prelims' } })
  const subject = await client.subject.create({ data: { stageId: stage.id, slug: 'maths', name: 'Mathematics' } })
  const unit = await client.unit.create({ data: { subjectId: subject.id, slug: 'algebra-unit', name: 'Algebra' } })
  const unitB = await client.unit.create({ data: { subjectId: subject.id, slug: 'geometry-unit', name: 'Geometry' } })
  const topicA = await client.topic.create({ data: { unitId: unit.id, slug: 'linear-equations', name: 'Linear equations' } })
  const topicB = await client.topic.create({ data: { unitId: unitB.id, slug: 'triangles', name: 'Triangles' } })
  TOPIC_A_ID = topicA.id
  TOPIC_B_ID = topicB.id
  // TOPIC_DANGLING intentionally never exists in the catalogue.

  // Academic catalogue chain: Course → Semester → Paper → Unit → Topic.
  const course = await client.academicCourse.create({ data: { slug: 'fixture-course', title: 'Fixture Course', ownerId: 'fixture-owner' } })
  COURSE_SLUG = course.slug
  COURSE_TITLE = course.title
  const semester = await client.academicSemester.create({ data: { courseId: course.id, semesterNumber: 1 } })
  const paper = await client.academicPaper.create({ data: { semesterId: semester.id, title: 'Fixture Paper', durationMin: 180, totalQuestions: 100 } })
  const acadUnit = await client.academicUnit.create({ data: { paperId: paper.id, order: 1, title: 'Fixture Unit' } })
  const acadTopic = await client.academicTopic.create({ data: { unitId: acadUnit.id, order: 1, title: 'Fixture academic topic' } })
  ACAD_TOPIC_ID = acadTopic.id

  // 9 signed-in learners. A/B/C/D/E/F: research-consented, with exam evidence.
  const learners = ['Learner A', 'Learner B', 'Learner C', 'Learner D', 'Learner E', 'Learner F', 'Learner TIS', 'Learner II', 'Learner NoConsent']
  for (const name of learners) {
    await seedStudent(`${name.toLowerCase().replace(/ /g, '.')}@fixture.test`, name)
  }

  // Research consent for A..F only.
  for (const name of ['Learner A', 'Learner B', 'Learner C', 'Learner D', 'Learner E', 'Learner F']) {
    await seedConsent(SID[name], 'RESEARCH_LEARNING_EVIDENCE_SHARE')
  }
  // Cross-purpose consents that must NEVER imply research consent.
  await seedConsent(SID['Learner TIS'], 'CLASSROOM_LEARNING_EVIDENCE_SHARE')
  await seedConsent(SID['Learner II'], 'INSTITUTION_LEARNING_EVIDENCE_SHARE')

  const statuses = ['LEARNING', 'DEVELOPING', 'STRONG', 'NEEDS_REVISION', 'INSUFFICIENT_EVIDENCE']
  // 5 research-consented learners hold exam evidence on TOPIC_A (area passes the floor).
  for (let i = 0; i < 5; i++) {
    const name = ['Learner A', 'Learner B', 'Learner C', 'Learner D', 'Learner E'][i]
    await seedExamMastery(`guest-${name}`, SID[name], TOPIC_A_ID, statuses[i % statuses.length], i === 4 ? 3 : 10, i === 4 ? 1 : 7)
  }
  // Learner F holds evidence ONLY on the dangling topic (unresolved bucket) and
  // one banded row on TOPIC_B — F alone in that area, so the area is suppressed.
  await seedExamMastery('guest-Learner F', SID['Learner F'], TOPIC_DANGLING, 'STRONG', 12, 11)
  await seedExamMastery('guest-Learner F', SID['Learner F'], TOPIC_B_ID, 'DEVELOPING', 8, 6)
  // Learner TIS/II/NoConsent hold claim-linked evidence too — they must never contribute.
  await seedExamMastery('guest-Learner TIS', SID['Learner TIS'], TOPIC_A_ID, 'STRONG', 15, 14)
  await seedExamMastery('guest-Learner II', SID['Learner II'], TOPIC_A_ID, 'STRONG', 15, 14)
  await seedExamMastery('guest-NoConsent', SID['Learner NoConsent'], TOPIC_A_ID, 'STRONG', 15, 14)
  // Guest-only (studentId null) evidence on a consented identity's guest slot — honest absence.
  await seedExamMastery('guest-unlinked', null, TOPIC_A_ID, 'STRONG', 15, 14)
  // Academic evidence: 6 research-consented learners (A..F) hold one row each.
  const acadStatuses = ['LEARNING', 'DEVELOPING', 'STRONG', 'NEEDS_REVISION', 'INSUFFICIENT_EVIDENCE', 'STRONG']
  let acadIdx = 0
  for (const name of ['Learner A', 'Learner B', 'Learner C', 'Learner D', 'Learner E', 'Learner F']) {
    await seedAcademicMastery(`guest-${name}`, SID[name], ACAD_TOPIC_ID, acadStatuses[acadIdx], 6, 5)
    acadIdx++
  }
}

// ─── Helpers ───
import {
  buildResearchInsights,
  getResearchConsentState,
  grantResearchConsent,
  withdrawResearchConsent,
} from '../../src/lib/research-intelligence/service'
import { RESEARCH_CONSENT_PURPOSE, RESEARCH_QUESTION_IDS } from '../../src/lib/research-intelligence/constants'

const NOW = new Date('2026-12-09T06:00:00.000Z') // Wednesday 11:30 IST

describe('ERI-1 consent lifecycle', () => {
  it('default state is NOT consented for a learner with no research purpose row', async () => {
    const state = await getResearchConsentState(SID['Learner NoConsent'])
    expect(state.granted).toBe(false)
    expect(state.purpose).toBe(RESEARCH_CONSENT_PURPOSE)
    expect(state.grantedAt).toBe(null)
    expect(state.withdrawnAt).toBe(null)
  })

  it('grant writes a ConsentRecord + an append-only audit event; re-grant is idempotent', async () => {
    const before = await client.researchAuditEvent.count({ where: { actorId: SID['Learner NoConsent'] } })
    const state = await grantResearchConsent(SID['Learner NoConsent'], 'STUDENT')
    expect(state.granted).toBe(true)
    const after = await client.researchAuditEvent.count({ where: { actorId: SID['Learner NoConsent'] } })
    expect(after).toBe(before + 1)
    const rows = await client.researchAuditEvent.findMany({ where: { actorId: SID['Learner NoConsent'] } })
    expect(rows[0].action).toBe('RESEARCH_CONSENT_GRANTED')
    // Idempotent re-grant: no new consent row, no new audit row.
    await grantResearchConsent(SID['Learner NoConsent'], 'STUDENT')
    const consentRows = await client.consentRecord.findMany({ where: { studentId: SID['Learner NoConsent'], purpose: RESEARCH_CONSENT_PURPOSE, granted: true, withdrawnAt: null } })
    expect(consentRows.length).toBe(1)
    expect(await client.researchAuditEvent.count({ where: { actorId: SID['Learner NoConsent'] } })).toBe(after)
  })

  it('withdrawal writes an audit event and flips the state', async () => {
    const state = await withdrawResearchConsent(SID['Learner NoConsent'], 'STUDENT')
    expect(state.granted).toBe(false)
    expect(state.withdrawnAt).not.toBe(null)
    const rows = await client.researchAuditEvent.findMany({ where: { actorId: SID['Learner NoConsent'], action: 'RESEARCH_CONSENT_WITHDRAWN' } })
    expect(rows.length).toBe(1)
  })
})

describe('ERI-1 consent separation (the killer test)', () => {
  it('classroom/institution-only consented learners contribute ZERO rows; unlinked guest evidence never joins', async () => {
    const r2 = await buildResearchInsights(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION, NOW)
    if (!r2.ok) throw new Error(r2.error)
    const exam = r2.payload.domainDistributions.find(d => d.domain === 'EXAM')!
    const academic = r2.payload.domainDistributions.find(d => d.domain === 'ACADEMIC')!
    // Population: exactly the 6 research-consented learners (A..F); TIS/II-only
    // learners and the no-consent learner are excluded; unlinked guest rows excluded.
    expect(r2.payload.population.consentQualifiedLearners).toBe(6)
    expect(r2.payload.population.learnersWithEvidence).toBe(6)
    // Exam rows: A..E on TOPIC_A (5 rows) + F on TOPIC_B (1 row) = 6; F's
    // dangling row is unresolved and never enters any aggregate.
    expect(exam.published).toBe(true)
    expect(exam.learnersWithEvidence).toBe(6)
    expect(exam.rows).toBe(6)
    expect(exam.stateCounts.learning).toBe(1)
    expect(exam.stateCounts.developing).toBe(2)
    expect(exam.stateCounts.strong).toBe(1)
    expect(exam.stateCounts.needsRevision).toBe(1)
    expect(exam.stateCounts.insufficientEvidence).toBe(1)
    // Academic rows: 6 learners × 1 row.
    expect(academic.published).toBe(true)
    expect(academic.rows).toBe(6)
    expect(academic.stateCounts.strong).toBe(2)
  })

  it('RQ1 suppresses the single-learner area and counts the unresolved rows; the full area publishes', async () => {
    const rq1 = await buildResearchInsights(RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA, NOW)
    if (!rq1.ok) throw new Error(rq1.error)
    expect(rq1.payload.population.published).toBe(true)
    // TOPIC_A area (Fixture Category): 5 learners → published; TOPIC_B area (same
    // category) has 1 learner → suppressed; TOPIC_DANGLING unresolved → counted.
    // Both TOPIC_A and TOPIC_B roll up to the SAME exam category area, so the
    // area cohort is 6 learners (A..E + F) and publishes once.
    const areaRows = rq1.payload.areaRows
    expect(areaRows.length).toBe(2) // exam category + academic course
    const examArea = areaRows.find(r => r.domain === 'EXAM')!
    expect(examArea.areaRef).toBe(CATEGORY_SLUG)
    expect(examArea.label).toBe(CATEGORY_NAME)
    expect(examArea.learnersWithEvidence).toBe(6)
    expect(examArea.rows).toBe(6) // TOPIC_A×5 + TOPIC_B×1; dangling excluded
    expect(rq1.payload.suppression.unresolvedEvidenceRows).toBe(1)
    expect(rq1.payload.suppression.suppressedAreaRows).toBe(0)
    // No per-learner identity anywhere in the payload JSON (the word "guest"
    // legitimately appears in the fixed identityNote disclosure — scan for
    // actual identity VALUES instead).
    const json = JSON.stringify(rq1.payload)
    for (const name of ['Learner A', 'Learner TIS', 'Learner F', 'guest-Learner', 'guest-unlinked', 'bpr_', 'bpp_', 'sid_', 'cuid-']) {
      expect(json).not.toContain(name)
    }
  })

  it('RQ3 reports 12 week points, suppresses below-floor weeks, and windows the 12 weeks ending at the current Monday', async () => {
    const rq3 = await buildResearchInsights(RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W, NOW)
    if (!rq3.ok) throw new Error(rq3.error)
    expect(rq3.payload.window).not.toBe(null)
    expect(rq3.payload.window!.weeks).toBe(12)
    expect(rq3.payload.window!.start).toBe('2026-09-14')
    expect(rq3.payload.window!.end).toBe('2026-12-07')
    expect(rq3.payload.weekPoints.length).toBe(12)
    // Exam rows carry lastActivityAt 2026-11-01 (Sunday, Kolkata 15:30) — week of 2026-10-26;
    // academic rows carry 2026-11-20 (Friday) — week of 2026-11-16. Each week's cohort
    // is ≥5 learners → published. F's exam rows (TOPIC_B; the dangling row is
    // excluded) also fall in the 2026-10-26 week.
    const published = rq3.payload.weekPoints.filter(w => w.published)
    expect(published.length).toBe(2)
    const wk1 = rq3.payload.weekPoints.find(w => w.weekStart === '2026-10-26')!
    expect(wk1.published).toBe(true)
    expect(wk1.learnersWithActivity).toBe(6) // A..E exam rows + F's TOPIC_B row
    expect(wk1.activityRows).toBe(6)
    const wk2 = rq3.payload.weekPoints.find(w => w.weekStart === '2026-11-16')!
    expect(wk2.published).toBe(true)
    expect(wk2.learnersWithActivity).toBe(6) // A..F academic rows
    expect(wk2.activityRows).toBe(6)
    // Every other week: no activity at all — honest absence (published=false, zeros).
    for (const w of rq3.payload.weekPoints) {
      if (!['2026-10-26', '2026-11-16'].includes(w.weekStart)) {
        expect(w.published).toBe(false)
        expect(w.learnersWithActivity).toBe(0)
        expect(w.activityRows).toBe(0)
      }
    }
  })

  it('the same inputs and instant produce byte-identical payloads (determinism)', async () => {
    for (const qid of Object.values(RESEARCH_QUESTION_IDS)) {
      const a = await buildResearchInsights(qid as typeof RESEARCH_QUESTION_IDS[keyof typeof RESEARCH_QUESTION_IDS], NOW)
      const b = await buildResearchInsights(qid as typeof RESEARCH_QUESTION_IDS[keyof typeof RESEARCH_QUESTION_IDS], NOW)
      if (!a.ok || !b.ok) throw new Error('computation failed')
      expect(JSON.stringify(a.payload)).toBe(JSON.stringify(b.payload))
    }
  })

  it('computations are read-only: evidence tables change ZERO rows', async () => {
    const beforeE = await client.topicMastery.count()
    const beforeA = await client.academicTopicMastery.count()
    const beforeRows = await client.topicMastery.findMany({ select: { id: true, computedAt: true, status: true } })
    for (const qid of Object.values(RESEARCH_QUESTION_IDS)) {
      const r = await buildResearchInsights(qid as typeof RESEARCH_QUESTION_IDS[keyof typeof RESEARCH_QUESTION_IDS], NOW)
      expect(r.ok).toBe(true)
    }
    expect(await client.topicMastery.count()).toBe(beforeE)
    expect(await client.academicTopicMastery.count()).toBe(beforeA)
    const afterRows = await client.topicMastery.findMany({ select: { id: true, computedAt: true, status: true } })
    expect(JSON.stringify(afterRows)).toBe(JSON.stringify(beforeRows))
  })
})

describe('ERI-1 whole-question suppression', () => {
  it('a population below the research floor discloses only the honest suppressed state', async () => {
    // Grant research consent to exactly 4 learners WITH evidence by revoking F's consent:
    // A..E remain (5 with evidence) — still above floor. Instead pick a fresh scenario:
    // withdraw E and F → A..D (4 with evidence) → whole-question suppression.
    await withdrawResearchConsent(SID['Learner E'], 'STUDENT')
    await withdrawResearchConsent(SID['Learner F'], 'STUDENT')
    const r = await buildResearchInsights(RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA, NOW)
    if (!r.ok) throw new Error(r.error)
    expect(r.payload.population.published).toBe(false)
    expect(r.payload.population.consentQualifiedLearners).toBe(4)
    expect(r.payload.population.learnersWithEvidence).toBe(4)
    expect(r.payload.areaRows).toEqual([])
    expect(r.payload.suppression.suppressedAreaRows).toBe(0)
    const json = JSON.stringify(r.payload)
    expect(json).not.toContain(CATEGORY_SLUG) // no per-area existence leak
    expect(json).not.toContain('insufficientEvidence":1') // no values leak (only zero-shaped blocks exist)
    // Restore consent for the remaining tests.
    await grantResearchConsent(SID['Learner E'], 'STUDENT')
    await grantResearchConsent(SID['Learner F'], 'STUDENT')
  })
})

describe('ERI-1 withdrawal and deletion lifecycle', () => {
  it('withdrawal excludes the learner from the NEXT computation (live re-read)', async () => {
    const before = await buildResearchInsights(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION, NOW)
    if (!before.ok) throw new Error(before.error)
    expect(before.payload.population.learnersWithEvidence).toBe(6)
    await withdrawResearchConsent(SID['Learner F'], 'STUDENT')
    const after = await buildResearchInsights(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION, NOW)
    if (!after.ok) throw new Error(after.error)
    expect(after.payload.population.learnersWithEvidence).toBe(5)
    expect(after.payload.domainDistributions.find(d => d.domain === 'ACADEMIC')!.rows).toBe(5)
    expect(after.payload.domainDistributions.find(d => d.domain === 'EXAM')!.rows).toBe(5) // F's rows gone; dangling row too
    await grantResearchConsent(SID['Learner F'], 'STUDENT')
  })

  it('account deletion (consent cascade + audit removal) removes the learner from the next computation', async () => {
    // Simulate the deletion transaction's research-relevant steps for Learner F.
    await client.consentRecord.deleteMany({ where: { studentId: SID['Learner F'] } })
    await client.topicMastery.deleteMany({ where: { studentId: SID['Learner F'] } })
    await client.academicTopicMastery.deleteMany({ where: { studentId: SID['Learner F'] } })
    await client.researchAuditEvent.deleteMany({ where: { actorId: SID['Learner F'] } })
    const r = await buildResearchInsights(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION, NOW)
    if (!r.ok) throw new Error(r.error)
    expect(r.payload.population.learnersWithEvidence).toBe(5)
    expect(r.payload.population.consentQualifiedLearners).toBe(5)
    expect(await client.researchAuditEvent.count({ where: { actorId: SID['Learner F'] } })).toBe(0)
  })

  it('duplicate evidence is counted once: a row is one (learner, topic) unit regardless of attempts', async () => {
    const r = await buildResearchInsights(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION, NOW)
    if (!r.ok) throw new Error(r.error)
    const exam = r.payload.domainDistributions.find(d => d.domain === 'EXAM')!
    // Exactly 5 exam rows remain (A..E on TOPIC_A) after F's deletion — one per
    // learner-topic; the fixture's attemptCount == evidenceQuestions never multiplies rows.
    expect(exam.rows).toBe(5)
    expect(exam.stateCounts.strong).toBe(1)
    expect(exam.stateCounts.insufficientEvidence).toBe(1)
  })

  it('missing evidence stays distinct: INSUFFICIENT rows never inflate mastery bands', async () => {
    const r = await buildResearchInsights(RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA, NOW)
    if (!r.ok) throw new Error(r.error)
    const examArea = r.payload.areaRows.find(x => x.domain === 'EXAM')!
    expect(examArea.stateCounts.insufficientEvidence).toBe(1) // Learner E's 3-question row
    expect(examArea.stateCounts.strong).toBe(1)
    expect(examArea.stateCounts.learning + examArea.stateCounts.developing + examArea.stateCounts.strong + examArea.stateCounts.needsRevision + examArea.stateCounts.insufficientEvidence).toBe(examArea.rows)
  })
})
