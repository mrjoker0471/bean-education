// seed-learning-graph-qa.ts — clearly-labelled QA fixture seeder for the
// Learning Intelligence Graph knowledge map (LEARNING-INTELLIGENCE-FOUNDATION-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED THROWAWAY
// database (never the developer or production DB). Everything this script
// creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-graph-exam';  (cascade removes children)
//   DELETE FROM TopicMastery WHERE guestId = 'qa-graph-fixture-guest-01';  etc.
//
// What it creates:
//   • a small labelled exam catalogue (2 stages, 3 subjects, 4 units, 6 topics)
//     under the `qa-graph` category — "QA fixture only — safe to delete",
//   • one QA guest (`qa-graph-fixture-guest-01`) with REAL submitted attempts:
//       - a STRONG topic (6 distinct correct answers),
//       - a THIN topic (3 distinct correct → INSUFFICIENT_EVIDENCE),
//       - a WEAK topic (6 distinct, latest attempt re-answers 3 wrongly → LEARNING),
//       - three untouched topics (NOT_ASSESSED),
//       - a 214-attempt evidence topic (visually proves pagination safety),
//       - one RIISHE document attempt with two free-text labels (unmapped
//         document-learning activity, shown with provenance — never curriculum),
//   • spaced-revision rows created THROUGH the existing ladder helper
//     (the strong topic ends due-tomorrow; the weak topic ends overdue),
//   • a repeat-gap MistakeRecord through the existing ledger shape.
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/qa-graph.db" bunx prisma db push --skip-generate
//   DATABASE_URL="file:/tmp/qa-graph.db" bun scripts/seed-learning-graph-qa.ts
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'

const GUEST = 'qa-graph-fixture-guest-01'
const T0 = new Date('2026-12-01T05:00:00.000Z')
const SENTINELS = 214

const db = new PrismaClient()

const CATALOGUE = {
  category: { slug: 'qa-graph', name: 'QA Graph Fixture (functional testing)' },
  exam: {
    slug: 'qa-graph-exam',
    name: 'QA Graph Course (functional testing)',
    shortName: 'QAG',
    contentNote: 'QA fixture only — not real syllabus content. Safe to delete.',
  },
  stages: [
    { slug: 'foundation', name: 'Foundation stage', order: 1 },
    { slug: 'advanced', name: 'Advanced stage', order: 2 },
  ],
  subjects: [
    { slug: 'mathematics', name: 'Mathematics', stage: 'foundation', order: 1 },
    { slug: 'physics', name: 'Physics', stage: 'foundation', order: 2 },
    { slug: 'chemistry', name: 'Chemistry', stage: 'advanced', order: 1 },
  ],
  units: [
    { slug: 'algebra', name: 'Algebra', subject: 'mathematics', order: 1 },
    { slug: 'geometry', name: 'Geometry', subject: 'mathematics', order: 2 },
    { slug: 'mechanics', name: 'Mechanics', subject: 'physics', order: 1 },
    { slug: 'organic', name: 'Organic chemistry', subject: 'chemistry', order: 1 },
  ],
  topics: [
    { slug: 'linear-equations', name: 'Linear equations', unit: 'algebra', order: 1 },
    { slug: 'quadratic-equations', name: 'Quadratic equations', unit: 'algebra', order: 2 },
    { slug: 'circles', name: 'Circles', unit: 'geometry', order: 1 },
    { slug: 'kinematics', name: 'Kinematics', unit: 'mechanics', order: 1 },
    { slug: 'newtons-laws', name: "Newton's laws", unit: 'mechanics', order: 2 },
    { slug: 'isomers', name: 'Isomers', unit: 'organic', order: 1 },
  ],
}

