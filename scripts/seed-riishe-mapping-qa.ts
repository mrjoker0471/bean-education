// seed-riishe-mapping-qa.ts — clearly-labelled QA fixture seeder for the
// RIISHE Personal Learning Intelligence document mappings
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1).
//
// Purpose: produce genuine, reviewable browser evidence. Everything this
// script creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-rpli-exam';           (cascade removes children)
//   DELETE FROM StudyDocument WHERE guestId = 'qa-rpli-fixture-guest-01';
//   DELETE FROM DocumentTopicMapping WHERE guestId = 'qa-rpli-fixture-guest-01';
//   DELETE FROM Question WHERE topicId LIKE 'qa-rpli-%';
//
// What it creates:
//   • a small labelled exam catalogue (1 stage, 1 subject, 1 unit, 3 topics)
//     under the `qa-rpli` category — "QA fixture only — safe to delete",
//   • six VERIFIED bank questions on two topics (so the graph renders them
//     with an instrument; the third topic stays honestly not assessable),
//   • two QA READY study documents for the QA guest with real extracted page
//     text and a real analysisJson (analysed topics aligned with the
//     catalogue so the deterministic suggestion engine has honest input),
//   • NO mappings — every mapping seen in the browser evidence is recorded
//     through the real UI/API flows (suggest → confirm, owner-create, remap).
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'

const GUEST = 'qa-rpli-fixture-guest-01'
const EXAM_SLUG = 'qa-rpli-exam'
const NODE_PREFIX = `exam:${EXAM_SLUG}:foundation:science:matter`

const db = new PrismaClient()

const TOPICS = [
  { id: 'qa-rpli-topic-states', slug: 'states-of-matter', name: 'States of matter', order: 1 },
  { id: 'qa-rpli-topic-changes', slug: 'changes-of-state', name: 'Changes of state', order: 2 },
  { id: 'qa-rpli-topic-unassessed', slug: 'unassessed-area', name: 'Unassessed area (no instrument)', order: 3 },
]

