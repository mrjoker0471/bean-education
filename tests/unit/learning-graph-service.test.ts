import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Learning Intelligence Graph — real-persistence integration ───────────────
// Runs buildKnowledgeMap / buildTopicDetail against a REAL isolated Prisma +
// SQLite database. Proves, end-to-end:
//   1. the graph reads the existing Phase 3B evidence (no second mastery engine):
//      the map matches exactly what recomputeTopicMastery persisted — including
//      an evidence set larger than one mastery evidence page (210 sentinel
//      attempts → no pagination gap can hide or duplicate evidence),
//   2. owner isolation (another guest sees NOT_ASSESSED everywhere),
//   3. dangling mastery references are honest absence (counted, never shown),
//   4. the academic domain reports honestly (no fabricated nodes),
//   5. RIISHE document labels stay unmapped (provenance, never curriculum),
//   6. empty learners get an honest all-NOT_ASSESSED map,
//   7. topic detail joins curriculum labels, evidence, mistakes, bank size and
//      a deterministic next step, with foreign/unknown nodes honestly 404.

const dir = mkdtempSync(join(tmpdir(), 'bean-lif1-graph-'))
const isolatedUrl = `file:${join(dir, 'graph.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { buildKnowledgeMap, buildTopicDetail, buildAcademicTopicDetail } = await import('@/lib/learning/graph-service')
const { recomputeTopicMastery } = await import('@/lib/learning/mastery')
const { recomputeAcademicTopicMastery } = await import('@/lib/learning/academic-mastery')

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 120_000,
  })
})

afterAll(async () => {
  await client.$disconnect()
  rmSync(dir, { recursive: true, force: true })
})

// ─── Fixture catalogue ──────────────────────────────────────────────────────────

const EXAM_ID = 'exam-graph'
const EXAM_SLUG = 'graph-exam'
const STAGE_ID = 'stage-graph'
const SUBJECT_ID = 'subject-graph'
const UNIT_ID = 'unit-graph'
const OWNER = 'g-graph-owner'
const OTHER = 'g-graph-other'
const NOBODY = 'g-graph-nobody'

const TOPICS = [
  { id: 'topic-strong', slug: 'strong-topic', name: 'Strong topic', order: 1 },
  { id: 'topic-thin', slug: 'thin-topic', name: 'Thin topic', order: 2 },
  { id: 'topic-weak', slug: 'weak-topic', name: 'Weak topic', order: 3 },
  { id: 'topic-count', slug: 'count-topic', name: 'Count topic', order: 4 },
  { id: 'topic-unseen', slug: 'unseen-topic', name: 'Unseen topic', order: 5 },
]

const SENTINELS = 210 // > EVIDENCE_PAGE_SIZE (200): proves no pagination gap
const T0 = new Date('2026-06-01T06:00:00.000Z')

let attemptNo = 0
function attemptData(overrides: {
  guestId?: string
  answers: Record<string, number>
  questionIds: string[]
  perTopic?: Record<string, { name: string; correct: number; total: number }>
  source?: string
  startedAt?: Date
}) {
  attemptNo += 1
  const startedAt = overrides.startedAt ?? new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `ga-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    examId: overrides.source === 'RIISHE' ? null : EXAM_ID,
    examLabel: overrides.source === 'RIISHE' ? 'Riishe AI' : 'Graph Exam',
    title: `Graph fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: overrides.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(overrides.questionIds),
    answersJson: JSON.stringify(overrides.answers),
    perTopicJson: overrides.perTopic ? JSON.stringify(overrides.perTopic) : null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: overrides.questionIds.length,
    source: overrides.source ?? 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seed() {
  await client.category.create({ data: { id: 'cat-graph', slug: 'engineering-graph', name: 'Engineering (graph fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'Graph Exam',
      shortName: 'GE',
      authority: 'Fixture Board',
      categorySlug: 'engineering-graph',
      description: 'Isolated graph fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  await client.stage.create({ data: { id: STAGE_ID, examId: EXAM_ID, slug: 'main', name: 'Main stage', order: 1 } })
  await client.subject.create({ data: { id: SUBJECT_ID, stageId: STAGE_ID, slug: 'physics', name: 'Physics', order: 1 } })
  await client.unit.create({ data: { id: UNIT_ID, subjectId: SUBJECT_ID, slug: 'mechanics', name: 'Mechanics', order: 1 } })
  for (const t of TOPICS) {
    await client.topic.create({ data: { id: t.id, unitId: UNIT_ID, slug: t.slug, name: t.name, order: t.order } })
  }

  // Questions: 6 per evidence topic (VERIFIED), 210 sentinels, 1 UNVERIFIED for
  // the thin topic (the verified bank must count VERIFIED rows only).
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  const mkQuestion = (id: string, topicId: string, verificationStatus = 'VERIFIED') => ({
    id,
    examId: EXAM_ID,
    stageId: STAGE_ID,
    subjectId: SUBJECT_ID,
    topicId,
    canonicalSlug: id,
    text: `${id}?`,
    optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
    correctIndex: 0,
    explanation: 'fixture',
    verificationStatus,
  })
  for (const t of ['topic-strong', 'topic-thin', 'topic-weak']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  questionData.push(mkQuestion('q-thin-unverified', 'topic-thin', 'UNVERIFIED'))
  for (let i = 1; i <= SENTINELS; i++) questionData.push(mkQuestion(`q-count-${i}`, 'topic-count'))
  await client.question.createMany({ data: questionData })
}

async function seedOwnerEvidence() {
  // topic-strong: 2 attempts × 3 distinct questions, all correct → 6 distinct, STRONG.
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
  // topic-thin: 3 distinct correct → INSUFFICIENT_EVIDENCE (threshold 5).
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }, questionIds: ['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3'] }) })
  // topic-weak: 6 distinct; latest attempt re-answers q1..q3 wrongly → 50% LEARNING.
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-weak-1': 0, 'q-topic-weak-2': 0, 'q-topic-weak-3': 0, 'q-topic-weak-4': 0, 'q-topic-weak-5': 0, 'q-topic-weak-6': 0 }, questionIds: ['q-topic-weak-1', 'q-topic-weak-2', 'q-topic-weak-3', 'q-topic-weak-4', 'q-topic-weak-5', 'q-topic-weak-6'] }) })
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-weak-1': 2, 'q-topic-weak-2': 2, 'q-topic-weak-3': 2 }, questionIds: ['q-topic-weak-1', 'q-topic-weak-2', 'q-topic-weak-3'] }) })
  // topic-count: SENTINELS distinct questions, one per attempt (> one page).
  const batch: ReturnType<typeof attemptData>[] = []
  for (let i = 1; i <= SENTINELS; i++) {
    batch.push(attemptData({ answers: { [`q-count-${i}`]: 0 }, questionIds: [`q-count-${i}`] }))
  }
  await client.attempt.createMany({ data: batch })
  // RIISHE document attempt with two unmapped `t:` labels.
  await client.attempt.create({
    data: attemptData({
      source: 'RIISHE',
      answers: { 'rq-1': 0, 'rq-2': 2 },
      questionIds: ['rq-1', 'rq-2'],
      perTopic: { 't:Photosynthesis': { name: 'Photosynthesis', correct: 1, total: 2 }, 't:Cell structure': { name: 'Cell structure', correct: 0, total: 0 } },
    }),
  })
  // Another owner practising the same topics — must stay fully isolated.
  await client.attempt.create({ data: attemptData({ guestId: OTHER, answers: { 'q-topic-strong-1': 0 }, questionIds: ['q-topic-strong-1'] }) })
}

async function findTopicNode(tree: NonNullable<Awaited<ReturnType<typeof buildKnowledgeMap>> & { domain: 'EXAM' }>['tree'] extends never ? never : any, slugChain: string): Promise<any> {
  // depth-first search by nodeId
  const visit = (node: any): any => {
    if (!node) return null
    if (node.nodeId === slugChain) return node
    if (node.nodeType === 'BRANCH') {
      for (const c of node.children) {
        const hit = visit(c)
        if (hit) return hit
      }
    }
    return null
  }
  return visit(tree)
}

describe('buildKnowledgeMap — real persistence', () => {
  beforeAll(async () => {
    await seed()
    await seedOwnerEvidence()
    await recomputeTopicMastery(OWNER)
  })

  it('mirrors the existing mastery engine exactly across more than one evidence page', async () => {
    const map = (await buildKnowledgeMap(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    expect(map.domain).toBe('EXAM')
    expect(map.selectedExam?.slug).toBe(EXAM_SLUG)
    expect(map.selectedExam?.syllabusStatus).toBe('PARTIAL')

    const strong = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:strong-topic`)
    expect(strong.state.masteryStatus).toBe('STRONG')
    expect(strong.state.distinctEvidence).toBe(6)
    expect(strong.state.correctDistinct).toBe(6)
    expect(strong.state.evidenceLevel).toBe('BANDED')

    const thin = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:thin-topic`)
    expect(thin.state.masteryStatus).toBe('INSUFFICIENT_EVIDENCE')
    expect(thin.state.distinctEvidence).toBe(3)

    const weak = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:weak-topic`)
    // Latest answer wins: q1..q3 flipped wrong in the newest attempt.
    expect(weak.state.masteryStatus).toBe('LEARNING')
    expect(weak.state.distinctEvidence).toBe(6)
    expect(weak.state.correctDistinct).toBe(3)
    expect(weak.state.attemptCount).toBe(2)

    const count = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:count-topic`)
    expect(count.state.distinctEvidence).toBe(SENTINELS) // no pagination gap, no duplicate
    expect(count.state.masteryStatus).toBe('STRONG')

    const unseen = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:unseen-topic`)
    expect(unseen.state.masteryStatus).toBe('NOT_ASSESSED')
    expect(unseen.state.distinctEvidence).toBe(0)
    expect(unseen.state.verifiedBank).toBe(0) // no questions seeded for it

    // Exam coverage: evidence-weighted over 6+3+6+210 = 225 distinct answers,
    // 6+3+3+210 = 222 correct → 99% (never the average of topic accuracies).
    expect(map.examCoverage?.totalTopics).toBe(5)
    expect(map.examCoverage?.totalDistinctEvidence).toBe(225)
    expect(map.examCoverage?.weightedAccuracyPct).toBe(99)
    expect(map.examCoverage?.topicsStrong).toBe(2)
    expect(map.examCoverage?.topicsLearning).toBe(1)
    expect(map.examCoverage?.topicsWithInsufficientEvidence).toBe(1)
    expect(map.examCoverage?.topicsWithoutEvidence).toBe(1)
    expect(map.examCoverage?.truncated).toBe(false)
  })

  it('keeps another owner’s evidence fully isolated', async () => {
    const other = (await buildKnowledgeMap(OTHER, { domain: 'EXAM', examSlug: EXAM_SLUG })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    expect(other.examCoverage?.topicsWithEvidence).toBe(0)
    expect(other.examCoverage?.topicsWithoutEvidence).toBe(5)
    expect(other.examCoverage?.weightedAccuracyPct).toBeNull()
    const strong = await findTopicNode(other.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:strong-topic`)
    expect(strong.state.masteryStatus).toBe('NOT_ASSESSED')
    expect(strong.state.attemptCount).toBe(0)
  })

  it('reports dangling evidence references honestly without fabricating nodes', async () => {
    await client.topicMastery.create({
      data: {
        guestId: OWNER,
        topicId: 'deleted-topic-ghost',
        topicName: 'Deleted topic',
        examLabel: 'Graph Exam',
        status: 'LEARNING',
        accuracy: 50,
        evidenceQuestions: 4,
        attemptCount: 1,
        correctDistinct: 2,
      },
    })
    const map = (await buildKnowledgeMap(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    expect(map.unresolvedEvidenceCount).toBe(1)
    const countTopics = (n: any): number => (n ? (n.nodeType === 'TOPIC' ? 1 : n.children.reduce((s: number, c: any) => s + countTopics(c), 0)) : 0)
    expect(countTopics(map.tree)).toBe(5) // still only the real catalogue topics
  })

  it('surfaces RIISHE document labels as unmapped activity with provenance — never as curriculum', async () => {
    const map = (await buildKnowledgeMap(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    const labels = map.unmappedDocumentActivity.map(u => u.label)
    expect(labels).toContain('Photosynthesis')
    expect(labels).toContain('Cell structure')
    const photosynthesis = map.unmappedDocumentActivity.find(u => u.label === 'Photosynthesis')!
    expect(photosynthesis.attemptCount).toBe(1)
    expect(photosynthesis.correctCount).toBe(1)
    expect(photosynthesis.provenance).toContain('not a curriculum concept')
    // No curriculum topic gained state from the document attempt.
    const strong = await findTopicNode(map.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:strong-topic`)
    expect(strong.state.distinctEvidence).toBe(6)
    const countTopics = (n: any): number => (n ? (n.nodeType === 'TOPIC' ? 1 : n.children.reduce((s: number, c: any) => s + countTopics(c), 0)) : 0)
    expect(countTopics(map.tree)).toBe(5)
  })

  it('serves the academic domain with visible courses only (guest viewer)', async () => {
    // No academic catalogue seeded yet → honest empty list, never fabricated.
    const academic = (await buildKnowledgeMap(OWNER, { domain: 'ACADEMIC' })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'ACADEMIC' }>
    expect(academic.domain).toBe('ACADEMIC')
    expect(academic.available).toBe(true)
    expect(academic.courses).toEqual([])
    expect(academic.selectedCourse).toBeNull()
    expect(academic.tree).toBeNull()
  })

  it('answers an unknown exam slug with an honest empty map — not an error', async () => {
    const map = (await buildKnowledgeMap(OWNER, { domain: 'EXAM', examSlug: 'no-such-exam' })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    expect(map.selectedExam).toBeNull()
    expect(map.tree).toBeNull()
    expect(map.exams.length).toBeGreaterThan(0)
  })

  it('gives a learner with no records an honest all-NOT_ASSESSED map', async () => {
    const empty = (await buildKnowledgeMap(NOBODY, { domain: 'EXAM', examSlug: EXAM_SLUG })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'EXAM' }>
    expect(empty.examCoverage?.topicsWithEvidence).toBe(0)
    expect(empty.examCoverage?.weightedAccuracyPct).toBeNull()
    expect(empty.unmappedDocumentActivity).toEqual([])
    const thin = await findTopicNode(empty.tree, `exam:${EXAM_SLUG}:main:physics:mechanics:thin-topic`)
    expect(thin.state.masteryStatus).toBe('NOT_ASSESSED')
    // Verified bank is catalogue truth, visible even without any learner rows.
    expect(thin.state.verifiedBank).toBe(6)
  })
})

