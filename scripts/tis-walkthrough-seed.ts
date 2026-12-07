// ─── TIS-1: authenticated browser walkthrough fixture seeding ────────────────
// Seeds ISOLATED demo accounts and realistic synthetic classroom + learning
// evidence on a disposable acceptance database, so the Teacher Intelligence
// Studio walkthrough exercises the REAL product surfaces — never hand-written
// payloads. Consent is granted through the REAL ConsentRecord purpose; evidence
// rows are claim-linked exactly as the claim-guest flow stamps them.
//
// Fixture accounts (demo sandbox only; clearly-labelled QA data):
//   tis-teacher@bean.test   approved teacher (owns the walkthrough classes)
//   tis-l1..l4@bean.test    learners with bookings/consent/evidence
//   tis-l5@bean.test        learner booked on the other class (isolation fixture)
// All demo passwords: "bean-tis-demo".
//
// Usage: bun scripts/tis-walkthrough-seed.ts          # seed
//        bun scripts/tis-walkthrough-seed.ts --clean  # remove every tis fixture row

import { randomBytes, scrypt as scryptCb } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>

const DEMO_PASSWORD = 'bean-tis-demo'

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derived = await scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`
}

import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const DAY = 86_400_000

const EMAILS = [
  'tis-teacher@bean.test',
  'tis-l1@bean.test',
  'tis-l2@bean.test',
  'tis-l3@bean.test',
  'tis-l4@bean.test',
  'tis-l5@bean.test',
]

async function clean() {
  const teacher = await db.student.findUnique({ where: { email: EMAILS[0] } })
  if (teacher) {
    const profile = await db.teacherProfile.findUnique({ where: { studentId: teacher.id } })
    if (profile) {
      const classIds = (await db.classSession.findMany({ where: { teacherProfileId: profile.id }, select: { id: true } })).map(c => c.id)
      await db.classroomEvidenceSnapshot.deleteMany({ where: { classSessionId: { in: classIds } } })
      await db.classroomReteachItem.deleteMany({ where: { classSessionId: { in: classIds } } })
      await db.teacherIntelAuditEvent.deleteMany({ where: { entityId: { in: classIds } } })
      await db.classSession.deleteMany({ where: { id: { in: classIds } } })
    }
  }
  for (const email of EMAILS) {
    const s = await db.student.findUnique({ where: { email } })
    if (!s) continue
    await db.teacherIntelAuditEvent.deleteMany({ where: { actorId: s.id } })
    await db.consentRecord.deleteMany({ where: { studentId: s.id } })
    await db.topicMastery.deleteMany({ where: { studentId: s.id } })
    await db.academicTopicMastery.deleteMany({ where: { studentId: s.id } })
    await db.attempt.deleteMany({ where: { studentId: s.id } })
    await db.simulationRun.deleteMany({ where: { studentId: s.id } })
    await db.classBooking.deleteMany({ where: { studentId: s.id } })
    await db.teacherProfile.deleteMany({ where: { studentId: s.id } })
    await db.student.delete({ where: { id: s.id } })
  }
  console.log('TIS fixture rows removed.')
}

async function seed() {
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const mkStudent = async (email: string, displayName: string) =>
    db.student.upsert({
      where: { email },
      update: {},
      create: { email, displayName, passwordHash, ageBand: 'ADULT_18_PLUS' },
    })

  const teacher = await mkStudent(EMAILS[0], 'Demo Studio Teacher')
  const learners = [] as Array<{ id: string; email: string }>
  for (let i = 1; i <= 5; i++) {
    learners.push(await mkStudent(EMAILS[i], `Demo Learner ${i}`))
  }

  const profile = await db.teacherProfile.upsert({
    where: { studentId: teacher.id },
    update: { verificationStatus: 'APPROVED', isPublished: true },
    create: {
      studentId: teacher.id,
      teachingName: 'Demo Studio Teacher',
      headline: 'Mathematics walkthrough teacher (QA fixture)',
      bio: 'Clearly-labelled QA fixture for the Teacher Intelligence Studio walkthrough.',
      subjectsJson: JSON.stringify(['Mathematics']),
      levelsJson: JSON.stringify(['SCHOOL_9_10']),
      languagesJson: JSON.stringify(['English']),
      qualificationsText: 'QA fixture qualifications',
      experienceYears: 5,
      verificationStatus: 'APPROVED',
      isPublished: true,
    },
  })

  const now = Date.now()
  // Class A — the studio showcase class (COMPLETED so the studio data is stable).
  const classA = await db.classSession.upsert({
    where: { id: 'tis-walkthrough-class-a' },
    update: { status: 'COMPLETED' },
    create: {
      id: 'tis-walkthrough-class-a',
      teacherProfileId: profile.id,
      title: 'Algebra Foundations (QA walkthrough)',
      description: 'QA fixture class for the Teacher Intelligence Studio browser walkthrough.',
      subject: 'Mathematics',
      targetLevel: 'SCHOOL_9_10',
      language: 'English',
      durationMinutes: 60,
      startsAt: new Date(now - 4 * DAY),
      timeZone: 'Asia/Kolkata',
      capacity: 10,
      minimumStudents: 1,
      status: 'COMPLETED',
    },
  })
  // Class B — a second completed class so the selector has two entries and the
  // cross-class isolation is visually honest (L5 belongs only here).
  const classB = await db.classSession.upsert({
    where: { id: 'tis-walkthrough-class-b' },
    update: { status: 'COMPLETED' },
    create: {
      id: 'tis-walkthrough-class-b',
      teacherProfileId: profile.id,
      title: 'Geometry Basics (QA walkthrough)',
      description: 'Second QA fixture class — selector + isolation fixture.',
      subject: 'Mathematics',
      targetLevel: 'SCHOOL_9_10',
      language: 'English',
      durationMinutes: 60,
      startsAt: new Date(now - 2 * DAY),
      timeZone: 'Asia/Kolkata',
      capacity: 10,
      minimumStudents: 1,
      status: 'COMPLETED',
    },
  })

  const bookingStatuses = ['ATTENDED', 'CONFIRMED', 'ATTENDED', 'NO_SHOW'] as const
  for (let i = 0; i < 4; i++) {
    await db.classBooking.upsert({
      where: { classSessionId_studentId: { classSessionId: classA.id, studentId: learners[i].id } },
      update: { status: bookingStatuses[i], attendanceMarkedAt: bookingStatuses[i] !== 'CONFIRMED' ? new Date(now - 4 * DAY) : null },
      create: { classSessionId: classA.id, studentId: learners[i].id, status: bookingStatuses[i], attendanceMarkedAt: bookingStatuses[i] !== 'CONFIRMED' ? new Date(now - 4 * DAY) : null },
    })
  }
  await db.classBooking.upsert({
    where: { classSessionId_studentId: { classSessionId: classB.id, studentId: learners[4].id } },
    update: { status: 'ATTENDED', attendanceMarkedAt: new Date(now - 2 * DAY) },
    create: { classSessionId: classB.id, studentId: learners[4].id, status: 'ATTENDED', attendanceMarkedAt: new Date(now - 2 * DAY) },
  })

  // Consent: L1–L4 grant evidence contribution through the REAL purpose.
  for (const l of learners.slice(0, 4)) {
    const existing = await db.consentRecord.findFirst({
      where: { studentId: l.id, purpose: 'CLASSROOM_LEARNING_EVIDENCE_SHARE', granted: true, withdrawnAt: null },
    })
    if (!existing) {
      await db.consentRecord.create({ data: { studentId: l.id, purpose: 'CLASSROOM_LEARNING_EVIDENCE_SHARE', granted: true } })
    }
  }

  // Claim-linked mastery evidence (studentId stamped — the claim-guest result).
  const topics = [
    { refId: 'linear-equations', label: 'Linear Equations', unit: 'algebra' },
    { refId: 'triangles', label: 'Triangles', unit: 'geometry' },
    { refId: 'quadratic-equations', label: 'Quadratic Equations', unit: 'algebra' },
  ]
  const bandPlan = [
    // [learnerIndex, topicIndex, status, accuracy, evidence, correct]
    [0, 0, 'STRONG', 88, 12, 10] as const,
    [0, 1, 'NEEDS_REVISION', 45, 6, 3] as const,
    [0, 2, 'DEVELOPING', 72, 8, 6] as const,
    [1, 0, 'DEVELOPING', 65, 7, 5] as const,
    [1, 1, 'NEEDS_REVISION', 40, 6, 2] as const,
    [1, 2, 'INSUFFICIENT_EVIDENCE', 0, 3, 1] as const,
    [2, 0, 'NEEDS_REVISION', 55, 6, 3] as const,
    [2, 1, 'DEVELOPING', 62, 7, 4] as const,
    [2, 2, 'STRONG', 85, 10, 8] as const,
    [3, 0, 'LEARNING', 58, 5, 3] as const,
    [3, 1, 'INSUFFICIENT_EVIDENCE', 0, 2, 1] as const,
  ]
  for (const [li, ti, status, accuracy, ev, correct] of bandPlan) {
    const t = topics[ti]
    await db.topicMastery.upsert({
      where: { guestId_topicId: { guestId: `g-tis-${li}-${t.refId}`, topicId: t.refId } },
      update: { status, accuracy, evidenceQuestions: ev, correctDistinct: correct, lastActivityAt: new Date(now - (li + 1) * DAY) },
      create: {
        guestId: `g-tis-${li}-${t.refId}`,
        studentId: learners[li].id,
        topicId: t.refId,
        topicName: t.label,
        examLabel: 'QA Fixture Exam',
        status,
        accuracy,
        evidenceQuestions: ev,
        attemptCount: ev,
        correctDistinct: correct,
        lastActivityAt: new Date(now - (li + 1) * DAY),
      },
    })
  }

  // Activity: submitted attempts (recent for the 14-day window).
  for (const [i, l] of learners.slice(0, 3).entries()) {
    for (let d = 1; d <= 2; d++) {
      await db.attempt.create({
        data: {
          guestId: `g-tis-att-${i}-${d}-${now}`,
          studentId: l.id,
          examLabel: 'QA Fixture Exam',
          title: 'QA walkthrough practice',
          configJson: '{}',
          questionIdsJson: '[]',
          answersJson: '{}',
          status: 'SUBMITTED',
          score: 4,
          maxScore: 5,
          correctCount: 4,
          wrongCount: 1,
          skippedCount: 0,
          timeSpentSec: 420,
          startedAt: new Date(now - d * DAY),
          submittedAt: new Date(now - d * DAY),
          source: 'BANK',
        },
      })
    }
  }

  // Simulation Universe evidence: two consented learners completed the real
  // streetlight scenario (server-shaped resultJson with honest tier counts).
  const resultOf = (tiers: number[]) =>
    JSON.stringify({
      runId: 'qa-fixture-run',
      scenarioId: 'su1-streetlight-fault',
      scenarioVersion: 1,
      scenarioTitle: 'The Streetlight Fault',
      decidedCount: 4,
      skippedCount: 1,
      tierCounts: { MODEL: tiers[0], ACCEPTABLE: tiers[1], POOR: tiers[2], SKIPPED: tiers[3] },
      criteriaSummary: [],
      perDecision: [],
      unprovenNote: 'QA fixture — the real outcome DTO carries the verbatim non-mastery note.',
      alignments: [],
      completedAt: new Date(now - DAY).toISOString(),
    })
  const suRuns: Array<[number, number[]]> = [
    [0, [2, 2, 0, 1]],
    [1, [1, 1, 2, 1]],
    [2, [3, 1, 0, 1]],
  ]
  for (const [li, tiers] of suRuns) {
    await db.simulationRun.upsert({
      where: { id: `tis-walkthrough-su-${li}` },
      update: {},
      create: {
        id: `tis-walkthrough-su-${li}`,
        guestId: `g-tis-su-${li}`,
        studentId: learners[li].id,
        scenarioId: 'su1-streetlight-fault',
        scenarioVersion: 1,
        decisionCount: 5,
        status: 'COMPLETED',
        resultJson: resultOf(tiers),
        completedAt: new Date(now - DAY),
      },
    })
  }

  // A prior-day snapshot so the trend section shows its real two-point state.
  await db.classroomEvidenceSnapshot.upsert({
    where: { classSessionId_dayKey: { classSessionId: classA.id, dayKey: '2026-12-06' } },
    update: {},
    create: {
      classSessionId: classA.id,
      dayKey: '2026-12-06',
      coverageJson: JSON.stringify({ topicsWithEvidence: 3, topicsWithInsufficientEvidence: 1, topicsBanded: 2, totalDistinctEvidence: 55, weightedAccuracyPct: 61, bands: { learning: 1, developing: 2, strong: 1, needsRevision: 2, insufficientEvidence: 1 } }),
      topicJson: '[]',
      activityJson: JSON.stringify({ windowDays: 14, activeLearnersInWindow: 2, submittedAttemptsInWindow: 3, submittedAttemptsTotal: 4 }),
      fingerprint: 'tis-acceptance-prior-day',
    },
  })

  console.log('TIS fixture seeded:')
  console.log(`  teacher ${EMAILS[0]} (approved)`)
  console.log(`  classes ${classA.id} + ${classB.id} (COMPLETED)`)
  console.log('  learners tis-l1..l4 consented with claim-linked evidence; tis-l5 on class B only')
}

if (CLEAN) {
  await clean()
} else {
  await seed()
}
await db.$disconnect()
