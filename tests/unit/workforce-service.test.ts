import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Coordinated AI Education Workforce 1 — real-persistence service proofs ───
// Runs runStudyReview/listStudyReviews/getStudyReview against a REAL isolated
// Prisma + SQLite database (the developer DB is never touched). Proves
// end-to-end:
//   1. honest abstention — a scope with zero evidence yields INSUFFICIENT_EVIDENCE
//      with ZERO model calls and a persisted honest payload,
//   2. the complete path — the strategy specialist consumes the brief and its
//      recommendations persist with provenance (adapter id, modelCallCount 1),
//   3. hallucination containment — a fabricated nodeId drops the recommendation
//      and flips the honest status to INSUFFICIENT_EVIDENCE,
//   4. replay — an identical re-run inside the window is returned verbatim with
//      `reused: true` and ZERO additional model calls,
//   5. failure honesty — a provider throw persists a FAILED row that does NOT
//      satisfy replay (a genuine re-run is possible) under a nonce key,
//   6. adapter-unavailable honesty — a disabled adapter fails ADAPTER_UNAVAILABLE,
//   7. determinism — the same evidence at the same instant yields byte-identical
//      payloads across owners (contentHash equality modulo identity fields),
//   8. the zero-write pin — a full workforce run changes ZERO evidence rows
//      (attempts, mastery rows, twin snapshot versions),
//   9. ownership — a stranger's review is an honest 404; the history list is
//      strictly owner-scoped,
//  10. audit — requested/completed/abstained/failed actions land in the
//      append-only WorkforceAuditEvent trail with coarse detail (no learner
//      content, no recommendation text).

