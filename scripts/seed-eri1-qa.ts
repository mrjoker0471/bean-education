// seed-eri1-qa.ts — clearly-labelled QA fixture seeder for Education Research
// Intelligence 1 (ERI-1).
//
// Purpose: produce genuine, reviewable browser evidence on an ISOLATED
// THROWAWAY database (never the developer or production DB). Everything this
// script creates is labelled QA fixture data and is safe to delete:
//
//   DELETE FROM Exam WHERE slug = 'qa-research-exam';  (cascade removes children)
//   DELETE FROM AcademicCourse WHERE slug = 'qa-research-course';
//   DELETE FROM TopicMastery WHERE guestId LIKE 'eri1-%';
//   DELETE FROM AcademicTopicMastery WHERE guestId LIKE 'eri1-%';
//   DELETE FROM ConsentRecord WHERE studentId LIKE 'student-eri1-%';
//   DELETE FROM ResearchAuditEvent WHERE actorId LIKE 'student-eri1-%';
//   DELETE FROM Student WHERE id LIKE 'student-eri1-%';
//
// What it creates:
//   • a small labelled exam catalogue (1 category, 1 exam, 1 stage, 1 subject,
//     2 units, 2 topics) under the `qa-research` category plus a small labelled
//     academic course (1 semester, 1 paper, 1 unit, 1 topic) — "QA fixture
//     only — safe to delete",
//   • research-consented learners A–D (four, deliberately BELOW the research
//     floor of 5 so the admin walkthrough can first capture the honest
//     whole-question SUPPRESSED state), each with claim-linked exam + academic
//     mastery rows,
//   • the walkthrough learner Q (signed in during the walkthrough, grants the
//     research purpose live in the browser → the population reaches 5 and the
//     next computation publishes),
//   • learner F: evidence-bearing but NOT research-consented (excluded —
//     visible in the published numbers),
//   • learner TIS: classroom-consented ONLY (cross-purpose exclusion proof —
//     never contributes to research),
//   • learner G: unconsented, evidence on a DANGLING topic id (never resolves,
//     never enters anything),
//   • learner A carries one extra exam row whose activity anchor falls in a
//     different week, so RQ3 shows one SUPPRESSED week point (cohort 1 < 5),
//   • an ADMIN walkthrough account (role ADMIN — the governed research
//     audience) with no consent and no evidence.
//
// All accounts share the demo password `bean-eri1-demo` (clearly a QA fixture;
// the DB is disposable). Mastery rows are created exactly as the deterministic
// engine materializes them (status/accuracy/evidenceQuestions fields), with
// activity anchors placed inside the current 12-week window so the RQ3 weeks
// publish regardless of when the walkthrough runs.
//
// Usage (isolated DB only):
//   DATABASE_URL="file:/tmp/eri1-qa.db" bunx prisma migrate deploy
//   DATABASE_URL="file:/tmp/eri1-qa.db" bun scripts/seed-eri1-qa.ts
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

const DEMO_PASSWORD = 'bean-eri1-demo'
const db = new PrismaClient()

const RESEARCH_PURPOSE = 'RESEARCH_LEARNING_EVIDENCE_SHARE'
const TIS_PURPOSE = 'CLASSROOM_LEARNING_EVIDENCE_SHARE'

const weeksAgo = (n: number) => new Date(Date.now() - n * 7 * 86_400_000)

