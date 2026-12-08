// seed-portable-passport-qa.ts — clearly-labelled QA fixture seeder for
// Portable Learning Passport 1 (PLP-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED
// THROWAWAY database (never the developer or production DB). Everything this
// script creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-passport-exam';  (cascade removes children)
//   DELETE FROM LearningProof WHERE guestId LIKE 'plp1-%';
//   DELETE FROM LearningPassportShare WHERE guestId LIKE 'plp1-%';
//   DELETE FROM Student WHERE id = 'student-plp1-claimed';
//   DELETE FROM Organization WHERE id = 'org-plp1-fixture';
//
// What it creates:
//   • a small labelled exam catalogue (1 stage, 1 subject, 2 units, 3 topics)
//     under the `qa-passport` category — "QA fixture only — safe to delete",
//   • a guest learner (`plp1-guest-0001`) with REAL submitted attempts:
//       - linear-equations: 6 distinct correct → STRONG → a proof is ISSUED
//         through the REAL proof service (so the passport shows a genuine
//         qualifying claim),
//       - fractions: 6 distinct correct → STRONG → eligible but NOT issued
//         (the proofs UI shows its "Record proof" affordance; issuing it live
//         makes it enter the passport on the next assembly),
//       - quadratic: 2 distinct correct → INSUFFICIENT_EVIDENCE (honest
//         "working toward it"),
//     → the guest passport carries the proof claim and the honest
//       "credentials require a BEAN account" note,
//   • a claimed learner (`plp1-claimed-0001`, attempts stamped studentId) with
//     a Student row, an APPROVED QA organization and THREE credentials:
//       - a valid ISSUED credential (enters the passport),
//       - a REVOKED credential (excluded, reason REVOKED),
//       - an EXPIRED credential (excluded, reason EXPIRED — derived).
//
// Eligibility is never fabricated: every proof is issued through the existing
// deterministic engines (recomputeTopicMastery → buildKnowledgeMap → the
// documented rule), and every credential row is created exactly the way the
// audited issuer route would (status ISSUED, issuer org recorded).
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/plp1-qa.db" bunx prisma migrate deploy
//   DATABASE_URL="file:/tmp/plp1-qa.db" bun scripts/seed-portable-passport-qa.ts
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'

const GUEST = 'plp1-guest-0001'
const CLAIMED = 'plp1-claimed-0001'
const STUDENT_ID = 'student-plp1-claimed'
const ORG_ID = 'org-plp1-fixture'
const T0 = new Date('2026-12-12T05:00:00.000Z')

const db = new PrismaClient()

const CATALOGUE = {
  category: { slug: 'qa-passport', name: 'QA Passport Fixture (functional testing)' },
  exam: {
    slug: 'qa-passport-exam',
    name: 'QA Passport Course (functional testing)',
    shortName: 'QAPP',
    contentNote: 'QA fixture only — not real syllabus content. Safe to delete.',
  },
  stage: { slug: 'foundation', name: 'Foundation stage', order: 1 },
  subject: { slug: 'mathematics', name: 'Mathematics', order: 1 },
  units: [
    { slug: 'algebra', name: 'Algebra', order: 1 },
    { slug: 'arithmetic', name: 'Arithmetic', order: 2 },
  ],
  topics: [
    { slug: 'linear-equations', name: 'Linear equations', unit: 'algebra', order: 1 },
    { slug: 'fractions', name: 'Fractions', unit: 'arithmetic', order: 1 },
    { slug: 'quadratic', name: 'Quadratic equations', unit: 'algebra', order: 2 },
  ],
}

