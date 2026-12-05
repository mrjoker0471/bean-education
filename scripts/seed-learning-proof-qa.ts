// seed-learning-proof-qa.ts — clearly-labelled QA fixture seeder for
// Proofs of Mastery (PROOF-OF-MASTERY-AND-ABILITY-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED
// THROWAWAY database (never the developer or production DB). Everything this
// script creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-proof-exam';  (cascade removes children)
//   DELETE FROM LearningProof WHERE guestId = 'qa-proof-fixture-guest-01';
//
// What it creates:
//   • a small labelled exam catalogue (1 stage, 1 subject, 2 units, 4 topics)
//     under the `qa-proof` category — "QA fixture only — safe to delete",
//   • one QA guest (`qa-proof-fixture-guest-01`) with REAL submitted attempts:
//       - linear-equations: 6 distinct correct → STRONG → a proof is ISSUED
//         through the REAL proof service (issueLearningProof) so the browser
//         evidence shows a genuine ACTIVE record with its frozen claim,
//       - fractions: 6 distinct correct → STRONG → eligible but NOT issued
//         (the UI shows its "Record proof" affordance),
//       - quadratic: 2 distinct correct → INSUFFICIENT_EVIDENCE (honest
//         "working toward it" with the specific missing requirement),
//       - dynamics: verified bank exists, no evidence → NOT_ASSESSED,
//   • the proof claim is produced THROUGH the existing deterministic engines
//     (recomputeTopicMastery → buildKnowledgeMap → the documented rule) — the
//     fixture never fabricates eligibility.
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/qa-proof.db" bunx prisma db push --skip-generate
//   DATABASE_URL="file:/tmp/qa-proof.db" bun scripts/seed-learning-proof-qa.ts
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'

const GUEST = 'qa-proof-fixture-guest-01'
const T0 = new Date('2026-12-05T05:00:00.000Z')

const db = new PrismaClient()

const CATALOGUE = {
  category: { slug: 'qa-proof', name: 'QA Proof Fixture (functional testing)' },
  exam: {
    slug: 'qa-proof-exam',
    name: 'QA Proof Course (functional testing)',
    shortName: 'QAP',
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
    { slug: 'dynamics', name: 'Dynamics', unit: 'algebra', order: 3 },
  ],
}

