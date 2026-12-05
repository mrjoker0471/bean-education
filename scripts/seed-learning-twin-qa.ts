// seed-learning-twin-qa.ts — clearly-labelled QA fixture seeder for the
// Learning Digital Twin (LEARNING-DIGITAL-TWIN-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED THROWAWAY
// database (never the developer or production DB). Everything this script
// creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-twin-exam';  (cascade removes children)
//   DELETE FROM LearningTwinSnapshot WHERE guestId = 'qa-twin-fixture-guest-01';
//
// What it creates:
//   • a small labelled exam catalogue (1 stage, 2 subjects, 2 units, 5 topics)
//     under the `qa-twin` category — "QA fixture only — safe to delete",
//   • one QA guest (`qa-twin-fixture-guest-01`) with REAL submitted attempts:
//       - a DEMONSTRATED topic (6 distinct correct answers),
//       - a THIN topic (2 distinct correct → INSUFFICIENT_EVIDENCE),
//       - a REGRESSED topic (was banded; the latest attempt re-answers below
//         the developing threshold → NEEDS_REVISION → REGRESSED),
//       - a NOT_ASSESSED topic (verified bank exists, no evidence),
//       - a NOT_ASSESSABLE topic (no questions at all),
//   • all mastery rows are produced THROUGH the existing deterministic engine
//     (recomputeTopicMastery) — the twin classifies their output, never invents.
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/qa-twin.db" bunx prisma db push --skip-generate
//   DATABASE_URL="file:/tmp/qa-twin.db" bun scripts/seed-learning-twin-qa.ts
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'

const GUEST = 'qa-twin-fixture-guest-01'
const T0 = new Date('2026-12-01T05:00:00.000Z')

const db = new PrismaClient()

const CATALOGUE = {
  category: { slug: 'qa-twin', name: 'QA Twin Fixture (functional testing)' },
  exam: {
    slug: 'qa-twin-exam',
    name: 'QA Twin Course (functional testing)',
    shortName: 'QAT',
    contentNote: 'QA fixture only — not real syllabus content. Safe to delete.',
  },
  stage: { slug: 'foundation', name: 'Foundation stage', order: 1 },
  subjects: [
    { slug: 'mathematics', name: 'Mathematics', order: 1 },
    { slug: 'physics', name: 'Physics', order: 2 },
  ],
  units: [
    { slug: 'algebra', name: 'Algebra', subject: 'mathematics', order: 1 },
    { slug: 'mechanics', name: 'Mechanics', subject: 'physics', order: 1 },
  ],
  topics: [
    { slug: 'linear-equations', name: 'Linear equations (demonstrated)', unit: 'algebra', order: 1 },
    { slug: 'quadratic', name: 'Quadratic equations (thin evidence)', unit: 'algebra', order: 2 },
    { slug: 'kinematics', name: 'Kinematics (regressed)', unit: 'mechanics', order: 1 },
    { slug: 'dynamics', name: 'Dynamics (not assessed)', unit: 'mechanics', order: 2 },
    { slug: 'unpublished-area', name: 'Unpublished area (not assessable)', unit: 'mechanics', order: 3 },
  ],
}