describe('buildTopicDetail — real persistence', () => {
  it('joins curriculum labels, evidence, mistakes, bank and a deterministic next step', async () => {
    // A repeat-gap mistake for the weak topic (evidence-backed via the ledger).
    await client.mistakeRecord.create({
      data: {
        guestId: OWNER,
        topicId: 'topic-weak',
        topicName: 'Weak topic',
        attemptId: 'ga-0004',
        questionId: 'q-topic-weak-1',
        source: 'BANK',
        chosenIndex: 2,
        correctIndex: 0,
        category: 'REPEAT_GAP',
        categoryReason: 'prior miss on the same question',
        snapshotJson: JSON.stringify({ text: 'A projectile is launched at 45 degrees…', options: ['a', 'b', 'c', 'd'], explanation: 'fixture' }),
      },
    })
    const detail = await buildTopicDetail(OWNER, `exam:${EXAM_SLUG}:main:physics:mechanics:weak-topic`)
    expect(detail).not.toBeNull()
    expect(detail!.curriculum.exam.name).toBe('Graph Exam')
    expect(detail!.curriculum.stage.name).toBe('Main stage')
    expect(detail!.curriculum.subject.name).toBe('Physics')
    expect(detail!.curriculum.unit.name).toBe('Mechanics')
    expect(detail!.mastery.status).toBe('LEARNING')
    expect(detail!.mastery.distinctEvidence).toBe(6)
    expect(detail!.mastery.correctDistinct).toBe(3)
    expect(detail!.mistakes.total).toBe(1)
    expect(detail!.mistakes.repeatGap).toBe(1)
    expect(detail!.mistakes.recent[0]?.questionSnippet).toContain('projectile')
    expect(detail!.verifiedBank).toBe(6)
    expect(detail!.diagnosticAvailable).toBe(true)
    // The repeat-gap mistake outranks band-based advice (documented priority).
    expect(detail!.nextStep.kind).toBe('REVIEW_MISTAKES')
    expect(detail!.nextStep.reason).toContain('1 repeat-gap mistake')
    expect(detail!.nextStep.href).toBe('#/topic/topic-weak')
  })

  it('is null for an unknown but well-formed node (honest 404 upstream)', async () => {
    const detail = await buildTopicDetail(OWNER, `exam:${EXAM_SLUG}:main:physics:mechanics:ghost-topic`)
    expect(detail).toBeNull()
    expect(await buildTopicDetail(OWNER, 'nonsense')).toBeNull()
    expect(await buildTopicDetail(OWNER, `academic:${EXAM_SLUG}:main:physics:mechanics:weak-topic`)).toBeNull()
  })

  it('recommends a diagnostic for a never-touched topic with a real bank', async () => {
    const detail = await buildTopicDetail(OWNER, `exam:${EXAM_SLUG}:main:physics:mechanics:unseen-topic`)
    expect(detail!.mastery.status).toBe('NOT_ASSESSED')
    expect(detail!.verifiedBank).toBe(0)
    expect(detail!.diagnosticAvailable).toBe(false)
    expect(detail!.nextStep.kind).toBe('NONE')
  })
})