async function main() {
  // Idempotent: clean any previous fixture round first.
  await db.documentTopicMapping.deleteMany({ where: { guestId: GUEST } })
  await db.studyDocument.deleteMany({ where: { guestId: GUEST } })
  await db.question.deleteMany({ where: { id: { startsWith: 'qa-rpli-q-' } } })
  await db.topic.deleteMany({ where: { id: { startsWith: 'qa-rpli-topic-' } } })
  await db.unit.deleteMany({ where: { id: 'qa-rpli-unit' } })
  await db.subject.deleteMany({ where: { id: 'qa-rpli-subject' } })
  await db.stage.deleteMany({ where: { id: 'qa-rpli-stage' } })
  await db.exam.deleteMany({ where: { slug: EXAM_SLUG } })
  await db.category.deleteMany({ where: { slug: 'qa-rpli' } })

  await db.category.create({
    data: { id: 'qa-rpli-cat', slug: 'qa-rpli', name: 'QA RPLI Fixture (functional testing)' },
  })
  await db.exam.create({
    data: {
      id: 'qa-rpli-exam-id',
      slug: EXAM_SLUG,
      name: 'QA RPLI Course (functional testing)',
      shortName: 'QAR',
      authority: 'Fixture Board',
      categorySlug: 'qa-rpli',
      description: 'QA fixture only — not real syllabus content. Safe to delete.',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content. Safe to delete.',
    },
  })
  await db.stage.create({ data: { id: 'qa-rpli-stage', examId: 'qa-rpli-exam-id', slug: 'foundation', name: 'Foundation stage', order: 1 } })
  await db.subject.create({ data: { id: 'qa-rpli-subject', stageId: 'qa-rpli-stage', slug: 'science', name: 'Science', order: 1 } })
  await db.unit.create({ data: { id: 'qa-rpli-unit', subjectId: 'qa-rpli-subject', slug: 'matter', name: 'Matter and materials', order: 1 } })
  for (const t of TOPICS) {
    await db.topic.create({ data: { id: t.id, unitId: 'qa-rpli-unit', slug: t.slug, name: t.name, order: t.order } })
  }

  const mkQuestion = (id: string, topicId: string, text: string) => ({
    id,
    examId: 'qa-rpli-exam-id',
    stageId: 'qa-rpli-stage',
    subjectId: 'qa-rpli-subject',
    topicId,
    canonicalSlug: id,
    text,
    optionsJson: JSON.stringify(['Solid', 'Liquid', 'Gas', 'Plasma']),
    correctIndex: 0,
    explanation: 'QA fixture explanation — safe to delete.',
    verificationStatus: 'VERIFIED',
  })
  await db.question.createMany({
    data: [
      mkQuestion('qa-rpli-q-s1', 'qa-rpli-topic-states', 'Which state of matter keeps its shape?'),
      mkQuestion('qa-rpli-q-s2', 'qa-rpli-topic-states', 'In which state are particles furthest apart?'),
      mkQuestion('qa-rpli-q-s3', 'qa-rpli-topic-states', 'Which state flows to fill its container?'),
      mkQuestion('qa-rpli-q-c1', 'qa-rpli-topic-changes', 'What is melting?'),
      mkQuestion('qa-rpli-q-c2', 'qa-rpli-topic-changes', 'What is condensation?'),
      mkQuestion('qa-rpli-q-c3', 'qa-rpli-topic-changes', 'What is sublimation?'),
    ],
  })

  const extraction1 = JSON.stringify([
    { page: 1, chars: 320, text: 'Chapter 1 — States of matter. Solids keep their shape; liquids flow; gases fill the whole container.', scanned: false },
    { page: 2, chars: 300, text: 'Particles in solids are packed tightly. In gases they are far apart and move freely.', scanned: false },
  ])
  const analysis1 = JSON.stringify({
    topics: [
      { id: 't1', name: 'States of matter', subtopics: ['Particles in solids', 'Particles in gases'], pages: [1, 2], pageVerified: true },
      { id: 't2', name: 'Particle behaviour summary', subtopics: ['Particles in gases'], pages: [2], pageVerified: true },
      { id: 't3', name: 'Refrigeration cycles and thermodynamic loops', subtopics: [], pages: [2], pageVerified: true },
    ],
  })
  await db.studyDocument.create({
    data: {
      id: 'qa-rpli-doc-1',
      guestId: GUEST,
      title: 'QA fixture — Matter workbook (part 1)',
      originalName: 'qa-matter-workbook.pdf',
      storedPath: 'db/uploads/qa-rpli-fixture-1.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024,
      pageCount: 2,
      status: 'READY',
      statusDetail: null,
      contentHash: 'qa-rpli-hash-doc-1-' + 'a'.repeat(43),
      examLabel: 'QA RPLI Course',
      subjectLabel: 'Science',
      topicLabel: 'States of matter',
      extractionJson: extraction1,
      analysisJson: analysis1,
    },
  })

  const extraction2 = JSON.stringify([
    { page: 1, chars: 300, text: 'Changes of state: melting, freezing, condensation and sublimation with worked examples.', scanned: false },
  ])
  const analysis2 = JSON.stringify({
    topics: [
      { id: 't1', name: 'Changes of state', subtopics: ['Melting and freezing'], pages: [1], pageVerified: true },
    ],
  })
  await db.studyDocument.create({
    data: {
      id: 'qa-rpli-doc-2',
      guestId: GUEST,
      title: 'QA fixture — Changes of state notes',
      originalName: 'qa-changes-notes.pdf',
      storedPath: 'db/uploads/qa-rpli-fixture-2.pdf',
      mimeType: 'application/pdf',
      fileSize: 2048,
      pageCount: 1,
      status: 'READY',
      statusDetail: null,
      contentHash: 'qa-rpli-hash-doc-2-' + 'b'.repeat(43),
      examLabel: 'QA RPLI Course',
      subjectLabel: 'Science',
      topicLabel: 'Changes of state',
      extractionJson: extraction2,
      analysisJson: analysis2,
    },
  })

  console.log('QA RPLI fixtures seeded:')
  console.log(`  guest      ${GUEST}`)
  console.log(`  exam       ${EXAM_SLUG} (3 topics, 6 verified questions)`)
  console.log(`  documents  qa-rpli-doc-1, qa-rpli-doc-2 (READY, real analysis)`)
  console.log(`  node ids   ${NODE_PREFIX}:states-of-matter etc.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
