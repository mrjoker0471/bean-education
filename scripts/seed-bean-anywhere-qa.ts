// ─── BA-1 (BEAN Anywhere) QA fixture seed ────────────────────────────────────
// Inserts a SMALL, clearly-labelled QA exam with VERIFIED practice questions
// so the offline-resilient practice loop can be exercised end-to-end on an
// isolated disposable database. This is functional-QA tooling, NOT real
// content — every row is labelled and safe to delete:
//   DELETE FROM Exam WHERE slug = 'qa-anywhere-exam';  (children cascade)
//
//   DATABASE_URL="file:/tmp/ba1-qa.db" bun scripts/seed-bean-anywhere-qa.ts

import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  const existing = await db.exam.findUnique({ where: { slug: 'qa-anywhere-exam' } })
  if (existing) {
    console.log('qa-anywhere-exam already exists — nothing to do.')
    return
  }

  let category = await db.category.findUnique({ where: { slug: 'qa-anywhere' } })
  if (!category) {
    category = await db.category.create({
      data: {
        slug: 'qa-anywhere',
        name: 'QA Anywhere (functional testing)',
        description: 'QA fixture category for the BEAN Anywhere offline-resilience walkthrough. Not real content.',
      },
    })
  }

  const exam = await db.exam.create({
    data: {
      slug: 'qa-anywhere-exam',
      name: 'QA Anywhere Course (functional testing)',
      shortName: 'QA Anywhere',
      authority: 'BEAN QA',
      categorySlug: category.slug,
      description: 'Functional-testing fixture for the offline practice walkthrough. Contains no real exam content.',
      featured: false,
      status: 'CURRENT',
      syllabusStatus: 'UNVERIFIED',
      contentNote: 'QA fixture only — not real syllabus content. Safe to delete.',
      sourceRefs: null,
      stages: {
        create: {
          slug: 'core',
          name: 'Core paper',
          order: 0,
          paperNote: 'QA fixture stage.',
          subjects: {
            create: {
              slug: 'anywhere-subject',
              name: 'Anywhere subject',
              order: 0,
              icon: null,
              units: {
                create: {
                  slug: 'anywhere-unit',
                  name: 'Anywhere unit',
                  order: 0,
                  topics: {
                    create: {
                      slug: 'anywhere-topic',
                      name: 'Anywhere topic',
                      order: 0,
                      canonicalSlug: 'qa-anywhere:anywhere-topic',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  const stage = await db.stage.findFirst({ where: { examId: exam.id } })
  const subject = await db.subject.findFirst({ where: { stageId: stage!.id } })
  const unit = await db.unit.findFirst({ where: { subjectId: subject!.id } })
  const topic = await db.topic.findFirst({ where: { unitId: unit!.id } })

  const questionData = []
  for (let i = 1; i <= 6; i++) {
    questionData.push({
      id: `qba1-${i}`,
      examId: exam.id,
      stageId: stage!.id,
      subjectId: subject!.id,
      topicId: topic!.id,
      canonicalSlug: `qba1-${i}`,
      text: `QA Anywhere fixture question ${i}: which option is the fixture answer?`,
      optionsJson: JSON.stringify(['Fixture option A', 'Fixture option B', 'Fixture option C', 'Fixture option D']),
      correctIndex: (i - 1) % 4,
      explanation: 'QA fixture explanation — safe to delete.',
      verificationStatus: 'VERIFIED',
      difficulty: 'E',
      language: 'en',
      sourceType: 'ORIGINAL',
    })
  }
  await db.question.createMany({ data: questionData })

  console.log('Seeded BA-1 QA catalogue:')
  console.log(`  exam:  ${exam.slug} (${exam.id})`)
  console.log(`  topic: ${topic!.id}`)
  console.log('  questions: 6 VERIFIED fixtures (qba1-1..6)')
}

main()
  .catch(err => {
    console.error('Seed failed:', err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
