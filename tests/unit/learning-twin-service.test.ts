import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Learning Digital Twin — real-persistence integration (LEARNING-DIGITAL-TWIN-1) ──
// Runs buildLearningTwin against a REAL isolated Prisma + SQLite database.
// Proves, end-to-end:
//   1. deterministic computation through the EXISTING engines: the twin's
//      fingerprint is stable across recomputations of the same source evidence,
//   2. idempotent verified snapshots: an identical recomputation writes NOTHING
//      (version, computedAt and change summary unchanged),
//   3. genuine evidence change ⇒ exactly one new version with a factual diff
//      (INSUFFICIENT_EVIDENCE → DEMONSTRATED with real evidence numbers),
//   4. deleted evidence is handled honestly (a later recomputation re-derives
//      the state from what actually remains),
//   5. catalogue changes are recorded as catalogue changes, never learner progress,
//   6. dangling mastery rows surface as unresolvedEvidenceCount (honest accounting),
//   7. owner isolation (a second learner's twin is independent),
//   8. the academic domain is structurally separate (own engines, own snapshot rows,
//      own visibility rules — an invisible course is an honest 404).

const dir = mkdtempSync(join(tmpdir(), 'bean-ldt1-twin-'))
const isolatedUrl = `file:${join(dir, 'twin.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { buildLearningTwin } = await import('@/lib/learning/twin-service')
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

const EXAM_ID = 'exam-twin'
const EXAM_SLUG = 'twin-exam'
const OWNER = 'g-twin-owner'
const OTHER = 'g-twin-other'

const TOPICS = [
  { id: 'topic-strong', slug: 'strong-topic', name: 'Strong topic', order: 1 },
  { id: 'topic-thin', slug: 'thin-topic', name: 'Thin topic', order: 2 },
  { id: 'topic-empty', slug: 'empty-topic', name: 'Empty topic', order: 3 },
  { id: 'topic-nobank', slug: 'nobank-topic', name: 'No-bank topic', order: 4 },
]

const T0 = new Date('2026-12-01T06:00:00.000Z')
let attemptNo = 0

function attemptData(overrides: { guestId?: string; answers: Record<string, number>; questionIds: string[]; source?: string; startedAt?: Date }) {
  attemptNo += 1
  const startedAt = overrides.startedAt ?? new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `tw-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    examId: overrides.source === 'ACADEMIC' ? null : EXAM_ID,
    examLabel: overrides.source === 'ACADEMIC' ? 'Twin Course' : 'Twin Exam',
    title: `Twin fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: overrides.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(overrides.questionIds),
    answersJson: JSON.stringify(overrides.answers),
    perTopicJson: null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: overrides.questionIds.length,
    source: overrides.source ?? 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seedExamCatalogue() {
  await client.category.create({ data: { id: 'cat-twin', slug: 'engineering-twin', name: 'Engineering (twin fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'Twin Exam',
      shortName: 'TE',
      authority: 'Fixture Board',
      categorySlug: 'engineering-twin',
      description: 'Isolated twin fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  const stageId = 'stage-twin'
  const subjectId = 'subject-twin'
  const unitId = 'unit-twin'
  await client.stage.create({ data: { id: stageId, examId: EXAM_ID, slug: 'main', name: 'Main stage', order: 1 } })
  await client.subject.create({ data: { id: subjectId, stageId, slug: 'physics', name: 'Physics', order: 1 } })
  await client.unit.create({ data: { id: unitId, subjectId, slug: 'mechanics', name: 'Mechanics', order: 1 } })
  for (const t of TOPICS) {
    await client.topic.create({ data: { id: t.id, unitId, slug: t.slug, name: t.name, order: t.order } })
  }

  // topic-strong: 6 VERIFIED questions; topic-thin: 6 VERIFIED; topic-empty:
  // 6 VERIFIED but no evidence; topic-nobank: NO questions (NOT_ASSESSABLE).
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  const mkQuestion = (id: string, topicId: string) => ({
    id,
    examId: EXAM_ID,
    stageId,
    subjectId,
    topicId,
    canonicalSlug: id,
    text: `${id}?`,
    optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
    correctIndex: 0,
    explanation: 'fixture',
    verificationStatus: 'VERIFIED',
  })
  for (const t of ['topic-strong', 'topic-thin', 'topic-empty']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  await client.question.createMany({ data: questionData })
}

async function seedOwnerEvidence() {
  // topic-strong: 6 distinct correct → STRONG.
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
  // topic-thin: 3 distinct correct → INSUFFICIENT_EVIDENCE (threshold 5).
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }, questionIds: ['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3'] }) })
  // topic-empty: no evidence at all → NOT_ASSESSED.
}

const NODE_PREFIX = `exam:${EXAM_SLUG}:main:physics:mechanics`

function topicOf(twinState: { topics: { nodeId: string }[] & any }, slug: string): any {
  return (twinState.topics as any[]).find(t => t.nodeId === `${NODE_PREFIX}:${slug}`)
}

describe('buildLearningTwin — real persistence', () => {
  beforeAll(async () => {
    await seedExamCatalogue()
    await seedOwnerEvidence()
    await recomputeTopicMastery(OWNER)
  })

  it('computes a first verified version with the five honest categories', async () => {
    const result = await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    expect(result).not.toBeNull()
    const twin = result!.twin
    expect(twin.version).toBe(1)
    expect(twin.reproduced).toBe(false)
    expect(twin.previousFingerprint).toBeNull()
    expect(twin.changes).toBeNull()
    expect(twin.state.scopeKey).toBe(EXAM_SLUG)
    expect(twin.state.scopeLabel).toBe('Twin Exam')
    expect(twin.state.scopeTrust).toBe('PARTIAL')
    expect(twin.state.countsByCategory).toEqual({
      DEMONSTRATED: 1, // strong
      REGRESSED: 0,
      INSUFFICIENT_EVIDENCE: 1, // thin
      NOT_ASSESSED: 1, // empty (verified bank exists)
      NOT_ASSESSABLE: 1, // nobank (no verified questions at all)
    })
    const thin = topicOf(twin.state, 'thin-topic')
    expect(thin.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(thin.provenance!.distinctEvidence).toBe(3)
    const nobank = topicOf(twin.state, 'nobank-topic')
    expect(nobank.category).toBe('NOT_ASSESSABLE')
    expect(nobank.provenance).toBeNull()
    // Fingerprint is a sha256 hex over the canonical state.
    expect(twin.fingerprint).toMatch(/^[0-9a-f]{64}$/)
  })

  it('reproduces byte-identically and writes NOTHING on identical recomputation', async () => {
    const first = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    const rowBefore = await client.learningTwinSnapshot.findUnique({ where: { guestId_domain_scopeKey: { guestId: OWNER, domain: 'EXAM', scopeKey: EXAM_SLUG } } })

    const second = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    const rowAfter = await client.learningTwinSnapshot.findUnique({ where: { guestId_domain_scopeKey: { guestId: OWNER, domain: 'EXAM', scopeKey: EXAM_SLUG } } })

    expect(second.twin.reproduced).toBe(true)
    expect(second.twin.version).toBe(1) // no version churn
    expect(second.twin.fingerprint).toBe(first.twin.fingerprint)
    expect(second.twin.computedAt).toBe(first.twin.computedAt) // the verified record stands
    // Zero writes: the row is byte-identical, including computedAt.
    expect(rowAfter!.computedAt.getTime()).toBe(rowBefore!.computedAt.getTime())
    expect(rowAfter!.stateJson).toBe(rowBefore!.stateJson)
    // Exactly one snapshot row exists for this scope.
    const rows = await client.learningTwinSnapshot.findMany({ where: { guestId: OWNER, domain: 'EXAM' } })
    expect(rows.length).toBe(1)
  })

  it('records exactly one new version when evidence genuinely changes (factual diff)', async () => {
    const before = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!

    // New evidence: thin topic answers 3 more distinct questions correctly → DEMONSTRATED.
    await client.attempt.create({ data: attemptData({ answers: { 'q-topic-thin-4': 0, 'q-topic-thin-5': 0, 'q-topic-thin-6': 0 }, questionIds: ['q-topic-thin-4', 'q-topic-thin-5', 'q-topic-thin-6'] }) })
    await recomputeTopicMastery(OWNER)

    const after = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    expect(after.twin.version).toBe(before.twin.version + 1)
    expect(after.twin.reproduced).toBe(false)
    expect(after.twin.previousFingerprint).toBe(before.twin.fingerprint)
    expect(after.twin.fingerprint).not.toBe(before.twin.fingerprint)
    expect(after.twin.changes).not.toBeNull()
    const thin = topicOf(after.twin.state, 'thin-topic')
    expect(thin.category).toBe('DEMONSTRATED')
    const change = after.twin.changes!.topicChanges.find(c => c.nodeId === thin.nodeId)
    expect(change).toBeDefined()
    expect(change!.from.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(change!.to.category).toBe('DEMONSTRATED')
    expect(change!.from.distinctEvidence).toBe(3)
    expect(change!.to.distinctEvidence).toBe(6)
    // No invented progress: the change carries facts, not direction labels.
    expect(JSON.stringify(after.twin.changes)).not.toContain('progress')

    // Recomputing again reproduces version 2 — no churn.
    const again = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    expect(again.twin.reproduced).toBe(true)
    expect(again.twin.version).toBe(after.twin.version)
  })

  it('handles deleted evidence honestly (state re-derives from what remains)', async () => {
    // Delete the thin topic's second attempt (its first three questions remain
    // answered via attempt 1's questions? No — the second attempt added 4-6).
    // After deletion the thin topic drops back to 3 distinct answers.
    const victim = await client.attempt.findFirst({
      where: { guestId: OWNER, questionIdsJson: JSON.stringify(['q-topic-thin-4', 'q-topic-thin-5', 'q-topic-thin-6']) },
      select: { id: true },
    })
    expect(victim).not.toBeNull()
    await client.attempt.delete({ where: { id: victim!.id } })
    await recomputeTopicMastery(OWNER)

    const result = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    expect(result.twin.version).toBeGreaterThanOrEqual(3)
    const thin = topicOf(result.twin.state, 'thin-topic')
    expect(thin.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(thin.provenance!.distinctEvidence).toBe(3)
    const change = result.twin.changes!.topicChanges.find(c => c.nodeId === thin.nodeId)
    expect(change!.from.category).toBe('DEMONSTRATED')
    expect(change!.to.category).toBe('INSUFFICIENT_EVIDENCE')
  })

  it('counts dangling evidence honestly when a catalogue topic is removed', async () => {
    // Remove the empty topic from the catalogue entirely (no FK on mastery).
    await client.topic.delete({ where: { id: 'topic-empty' } })
    const result = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    // No mastery row existed for topic-empty, so nothing dangles — but the
    // catalogue change must be recorded as a catalogue change.
    const removed = result.twin.changes!.catalogue.removedNodes.map(n => n.nodeId)
    expect(removed).toContain(`${NODE_PREFIX}:empty-topic`)
    // Now create a dangling row for the deleted topic and recompute.
    await client.topicMastery.create({
      data: {
        guestId: OWNER,
        topicId: 'topic-empty',
        topicName: 'Empty topic',
        status: 'LEARNING',
        accuracy: 40,
        evidenceQuestions: 2,
        attemptCount: 1,
        correctDistinct: 1,
        statusReason: 'fixture dangling row',
        lastActivityAt: new Date(),
      },
    })
    const withDangling = (await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    expect(withDangling.twin.state.unresolvedEvidenceCount).toBe(1)
    // The dangling evidence is preserved untouched — it simply has nowhere to appear.
    const stillThere = await client.topicMastery.findUnique({ where: { guestId_topicId: { guestId: OWNER, topicId: 'topic-empty' } } })
    expect(stillThere).not.toBeNull()
  })

  it('keeps owner twins fully isolated', async () => {
    const other = (await buildLearningTwin(OTHER, { domain: 'EXAM', examSlug: EXAM_SLUG }))!
    expect(other.twin.version).toBe(1) // OTHER's own chain, independent of OWNER's
    expect(other.twin.state.countsByCategory.DEMONSTRATED).toBe(0)
    const ownerRow = await client.learningTwinSnapshot.findUnique({ where: { guestId_domain_scopeKey: { guestId: OWNER, domain: 'EXAM', scopeKey: EXAM_SLUG } } })
    const otherRow = await client.learningTwinSnapshot.findUnique({ where: { guestId_domain_scopeKey: { guestId: OTHER, domain: 'EXAM', scopeKey: EXAM_SLUG } } })
    expect(ownerRow!.id).not.toBe(otherRow!.id)
  })

  it('returns null for an unknown exam scope (honest 404, no snapshot write)', async () => {
    const result = await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: 'no-such-exam' })
    expect(result).toBeNull()
    const junk = await client.learningTwinSnapshot.findMany({ where: { guestId: OWNER, scopeKey: 'no-such-exam' } })
    expect(junk.length).toBe(0)
  })
})

// ─── Academic domain — structural separation + visibility ───────────────────────

const COURSE_SLUG = 'twin-course'
const COURSE_OWNER_ID = 'student-course-owner'

describe('buildLearningTwin — academic domain', () => {
  beforeAll(async () => {
    await client.academicCourse.create({
      data: {
        id: 'acourse-twin',
        slug: COURSE_SLUG,
        title: 'Twin Course',
        ownerId: COURSE_OWNER_ID,
        visibility: 'PRIVATE',
        publicationStatus: 'DRAFT',
        isActive: true,
      },
    })
    await client.academicSemester.create({ data: { id: 'asem-twin', courseId: 'acourse-twin', semesterNumber: 1 } })
    await client.academicPaper.create({
      data: { id: 'apaper-twin', semesterId: 'asem-twin', title: 'Twin Paper', durationMin: 60, totalQuestions: 10, order: 1 },
    })
    await client.academicUnit.create({ data: { id: 'aunit-twin', paperId: 'apaper-twin', title: 'Twin Unit', order: 1 } })
    await client.academicTopic.create({ data: { id: 'atopic-twin', unitId: 'aunit-twin', title: 'Twin Topic', order: 1 } })
    for (let i = 1; i <= 6; i++) {
      await client.academicQuestion.create({
        data: {
          id: `aq-${i}`,
          paperId: 'apaper-twin',
          unitId: 'aunit-twin',
          topicId: 'atopic-twin',
          canonicalSlug: `aq-${i}`,
          text: `AQ ${i}?`,
          optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
          correctIndex: 0,
          explanation: 'fixture',
          verificationStatus: 'VERIFIED',
          academicHash: `aq-${i}-hash`,
          createdBy: COURSE_OWNER_ID,
        },
      })
    }
    // OWNER practises the academic topic via the ACADEMIC source.
    await client.attempt.create({
      data: attemptData({
        source: 'ACADEMIC',
        answers: { 'aq-1': 0, 'aq-2': 0, 'aq-3': 0, 'aq-4': 0, 'aq-5': 0, 'aq-6': 0 },
        questionIds: ['aq-1', 'aq-2', 'aq-3', 'aq-4', 'aq-5', 'aq-6'],
      }),
    })
    await recomputeAcademicTopicMastery(OWNER)
  })

  it('computes an academic twin with its own engines and its own snapshot row', async () => {
    const ownerViewer = { studentId: COURSE_OWNER_ID, role: null, activeOrgIds: [] }
    const result = await buildLearningTwin(OWNER, { domain: 'ACADEMIC', courseSlug: COURSE_SLUG }, new Date(), ownerViewer)
    expect(result).not.toBeNull()
    expect(result!.twin.state.domain).toBe('ACADEMIC')
    expect(result!.twin.state.scopeKey).toBe(COURSE_SLUG)
    expect(result!.twin.state.topics.length).toBe(1)
    expect(result!.twin.state.topics[0].category).toBe('DEMONSTRATED')
    expect(result!.twin.state.topics[0].provenance!.distinctEvidence).toBe(6)
    // Exam and academic twins are separate rows keyed by domain — never mixed.
    const academicRows = await client.learningTwinSnapshot.findMany({ where: { guestId: OWNER, domain: 'ACADEMIC' } })
    expect(academicRows.length).toBe(1)
    const examRow = await client.learningTwinSnapshot.findUnique({ where: { guestId_domain_scopeKey: { guestId: OWNER, domain: 'EXAM', scopeKey: EXAM_SLUG } } })
    expect(examRow).not.toBeNull()
    expect(result!.twin.fingerprint).not.toBe(examRow!.stateFingerprint)
  })

  it('an invisible private course is an honest null (same as nonexistent) for a stranger', async () => {
    const strangerViewer = { studentId: 'student-stranger', role: null, activeOrgIds: [] }
    const result = await buildLearningTwin(OWNER, { domain: 'ACADEMIC', courseSlug: COURSE_SLUG }, new Date(), strangerViewer)
    expect(result).toBeNull()
  })

  it('the course owner sees their own private course', async () => {
    const ownerViewer = { studentId: COURSE_OWNER_ID, role: null, activeOrgIds: [] }
    const result = await buildLearningTwin(OWNER, { domain: 'ACADEMIC', courseSlug: COURSE_SLUG }, new Date(), ownerViewer)
    expect(result).not.toBeNull()
    expect(result!.twin.state.scopeTrust).toContain('DRAFT')
  })
})