let attemptNo = 0
function attemptData(answers: Record<string, number>, questionIds: string[], startedAt: Date) {
  attemptNo += 1
  return {
    id: `qat-attempt-${String(attemptNo).padStart(3, '0')}`,
    guestId: GUEST,
    examId: null as string | null, // resolved after the exam exists
    examLabel: 'QA Twin Course (functional testing)',
    title: `QA twin fixture attempt ${attemptNo}`,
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
    console.log('QA twin fixture already present — nothing to do (idempotent).')
    return
  }

  console.log('Seeding the labelled QA twin fixture…')

  const category = await db.category.create({ data: { id: 'cat-qa-twin', slug: CATALOGUE.category.slug, name: CATALOGUE.category.name } })
  const exam = await db.exam.create({
    data: {
      id: 'exam-qa-twin',
      slug: CATALOGUE.exam.slug,
      name: CATALOGUE.exam.name,
      shortName: CATALOGUE.exam.shortName,
      authority: 'QA Fixture Board',
      categorySlug: category.slug,
      description: 'Isolated QA twin fixture for browser evidence.',
      syllabusStatus: 'PARTIAL',
      contentNote: CATALOGUE.exam.contentNote,
    },
  })
  const stage = await db.stage.create({ data: { id: 'stage-qa-twin', examId: exam.id, slug: CATALOGUE.stage.slug, name: CATALOGUE.stage.name, order: CATALOGUE.stage.order } })
  const subjectIds: Record<string, string> = {}
  for (const s of CATALOGUE.subjects) {
    const row = await db.subject.create({ data: { id: `subject-qa-twin-${s.slug}`, stageId: stage.id, slug: s.slug, name: s.name, order: s.order } })
    subjectIds[s.slug] = row.id
  }
  const unitIds: Record<string, string> = {}
  for (const u of CATALOGUE.units) {
    const row = await db.unit.create({ data: { id: `unit-qa-twin-${u.slug}`, subjectId: subjectIds[u.subject], slug: u.slug, name: u.name, order: u.order } })
    unitIds[u.slug] = row.id
  }
  const topicIds: Record<string, string> = {}
  for (const t of CATALOGUE.topics) {
    const row = await db.topic.create({ data: { id: `topic-qa-twin-${t.slug}`, unitId: unitIds[t.unit], slug: t.slug, name: t.name, order: t.order } })
    topicIds[t.slug] = row.id
  }

  // Questions: 6 VERIFIED per topic EXCEPT the not-assessable one (no questions).
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  for (const slug of ['linear-equations', 'quadratic', 'kinematics', 'dynamics']) {
    for (let i = 1; i <= 6; i++) {
      questionData.push({
        id: `qat-${slug}-${i}`,
        examId: exam.id,
        stageId: stage.id,
        subjectId: null,
        topicId: topicIds[slug],
        canonicalSlug: `qat-${slug}-${i}`,
        text: `QA twin fixture question ${i} (${slug})?`,
        optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
        correctIndex: 0,
        explanation: 'QA twin fixture — safe to delete.',
        verificationStatus: 'VERIFIED',
      })
    }
  }
  await db.question.createMany({ data: questionData })

  // Real submitted attempts through the REAL evidence semantics:
  const attempts: ReturnType<typeof attemptData>[] = []
  let clock = T0.getTime()
  const tick = () => (clock += 90_000)

  // linear-equations: 6 distinct correct → STRONG (DEMONSTRATED).
  attempts.push(attemptData({ 'qat-linear-equations-1': 0, 'qat-linear-equations-2': 0, 'qat-linear-equations-3': 0 }, ['qat-linear-equations-1', 'qat-linear-equations-2', 'qat-linear-equations-3'], new Date(tick())))
  attempts.push(attemptData({ 'qat-linear-equations-4': 0, 'qat-linear-equations-5': 0, 'qat-linear-equations-6': 0 }, ['qat-linear-equations-4', 'qat-linear-equations-5', 'qat-linear-equations-6'], new Date(tick())))
  // quadratic: 2 distinct correct → INSUFFICIENT_EVIDENCE (thin evidence).
  attempts.push(attemptData({ 'qat-quadratic-1': 0, 'qat-quadratic-2': 0 }, ['qat-quadratic-1', 'qat-quadratic-2'], new Date(tick())))
  // kinematics: the REGRESSED topic needs a genuine two-phase history — the
  // NEEDS_REVISION rule is a TRANSITION rule (it requires the previous
  // persisted status to have been banded). Phase 1 earns a band; phase 2 adds
  // a later attempt that re-answers 5 of the 6 wrongly (latest-answer-wins
  // accuracy 17% < 60) → the real engine then records NEEDS_REVISION.
  const kinematicsPhase1 = attemptData({ 'qat-kinematics-1': 0, 'qat-kinematics-2': 0, 'qat-kinematics-3': 0, 'qat-kinematics-4': 0, 'qat-kinematics-5': 0, 'qat-kinematics-6': 0 }, ['qat-kinematics-1', 'qat-kinematics-2', 'qat-kinematics-3', 'qat-kinematics-4', 'qat-kinematics-5', 'qat-kinematics-6'], new Date(tick()))
  attempts.push(kinematicsPhase1)
  // dynamics: untouched → NOT_ASSESSED. unpublished-area: no questions → NOT_ASSESSABLE.

  // Attach the examId now that the exam exists.
  for (const a of attempts) a.examId = exam.id
  await db.attempt.createMany({ data: attempts })

  console.log(`Seeded ${attempts.length} attempts across 5 topics for guest ${GUEST}.`)

  // Produce the mastery rows through the EXISTING deterministic engine — the
  // twin never computes mastery itself, so the fixture must use the real one.
  const { recomputeTopicMastery } = await import('../src/lib/learning/mastery')
  // The engine reads through the app's @/lib/db client; point Prisma at the
  // same isolated URL the script was started with (the script's own client is
  // only used for the fixture rows above).
  const updated = await recomputeTopicMastery(GUEST)
  console.log(`recomputeTopicMastery updated ${updated.updated} rows (real engine).`)

  // Phase 2: the regression attempt arrives AFTER the band was persisted.
  const kinematicsPhase2 = attemptData({ 'qat-kinematics-1': 2, 'qat-kinematics-2': 2, 'qat-kinematics-3': 2, 'qat-kinematics-4': 2, 'qat-kinematics-5': 2 }, ['qat-kinematics-1', 'qat-kinematics-2', 'qat-kinematics-3', 'qat-kinematics-4', 'qat-kinematics-5'], new Date(tick()))
  kinematicsPhase2.examId = exam.id
  await db.attempt.create({ data: kinematicsPhase2 })
  const updated2 = await recomputeTopicMastery(GUEST)
  console.log(`Phase 2 recompute updated ${updated2.updated} rows (regression recorded).`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