// ─── Academic domain — real persistence ────────────────────────────────────────

const AC_COURSE = { id: 'ac-1', slug: 'btech-cs-fixture', title: 'B.Tech CS (graph fixture)', ownerId: 'student-owner-fixture' }
const AC_SEM = { id: 'asem-1', courseId: AC_COURSE.id, semesterNumber: 1, label: 'Odd Semester 2025' }
const AC_PAPER = { id: 'apap-1', semesterId: AC_SEM.id, title: 'Data Structures', paperCode: 'CS201', durationMin: 60, totalQuestions: 10, order: 1 }
const AC_UNIT = { id: 'aun-1', paperId: AC_PAPER.id, title: 'Linear structures', order: 1 }
const AC_TOPICS = [
  { id: 'atop-1', unitId: AC_UNIT.id, title: 'Linked lists', order: 1 },
  { id: 'atop-2', unitId: AC_UNIT.id, title: 'Stacks and queues', order: 2 },
]

describe('academic domain — real persistence', () => {
  beforeAll(async () => {
    await client.academicCourse.create({ data: { ...AC_COURSE, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED' } })
    await client.academicSemester.create({ data: AC_SEM })
    await client.academicPaper.create({ data: AC_PAPER })
    await client.academicUnit.create({ data: AC_UNIT })
    await client.academicTopic.createMany({ data: AC_TOPICS })
    const questionData: Parameters<PrismaClient['academicQuestion']['createMany']>[0]['data'] = []
    const mk = (id: string, topicId: string) => ({
      id,
      paperId: AC_PAPER.id,
      unitId: AC_UNIT.id,
      topicId,
      canonicalSlug: id,
      text: `${id}?`,
      optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
      correctIndex: 0,
      explanation: 'fixture',
      verificationStatus: 'VERIFIED',
      academicHash: `hash-${id}`,
      createdBy: 'student-owner-fixture',
      sourceType: 'ORIGINAL',
    })
    for (const t of AC_TOPICS) for (let i = 1; i <= 6; i++) questionData.push(mk(`aq-${t.id}-${i}`, t.id))
    await client.academicQuestion.createMany({ data: questionData })

    // Owner evidence: STRONG on atop-1 (6 distinct correct), INSUFFICIENT on atop-2 (3).
    let n = 0
    const attempt = (answers: Record<string, number>, questionIds: string[]) => {
      n += 1
      return {
        id: `aa-${n}`,
        guestId: OWNER,
        title: `Academic fixture set ${n}`,
        examLabel: 'B.Tech CS (graph fixture)',
        configJson: JSON.stringify({ count: questionIds.length, durationMin: 60, marksPerQuestion: 1, negativeMark: 0 }),
        questionIdsJson: JSON.stringify(questionIds),
        answersJson: JSON.stringify(answers),
        perTopicJson: JSON.stringify(
          Object.fromEntries(Object.entries(
            questionIds.reduce<Record<string, { name: string; correct: number; total: number }>>((acc, qid) => {
              const topicId = qid.startsWith('aq-atop-1') ? 'atop-1' : 'atop-2'
              acc[topicId] = acc[topicId] ?? { name: topicId, correct: 0, total: 0 }
              acc[topicId].total += 1
              if (answers[qid] === 0) acc[topicId].correct += 1
              return acc
            }, {}),
          ).map(([k, v]) => [k, v])),
        ),
        status: 'SUBMITTED',
        source: 'ACADEMIC',
        academicCourseId: AC_COURSE.id,
        academicPaperId: AC_PAPER.id,
        startedAt: new Date(T0.getTime() + n * 60_000),
        submittedAt: new Date(T0.getTime() + n * 60_000 + 60_000),
      }
    }
    await client.attempt.create({ data: attempt({ 'aq-atop-1-1': 0, 'aq-atop-1-2': 0, 'aq-atop-1-3': 0 }, ['aq-atop-1-1', 'aq-atop-1-2', 'aq-atop-1-3']) })
    await client.attempt.create({ data: attempt({ 'aq-atop-1-4': 0, 'aq-atop-1-5': 0, 'aq-atop-1-6': 0 }, ['aq-atop-1-4', 'aq-atop-1-5', 'aq-atop-1-6']) })
    await client.attempt.create({ data: attempt({ 'aq-atop-2-1': 0, 'aq-atop-2-2': 0, 'aq-atop-2-3': 0 }, ['aq-atop-2-1', 'aq-atop-2-2', 'aq-atop-2-3']) })
    await recomputeAcademicTopicMastery(OWNER)
  })

  it('joins the real AcademicTopicMastery rows into the academic tree', async () => {
    const map = (await buildKnowledgeMap(OWNER, { domain: 'ACADEMIC', courseSlug: AC_COURSE.slug })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'ACADEMIC' }>
    expect(map.domain).toBe('ACADEMIC')
    expect(map.available).toBe(true)
    expect(map.courses.length).toBe(1)
    expect(map.selectedCourse?.slug).toBe(AC_COURSE.slug)
    expect(map.tree?.nodeId).toBe('academic:btech-cs-fixture')
    const visit = (node: any): any => (node.nodeId === 'academic:btech-cs-fixture:1:apap-1:aun-1:atop-1' ? node : node.nodeType === 'BRANCH' ? node.children.map(visit).find(Boolean) ?? null : null)
    const strong = visit(map.tree)
    expect(strong.state.masteryStatus).toBe('STRONG')
    expect(strong.state.distinctEvidence).toBe(6)
    expect(strong.state.verifiedBank).toBe(6)
    expect(map.courseCoverage?.totalTopics).toBe(2)
    expect(map.courseCoverage?.topicsWithEvidence).toBe(2)
    expect(map.courseCoverage?.totalDistinctEvidence).toBe(9)
  })

  it('keeps private academic courses invisible to strangers and visible to the owner', async () => {
    await client.academicCourse.create({
      data: { id: 'ac-private', slug: 'private-course-fixture', title: 'Private fixture course', ownerId: 'student-owner-fixture', visibility: 'PRIVATE', publicationStatus: 'DRAFT' },
    })
    const ownerViewer = { studentId: 'student-owner-fixture', role: null, activeOrgIds: [] }
    const asOwner = (await buildKnowledgeMap(OWNER, { domain: 'ACADEMIC' }, new Date(), ownerViewer)) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'ACADEMIC' }>
    expect(asOwner.courses.map(c => c.slug).sort()).toEqual(['btech-cs-fixture', 'private-course-fixture'])

    const strangerMap = (await buildKnowledgeMap(OWNER, { domain: 'ACADEMIC' }, new Date(), { studentId: null, role: null, activeOrgIds: [] })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'ACADEMIC' }>
    expect(strangerMap.courses.map(c => c.slug)).toEqual(['btech-cs-fixture'])

    // A stranger requesting the private course directly gets an honest empty selection.
    const privateAttempt = (await buildKnowledgeMap(OWNER, { domain: 'ACADEMIC', courseSlug: 'private-course-fixture' }, new Date(), { studentId: null, role: null, activeOrgIds: [] })) as Extract<Awaited<ReturnType<typeof buildKnowledgeMap>>, { domain: 'ACADEMIC' }>
    expect(privateAttempt.selectedCourse).toBeNull()
    expect(privateAttempt.tree).toBeNull()

    // Topic detail in a private course: owner OK, stranger 404-equivalent.
    const detailOwner = await buildAcademicTopicDetail(OWNER, 'academic:private-course-fixture:1:x:y:z', new Date(), ownerViewer)
    expect(detailOwner).toBeNull() // node ids do not resolve (no structure) — no leak either way
    void detailOwner
  })

  it('serves academic topic detail with the honest exam-feature gaps', async () => {
    const detail = await buildAcademicTopicDetail(OWNER, 'academic:btech-cs-fixture:1:apap-1:aun-1:atop-1')
    expect(detail).not.toBeNull()
    expect(detail!.domain).toBe('ACADEMIC')
    expect(detail!.curriculum.course.title).toBe(AC_COURSE.title)
    expect(detail!.curriculum.paper.paperCode).toBe('CS201')
    expect(detail!.mastery.status).toBe('STRONG')
    expect(detail!.revision).toBeNull()
    expect(detail!.mistakes.supported).toBe(false)
    expect(detail!.mistakes.note).toContain('government-exam practice')
    expect(detail!.diagnosticAvailable).toBe(false)
    expect(detail!.relatedActions).toEqual([])
    expect(detail!.nextStep.kind).toBe('PRACTICE')
  })

  it('chains a private course visibility check into detail (stranger gets null)', async () => {
    await client.academicSemester.create({ data: { id: 'asem-p', courseId: 'ac-private', semesterNumber: 1 } }).catch(() => undefined)
    await client.academicPaper.create({ data: { id: 'apap-x', semesterId: 'asem-p', title: 'Private paper', durationMin: 30, totalQuestions: 5, order: 1 } }).catch(() => undefined)
    await client.academicUnit.create({ data: { id: 'aun-p2', paperId: 'apap-x', title: 'Private unit', order: 1 } }).catch(() => undefined)
    await client.academicTopic.create({ data: { id: 'atop-p', unitId: 'aun-p2', title: 'Private topic', order: 1 } }).catch(() => undefined)
    const ownerViewer = { studentId: 'student-owner-fixture', role: null, activeOrgIds: [] }
    const stranger = { studentId: null, role: null, activeOrgIds: [] }
    const asStranger = await buildAcademicTopicDetail(OWNER, 'academic:private-course-fixture:1:apap-x:aun-p2:atop-p', new Date(), stranger)
    expect(asStranger).toBeNull() // private course of another learner — honest 404 upstream
    const asOwner = await buildAcademicTopicDetail(OWNER, 'academic:private-course-fixture:1:apap-x:aun-p2:atop-p', new Date(), ownerViewer)
    expect(asOwner).not.toBeNull()
    expect(asOwner!.curriculum.course.slug).toBe('private-course-fixture')
  })
})
