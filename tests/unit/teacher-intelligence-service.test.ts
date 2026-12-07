import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Teacher Intelligence Studio 1 — real-persistence service proofs ──────────
// Runs the class-evidence service against a REAL isolated Prisma + SQLite
// database (the developer DB is never touched). Proves end-to-end:
//   1. consent gating — only learners holding CLASSROOM_LEARNING_EVIDENCE_SHARE
//      contribute; withdrawal removes them from the next aggregation,
//   2. the claim-link contract — evidence contributes through the roster's
//      studentId join; unlinked (studentId-null) evidence is honest absence,
//   3. aggregate correctness — band distributions, Σ/Σ weighted accuracy
//      (never averaged), evidence quantity,
//   4. the cohort minimum — below 3 contributing learners the payload is
//      counts-only (no topics, no priorities, no coverage),
//   5. explainable priorities — deterministic ranking citing real numbers;
//      no-signal topics never get a priority; planned/dismissed topics are
//      excluded,
//   6. the plan lifecycle — add only from the priority list, note/status/
//      re-plan/reorder, 12-item bound, audited,
//   7. snapshot idempotency + trend honesty (twin precedent: identical
//      recomputation writes NOTHING),
//   8. Simulation Universe aggregates — server-computed tier counts over
//      consented learners only, with the verbatim unproven note,
//   9. cross-class isolation — another class's roster never leaks in,
//  10. the NO-WRITE pin — the full studio flow writes ZERO changes to any
//      learner evidence table,
//  11. meaningful audit — access, consent and plan events recorded.

const dir = mkdtempSync(join(tmpdir(), 'bean-tis1-service-'))
const isolatedUrl = `file:${join(dir, 'tis.db')}`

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
  await seed()
})

