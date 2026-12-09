// seed-caew1-qa.ts — clearly-labelled QA fixture seeder for Coordinated AI
// Education Workforce 1 (CAEW-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED
// THROWAWAY database (never the developer or production DB). Everything this
// script creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-workforce-exam';  (cascade removes children)
//   DELETE FROM Attempt WHERE guestId LIKE 'caew1-%';
//   DELETE FROM TopicMastery WHERE guestId LIKE 'caew1-%';
//   DELETE FROM WorkforceStudyReview WHERE guestId LIKE 'caew1-%';
//   DELETE FROM WorkforceAuditEvent WHERE actorId LIKE 'caew1-%' OR actorId LIKE 'student-caew1-%';
//   DELETE FROM Student WHERE id LIKE 'student-caew1-%';
//
// What it creates:
//   • a small labelled exam catalogue (1 category, 1 exam, 1 stage, 1 subject,
//     1 unit, 3 topics with verified question banks) under the `qa-workforce`
//     category — "QA fixture only — safe to delete",
//   • the WALKTHROUGH LEARNER (signed in during the walkthrough): real submitted
//     attempts so one topic lands STRONG (6 distinct correct), one lands
//     INSUFFICIENT_EVIDENCE (3 distinct), one stays NOT_ASSESSED — the honest
//     mix the workforce conference is designed to advise over,
//   • an EMPTY learner (zero attempts) for the honest abstention evidence,
//   • a SECOND ACCOUNT (no evidence) used to prove the claimed-by-another 403
//     and the strict owner-scoping in the API checks.
//
// All accounts share the demo password `bean-caew1-demo` (clearly a QA
// fixture; the DB is disposable). Legal acceptances are pre-created for the
// current draft versions so the walkthrough accounts behave like real
// signed-in accounts (the documented ERI-1 walkthrough discovery).
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/caew1-qa.db" bunx prisma migrate deploy
//   DATABASE_URL="file:/tmp/caew1-qa.db" bun scripts/seed-caew1-qa.ts
//
// No real-user data is touched; nothing here runs in production.