let attemptNo = 0
function attemptData(guestId: string, studentId: string | null, answers: Record<string, number>, questionIds: string[], startedAt: Date, id: string) {
  attemptNo += 1
  return {
    id,
    guestId,
    studentId,
    examId: null as string | null, // resolved after the exam exists
    examLabel: 'QA Passport Course (functional testing)',
    title: `QA passport fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(questionIds),
    answersJson: JSON.stringify(answers),
    perTopicJson: null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: questionIds.length,
    source: 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seedLearnerEvidence(guestId: string, studentId: string | null, idPrefix: string, issueNode: string) {
  const attempts: ReturnType<typeof attemptData>[] = []
  let clock = T0.getTime()
  const tick = () => (clock += 90_000)

  // linear-equations: 6 distinct correct → STRONG (proof issued through the real service).
  attempts.push(attemptData(guestId, studentId, { 'qap-linear-equations-1': 0, 'qap-linear-equations-2': 0, 'qap-linear-equations-3': 0 }, ['qap-linear-equations-1', 'qap-linear-equations-2', 'qap-linear-equations-3'], new Date(tick()), `${idPrefix}-attempt-001`))
  attempts.push(attemptData(guestId, studentId, { 'qap-linear-equations-4': 0, 'qap-linear-equations-5': 0, 'qap-linear-equations-6': 0 }, ['qap-linear-equations-4', 'qap-linear-equations-5', 'qap-linear-equations-6'], new Date(tick()), `${idPrefix}-attempt-002`))
  // fractions: 6 distinct correct → STRONG (eligible, intentionally NOT issued).
  attempts.push(attemptData(guestId, studentId, { 'qap-fractions-1': 0, 'qap-fractions-2': 0, 'qap-fractions-3': 0 }, ['qap-fractions-1', 'qap-fractions-2', 'qap-fractions-3'], new Date(tick()), `${idPrefix}-attempt-003`))
  attempts.push(attemptData(guestId, studentId, { 'qap-fractions-4': 0, 'qap-fractions-5': 0, 'qap-fractions-6': 0 }, ['qap-fractions-4', 'qap-fractions-5', 'qap-fractions-6'], new Date(tick()), `${idPrefix}-attempt-004`))
  // quadratic: 2 distinct correct → INSUFFICIENT_EVIDENCE (working toward it).
  attempts.push(attemptData(guestId, studentId, { 'qap-quadratic-1': 0, 'qap-quadratic-2': 0 }, ['qap-quadratic-1', 'qap-quadratic-2'], new Date(tick()), `${idPrefix}-attempt-005`))

  for (const a of attempts) a.examId = EXAM_ID
  await db.attempt.createMany({ data: attempts })

  const { recomputeTopicMastery } = await import('../src/lib/learning/mastery')
  const updated = await recomputeTopicMastery(guestId)
  console.log(`${guestId}: recomputeTopicMastery updated ${updated.updated} rows (real engine).`)

  const { issueLearningProof } = await import('../src/lib/learning/proof-service')
  const issued = await issueLearningProof(guestId, { domain: 'EXAM', nodeId: issueNode, kind: 'TOPIC_MASTERY_STRONG' }, new Date('2026-12-12T06:00:00.000Z'))
  if (!issued.ok) {
    throw new Error(`fixture proof issue refused for ${guestId}: ${JSON.stringify(issued)}`)
  }
  console.log(`${guestId}: issued fixture proof for linear-equations (real service, content hash ${issued.proof.contentHash.slice(0, 12)}…).`)
}

let EXAM_ID = ''

async function main() {
  const existing = await db.exam.findUnique({ where: { slug: CATALOGUE.exam.slug }, select: { id: true } })
  if (existing) {
    console.log('QA passport fixture already present — nothing to do (idempotent).')
    return
  }

  console.log('Seeding the labelled QA passport fixture…')

  const category = await db.category.create({ data: { id: 'cat-qa-passport', slug: CATALOGUE.category.slug, name: CATALOGUE.category.name } })
  const exam = await db.exam.create({
    data: {
      id: 'exam-qa-passport',
      slug: CATALOGUE.exam.slug,
      name: CATALOGUE.exam.name,
      shortName: CATALOGUE.exam.shortName,
      authority: 'QA Fixture Board',
      categorySlug: category.slug,
      description: 'Isolated QA passport fixture for browser evidence.',
      syllabusStatus: 'PARTIAL',
      contentNote: CATALOGUE.exam.contentNote,
    },
  })
  EXAM_ID = exam.id
  const stage = await db.stage.create({ data: { id: 'stage-qa-passport', examId: exam.id, slug: CATALOGUE.stage.slug, name: CATALOGUE.stage.name, order: CATALOGUE.stage.order } })
  const subject = await db.subject.create({ data: { id: 'subject-qa-passport-math', stageId: stage.id, slug: CATALOGUE.subject.slug, name: CATALOGUE.subject.name, order: CATALOGUE.subject.order } })
  const unitIds: Record<string, string> = {}
  for (const u of CATALOGUE.units) {
    const row = await db.unit.create({ data: { id: `unit-qa-passport-${u.slug}`, subjectId: subject.id, slug: u.slug, name: u.name, order: u.order } })
    unitIds[u.slug] = row.id
  }
  const topicIds: Record<string, string> = {}
  for (const t of CATALOGUE.topics) {
    const row = await db.topic.create({ data: { id: `topic-qa-passport-${t.slug}`, unitId: unitIds[t.unit], slug: t.slug, name: t.name, order: t.order } })
    topicIds[t.slug] = row.id
  }

  // Questions: 6 VERIFIED per topic.
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  for (const slug of CATALOGUE.topics.map((t) => t.slug)) {
    for (let i = 1; i <= 6; i++) {
      questionData.push({
        id: `qap-${slug}-${i}`,
        examId: exam.id,
        stageId: stage.id,
        subjectId: subject.id,
        topicId: topicIds[slug],
        canonicalSlug: `qap-${slug}-${i}`,
        text: `QA passport fixture question ${i} (${slug})?`,
        optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
        correctIndex: 0,
        explanation: 'QA passport fixture — safe to delete.',
        verificationStatus: 'VERIFIED',
      })
    }
  }
  await db.question.createMany({ data: questionData })

  // 1. The unclaimed guest learner — proofs only, honest credentials note.
  await seedLearnerEvidence(GUEST, null, 'plp1a', 'exam:qa-passport-exam:foundation:mathematics:algebra:linear-equations')

  // 2. The claimed learner — attempts carry studentId; credentials exist.
  await db.student.create({ data: { id: STUDENT_ID, email: 'plp1-claimed-fixture@example.invalid', displayName: 'QA Claimed Learner' } })
  await db.organization.create({
    data: {
      id: ORG_ID,
      name: 'QA Fixture Institute',
      displayName: 'QA Fixture Institute of Technology',
      orgType: 'UNIVERSITY',
      slug: 'qa-fixture-institute',
      verificationStatus: 'APPROVED',
      description: 'QA fixture organization — safe to delete.',
    },
  })
  await seedLearnerEvidence(CLAIMED, STUDENT_ID, 'plp1b', 'exam:qa-passport-exam:foundation:mathematics:algebra:linear-equations')

  // Credentials exactly as the audited issuer route would create them
  // (status ISSUED + issuer org recorded). Revocation/expiry are stored the
  // way the career system stores them; the passport derives the current fact.
  await db.careerCredential.create({
    data: {
      studentId: STUDENT_ID,
      issuerOrganizationId: ORG_ID,
      credentialName: 'Foundations of Algebra (QA fixture)',
      credentialDescription: 'QA fixture credential — enters the passport while valid.',
      issuedByMembershipId: 'membership-plp1-fixture',
      issuedDate: new Date('2026-12-02T00:00:00.000Z'),
      credentialReference: 'QAPP-2026-0001',
    },
  })
  await db.careerCredential.create({
    data: {
      studentId: STUDENT_ID,
      issuerOrganizationId: ORG_ID,
      credentialName: 'Revoked Fixture Credential (QA)',
      credentialDescription: 'QA fixture credential — revoked by the issuing organization.',
      issuedByMembershipId: 'membership-plp1-fixture',
      issuedDate: new Date('2026-12-03T00:00:00.000Z'),
      status: 'REVOKED',
      revokedAt: new Date('2026-12-04T00:00:00.000Z'),
      revokedByMembershipId: 'membership-plp1-fixture',
    },
  })
  await db.careerCredential.create({
    data: {
      studentId: STUDENT_ID,
      issuerOrganizationId: ORG_ID,
      credentialName: 'Expired Fixture Credential (QA)',
      credentialDescription: 'QA fixture credential — past its expiry date (derived, never stored as a status rewrite).',
      issuedByMembershipId: 'membership-plp1-fixture',
      issuedDate: new Date('2026-11-01T00:00:00.000Z'),
      expiryDate: new Date('2026-12-05T00:00:00.000Z'),
    },
  })
  console.log(`Seeded 3 credentials (1 valid, 1 revoked, 1 expired) for ${STUDENT_ID}.`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