async function main() {
  const passwordHash = await hashPassword(DEMO_PASSWORD)

  // ── Labelled exam catalogue ────────────────────────────────────────────────
  const category = await db.category.create({
    data: { slug: 'qa-research', name: 'QA Research Fixture (functional testing)' },
  })
  const exam = await db.exam.create({
    data: {
      slug: 'qa-research-exam',
      name: 'QA Research Course (functional testing)',
      authority: 'QA Fixture Board',
      description: 'QA fixture only — safe to delete.',
      syllabusStatus: 'VERIFIED',
      categorySlug: category.slug,
    },
  })
  const stage = await db.stage.create({ data: { examId: exam.id, slug: 'foundation', name: 'Foundation' } })
  const subject = await db.subject.create({ data: { stageId: stage.id, slug: 'general', name: 'General Studies' } })
  const unitA = await db.unit.create({ data: { subjectId: subject.id, slug: 'unit-one', name: 'Unit One' } })
  const unitB = await db.unit.create({ data: { subjectId: subject.id, slug: 'unit-two', name: 'Unit Two' } })
  const topicOne = await db.topic.create({ data: { unitId: unitA.id, slug: 'qa-topic-one', name: 'QA Topic One' } })
  const topicTwo = await db.topic.create({ data: { unitId: unitB.id, slug: 'qa-topic-two', name: 'QA Topic Two' } })

  // ── Labelled academic catalogue ────────────────────────────────────────────
  const course = await db.academicCourse.create({
    data: { slug: 'qa-research-course', title: 'QA Research Course (functional testing)', ownerId: 'owner-eri1-fixture' },
  })
  const semester = await db.academicSemester.create({ data: { courseId: course.id, semesterNumber: 1 } })
  const paper = await db.academicPaper.create({
    data: { semesterId: semester.id, title: 'QA Research Paper', durationMin: 60, totalQuestions: 20 },
  })
  const acadUnit = await db.academicUnit.create({ data: { paperId: paper.id, order: 1, title: 'QA Academic Unit' } })
  const acadTopic = await db.academicTopic.create({ data: { unitId: acadUnit.id, order: 1, title: 'QA Academic Topic' } })

  // ── Learners (all QA fixtures) ─────────────────────────────────────────────
  const learners: Array<{ key: string; displayName: string; role?: string }> = [
    { key: 'a', displayName: 'QA Learner A' },
    { key: 'b', displayName: 'QA Learner B' },
    { key: 'c', displayName: 'QA Learner C' },
    { key: 'd', displayName: 'QA Learner D' },
    { key: 'q', displayName: 'QA Walkthrough Learner' },
    { key: 'f', displayName: 'QA Learner F (not research-consented)' },
    { key: 'tis', displayName: 'QA Learner TIS (classroom consent only)' },
    { key: 'g', displayName: 'QA Learner G (unconsented)' },
    { key: 'admin', displayName: 'QA Research Admin', role: 'ADMIN' },
  ]
  const sid: Record<string, string> = {}
  for (const l of learners) {
    const s = await db.student.create({
      data: {
        email: `eri1-${l.key}@qa-fixture.invalid`,
        displayName: l.displayName,
        ageBand: 'ADULT_18_PLUS',
        role: l.role ?? 'STUDENT',
        passwordHash,
      },
    })
    sid[l.key] = s.id
  }

  // Research consent: A–D only (below the floor of 5 — the walkthrough grants Q's consent live).
  for (const key of ['a', 'b', 'c', 'd']) {
    await db.consentRecord.create({ data: { studentId: sid[key], purpose: RESEARCH_PURPOSE, granted: true } })
  }
  // Cross-purpose consent for the TIS learner — must NEVER imply research consent.
  await db.consentRecord.create({ data: { studentId: sid['tis'], purpose: TIS_PURPOSE, granted: true } })

  // Pre-accept the current draft legal versions for every fixture account so
  // the legal-acceptance gate does not block the walkthrough views (the gate
  // is real product behavior for accounts without an acceptance record).
  const termsVersion = process.env.BEAN_TERMS_VERSION?.trim() || '2026-11-23-draft.1'
  const privacyVersion = process.env.BEAN_PRIVACY_VERSION?.trim() || '2026-11-23-draft.1'
  for (const key of Object.keys(sid)) {
    await db.legalAcceptance.create({ data: { studentId: sid[key], document: 'TERMS', version: termsVersion } })
    await db.legalAcceptance.create({ data: { studentId: sid[key], document: 'PRIVACY', version: privacyVersion } })
  }

  // ── Claim-linked mastery rows (exactly as the deterministic engine stores them) ──
  const examStatuses: Record<string, string> = { a: 'LEARNING', b: 'DEVELOPING', c: 'STRONG', d: 'NEEDS_REVISION', q: 'DEVELOPING', f: 'STRONG', tis: 'STRONG' }
  const examEvidence: Record<string, number> = { a: 12, b: 9, c: 14, d: 7, q: 8, f: 11, tis: 10 }
  const examCorrect: Record<string, number> = { a: 8, b: 6, c: 12, d: 4, q: 6, f: 10, tis: 9 }
  // Exam activity: 3 weeks ago for everyone (A–D + Q reach the floor once Q consents).
  for (const key of Object.keys(examStatuses)) {
    await db.topicMastery.create({
      data: {
        guestId: `eri1-guest-${key}`,
        studentId: sid[key],
        topicId: topicOne.id,
        topicName: 'QA Topic One',
        examLabel: exam.name,
        status: examStatuses[key],
        accuracy: Math.round((examCorrect[key] / examEvidence[key]) * 100),
        evidenceQuestions: examEvidence[key],
        attemptCount: examEvidence[key],
        correctDistinct: examCorrect[key],
        lastActivityAt: weeksAgo(3),
        computedAt: weeksAgo(3),
      },
    })
  }
  // Learner A's second exam row in a DIFFERENT week (1 week ago) → an RQ3 week
  // with a cohort of 1 → honestly SUPPRESSED week point.
  await db.topicMastery.create({
    data: {
      guestId: 'eri1-guest-a',
      studentId: sid['a'],
      topicId: topicTwo.id,
      topicName: 'QA Topic Two',
      examLabel: exam.name,
      status: 'LEARNING',
      accuracy: 60,
      evidenceQuestions: 6,
      attemptCount: 6,
      correctDistinct: 4,
      lastActivityAt: weeksAgo(1),
      computedAt: weeksAgo(1),
    },
  })
  // Academic rows for A–D + Q + F (F unconsented — excluded from every figure).
  const acadStatuses: Record<string, string> = { a: 'DEVELOPING', b: 'STRONG', c: 'LEARNING', d: 'STRONG', q: 'LEARNING', f: 'NEEDS_REVISION' }
  for (const key of Object.keys(acadStatuses)) {
    await db.academicTopicMastery.create({
      data: {
        guestId: `eri1-guest-${key}`,
        studentId: sid[key],
        academicTopicId: acadTopic.id,
        topicName: 'QA Academic Topic',
        courseLabel: course.title,
        status: acadStatuses[key],
        accuracy: key === 'f' ? 40 : 70,
        evidenceQuestions: 8,
        attemptCount: 8,
        correctDistinct: key === 'f' ? 3 : 6,
        lastActivityAt: weeksAgo(1),
        computedAt: weeksAgo(1),
      },
    })
  }
  // Learner G: unconsented evidence on a dangling topic id (never resolves).
  await db.topicMastery.create({
    data: {
      guestId: 'eri1-guest-g',
      studentId: sid['g'],
      topicId: 'eri1-dangling-topic-ref',
      topicName: 'Dangling QA topic',
      status: 'STRONG',
      accuracy: 90,
      evidenceQuestions: 10,
      attemptCount: 10,
      correctDistinct: 9,
      lastActivityAt: weeksAgo(2),
      computedAt: weeksAgo(2),
    },
  })

  console.log(
    JSON.stringify(
      {
        seeded: 'ERI-1 QA fixtures (disposable)',
        learners: Object.fromEntries(Object.keys(sid).map(k => [k, sid[k]])),
        examArea: 'QA Research Fixture (functional testing)',
        academicArea: 'QA Research Course (functional testing)',
        researchConsented: ['a', 'b', 'c', 'd'],
        belowFloorByDesign: 4,
        note: 'Learner Q grants research consent during the walkthrough (population 4 → 5).',
      },
      null,
      2,
    ),
  )
}

main()
  .catch(e => {
    console.error('SEED FAILED', e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