import { PrismaClient } from '@prisma/client'
import { randomBytes, scrypt as scryptCb } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options?: { N?: number; r?: number; p?: number },
) => Promise<Buffer>

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derived = await scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`
}

const DEMO_PASSWORD = 'bean-caew1-demo'
const db = new PrismaClient()

const TERMS_VERSION = process.env.BEAN_TERMS_VERSION?.trim() || '2026-11-23-draft.1'
const PRIVACY_VERSION = process.env.BEAN_PRIVACY_VERSION?.trim() || '2026-11-23-draft.1'

async function createStudent(email: string, displayName: string, role = 'STUDENT'): Promise<string> {
  const s = await db.student.create({
    data: { email, displayName, passwordHash: await hashPassword(DEMO_PASSWORD), role, ageBand: 'ADULT_18_PLUS', onboardedAt: new Date() },
  })
  await db.legalAcceptance.create({ data: { studentId: s.id, document: 'TERMS', version: TERMS_VERSION } })
  await db.legalAcceptance.create({ data: { studentId: s.id, document: 'PRIVACY', version: PRIVACY_VERSION } })
  return s.id
}

async function main() {
  // ── Labelled exam catalogue ────────────────────────────────────────────────
  const category = await db.category.create({
    data: { id: 'cat-caew1-qa', slug: 'qa-workforce', name: 'QA Workforce fixture (safe to delete)' },
  })
  const exam = await db.exam.create({
    data: {
      id: 'exam-caew1-qa',
      slug: 'qa-workforce-exam',
      name: 'QA Workforce Exam',
      shortName: 'QWF',
      authority: 'QA Fixture Board',
      categorySlug: category.slug,
      description: 'QA fixture only — safe to delete. Not real syllabus content.',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — safe to delete.',
    },
  })
  const stage = await db.stage.create({ data: { id: 'stage-caew1-qa', examId: exam.id, slug: 'main', name: 'Main (QA fixture)', order: 1 } })
  const subject = await db.subject.create({ data: { id: 'subject-caew1-qa', stageId: stage.id, slug: 'science', name: 'Science (QA fixture)', order: 1 } })
  const unit = await db.unit.create({ data: { id: 'unit-caew1-qa', subjectId: subject.id, slug: 'everyday-physics', name: 'Everyday Physics (QA fixture)', order: 1 } })
  const topics = [
    { id: 'topic-caew1-strong', slug: 'circuits-basics', name: 'Circuit basics (QA fixture)', order: 1 },
    { id: 'topic-caew1-thin', slug: 'heat-transfer', name: 'Heat transfer (QA fixture)', order: 2 },
    { id: 'topic-caew1-empty', slug: 'sound-waves', name: 'Sound waves (QA fixture)', order: 3 },
  ]
  for (const t of topics) {
    await db.topic.create({ data: { id: t.id, unitId: unit.id, slug: t.slug, name: t.name, order: t.order } })
  }

  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  const mkQuestion = (id: string, topicId: string, n: number) => ({
    id,
    examId: exam.id,
    stageId: stage.id,
    subjectId: subject.id,
    topicId,
    canonicalSlug: id,
    text: `QA fixture question ${n} — safe to delete?`,
    optionsJson: JSON.stringify(['Option A (QA)', 'Option B (QA)', 'Option C (QA)', 'Option D (QA)']),
    correctIndex: 0,
    explanation: 'QA fixture explanation.',
    verificationStatus: 'VERIFIED',
  })
  for (const t of topics) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t.id}-${i}`, t.id, i))
  }
  await db.question.createMany({ data: questionData })

  // ── Accounts ───────────────────────────────────────────────────────────────
  const learnerId = await createStudent('caew1-q@qa-fixture.invalid', 'CAEW1 Walkthrough Learner')
  await createStudent('caew1-empty@qa-fixture.invalid', 'CAEW1 Empty Learner')
  await createStudent('caew1-other@qa-fixture.invalid', 'CAEW1 Second Account')

  // ── Walkthrough learner's real evidence (attempts, exactly as the app writes) ──
  // circuits-basics: 6 distinct correct → STRONG (DEMONSTRATED).
  // heat-transfer: 3 distinct correct → INSUFFICIENT_EVIDENCE (floor 5).
  // sound-waves: no evidence → NOT_ASSESSED.
  const T0 = Date.now() - 6 * 86_400_000
  let attemptNo = 0
  const attempt = async (questionIds: string[], answers: Record<string, number>) => {
    attemptNo++
    const startedAt = new Date(T0 + attemptNo * 30 * 60_000)
    await db.attempt.create({
      data: {
        id: `att-caew1-qa-${attemptNo}`,
        guestId: 'caew1-walkthrough-guest',
        studentId: learnerId,
        examId: exam.id,
        examLabel: exam.name,
        title: `QA fixture attempt ${attemptNo} (safe to delete)`,
        configJson: JSON.stringify({ count: questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
        questionIdsJson: JSON.stringify(questionIds),
        answersJson: JSON.stringify(answers),
        perTopicJson: null,
        status: 'SUBMITTED',
        score: Object.values(answers).filter(a => a === 0).length,
        maxScore: questionIds.length,
        source: 'BANK',
        startedAt,
        submittedAt: new Date(startedAt.getTime() + 5 * 60_000),
      },
    })
  }
  await attempt(['q-topic-caew1-strong-1', 'q-topic-caew1-strong-2', 'q-topic-caew1-strong-3'], { 'q-topic-caew1-strong-1': 0, 'q-topic-caew1-strong-2': 0, 'q-topic-caew1-strong-3': 0 })
  await attempt(['q-topic-caew1-strong-4', 'q-topic-caew1-strong-5', 'q-topic-caew1-strong-6'], { 'q-topic-caew1-strong-4': 0, 'q-topic-caew1-strong-5': 0, 'q-topic-caew1-strong-6': 0 })
  await attempt(['q-topic-caew1-thin-1', 'q-topic-caew1-thin-2', 'q-topic-caew1-thin-3'], { 'q-topic-caew1-thin-1': 0, 'q-topic-caew1-thin-2': 0, 'q-topic-caew1-thin-3': 0 })

  console.log('CAEW-1 QA fixtures seeded (labelled, disposable):')
  console.log(`  exam ${exam.slug} · 3 topics · 18 verified questions`)
  console.log(`  walkthrough learner caew1-q@qa-fixture.invalid (6+3 distinct evidence)`)
  console.log(`  empty learner caew1-empty@qa-fixture.invalid (zero evidence)`)
  console.log(`  second account caew1-other@qa-fixture.invalid (no evidence)`)
  console.log(`  demo password: ${DEMO_PASSWORD}`)
}

main()
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
