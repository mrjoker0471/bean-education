// seed-institution-intelligence-qa.ts — clearly-labelled QA fixture seeder for
// the BEAN Institution Intelligence walkthrough (INSTITUTION-INTELLIGENCE-1).
//
// Purpose: genuine, reviewable browser evidence on an ISOLATED THROWAWAY
// database (never the developer or production DB). Creates fixture accounts
// (all clearly labelled, password bean-ii1-demo), one APPROVED institution with
// cohorts + consenting members + mastery evidence, one org-owned ORG academic
// course (partially attempted — honest UNKNOWN topics), and one DRAFT
// institution for the honest non-operational gate.
//
// Nothing here is a real institution, member, consent or mastery fact — the DB
// is disposable.
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/ii1-qa.db" bunx prisma migrate deploy
//   DATABASE_URL="file:/tmp/ii1-qa.db" bun scripts/seed-institution-intelligence-qa.ts

import { randomBytes, scrypt as scryptCb } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derived = await scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`
}

import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()
const DEMO_PASSWORD = 'bean-ii1-demo'
const II_PURPOSE = 'INSTITUTION_LEARNING_EVIDENCE_SHARE'

async function account(email: string, displayName: string): Promise<string> {
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const s = await db.student.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash, displayName: `${displayName} (fixture)`, ageBand: 'ADULT_18_PLUS', onboardedAt: new Date(), signupIntent: 'STUDENT' },
  })
  return s.id
}

async function main(): Promise<void> {
  const owner = await account('ii1-owner@bean.test', 'II-1 Owner')
  const instructor = await account('ii1-instructor@bean.test', 'II-1 Instructor')
  const learnerNames = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']
  const learners: Record<string, string> = {}
  for (const n of learnerNames) learners[n] = await account(`ii1-${n.toLowerCase()}@bean.test`, `II-1 Learner ${n}`)
  const draftOwner = await account('ii1-draft@bean.test', 'II-1 Draft Owner')

  const org = await db.organization.upsert({
    where: { slug: 'qa-ii1-institute' },
    update: { verificationStatus: 'APPROVED', isActive: true },
    create: {
      name: 'QA II-1 Institute (fixture)',
      displayName: 'QA II-1 Institute',
      orgType: 'SCHOOL',
      slug: 'qa-ii1-institute',
      description: 'Clearly-labelled disposable QA fixture for the Institution Intelligence walkthrough — safe to delete.',
      verificationStatus: 'APPROVED',
      isActive: true,
    },
  })

  // The institution's own ORG course — created FIRST so mastery rows can point
  // at the real catalogue node: one attempted topic + one unattempted (honest
  // UNKNOWN in coverage).
  const course = await db.academicCourse.upsert({
    where: { slug: 'qa-ii1-course' },
    update: {},
    create: { slug: 'qa-ii1-course', title: 'QA II-1 Physics (fixture)', ownerId: owner, organizationId: org.id, visibility: 'ORG', publicationStatus: 'PUBLISHED' },
  })
  const sem = await db.academicSemester.upsert({
    where: { courseId_semesterNumber: { courseId: course.id, semesterNumber: 1 } },
    update: {},
    create: { courseId: course.id, semesterNumber: 1, label: 'Odd Semester 2026 (fixture)' },
  })
  const paper = await db.academicPaper.upsert({
    where: { id: 'qa-ii1-paper' },
    update: {},
    create: { id: 'qa-ii1-paper', semesterId: sem.id, title: 'QA II-1 Paper (fixture)', durationMin: 60, totalQuestions: 10 },
  })
  const unit = await db.academicUnit.upsert({
    where: { id: 'qa-ii1-unit' },
    update: {},
    create: { id: 'qa-ii1-unit', paperId: paper.id, title: 'QA II-1 Unit (fixture)' },
  })
  const attemptedAcadTopic = await db.academicTopic.upsert({
    where: { id: 'qa-ii1-acad-forces-node' },
    update: {},
    create: { id: 'qa-ii1-acad-forces-node', unitId: unit.id, title: 'Forces and motion' },
  })
  await db.academicTopic.upsert({
    where: { id: 'qa-ii1-acad-waves-node' },
    update: {},
    create: { id: 'qa-ii1-acad-waves-node', unitId: unit.id, title: 'Waves and sound (unattempted)' },
  })

  const draftOrg = await db.organization.upsert({
    where: { slug: 'qa-ii1-draft' },
    update: {},
    create: {
      name: 'QA II-1 Draft Institute (fixture)',
      orgType: 'SCHOOL',
      slug: 'qa-ii1-draft',
      description: 'Disposable QA fixture — not yet reviewed, for the honest gate check.',
      verificationStatus: 'DRAFT',
    },
  })

  const mOwner = await db.organizationMembership.upsert({
    where: { organizationId_studentId: { organizationId: org.id, studentId: owner } },
    update: { status: 'ACTIVE', role: 'OWNER' },
    create: { organizationId: org.id, studentId: owner, role: 'OWNER', status: 'ACTIVE', activatedAt: new Date() },
  })
  await db.organizationMembership.upsert({
    where: { organizationId_studentId: { organizationId: org.id, studentId: instructor } },
    update: { status: 'ACTIVE', role: 'INSTRUCTOR' },
    create: { organizationId: org.id, studentId: instructor, role: 'INSTRUCTOR', status: 'ACTIVE', activatedAt: new Date() },
  })
  const mLearners: Record<string, string> = {}
  for (const n of learnerNames) {
    const m = await db.organizationMembership.upsert({
      where: { organizationId_studentId: { organizationId: org.id, studentId: learners[n] } },
      update: { status: 'ACTIVE', role: 'LEARNER' },
      create: { organizationId: org.id, studentId: learners[n], role: 'LEARNER', status: 'ACTIVE', activatedAt: new Date() },
    })
    mLearners[n] = m.id
  }
  await db.organizationMembership.upsert({
    where: { organizationId_studentId: { organizationId: draftOrg.id, studentId: draftOwner } },
    update: {},
    create: { organizationId: draftOrg.id, studentId: draftOwner, role: 'OWNER', status: 'ACTIVE', activatedAt: new Date() },
  })

  const cohortA = await db.organizationGroup.upsert({
    where: { id: 'qa-ii1-cohort-a' },
    update: {},
    create: { id: 'qa-ii1-cohort-a', organizationId: org.id, name: 'QA Cohort A — Class 9A', academicYear: '2026-27', programmeLabel: 'Foundation', batchLabel: 'Morning', status: 'ACTIVE', createdByMembershipId: mOwner.id },
  })
  const cohortB = await db.organizationGroup.upsert({
    where: { id: 'qa-ii1-cohort-b' },
    update: {},
    create: { id: 'qa-ii1-cohort-b', organizationId: org.id, name: 'QA Cohort B — Small pilot', academicYear: '2026-27', status: 'ACTIVE', createdByMembershipId: mOwner.id },
  })

  // Cohort A: L1, L2, L3 (qualifying). Cohort B: L4 only (below the privacy floor).
  for (const [groupId, names] of [[cohortA.id, ['L1', 'L2', 'L3']], [cohortB.id, ['L4']]] as const) {
    for (const n of names) {
      await db.organizationGroupMembership.upsert({
        where: { groupId_membershipId: { groupId, membershipId: mLearners[n] } },
        update: { enrollmentState: 'ACTIVE' },
        create: { groupId, membershipId: mLearners[n], enrollmentState: 'ACTIVE', joinedAt: new Date() },
      })
    }
  }

  // Consents: L1..L6 grant the institution evidence-share purpose.
  for (const n of learnerNames) {
    await db.consentRecord.upsert({
      where: { id: `qa-ii1-consent-${n.toLowerCase()}` },
      update: { granted: true, withdrawnAt: null },
      create: { id: `qa-ii1-consent-${n.toLowerCase()}`, studentId: learners[n], purpose: II_PURPOSE, granted: true },
    })
  }

  // Mastery evidence (clearly-labelled QA topics; FK-less refs — disposable).
  const TOPIC_A = 'qa-ii1-topic-algebra'
  const TOPIC_B = 'qa-ii1-topic-geometry'
  const TOPIC_C = 'qa-ii1-topic-kinematics'
  const rows: Array<[string, string, string, string, number, number]> = [
    [learners.L1, TOPIC_A, 'Algebra basics', 'STRONG', 8, 8],
    [learners.L2, TOPIC_A, 'Algebra basics', 'STRONG', 6, 5],
    [learners.L3, TOPIC_A, 'Algebra basics', 'NEEDS_REVISION', 9, 4],
    [learners.L1, TOPIC_B, 'Geometry basics', 'DEVELOPING', 5, 4],
    [learners.L2, TOPIC_B, 'Geometry basics', 'LEARNING', 5, 3],
    [learners.L4, TOPIC_B, 'Geometry basics', 'INSUFFICIENT_EVIDENCE', 2, 1],
    [learners.L3, TOPIC_C, 'Kinematics', 'INSUFFICIENT_EVIDENCE', 3, 1],
    [learners.L1, attemptedAcadTopic.id, 'Forces and motion', 'DEVELOPING', 5, 4],
  ]
  for (const [i, [studentId, topicId, topicName, status, eq, cd]] of rows.entries()) {
    const guestId = `qa-ii1-${topicId}-${i}`
    const existing = await db.topicMastery.findUnique({ where: { guestId_topicId: { guestId, topicId } } })
    if (existing) {
      await db.topicMastery.update({ where: { id: existing.id }, data: { studentId, topicName, status, accuracy: Math.round((cd / eq) * 100), evidenceQuestions: eq, correctDistinct: cd, lastActivityAt: new Date() } })
    } else {
      await db.topicMastery.create({
        data: {
          guestId,
          studentId,
          topicId,
          topicName,
          examLabel: 'QA II-1 Fixture Exam',
          status,
          accuracy: Math.round((cd / eq) * 100),
          evidenceQuestions: eq,
          attemptCount: eq,
          correctDistinct: cd,
          lastActivityAt: new Date(),
        },
      })
    }
  }
  // Academic mastery row over the REAL org-course topic node.
  await db.academicTopicMastery.upsert({
    where: { guestId_academicTopicId: { guestId: 'qa-ii1-acad-1', academicTopicId: attemptedAcadTopic.id } },
    update: { status: 'DEVELOPING', accuracy: 80, evidenceQuestions: 5, correctDistinct: 4, topicName: 'Forces and motion', courseLabel: 'QA II-1 Physics (fixture)', studentId: learners.L1, lastActivityAt: new Date() },
    create: {
      guestId: 'qa-ii1-acad-1',
      studentId: learners.L1,
      academicTopicId: attemptedAcadTopic.id,
      topicName: 'Forces and motion',
      courseLabel: 'QA II-1 Physics (fixture)',
      status: 'DEVELOPING',
      accuracy: 80,
      evidenceQuestions: 5,
      attemptCount: 5,
      correctDistinct: 4,
      lastActivityAt: new Date(),
    },
  })

  console.log('II-1 QA fixtures ready (disposable DB — no real institution data):', {
    org: org.slug,
    accounts: ['ii1-owner@bean.test', 'ii1-instructor@bean.test', ...learnerNames.map(n => `ii1-${n.toLowerCase()}@bean.test`), 'ii1-draft@bean.test'],
    password: DEMO_PASSWORD,
  })
}

main()
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