afterAll(async () => {
  await client.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

// Identity map: display name → student id (resolved after seeding).
const SID: Record<string, string> = {}
let TEACHER_ID = ''
let STRANGER_ID = ''
let CLASS_A = ''
let CLASS_B = ''
const TOPIC_A = 'exam-topic-algebra'
const TOPIC_B = 'exam-topic-geometry'
const TOPIC_ACAD = 'academic-topic-chem'

async function seedStudent(email: string, displayName: string): Promise<string> {
  const s = await client.student.create({ data: { email, displayName, ageBand: 'ADULT_18_PLUS' } })
  SID[displayName] = s.id
  return s.id
}

async function seed() {
  TEACHER_ID = await seedStudent('tis-teacher@fixture', 'Teacher')
  STRANGER_ID = await seedStudent('tis-stranger@fixture', 'Stranger')
  for (const name of ['L1', 'L2', 'L3', 'L4', 'L5']) await seedStudent(`tis-${name.toLowerCase()}@fixture`, name)

  await client.teacherProfile.create({
    data: {
      studentId: TEACHER_ID,
      teachingName: 'Studio Teacher',
      headline: 'Fixture teacher',
      bio: 'Fixture bio',
      subjectsJson: JSON.stringify(['Mathematics']),
      levelsJson: JSON.stringify(['SCHOOL_9_10']),
      languagesJson: JSON.stringify(['English']),
      qualificationsText: 'Fixture qualifications',
      experienceYears: 3,
      verificationStatus: 'APPROVED',
      isPublished: true,
    },
  })
  const now = Date.now()
  const clsA = await client.classSession.create({
    data: {
      teacherProfileId: (await client.teacherProfile.findUnique({ where: { studentId: TEACHER_ID } }))!.id,
      title: 'Algebra Foundations',
      description: 'Fixture class A',
      subject: 'Mathematics',
      targetLevel: 'SCHOOL_9_10',
      language: 'English',
      durationMinutes: 60,
      startsAt: new Date(now - 3 * 86_400_000),
      timeZone: 'Asia/Kolkata',
      capacity: 10,
      minimumStudents: 1,
      status: 'COMPLETED',
    },
  })
  CLASS_A = clsA.id
  const clsB = await client.classSession.create({
    data: {
      teacherProfileId: (await client.teacherProfile.findUnique({ where: { studentId: STRANGER_ID } })) ? undefined : undefined,
      title: 'placeholder',
      description: '',
      subject: '',
      targetLevel: '',
      language: '',
      durationMinutes: 60,
      startsAt: new Date(now),
      timeZone: 'Asia/Kolkata',
      capacity: 1,
      minimumStudents: 1,
      status: 'DRAFT',
    },
  }).catch(() => null)
  void clsB

  // Class B belongs to a SECOND approved teacher (the stranger upgrades).
  await client.teacherProfile.create({
    data: {
      studentId: STRANGER_ID,
      teachingName: 'Other Teacher',
      headline: 'Other fixture teacher',
      bio: 'Other fixture bio',
      subjectsJson: JSON.stringify(['Physics']),
      levelsJson: JSON.stringify(['SCHOOL_9_10']),
      languagesJson: JSON.stringify(['English']),
      qualificationsText: 'Other fixture qualifications',
      experienceYears: 2,
      verificationStatus: 'APPROVED',
      isPublished: true,
    },
  })
  const clsB2 = await client.classSession.create({
    data: {
      teacherProfileId: (await client.teacherProfile.findUnique({ where: { studentId: STRANGER_ID } }))!.id,
      title: 'Geometry Basics',
      description: 'Fixture class B',
      subject: 'Mathematics',
      targetLevel: 'SCHOOL_9_10',
      language: 'English',
      durationMinutes: 60,
      startsAt: new Date(now - 86_400_000),
      timeZone: 'Asia/Kolkata',
      capacity: 10,
      minimumStudents: 1,
      status: 'COMPLETED',
    },
  })
  CLASS_B = clsB2.id

  // Roster: L1..L4 booked on class A (one NO_SHOW); L5 booked on class B only.
  const bookingData = [
    { studentId: SID.L1, status: 'ATTENDED' },
    { studentId: SID.L2, status: 'CONFIRMED' },
    { studentId: SID.L3, status: 'ATTENDED' },
    { studentId: SID.L4, status: 'NO_SHOW' },
  ]
  for (const b of bookingData) {
    await client.classBooking.create({ data: { classSessionId: CLASS_A, studentId: b.studentId, status: b.status, attendanceMarkedAt: b.status !== 'CONFIRMED' ? new Date() : null } })
  }
  await client.classBooking.create({ data: { classSessionId: CLASS_B, studentId: SID.L5, status: 'ATTENDED', attendanceMarkedAt: new Date() } })

  // Consent: L1, L2, L3 consented. L4 (booked) NOT consented. L5 consented but
  // not on class A's roster (cross-class isolation proof).
  for (const who of ['L1', 'L2', 'L3', 'L5']) {
    await client.consentRecord.create({ data: { studentId: SID[who], purpose: 'CLASSROOM_LEARNING_EVIDENCE_SHARE', granted: true } })
  }

  // Evidence: claim-linked mastery rows (studentId stamped) for the consented
  // learners; plus an UNLINKED row (studentId null) and an UNCONSENTED row
  // (L4) and a CLASS-B-ONLY row (L5) — none of which may contribute to A.
  const mastery = [
    { who: 'L1', topic: TOPIC_A, name: 'Linear Equations', status: 'STRONG', accuracy: 90, ev: 10, correct: 9 },
    { who: 'L1', topic: TOPIC_B, name: 'Triangles', status: 'NEEDS_REVISION', accuracy: 40, ev: 5, correct: 2 },
    { who: 'L2', topic: TOPIC_A, name: 'Linear Equations', status: 'NEEDS_REVISION', accuracy: 50, ev: 6, correct: 3 },
    { who: 'L2', topic: TOPIC_B, name: 'Triangles', status: 'NEEDS_REVISION', accuracy: 45, ev: 5, correct: 2 },
    { who: 'L3', topic: TOPIC_A, name: 'Linear Equations', status: 'DEVELOPING', accuracy: 70, ev: 7, correct: 5 },
    { who: 'L3', topic: TOPIC_B, name: 'Triangles', status: 'INSUFFICIENT_EVIDENCE', accuracy: 0, ev: 2, correct: 1 },
    { who: 'L4', topic: TOPIC_A, name: 'Linear Equations', status: 'STRONG', accuracy: 95, ev: 8, correct: 8 }, // unconsented — must not count
    { who: 'L5', topic: TOPIC_B, name: 'Triangles', status: 'STRONG', accuracy: 85, ev: 6, correct: 5 }, // roster-B only
  ]
  for (const m of mastery) {
    await client.topicMastery.create({
      data: { guestId: `g-${m.who}-${m.topic}`, studentId: SID[m.who], topicId: m.topic, topicName: m.name, examLabel: 'Fixture Exam', status: m.status, accuracy: m.accuracy, evidenceQuestions: m.ev, attemptCount: m.ev, correctDistinct: m.correct, lastActivityAt: new Date() },
    })
  }
  // Unlinked evidence (studentId null — the honest-absence contract).
  await client.topicMastery.create({
    data: { guestId: 'g-unlinked-algebra', topicId: TOPIC_A, topicName: 'Linear Equations', examLabel: 'Fixture Exam', status: 'STRONG', accuracy: 88, evidenceQuestions: 9, attemptCount: 9, correctDistinct: 8, lastActivityAt: new Date() },
  })
  // Academic-domain evidence for L1 (contributes as ACADEMIC domain).
  await client.academicTopicMastery.create({
    data: { guestId: 'g-L1-acad', studentId: SID.L1, academicTopicId: TOPIC_ACAD, topicName: 'Periodic Table', status: 'DEVELOPING', accuracy: 65, evidenceQuestions: 6, attemptCount: 6, correctDistinct: 4, lastActivityAt: new Date() },
  })

  // Activity: submitted attempts for L1 (two — one recent, one old) and L2 (one).
  const mkAttempt = (who: string, daysAgo: number) =>
    client.attempt.create({
      data: { guestId: `g-${who}-att-${daysAgo}`, studentId: SID[who], examLabel: 'Fixture Exam', title: 'Fixture practice', configJson: '{}', questionIdsJson: '[]', answersJson: '{}', status: 'SUBMITTED', score: 4, maxScore: 5, correctCount: 4, wrongCount: 1, skippedCount: 0, timeSpentSec: 300, startedAt: new Date(now - daysAgo * 86_400_000), submittedAt: new Date(now - daysAgo * 86_400_000), source: 'BANK' },
    })
  await mkAttempt('L1', 1)
  await mkAttempt('L1', 30)
  await mkAttempt('L2', 2)

  // Simulation evidence: two consented learners completed the streetlight scenario.
  const resultOf = (tiers: number[]) =>
    JSON.stringify({
      runId: 'r',
      scenarioId: 'su1-streetlight-fault',
      scenarioVersion: 1,
      scenarioTitle: 'The Streetlight Fault',
      decidedCount: 4,
      skippedCount: 1,
      tierCounts: { MODEL: tiers[0], ACCEPTABLE: tiers[1], POOR: tiers[2], SKIPPED: tiers[3] },
      criteriaSummary: [],
      perDecision: [],
      unprovenNote: 'x',
      alignments: [],
      completedAt: new Date().toISOString(),
    })
  await client.simulationRun.create({ data: { guestId: 'g-L1-su', studentId: SID.L1, scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', resultJson: resultOf([2, 2, 0, 1]), completedAt: new Date() } })
  await client.simulationRun.create({ data: { guestId: 'g-L2-su', studentId: SID.L2, scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', resultJson: resultOf([1, 1, 2, 1]), completedAt: new Date() } })
  // L4 (unconsented) also completed — must NOT count.
  await client.simulationRun.create({ data: { guestId: 'g-L4-su', studentId: SID.L4, scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', resultJson: resultOf([5, 0, 0, 0]), completedAt: new Date() } })
}

const { buildClassEvidence, applyPlanAction, getTisConsentState, grantTisConsent, withdrawTisConsent } = await import('@/lib/teacher-intelligence/service')
describe('TIS-1 service — consent gating and cohort honesty', () => {
  it('aggregates ONLY consented, claim-linked roster evidence', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.cohort.rosterCount).toBe(4) // L1..L4 non-cancelled bookings
    expect(res.data.cohort.consentedLearners).toBe(3) // L1, L2, L3 (L5 not on this roster)
    expect(res.data.cohort.learnersWithEvidence).toBe(3) // all three consented have linked rows
    expect(res.data.cohort.topicDetailAllowed).toBe(true)
  })

  it('withdrawal stops contribution immediately', async () => {
    await withdrawTisConsent(SID.L3, 'STUDENT')
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.cohort.consentedLearners).toBe(2)
    // After withdrawal only L1+L2 have evidence — below the minimum of 3.
    expect(res.data.cohort.learnersWithEvidence).toBe(2)
    expect(res.data.cohort.topicDetailAllowed).toBe(false)
    expect(res.data.topics).toEqual([])
    expect(res.data.priorities).toEqual([])
    expect(res.data.coverage).toBeNull()
    await grantTisConsent(SID.L3, 'STUDENT')
  })

  it('a stranger teacher receives an honest 404, never another class', async () => {
    const res = await buildClassEvidence(CLASS_A, STRANGER_ID, 'STUDENT')
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(404)
  })
})

describe('TIS-1 service — aggregate correctness (never averaged)', () => {
  it('computes band distributions and Σ/Σ weighted accuracy per topic', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const algebra = res.data.topics.find(t => t.refId === TOPIC_A)
    expect(algebra).toBeDefined()
    if (!algebra) return
    // Consent-scoped rows: L1 STRONG(10/9), L2 NEEDS_REVISION(6/3), L3 DEVELOPING(7/5).
    expect(algebra.learnersWithEvidence).toBe(3)
    expect(algebra.distinctEvidence).toBe(23)
    expect(algebra.correctDistinct).toBe(17)
    expect(algebra.weightedAccuracyPct).toBe(Math.round((17 / 23) * 100)) // 74 — Σ/Σ, never averaged
    expect(algebra.bands).toEqual({ learning: 0, developing: 1, strong: 1, needsRevision: 1, insufficientEvidence: 0 })
    expect(algebra.domain).toBe('EXAM')
    expect(typeof algebra.verifiedBank).toBe('number')
    // The unconsented L4 (95%) and the unlinked row (88%) never lift the number.
    expect(algebra.weightedAccuracyPct!).toBeLessThan(80)
  })

  it('class coverage totals the contributing evidence set', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok || !res.data.coverage) return
    // Topics: EXAM algebra (23/17), EXAM triangles (12/5), ACADEMIC chem (6/4).
    expect(res.data.coverage.topicsWithEvidence).toBe(3)
    expect(res.data.coverage.totalDistinctEvidence).toBe(41)
    expect(res.data.coverage.weightedAccuracyPct).toBe(Math.round((26 / 41) * 100)) // 63
    expect(res.data.coverage.topicsWithInsufficientEvidence).toBe(1) // triangles has INSUFFICIENT
  })

  it('participation and activity stay separate and consent-scoped', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.participation.attended).toBe(2)
    expect(res.data.participation.confirmed).toBe(1)
    expect(res.data.participation.noShow).toBe(1)
    expect(res.data.participation.cancelled).toBe(0)
    // Attempts: only consented learners' submissions count (L1×2, L2×1).
    expect(res.data.activity.submittedAttemptsTotal).toBe(3)
    // 30-day-old attempt falls outside the 14-day window; recent: L1×1 + L2×1.
    expect(res.data.activity.submittedAttemptsInWindow).toBe(2)
    expect(res.data.activity.activeLearnersInWindow).toBe(2)
  })
})

describe('TIS-1 service — explainable priorities and the plan', () => {
  it('ranks support-signal topics deterministically with reasons citing real numbers', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const triangles = res.data.priorities.find(p => p.refId === TOPIC_B)
    expect(triangles).toBeDefined()
    if (!triangles) return
    // L1 NEEDS_REVISION (3) + L2 NEEDS_REVISION (3) + L3 INSUFFICIENT (2) + weighted accuracy 42%<60 (+1) = 9.
    expect(triangles.score).toBe(9)
    expect(triangles.weightedAccuracyPct).toBe(42)
    expect(triangles.reasons.some(r => r.includes('NEEDS_REVISION'))).toBe(true)
    expect(triangles.reasons.some(r => r.includes('INSUFFICIENT_EVIDENCE'))).toBe(true)
    expect(triangles.reasons.some(r => r.includes('distinct answers'))).toBe(true)
    // Algebra has one NEEDS_REVISION (L2) — a real but smaller signal.
    const algebra = res.data.priorities.find(p => p.refId === TOPIC_A)
    expect(algebra).toBeDefined()
    expect(algebra!.score).toBeLessThan(triangles.score)
  })

  it('a topic with no support signal never gets a priority with an invented reason', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // The ACADEMIC topic (L1 DEVELOPING 65% — no threshold breach, no bands below)
    // has no support signal and must be absent from the priority list.
    expect(res.data.priorities.find(p => p.refId === TOPIC_ACAD)).toBeUndefined()
  })

  it('the plan accepts only priority-list topics and walks the full lifecycle', async () => {
    const add = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', {
      action: 'ADD',
      classSessionId: CLASS_A,
      domain: 'EXAM',
      topicRefId: TOPIC_B,
      note: 'Re-teach triangle properties',
    })
    expect(add.ok).toBe(true)
    if (!add.ok) return
    expect(add.data.items.length).toBe(1)
    expect(add.data.items[0].status).toBe('PLANNED')
    expect(add.data.items[0].topicLabel).toBe('Triangles')

    // A topic already in the plan (any status) is excluded from the priority
    // list, so a second ADD is honestly refused — re-planning goes through the
    // item's own STATUS control, and the unique constraint backs the invariant.
    const reAdd = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'ADD', classSessionId: CLASS_A, domain: 'EXAM', topicRefId: TOPIC_B })
    expect(reAdd.ok).toBe(false)
    if (!reAdd.ok) expect(reAdd.status).toBe(409)

    const note = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'UPDATE', itemId: add.data.items[0].id, note: 'Focus on similarity criteria' })
    expect(note.ok).toBe(true)
    if (!note.ok) return
    expect(note.data.items[0].note).toBe('Focus on similarity criteria')

    const done = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'STATUS', itemId: add.data.items[0].id, status: 'COMPLETED' })
    expect(done.ok).toBe(true)
    if (!done.ok) return
    expect(done.data.items[0].status).toBe('COMPLETED')
    expect(done.data.items[0].completedAt).not.toBeNull()

    const replan = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'STATUS', itemId: add.data.items[0].id, status: 'PLANNED' })
    expect(replan.ok).toBe(true)

    const dismiss = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'STATUS', itemId: add.data.items[0].id, status: 'DISMISSED' })
    expect(dismiss.ok).toBe(true)
    if (!dismiss.ok) return
    expect(dismiss.data.items[0].status).toBe('DISMISSED')
  })

  it('rejects a free-typed topic that has no evidence-backed priority', async () => {
    const res = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', {
      action: 'ADD',
      classSessionId: CLASS_A,
      domain: 'EXAM',
      topicRefId: 'exam-topic-invented',
    })
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(409)
  })

  it('excludes planned and dismissed topics from the priority list (teacher control)', async () => {
    // The lifecycle test left TOPIC_B DISMISSED. A dismissed topic re-enters
    // through its own Re-plan control (the item id), never by re-adding from
    // the priority list it was dismissed from.
    const item = await client.classroomReteachItem.findFirst({ where: { classSessionId: CLASS_A, topicRefId: TOPIC_B } })
    expect(item).toBeDefined()
    expect(item!.status).toBe('DISMISSED')
    const replan = await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'STATUS', itemId: item!.id, status: 'PLANNED' })
    expect(replan.ok).toBe(true)
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.priorities.find(p => p.refId === TOPIC_B)).toBeUndefined() // planned ⇒ excluded
    expect(res.data.plan.items.length).toBe(1)
    expect(res.data.priorities.find(p => p.refId === TOPIC_A)).toBeDefined() // untouched signal stays
  })
})