async function seedCatalogue() {
  await db.category.upsert({
    where: { slug: CATALOGUE.category.slug },
    create: { id: `cat_${CATALOGUE.category.slug}`, ...CATALOGUE.category, description: 'Clearly-labelled QA fixture — safe to delete.' },
    update: {},
  })
  const exam = await db.exam.upsert({
    where: { slug: CATALOGUE.exam.slug },
    create: {
      id: `exam_${CATALOGUE.exam.slug}`,
      ...CATALOGUE.exam,
      authority: 'QA Fixture Board',
      categorySlug: CATALOGUE.category.slug,
      description: 'Clearly-labelled QA fixture for the Learning Intelligence Graph. Safe to delete.',
      syllabusStatus: 'PARTIAL',
      status: 'CURRENT',
    },
    update: {},
  })
  const stageIds = new Map<string, string>()
  for (const st of CATALOGUE.stages) {
    const id = `st_qag_${st.slug}`
    await db.stage.upsert({ where: { examId_slug: { examId: exam.id, slug: st.slug } }, create: { id, examId: exam.id, ...st }, update: {} })
    stageIds.set(st.slug, id)
  }
  const subjectIds = new Map<string, string>()
  for (const su of CATALOGUE.subjects) {
    const id = `su_qag_${su.slug}`
    await db.subject.upsert({ where: { stageId_slug: { stageId: stageIds.get(su.stage)!, slug: su.slug } }, create: { id, stageId: stageIds.get(su.stage)!, slug: su.slug, name: su.name, order: su.order }, update: {} })
    subjectIds.set(su.slug, id)
  }
  const unitIds = new Map<string, string>()
  for (const u of CATALOGUE.units) {
    const id = `un_qag_${u.slug}`
    await db.unit.upsert({ where: { subjectId_slug: { subjectId: subjectIds.get(u.subject)!, slug: u.slug } }, create: { id, subjectId: subjectIds.get(u.subject)!, slug: u.slug, name: u.name, order: u.order }, update: {} })
    unitIds.set(u.slug, id)
  }
  const topicIds = new Map<string, string>()
  for (const t of CATALOGUE.topics) {
    const id = `to_qag_${t.slug.replace(/-/g, '_')}`
    await db.topic.upsert({ where: { unitId_slug: { unitId: unitIds.get(t.unit)!, slug: t.slug } }, create: { id, unitId: unitIds.get(t.unit)!, slug: t.slug, name: t.name, order: t.order }, update: {} })
    topicIds.set(t.slug, id)
  }
  return { exam, topicIds }
}