let attemptNo = 0
function attemptData(answers: Record<string, number>, questionIds: string[], startedAt: Date, id: string) {
  attemptNo += 1
  return {
    id,
    guestId: GUEST,
    examId: null as string | null, // resolved after the exam exists
    examLabel: 'QA Proof Course (functional testing)',
    title: `QA proof fixture attempt ${attemptNo}`,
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

async function main() {
  const existing = await db.exam.findUnique({ where: { slug: CATALOGUE.exam.slug }, select: { id: true } })
  if (existing) {
    console.log('QA proof fixture already present — nothing to do (idempotent).')
    return
  }

  console.log('Seeding the labelled QA proof fixture…')

  const category = await db.category.create({ data: { id: 'cat-qa-proof', slug: CATALOGUE.category.slug, name: CATALOGUE.category.name } })
  const exam = await db.exam.create({
    data: {
      id: 'exam-qa-proof',
      slug: CATALOGUE.exam.slug,
      name: CATALOGUE.exam.name,
      shortName: CATALOGUE.exam.shortName,
      authority: 'QA Fixture Board',
      categorySlug: category.slug,
      description: 'Isolated QA proof fixture for browser evidence.',
      syllabusStatus: 'PARTIAL',
      contentNote: CATALOGUE.exam.contentNote,
    },
  })
  const stage = await db.stage.create({ data: { id: 'stage-qa-proof', examId: exam.id, slug: CATALOGUE.stage.slug, name: CATALOGUE.stage.name, order: CATALOGUE.stage.order } })
  const subject = await db.subject.create({ data: { id: 'subject-qa-proof-math', stageId: stage.id, slug: CATALOGUE.subject.slug, name: CATALOGUE.subject.name, order: CATALOGUE.subject.order } })
  const unitIds: Record<string, string> = {}
  for (const u of CATALOGUE.units) {
    const row = await db.unit.create({ data: { id: `unit-qa-proof-${u.slug}`, subjectId: subject.id, slug: u.slug, name: u.name, order: u.order } })
    unitIds[u.slug] = row.id
  }
  const topicIds: Record<string, string> = {}
  for (const t of CATALOGUE.topics) {
    const row = await db.topic.create({ data: { id: `topic-qa-proof-${t.slug}`, unitId: unitIds[t.unit], slug: t.slug, name: t.name, order: t.order } })
    topicIds[t.slug] = row.id
  }

  // Questions: 6 VERIFIED per topic except dynamics (bank exists — verified —
  // but no evidence is ever submitted for it).
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  for (const slug of ['linear-equations', 'fractions', 'quadratic', 'dynamics']) {
    for (let i = 1; i <= 6; i++) {
      questionData.push({
        id: `qap-${slug}-${i}`,
        examId: exam.id,
        stageId: stage.id,
        subjectId: subject.id,
        topicId: topicIds[slug],
        canonicalSlug: `qap-${slug}-${i}`,
        text: `QA proof fixture question ${i} (${slug})?`,
        optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
        correctIndex: 0,
        explanation: 'QA proof fixture — safe to delete.',
        verificationStatus: 'VERIFIED',
      })
    }
  }
  await db.question.createMany({ data: questionData })

  // Real submitted attempts through the REAL evidence semantics:
  const attempts: ReturnType<typeof attemptData>[] = []
  let clock = T0.getTime()
  const tick = () => (clock += 90_000)

  // linear-equations: 6 distinct correct → STRONG (proof will be issued).
  attempts.push(attemptData({ 'qap-linear-equations-1': 0, 'qap-linear-equations-2': 0, 'qap-linear-equations-3': 0 }, ['qap-linear-equations-1', 'qap-linear-equations-2', 'qap-linear-equations-3'], new Date(tick()), 'qap-attempt-001'))
  attempts.push(attemptData({ 'qap-linear-equations-4': 0, 'qap-linear-equations-5': 0, 'qap-linear-equations-6': 0 }, ['qap-linear-equations-4', 'qap-linear-equations-5', 'qap-linear-equations-6'], new Date(tick()), 'qap-attempt-002'))
  // fractions: 6 distinct correct → STRONG (eligible, intentionally NOT issued).
  attempts.push(attemptData({ 'qap-fractions-1': 0, 'qap-fractions-2': 0, 'qap-fractions-3': 0 }, ['qap-fractions-1', 'qap-fractions-2', 'qap-fractions-3'], new Date(tick()), 'qap-attempt-003'))
  attempts.push(attemptData({ 'qap-fractions-4': 0, 'qap-fractions-5': 0, 'qap-fractions-6': 0 }, ['qap-fractions-4', 'qap-fractions-5', 'qap-fractions-6'], new Date(tick()), 'qap-attempt-004'))
  // quadratic: 2 distinct correct → INSUFFICIENT_EVIDENCE (working toward it).
  attempts.push(attemptData({ 'qap-quadratic-1': 0, 'qap-quadratic-2': 0 }, ['qap-quadratic-1', 'qap-quadratic-2'], new Date(tick()), 'qap-attempt-005'))
  // dynamics: untouched → NOT_ASSESSED.

  for (const a of attempts) a.examId = exam.id
  await db.attempt.createMany({ data: attempts })

  console.log(`Seeded ${attempts.length} attempts across 4 topics for guest ${GUEST}.`)

  // Produce the mastery rows through the EXISTING deterministic engine.
  const { recomputeTopicMastery } = await import('../src/lib/learning/mastery')
  const updated = await recomputeTopicMastery(GUEST)
  console.log(`recomputeTopicMastery updated ${updated.updated} rows (real engine).`)

  // Issue ONE proof through the REAL proof service so the browser evidence
  // shows a genuine ACTIVE record (the second strong topic is left for the
  // browser to demonstrate the "Record proof" affordance).
  const { issueLearningProof } = await import('../src/lib/learning/proof-service')
  const node = `exam:qa-proof-exam:foundation:mathematics:algebra:linear-equations`
  const issued = await issueLearningProof(GUEST, { domain: 'EXAM', nodeId: node, kind: 'TOPIC_MASTERY_STRONG' }, new Date('2026-12-05T06:00:00.000Z'))
  if (!issued.ok) {
    throw new Error(`fixture proof issue refused: ${JSON.stringify(issued)}`)
  }
  console.log(`Issued fixture proof ${issued.proof.proofId} for linear-equations (real service, content hash ${issued.proof.contentHash.slice(0, 12)}…).`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