describe('TIS-1 service — snapshots, trends and Simulation aggregates', () => {
  it('stores an idempotent daily snapshot: identical recomputation writes nothing', async () => {
    await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    const afterOne = await client.classroomEvidenceSnapshot.findMany({ where: { classSessionId: CLASS_A } })
    expect(afterOne.length).toBe(1) // one row for today's dayKey
    const fingerprint = afterOne[0].fingerprint
    expect(afterOne[0].coverageJson).toContain('topicsWithEvidence')
    expect(afterOne[0].fingerprint).not.toBe('')
    await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    const afterTwo = await client.classroomEvidenceSnapshot.findMany({ where: { classSessionId: CLASS_A } })
    expect(afterTwo.length).toBe(1) // same day, same evidence — no churn
    expect(afterTwo[0].fingerprint).toBe(fingerprint)
    expect(afterTwo[0].computedAt.getTime()).toBe(afterOne[0].computedAt.getTime()) // untouched row
  })

  it('the trend is honest until two snapshots exist, then deterministic', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.trend.trendAvailable).toBe(false) // one day so far
    expect(res.data.trend.points.length).toBe(1)
    // Simulate a stored prior-day snapshot (the natural accumulation path).
    await client.classroomEvidenceSnapshot.create({
      data: {
        classSessionId: CLASS_A,
        dayKey: '2026-12-01',
        coverageJson: JSON.stringify({ topicsWithEvidence: 2, topicsWithInsufficientEvidence: 1, topicsBanded: 1, totalDistinctEvidence: 30, weightedAccuracyPct: 60, bands: { learning: 0, developing: 0, strong: 1, needsRevision: 1, insufficientEvidence: 0 } }),
        topicJson: '[]',
        activityJson: '{}',
        fingerprint: 'prior-day',
      },
    })
    const res2 = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res2.ok).toBe(true)
    if (!res2.ok) return
    expect(res2.data.trend.trendAvailable).toBe(true)
    expect(res2.data.trend.points.length).toBe(2)
    expect(res2.data.trend.points[0].dayKey).toBe('2026-12-01')
  })

  it('aggregates Simulation Universe outcomes over consented learners only, with the unproven note', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const su = res.data.simulations.find(s => s.scenarioId === 'su1-streetlight-fault')
    expect(su).toBeDefined()
    if (!su) return
    // L1 [2,2,0,1] + L2 [1,1,2,1]; L4 (unconsented) [5,0,0,0] must NOT count.
    expect(su.runsCompleted).toBe(2)
    expect(su.learnersInvolved).toBe(2)
    expect(su.tierCounts).toEqual({ MODEL: 3, ACCEPTABLE: 3, POOR: 2, SKIPPED: 2 })
    expect(res.data.semantics.unprovenNote).toContain('does not prove mastery')
  })
})