async function main() {
  const { exam, topicIds } = await seedCatalogue()

  const tStrong = topicIds.get('linear-equations')!
  const tThin = topicIds.get('circles')!
  const tWeak = topicIds.get('kinematics')!
  const tVolume = topicIds.get('quadratic-equations')!

  const stageId = (await db.stage.findFirst({ where: { examId: exam.id }, select: { id: true } }))!.id
  const unitByTopic = new Map(CATALOGUE.topics.map(t => [t.slug, t.unit]))
  const subjectByUnit = new Map(CATALOGUE.units.map(u => [u.slug, u.subject]))

  const subjectIdOf = (topicSlug: string) => {
    const unit = unitByTopic.get(topicSlug)!
    const subject = subjectByUnit.get(unit)!
    return (db as unknown as { _qag?: unknown }) && undefined, subject
  }

  // VERIFIED questions per role.
  const questionData: Parameters<typeof db.question.createMany>[0]['data'] = []
  const mk = (id: string, topicSlug: string) => {
    const unit = unitByTopic.get(topicSlug)!
    const subjectSlug = subjectByUnit.get(unit)!
    const subject = CATALOGUE.subjects.find(s => s.slug === subjectSlug)!
    return {
      id,
      examId: exam.id,
      stageId,
      subjectId: `su_qag_${subjectSlug}`,
      topicId: topicIds.get(topicSlug)!,
      canonicalSlug: id,
      text: `QA fixture question ${id}?`,
      optionsJson: JSON.stringify(['Option A', 'Option B', 'Option C', 'Option D']),
      correctIndex: 0,
      explanation: 'QA fixture — safe to delete.',
      verificationStatus: 'VERIFIED',
      difficulty: 'E',
      language: 'en',
      sourceType: 'ORIGINAL',
    }
  }
  void subjectIdOf
  for (const slug of ['linear-equations', 'circles', 'kinematics', 'quadratic-equations']) {
    for (let i = 1; i <= 6; i++) questionData.push(mk(`qg-${slug}-${i}`, slug))
  }
  for (let i = 1; i <= SENTINELS; i++) questionData.push(mk(`qg-vol-${i}`, 'quadratic-equations'))
  await db.question.createMany({ data: questionData })

  let attemptNo = 0
  const attempt = (data: {
    answers: Record<string, number>
    questionIds: string[]
    perTopic?: Record<string, { name: string; correct: number; total: number }>
    source?: string
  }) => {
    attemptNo += 1
    const startedAt = new Date(T0.getTime() + attemptNo * 7 * 60_000)
    return {
      id: `qa-ga-${String(attemptNo).padStart(4, '0')}`,
      guestId: GUEST,
      examId: data.source === 'RIISHE' ? null : exam.id,
      examLabel: data.source === 'RIISHE' ? 'Riishe AI' : exam.name,
      title: data.source === 'RIISHE' ? 'Document practice — QA fixture' : `QA fixture set ${attemptNo}`,
      configJson: JSON.stringify({ count: data.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
      questionIdsJson: JSON.stringify(data.questionIds),
      answersJson: JSON.stringify(data.answers),
      perTopicJson: data.perTopic ? JSON.stringify(data.perTopic) : null,
      status: 'SUBMITTED',
      score: Object.values(data.answers).filter(a => a === 0).length,
      maxScore: data.questionIds.length,
      source: data.source ?? 'BANK',
      startedAt,
      submittedAt: new Date(startedAt.getTime() + 120_000),
    }
  }

  const attempts: ReturnType<typeof attempt>[] = []
  // STRONG: 6 distinct correct across two sets.
  attempts.push(attempt({ answers: { 'qg-linear-equations-1': 0, 'qg-linear-equations-2': 0, 'qg-linear-equations-3': 0 }, questionIds: ['qg-linear-equations-1', 'qg-linear-equations-2', 'qg-linear-equations-3'] }))
  attempts.push(attempt({ answers: { 'qg-linear-equations-4': 0, 'qg-linear-equations-5': 0, 'qg-linear-equations-6': 0 }, questionIds: ['qg-linear-equations-4', 'qg-linear-equations-5', 'qg-linear-equations-6'] }))
  // THIN: 3 distinct correct → INSUFFICIENT_EVIDENCE.
  attempts.push(attempt({ answers: { 'qg-circles-1': 0, 'qg-circles-2': 0, 'qg-circles-3': 0 }, questionIds: ['qg-circles-1', 'qg-circles-2', 'qg-circles-3'] }))
  // WEAK: 6 correct first, then 3 wrong latest → LEARNING + repeat-gap material.
  attempts.push(attempt({ answers: Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => [`qg-kinematics-${i}`, 0])), questionIds: [1, 2, 3, 4, 5, 6].map(i => `qg-kinematics-${i}`) }))
  attempts.push(attempt({ answers: { 'qg-kinematics-1': 2, 'qg-kinematics-2': 2, 'qg-kinematics-3': 2 }, questionIds: ['qg-kinematics-1', 'qg-kinematics-2', 'qg-kinematics-3'] }))
  // VOLUME: 214 distinct single-question sets (pagination-safe evidence).
  for (let i = 1; i <= SENTINELS; i++) attempts.push(attempt({ answers: { [`qg-vol-${i}`]: 0 }, questionIds: [`qg-vol-${i}`] }))
  // RIISHE document attempt with unmapped free-text labels.
  attempts.push(attempt({
    source: 'RIISHE',
    answers: {},
    questionIds: [],
    perTopic: { 't:Photosynthesis basics': { name: 'Photosynthesis basics', correct: 4, total: 5 }, 't:World War II timeline': { name: 'World War II timeline', correct: 2, total: 4 } },
  }))
  await db.attempt.createMany({ data: attempts })

  // Derive the real Phase 3B rows with the existing engine (production semantics).
  const { recomputeTopicMastery } = await import('../src/lib/learning/mastery')
  await recomputeTopicMastery(GUEST)

  // Revision rows through the existing ladder helper.
  const { applyRevisionOutcome } = await import('../src/lib/learning/revision')
  const masteryRows = await db.topicMastery.findMany({ where: { guestId: GUEST }, select: { topicId: true, topicName: true, examLabel: true } })
  const strongRow = masteryRows.find(r => r.topicId === tStrong)
  const weakRow = masteryRows.find(r => r.topicId === tWeak)
  const reviewOf = (r: { topicId: string; topicName: string; examLabel: string | null }, accuracy: number, answeredCount: number) =>
    applyRevisionOutcome({
      guestId: GUEST,
      topicId: r.topicId,
      topicName: r.topicName,
      examLabel: r.examLabel,
      accuracy,
      answeredCount,
      attemptedAt: new Date(),
      misconception: accuracy < 60,
    })
  if (strongRow) await reviewOf(strongRow, 90, 3)
  if (weakRow) await reviewOf(weakRow, 50, 6)
  if (strongRow) await reviewOf(strongRow, 92, 6)

  // Repeat-gap mistake through the existing ledger shape.
  await db.mistakeRecord.create({
    data: {
      guestId: GUEST,
      topicId: tWeak,
      topicName: 'Kinematics',
      attemptId: 'qa-ga-0004',
      questionId: 'qg-kinematics-1',
      source: 'BANK',
      chosenIndex: 2,
      correctIndex: 0,
      category: 'REPEAT_GAP',
      categoryReason: 'QA fixture: prior miss on the same question',
      snapshotJson: JSON.stringify({
        text: 'QA fixture — a projectile launched at 45° reaches its maximum range when air resistance is ignored. Which change increases the range most?',
        options: ['Doubling the launch speed', 'Halving the launch angle', 'Tripling the mass', 'Lowering the launch height'],
        explanation: 'QA fixture — safe to delete.',
      }),
    },
  })

  const counts = {
    attempts: await db.attempt.count({ where: { guestId: GUEST } }),
    mastery: await db.topicMastery.count({ where: { guestId: GUEST } }),
    revision: await db.revisionScheduleItem.count({ where: { guestId: GUEST } }),
    mistakes: await db.mistakeRecord.count({ where: { guestId: GUEST } }),
  }
  console.log(`QA graph fixture ready for guest "${GUEST}" (exam slug ${exam.slug}) — labelled QA data, safe to delete:`, counts)
}

main()
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