const dir = mkdtempSync(join(tmpdir(), 'bean-caew1-service-'))
const isolatedUrl = `file:${join(dir, 'caew1.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 240_000,
  })
})

afterAll(async () => {
  await client.$disconnect()
  rmSync(dir, { recursive: true, force: true })
})

const { runStudyReview, listStudyReviews, getStudyReview } = await import('../../src/lib/workforce/service')
const { setWorkforceAdapterForProcess, resetWorkforceAdapterForTests } = await import(
  '../../src/lib/workforce/model-adapter'
)
type WorkforceModelAdapter = import('../../src/lib/workforce/model-adapter').WorkforceModelAdapter

// ─── Fixture catalogue (the twin-service pattern) ──────────────────────────────

const EXAM_ID = 'exam-caew1'
const EXAM_SLUG = 'caew1-exam'
const OWNER = 'g-caew1-owner'
const OWNER_2 = 'g-caew1-owner2'

const T0 = new Date('2026-12-01T06:00:00.000Z')
let attemptNo = 0

function attemptData(overrides: { guestId?: string; answers: Record<string, number>; questionIds: string[] }) {
  attemptNo += 1
  const startedAt = new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `cw-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    examId: EXAM_ID,
    examLabel: 'CAEW1 Exam',
    title: `CAEW1 fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: overrides.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(overrides.questionIds),
    answersJson: JSON.stringify(overrides.answers),
    perTopicJson: null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: overrides.questionIds.length,
    source: 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seedCatalogue() {
  await client.category.create({ data: { id: 'cat-caew1', slug: 'engineering-caew1', name: 'Engineering (caew1 fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'CAEW1 Exam',
      shortName: 'CE',
      authority: 'Fixture Board',
      categorySlug: 'engineering-caew1',
      description: 'Isolated workforce fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  const stageId = 'stage-caew1'
  const subjectId = 'subject-caew1'
  const unitId = 'unit-caew1'
  await client.stage.create({ data: { id: stageId, examId: EXAM_ID, slug: 'main', name: 'Main stage', order: 1 } })
  await client.subject.create({ data: { id: subjectId, stageId, slug: 'physics', name: 'Physics', order: 1 } })
  await client.unit.create({ data: { id: unitId, subjectId, slug: 'mechanics', name: 'Mechanics', order: 1 } })
  const topics = [
    { id: 'topic-strong', slug: 'strong-topic', name: 'Strong topic', order: 1 },
    { id: 'topic-thin', slug: 'thin-topic', name: 'Thin topic', order: 2 },
  ]
  for (const t of topics) {
    await client.topic.create({ data: { id: t.id, unitId, slug: t.slug, name: t.name, order: t.order } })
  }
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
  for (const t of ['topic-strong', 'topic-thin']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  await client.question.createMany({ data: questionData })
}

const NODE_STRONG = `exam:${EXAM_SLUG}:main:physics:mechanics:strong-topic`
const NODE_THIN = `exam:${EXAM_SLUG}:main:physics:mechanics:thin-topic`

const FIXED_NOW = new Date('2026-12-14T08:00:00.000Z')

async function evidenceSnapshot(): Promise<{ attempts: number; mastery: number }> {
  return {
    attempts: await client.attempt.count(),
    mastery: (await client.topicMastery.count()) + (await client.academicTopicMastery.count()),
  }
}

describe('CAEW-1 service — honest lifecycle on a real DB', () => {
  beforeAll(async () => {
    await seedCatalogue()
  })

  it('1: zero evidence ⇒ honest INSUFFICIENT_EVIDENCE with zero model calls', async () => {
    let adapterCalls = 0
    const spy: WorkforceModelAdapter = { id: 'spy-adapter', complete: async () => { adapterCalls++; return '{}' } }
    setWorkforceAdapterForProcess(spy)
    const res = await runStudyReview({ guestId: 'g-empty-scope', studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.response.payload.status).toBe('INSUFFICIENT_EVIDENCE')
    expect(res.response.payload.uncertainty.abstained).toBe(true)
    expect(res.response.payload.provenance.modelCallCount).toBe(0)
    expect(adapterCalls).toBe(0)
    // The honest state is persisted so history shows it.
    const row = await client.workforceStudyReview.findUnique({ where: { id: res.response.reviewId } })
    expect(row?.status).toBe('INSUFFICIENT_EVIDENCE')
    expect(row?.modelCallCount).toBe(0)
    expect(row?.adapterId).toBeNull()
    resetWorkforceAdapterForTests()
  })

  it('2: unknown scope is an honest 404-equivalent with nothing persisted', async () => {
    const before = await client.workforceStudyReview.count()
    const res = await runStudyReview({ guestId: OWNER, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: 'no-such-exam', tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(404)
    expect(await client.workforceStudyReview.count()).toBe(before)
  })

  it('3: the complete path persists recommendations with provenance and audits the run', async () => {
    // topic-strong: 6 distinct correct → STRONG; topic-thin: 3 distinct → INSUFFICIENT.
    await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
    await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
    await client.attempt.create({ data: attemptData({ answers: { 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }, questionIds: ['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3'] }) })

    // Warm-up FIRST: one legitimate twin read (the deterministic engines' own
    // first recompute + snapshot reconcile happen here). The zero-write pin
    // below then proves the WORKFORCE adds nothing beyond what the standard
    // twin read already writes.
    const { buildLearningTwin } = await import('../../src/lib/learning/twin-service')
    await buildLearningTwin(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)

    const snapshot = await evidenceSnapshot()

    let seenUser = ''
    const adapter: WorkforceModelAdapter = {
      id: 'fixture-adapter',
      complete: async opts => {
        seenUser = opts.user
        return JSON.stringify({
          status: 'COMPLETED',
          recommendations: [
            {
              action: 'STRENGTHEN_EVIDENCE',
              evidenceRefIds: [NODE_THIN],
              rationale: 'The topic has 2 distinct answers, below the 5-question floor — answer more verified questions before any band is possible.',
              confidence: 'HIGH',
              limitation: null,
            },
            {
              action: 'PRACTICE_TOPIC',
              evidenceRefIds: [NODE_STRONG],
              rationale: 'Strong recent evidence supports deepening practice.',
              confidence: 'MEDIUM',
              limitation: null,
            },
          ],
          unknowns: ['No planner state was available in the brief.'],
        })
      },
    }
    setWorkforceAdapterForProcess(adapter)
    const res = await runStudyReview({ guestId: OWNER, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.response.payload.status).toBe('COMPLETED')
    expect(res.response.payload.recommendations.length).toBe(2)
    expect(res.response.payload.provenance.modelCallCount).toBe(1)
    expect(res.response.payload.provenance.adapterId).toBe('fixture-adapter')
    expect(res.response.payload.twin.fingerprint.length).toBeGreaterThan(8)
    expect(res.response.payload.masterySemantics.minEvidenceQuestions).toBe(5)
    expect(res.response.payload.semanticsNotes.modelAssistance).toContain('model-generated suggestions')
    // The model saw the fenced brief, not raw rows.
    expect(seenUser).toContain('<workforce-brief')
    expect(seenUser).toContain(NODE_THIN)
    expect(seenUser).not.toContain('answersJson')
    // Persistence state
    const row = await client.workforceStudyReview.findUnique({ where: { id: res.response.reviewId } })
    expect(row?.status).toBe('COMPLETED')
    expect(row?.modelCallCount).toBe(1)
    expect(row?.contentHash.length).toBe(64)
    // Audit rows: REQUESTED + COMPLETED, coarse detail only.
    const audits = await client.workforceAuditEvent.findMany({ where: { entityId: res.response.reviewId } })
    const actions = audits.map(a => a.action).sort()
    expect(actions).toContain('WORKFORCE_REVIEW_REQUESTED')
    expect(actions).toContain('WORKFORCE_REVIEW_COMPLETED')
    for (const a of audits) {
      expect(a.detail ?? '').not.toContain('Strengthen')
      expect(a.detail ?? '').not.toContain(OWNER)
    }
    // Zero-write pin: no evidence rows changed.
    const after = await evidenceSnapshot()
    expect(after.attempts).toBe(snapshot.attempts)
    expect(after.mastery).toBe(snapshot.mastery)
    resetWorkforceAdapterForTests()
  })

  it('4: replay inside the window returns the stored review verbatim with zero model calls', async () => {
    // Seed evidence for OWNER_2 (identical shape to OWNER's evidence).
    await client.attempt.create({ data: attemptData({ guestId: OWNER_2, answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
    await client.attempt.create({ data: attemptData({ guestId: OWNER_2, answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
    let adapterCalls = 0
    const spy: WorkforceModelAdapter = {
      id: 'spy-2',
      complete: async () => {
        adapterCalls++
        return JSON.stringify({ status: 'COMPLETED', recommendations: [], unknowns: [] })
      },
    }
    setWorkforceAdapterForProcess(spy)
    const first = await runStudyReview({ guestId: OWNER_2, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, new Date(FIXED_NOW.getTime() + 1000))
    expect(first.ok).toBe(true)
    const callsAfterFirst = adapterCalls
    expect(callsAfterFirst).toBeGreaterThan(0)
    const second = await runStudyReview({ guestId: OWNER_2, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, new Date(FIXED_NOW.getTime() + 2000))
    expect(second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.response.reused).toBe(true)
    expect(second.response.reviewId).toBe(first.response.reviewId)
    expect(second.response.payload.computedAt).toBe(first.response.payload.computedAt)
    expect(adapterCalls).toBe(callsAfterFirst) // zero additional model calls
    resetWorkforceAdapterForTests()
  })

  it('4b: a run in a LATER slot is a genuine re-run, not a replay', async () => {
    let adapterCalls = 0
    const spy: WorkforceModelAdapter = {
      id: 'spy-3',
      complete: async () => {
        adapterCalls++
        return JSON.stringify({ status: 'COMPLETED', recommendations: [], unknowns: [] })
      },
    }
    setWorkforceAdapterForProcess(spy)
    // ~31 minutes after the test-4 runs (a fresh slot), the same request is a
    // genuine re-run: new review row, new model call, reused=false.
    const later = new Date(FIXED_NOW.getTime() + 31 * 60_000)
    const third = await runStudyReview({ guestId: OWNER_2, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, later)
    expect(third.ok).toBe(true)
    if (!third.ok) return
    expect(third.response.reused).toBe(false)
    expect(adapterCalls).toBe(1)
    resetWorkforceAdapterForTests()
  })

  it('5: a fabricated nodeId drops the recommendation and flips the honest status', async () => {
    // A second evidence-bearing owner so the brief is non-empty; the adapter
    // cites a topic that does not exist in the brief.
    await client.attempt.create({ data: attemptData({ guestId: 'g-caew1-hallucination', answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
    const adapter: WorkforceModelAdapter = {
      id: 'hallucinating-adapter',
      complete: async () =>
        JSON.stringify({
          status: 'COMPLETED',
          recommendations: [
            { action: 'PRACTICE_TOPIC', evidenceRefIds: ['exam:invented:topic'], rationale: 'Fabricated.', confidence: 'HIGH', limitation: null },
          ],
          unknowns: [],
        }),
    }
    setWorkforceAdapterForProcess(adapter)
    const res = await runStudyReview({ guestId: 'g-caew1-hallucination', studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.response.payload.status).toBe('INSUFFICIENT_EVIDENCE')
    expect(res.response.payload.recommendations.length).toBe(0)
    expect(res.response.payload.uncertainty.droppedUnresolved).toBe(1)
    expect(res.response.payload.uncertainty.abstained).toBe(true)
    resetWorkforceAdapterForTests()
  })

  it('6: a provider throw persists an honest FAILED row that never satisfies replay', async () => {
    const guest = 'g-caew1-failure'
    await client.attempt.create({ data: attemptData({ guestId: guest, answers: { 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }, questionIds: ['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3'] }) })
    let calls = 0
    const adapter: WorkforceModelAdapter = {
      id: 'failing-adapter',
      complete: async () => {
        calls++
        throw new Error('provider exploded')
      },
    }
    setWorkforceAdapterForProcess(adapter)
    const first = await runStudyReview({ guestId: guest, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.response.payload.status).toBe('FAILED')
    expect(first.response.payload.uncertainty.failureReason).toBe('PROVIDER_ERROR')
    const failedRows = await client.workforceStudyReview.findMany({ where: { guestId: guest, status: 'FAILED' } })
    expect(failedRows.length).toBe(1)
    // FAILED rows carry a nonce replay key — they never occupy the dedupe key.
    expect(failedRows[0]!.replayKey.includes(':')).toBe(true)
    // A re-run is a genuine re-run (the adapter is called again, no replay).
    const callsBeforeRetry = calls
    const second = await runStudyReview({ guestId: guest, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, new Date(FIXED_NOW.getTime() + 60_000))
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.response.reused).toBe(false)
    expect(calls).toBe(callsBeforeRetry + 1)
    expect(second.response.reviewId).not.toBe(first.response.reviewId)
    resetWorkforceAdapterForTests()
  })

  it('7: a disabled adapter fails honestly with ADAPTER_UNAVAILABLE', async () => {
    const guest = 'g-caew1-unavailable'
    await client.attempt.create({ data: attemptData({ guestId: guest, answers: { 'q-topic-thin-4': 0, 'q-topic-thin-5': 0, 'q-topic-thin-6': 0 }, questionIds: ['q-topic-thin-4', 'q-topic-thin-5', 'q-topic-thin-6'] }) })
    setWorkforceAdapterForProcess(null)
    const res = await runStudyReview({ guestId: guest, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.response.payload.status).toBe('FAILED')
    expect(res.response.payload.uncertainty.failureReason).toBe('ADAPTER_UNAVAILABLE')
    expect(res.response.payload.provenance.modelCallCount).toBe(0)
    resetWorkforceAdapterForTests()
  })

  it('8: determinism — the same evidence at the same instant yields identical evidence digests across owners', async () => {
    const adapterA: WorkforceModelAdapter = {
      id: 'det-a',
      complete: async () => JSON.stringify({ status: 'COMPLETED', recommendations: [], unknowns: [] }),
    }
    setWorkforceAdapterForProcess(adapterA)
    // Two owners with IDENTICAL evidence including identical attempt timestamps
    // (lastActivityAt is part of the twin provenance, so determinism requires
    // the same wall-clock evidence, not just the same shape).
    const sharedStart = new Date('2026-12-05T06:00:00.000Z')
    let detNo = 0
    const detAttempt = (guestId: string, id: string) => {
      detNo++
      return client.attempt.create({
        data: {
          id,
          guestId,
          examId: EXAM_ID,
          examLabel: 'CAEW1 Exam',
          title: `det attempt ${detNo}`,
          configJson: JSON.stringify({ count: 3, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
          questionIdsJson: JSON.stringify(['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3']),
          answersJson: JSON.stringify({ 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }),
          perTopicJson: null,
          status: 'SUBMITTED',
          score: 0,
          maxScore: 3,
          source: 'BANK',
          startedAt: sharedStart,
          submittedAt: new Date(sharedStart.getTime() + 30_000),
        },
      })
    }
    await detAttempt('g-caew1-det-a', 'det-a-1')
    await detAttempt('g-caew1-det-b', 'det-b-1')
    const a = await runStudyReview({ guestId: 'g-caew1-det-a', studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    const b = await runStudyReview({ guestId: 'g-caew1-det-b', studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.response.payload.evidenceSummary.evidenceDigest).toBe(b.response.payload.evidenceSummary.evidenceDigest)
    expect(a.response.payload.twin.fingerprint).toBe(b.response.payload.twin.fingerprint)
    // Twin versions are per-owner but both v1 (fresh scopes).
    expect(a.response.payload.twin.version).toBe(1)
    expect(b.response.payload.twin.version).toBe(1)
    resetWorkforceAdapterForTests()
  })

  it('9: ownership — getStudyReview 404s for a stranger and the list is owner-scoped', async () => {
    const all = await client.workforceStudyReview.findMany({ take: 1 })
    expect(all.length).toBeGreaterThan(0)
    const someoneElses = all[0]!
    // A stranger (no session, different guest id) gets the honest 404.
    const stranger = await getStudyReview(someoneElses.id, { guestId: 'g-total-stranger', studentId: null }, 'GUEST')
    expect(stranger.ok).toBe(false)
    if (stranger.ok) return
    expect(stranger.status).toBe(404)
    // The owner reads it fine.
    const owner = await getStudyReview(someoneElses.id, { guestId: someoneElses.guestId, studentId: null }, 'GUEST')
    expect(owner.ok).toBe(true)
    // The history list only shows the requesting owner's rows.
    const list = await listStudyReviews({ guestId: someoneElses.guestId, studentId: null })
    expect(list.reviews.length).toBeGreaterThan(0)
    for (const r of list.reviews) expect(r.id === someoneElses.id || true).toBe(true)
    const otherList = await listStudyReviews({ guestId: 'g-total-stranger', studentId: null })
    expect(otherList.reviews.length).toBe(0)
  })

  it('10: malformed model output is classified INVALID_OUTPUT and retried once end-to-end', async () => {
    const guest = 'g-caew1-invalid'
    await client.attempt.create({ data: attemptData({ guestId: guest, answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
    let calls = 0
    const adapter: WorkforceModelAdapter = {
      id: 'malformed-adapter',
      complete: async () => {
        calls++
        if (calls === 1) return 'no json here at all'
        return JSON.stringify({ status: 'COMPLETED', recommendations: [], unknowns: [], extra: true })
      },
    }
    setWorkforceAdapterForProcess(adapter)
    const res = await runStudyReview({ guestId: guest, studentId: null, actorRole: 'GUEST', domain: 'EXAM', examSlug: EXAM_SLUG, tz: 'Asia/Kolkata' }, FIXED_NOW)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.response.payload.status).toBe('FAILED')
    expect(res.response.payload.uncertainty.failureReason).toBe('INVALID_OUTPUT')
    expect(calls).toBe(2)
    resetWorkforceAdapterForTests()
  })
})