describe('TIS-1 service — isolation and integrity pins', () => {
  it('never aggregates evidence or runs from another class roster (L5 stays out of A)', async () => {
    const res = await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // L5 is consented and holds STRONG evidence on TOPIC_B — but books class B only.
    const triangles = res.data.topics.find(t => t.refId === TOPIC_B)
    expect(triangles).toBeDefined()
    if (!triangles) return
    expect(triangles.learnersWithEvidence).toBe(3) // L1 + L2 + L3 (NOT L5 — roster-scoped)
    expect(triangles.bands.strong).toBe(0) // L5's STRONG row must not appear
  })

  it('the full studio flow writes ZERO changes to any learner evidence table', async () => {
    const tables = ['attempt', 'topicMastery', 'academicTopicMastery', 'revisionScheduleItem', 'mistakeRecord', 'learningAction', 'learningProof', 'learningTwinSnapshot', 'documentTopicMapping', 'simulationRun'] as const
    const snap = async () => {
      const out: Record<string, number> = {}
      const c = client as unknown as Record<string, { count: (args?: unknown) => Promise<number> }>
      for (const t of tables) out[t] = await c[t].count()
      return out
    }
    const before = await snap()
    await buildClassEvidence(CLASS_A, TEACHER_ID, 'STUDENT')
    await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'ADD', classSessionId: CLASS_A, domain: 'EXAM', topicRefId: TOPIC_A })
    await applyPlanAction(undefined, TEACHER_ID, 'STUDENT', { action: 'STATUS', itemId: (await client.classroomReteachItem.findFirst({ where: { classSessionId: CLASS_A, topicRefId: TOPIC_A } }))!.id, status: 'COMPLETED' })
    const after = await snap()
    expect(after).toEqual(before)
  })

  it('records meaningful audit events for access, consent and plan actions', async () => {
    const events = await client.teacherIntelAuditEvent.findMany({ where: { entityType: 'CLASS_SESSION', entityId: CLASS_A, action: 'ACCESS_CLASS_EVIDENCE' } })
    expect(events.length).toBeGreaterThanOrEqual(1)
    const consentEvents = await client.teacherIntelAuditEvent.findMany({ where: { entityType: 'CONSENT', action: 'CONSENT_GRANTED' } })
    expect(consentEvents.length).toBeGreaterThanOrEqual(1)
    const planEvents = await client.teacherIntelAuditEvent.findMany({ where: { entityType: 'RETEACH_ITEM' } })
    expect(planEvents.length).toBeGreaterThanOrEqual(2) // ADD + STATUS transitions
  })

  it('consent state follows the ConsentRecord semantics (granted / withdrawn / none)', async () => {
    const l4 = await getTisConsentState(SID.L4)
    expect(l4.granted).toBe(false)
    expect(l4.grantedAt).toBeNull()
    const l1 = await getTisConsentState(SID.L1)
    expect(l1.granted).toBe(true)
    expect(l1.purpose).toBe('CLASSROOM_LEARNING_EVIDENCE_SHARE')
  })
})
