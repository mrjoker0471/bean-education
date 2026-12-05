import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Learning Digital Twin — API route proofs (LEARNING-DIGITAL-TWIN-1) ───────
// Guest-id validation, the ownership contract (guest-bearer, foreign-claimant
// 403, fail-closed 503), no-store on private learner payloads, honest 404 for
// unknown scopes, no snapshot read/write after a failed ownership check, and
// idempotent verified snapshots over the wire (identical recomputation returns
// the same fingerprint and version).

interface Row {
  id: string
  guestId?: string
  studentId?: string | null
  topicId?: string
  [k: string]: unknown
}

const OWNER = 'g-twin-route-01'

const state = {
  exams: [] as Row[],
  stages: [] as Row[],
  subjects: [] as Row[],
  units: [] as Row[],
  topics: [] as Row[],
  questions: [] as Row[],
  mastery: [] as Row[],
  revision: [] as Row[],
  mistakes: [] as Row[],
  attempts: [] as Row[],
  twinSnapshots: [] as Row[],
  memberships: [] as Row[],
}

let sessionStudent: { id: string } | null | 'throw' = null
const snapshotCalls = { findUnique: 0, create: 0, update: 0 }
const masteryUpserts: Row[] = []

function resetState() {
  state.exams = [
    { id: 'exam-1', slug: 'route-exam', name: 'Route Exam', shortName: 'RE', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: 'cat-route' },
  ]
  state.stages = [{ id: 'stage-1', examId: 'exam-1', slug: 'main', name: 'Main', order: 1 }]
  state.subjects = [{ id: 'subject-1', stageId: 'stage-1', slug: 'physics', name: 'Physics', order: 1 }]
  state.units = [{ id: 'unit-1', subjectId: 'subject-1', slug: 'mechanics', name: 'Mechanics', order: 1 }]
  state.topics = [
    { id: 'topic-1', unitId: 'unit-1', slug: 'kinematics', name: 'Kinematics', order: 1 },
    { id: 'topic-2', unitId: 'unit-1', slug: 'dynamics', name: 'Dynamics', order: 2 },
  ]
  state.questions = [
    { id: 'q1', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q2', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q3', topicId: 'topic-2', verificationStatus: 'UNVERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
  ]
  state.mastery = []
  state.revision = []
  state.mistakes = []
  state.attempts = []
  state.twinSnapshots = []
  state.memberships = []
  sessionStudent = null
  snapshotCalls.findUnique = 0
  snapshotCalls.create = 0
  snapshotCalls.update = 0
  masteryUpserts.length = 0
}

function sortAttempts(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => {
    const ta = (a.startedAt as Date).getTime()
    const tb = (b.startedAt as Date).getTime()
    return ta - tb || String(a.id).localeCompare(String(b.id))
  })
}

const fakeDb = {
  exam: {
    findUnique: async ({ where }: { where: { slug: string } }) => state.exams.find(e => e.slug === where.slug) ?? null,
    findMany: async () => state.exams,
  },
  stage: { findMany: async ({ where }: { where: { examId: string } }) => state.stages.filter(s => s.examId === where.examId) },
  subject: { findMany: async ({ where }: { where: { stage: { examId: string } } }) => state.subjects.filter(s => state.stages.some(st => st.id === s.stageId && st.examId === where.stage.examId)) },
  unit: { findMany: async ({ where }: { where: { subject: { stage: { examId: string } } } }) => state.units.filter(u => state.subjects.some(su => su.id === u.subjectId && state.stages.some(st => st.id === su.stageId && st.examId === where.subject.stage.examId))) },
  topic: {
    findMany: async ({ where }: { where: { unit?: { subject: { stage: { examId: string } } }; id?: { in?: string[] } } }) => {
      const enrich = (t: Row) => {
        const unit = state.units.find(u => u.id === t.unitId)
        const subject = unit ? state.subjects.find(su => su.id === unit.subjectId) : undefined
        const stage = subject ? state.stages.find(st => st.id === subject.stageId) : undefined
        const exam = stage ? state.exams.find(e => e.id === stage.examId) : undefined
        return {
          ...t,
          unit: {
            slug: unit?.slug,
            name: unit?.name,
            subject: {
              slug: subject?.slug,
              name: subject?.name,
              stage: {
                slug: stage?.slug,
                name: stage?.name,
                exam: { slug: exam?.slug, name: exam?.name, shortName: exam?.shortName },
              },
            },
          },
        }
      }
      if (where.id?.in) {
        return state.topics.filter(t => (where.id!.in as string[]).includes(t.id)).map(enrich)
      }
      const examId = (where as { unit?: { subject: { stage: { examId: string } } } }).unit?.subject.stage.examId
      if (examId === undefined) return state.topics.map(enrich)
      return state.topics
        .filter(t => state.units.some(u => u.id === t.unitId && state.subjects.some(su => su.id === u.subjectId && state.stages.some(st => st.id === su.stageId && st.examId === examId))))
        .map(enrich)
    },
  },
  question: {
    groupBy: async ({ where }: { where: { topicId?: { in?: string[] }; verificationStatus?: string } }) => {
      let rows = state.questions
      if (where.topicId?.in) rows = rows.filter(q => (where.topicId!.in as string[]).includes(q.topicId as string))
      if (where.verificationStatus) rows = rows.filter(q => q.verificationStatus === where.verificationStatus)
      const byTopic = new Map<string, number>()
      for (const q of rows) byTopic.set(q.topicId as string, (byTopic.get(q.topicId as string) ?? 0) + 1)
      return [...byTopic.entries()].map(([topicId, n]) => ({ topicId, _count: { _all: n } }))
    },
    findMany: async ({ where }: { where: { id?: { in?: string[] } } }) => {
      if (where.id?.in) return state.questions.filter(q => (where.id!.in as string[]).includes(q.id))
      return state.questions
    },
  },
  topicMastery: {
    findMany: async ({ where }: { where: { guestId?: string; topicId?: { in?: string[] } } }) => {
      let rows = state.mastery
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.topicId?.in) rows = rows.filter(r => (where.topicId!.in as string[]).includes(r.topicId as string))
      return rows
    },
    count: async () => state.mastery.length,
    // The recompute engine's write path — recorded so tests can prove
    // "recompute-then-read" happened through the EXISTING engine.
    upsert: async ({ where, create }: { where: { guestId_topicId: { guestId: string; topicId: string } }; create: Row }) => {
      masteryUpserts.push(create)
      const existing = state.mastery.find(r => r.guestId === where.guestId_topicId.guestId && r.topicId === where.guestId_topicId.topicId)
      if (existing) Object.assign(existing, create)
      else state.mastery.push({ ...create, guestId: where.guestId_topicId.guestId, topicId: where.guestId_topicId.topicId, computedAt: new Date() })
      return existing ?? create
    },
  },
  revisionScheduleItem: { findMany: async () => state.revision },
  mistakeRecord: {
    groupBy: async ({ where }: { where: { guestId?: string; topicId?: { in?: string[] }; category?: string } }) => {
      let rows = state.mistakes
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.topicId?.in) rows = rows.filter(r => (where.topicId!.in as string[]).includes(r.topicId as string))
      if (where.category) rows = rows.filter(r => r.category === where.category)
      const byTopic = new Map<string, number>()
      for (const r of rows) byTopic.set(r.topicId as string, (byTopic.get(r.topicId as string) ?? 0) + 1)
      return [...byTopic.entries()].map(([topicId, n]) => ({ topicId, _count: { _all: n } }))
    },
    count: async () => state.mistakes.length,
    findMany: async ({ where }: { where: { guestId?: string; topicId?: string } }) =>
      state.mistakes.filter(r => (where.guestId ? r.guestId === where.guestId : true) && (where.topicId ? r.topicId === where.topicId : true)),
  },
  studyDocument: { findMany: async () => [] },
  // Cursor-paginated streaming (the mastery engine's evidence scan): honour
  // cursor+skip exactly, or the engine's loop never terminates.
  attempt: {
    findMany: async ({ where, cursor, skip, take }: { where: { guestId?: string; status?: { in?: string[] } }; cursor?: { id: string }; skip?: number; take?: number }) => {
      let rows = sortAttempts(state.attempts)
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.status?.in) rows = rows.filter(r => (where.status!.in as string[]).includes(r.status as string))
      if (cursor) {
        const idx = rows.findIndex(r => r.id === cursor.id)
        if (idx === -1) return []
        rows = rows.slice(idx + (skip ?? 1))
      }
      return typeof take === 'number' ? rows.slice(0, take) : rows
    },
    findFirst: async ({ where, orderBy }: { where: { guestId?: string }; orderBy?: { startedAt: string } }) => {
      let rows = state.attempts.filter(r => (where.guestId ? r.guestId === where.guestId : true))
      if (orderBy?.startedAt === 'desc') rows = sortAttempts(rows).reverse()
      return rows[0] ?? null
    },
  },
  learningTwinSnapshot: {
    findUnique: async ({ where }: { where: { guestId_domain_scopeKey: { guestId: string; domain: string; scopeKey: string } } }) => {
      snapshotCalls.findUnique++
      const row = state.twinSnapshots.find(s => s.guestId === where.guestId_domain_scopeKey.guestId && s.domain === where.guestId_domain_scopeKey.domain && s.scopeKey === where.guestId_domain_scopeKey.scopeKey)
      return row ? { ...row } : null // clones, like real Prisma results
    },
    create: async ({ data }: { data: Row }) => {
      snapshotCalls.create++
      const row = { ...data, id: `ts-${state.twinSnapshots.length + 1}` }
      state.twinSnapshots.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      snapshotCalls.update++
      const row = state.twinSnapshots.find(s => s.id === where.id)
      if (!row) throw new Error('snapshot not found')
      Object.assign(row, data)
      return { ...row }
    },
  },
  organizationMembership: { findMany: async ({ where }: { where: { studentId?: string; status?: string } }) => state.memberships.filter(m => (where.studentId ? m.studentId === where.studentId : true) && (where.status ? m.status === where.status : true)) },
  academicCourse: { findMany: async () => [] },
  academicTopicMastery: { findMany: async () => [], count: async () => 0 },
  academicQuestion: { groupBy: async () => [], count: async () => 0 },
  academicTopic: { findMany: async () => [], findUnique: async () => null },
  studyPlanTask: { findFirst: async () => null, findMany: async () => [] },
  learningAction: { findMany: async () => [] },
  studyGoal: { findMany: async () => [] },
  riisheStudioActivity: { findMany: async () => [] },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () =>
  completeAuthMock({
    getSessionStudent: async () => {
      if (sessionStudent === 'throw') throw new Error('session store unavailable')
      return sessionStudent
    },
  }),
)

const { GET: twinGET } = await import('@/app/api/learning/twin/route')

function req(url: string): NextRequest {
  return new Request(url) as unknown as NextRequest
}

const GUEST_CLAIMED_BY_ME = 'guest-claimed-by-me-01'
const GUEST_CLAIMED_BY_OTHER = 'guest-claimed-by-other'
const GUEST_UNCLAIMED = 'guest-unclaimed-ok'

beforeEach(() => {
  resetState()
})

describe('GET /api/learning/twin — validation and ownership', () => {
  it('rejects a missing or invalid guestId with 400', async () => {
    const missing = await twinGET(req('http://x/api/learning/twin'))
    expect(missing.status).toBe(400)
    const invalid = await twinGET(req('http://x/api/learning/twin?guestId=short'))
    expect(invalid.status).toBe(400)
  })

  it('rejects an invalid domain with 400', async () => {
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}&domain=NOPE`))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(typeof body.error).toBe('string')
  })

  it('rejects malformed slugs with 400', async () => {
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}&examSlug=Bad%20Slug`))
    expect(res.status).toBe(400)
  })

  it('serves an unclaimed guest (bearer mode) with no-store and honest categories', async () => {
    state.attempts = [{ id: 'a1', guestId: GUEST_UNCLAIMED, studentId: null, status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T00:00:00Z'), questionIdsJson: '[]', answersJson: '{}' }]
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body.twin.state.domain).toBe('EXAM')
    expect(body.twin.state.scopeKey).toBe('route-exam')
    expect(body.twin.version).toBe(1)
    expect(body.twin.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(body.exams.length).toBe(1)
    expect(body.courses).toBeNull()
  })

  it('recomputes mastery through the EXISTING engine before reading (fresh source truth)', async () => {
    state.attempts = [
      {
        id: 'a1',
        guestId: GUEST_UNCLAIMED,
        studentId: null,
        status: 'SUBMITTED',
        source: 'BANK',
        startedAt: new Date('2026-12-01T00:00:00Z'),
        submittedAt: new Date('2026-12-01T00:01:00Z'),
        questionIdsJson: JSON.stringify(['q1', 'q2']),
        answersJson: JSON.stringify({ q1: 0, q2: 0 }),
      },
    ]
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    expect(res.status).toBe(200)
    // The recompute engine wrote the mastery row (2 distinct correct answers →
    // INSUFFICIENT_EVIDENCE — below the 5-question threshold, never a band).
    expect(masteryUpserts.length).toBeGreaterThan(0)
    const row = state.mastery.find(r => r.topicId === 'topic-1')
    expect(row).toBeDefined()
    expect(row!.status).toBe('INSUFFICIENT_EVIDENCE')
    const body = await res.json()
    const topic = body.twin.state.topics.find((t: { nodeId: string }) => t.nodeId.endsWith(':kinematics'))
    expect(topic.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(topic.provenance.distinctEvidence).toBe(2)
  })

  it('rejects a signed-in account that did not claim this guest identity (403) with no snapshot access', async () => {
    state.attempts = [{ id: 'a1', guestId: GUEST_CLAIMED_BY_OTHER, studentId: 'student-other', status: 'SUBMITTED', source: 'BANK', startedAt: new Date(), questionIdsJson: '[]', answersJson: '{}' }]
    sessionStudent = { id: 'student-attacker' }
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_CLAIMED_BY_OTHER}`))
    expect(res.status).toBe(403)
    expect(snapshotCalls.findUnique).toBe(0)
    expect(snapshotCalls.create).toBe(0)
    expect(masteryUpserts.length).toBe(0)
  })

  it('fails closed with 503 when the session store throws (no snapshot access)', async () => {
    sessionStudent = 'throw'
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error).toBe('Account ownership could not be verified. Please retry.')
    expect(snapshotCalls.findUnique).toBe(0)
    expect(snapshotCalls.create).toBe(0)
  })

  it('a signed-in claimant can read their own twin', async () => {
    state.attempts = [{ id: 'a1', guestId: GUEST_CLAIMED_BY_ME, studentId: 'student-me', status: 'SUBMITTED', source: 'BANK', startedAt: new Date(), questionIdsJson: '[]', answersJson: '{}' }]
    sessionStudent = { id: 'student-me' }
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_CLAIMED_BY_ME}`))
    expect(res.status).toBe(200)
  })

  it('returns an honest 404 for an unknown exam scope and writes no snapshot', async () => {
    const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}&examSlug=no-such-exam`))
    expect(res.status).toBe(404)
    expect(state.twinSnapshots.length).toBe(0)
  })
})

describe('GET /api/learning/twin — verified snapshot behaviour over the wire', () => {
  function seedEvidence() {
    state.attempts = [
      {
        id: 'a1',
        guestId: GUEST_UNCLAIMED,
        studentId: null,
        status: 'SUBMITTED',
        source: 'BANK',
        startedAt: new Date('2026-12-01T00:00:00Z'),
        submittedAt: new Date('2026-12-01T00:01:00Z'),
        questionIdsJson: JSON.stringify(['q1', 'q2']),
        answersJson: JSON.stringify({ q1: 0, q2: 0 }),
      },
    ]
  }

  it('converges when a concurrent computation wins the first-snapshot race (P2002 → re-read, no 500)', async () => {
    seedEvidence()
    // Simulate the concurrent loser: the first create discovers the row was
    // already written by the racing winner (unique-key violation), exactly as
    // two StrictMode-mounted twin reads collide on the very first computation.
    const originalCreate = fakeDb.learningTwinSnapshot.create
    let racedOnce = false
    fakeDb.learningTwinSnapshot.create = async (args: { data: Row }) => {
      if (!racedOnce) {
        racedOnce = true
        // The concurrent winner inserts the row with the SAME canonical state.
        await originalCreate(args)
        const err = new Error('Unique constraint failed on the fields: (`guestId`,`domain`,`scopeKey`)') as Error & { code?: string }
        err.code = 'P2002'
        throw err
      }
      return originalCreate(args)
    }
    try {
      const res = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
      expect(res.status).toBe(200) // the loser converged instead of erroring
      const body = await res.json()
      expect(body.twin.version).toBe(1)
      expect(body.twin.reproduced).toBe(true) // the winner's row byte-matched
      expect(state.twinSnapshots.length).toBe(1) // exactly one row — converged
    } finally {
      fakeDb.learningTwinSnapshot.create = originalCreate
    }
  })

  it('an identical recomputation reproduces the same fingerprint and version (no churn)', async () => {
    seedEvidence()
    const first = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    expect(first.status).toBe(200)
    const firstBody = await first.json()
    expect(firstBody.twin.version).toBe(1)
    expect(firstBody.twin.reproduced).toBe(false)

    const second = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    const secondBody = await second.json()
    expect(secondBody.twin.reproduced).toBe(true)
    expect(secondBody.twin.version).toBe(1)
    expect(secondBody.twin.fingerprint).toBe(firstBody.twin.fingerprint)
    expect(secondBody.twin.computedAt).toBe(firstBody.twin.computedAt)
    expect(snapshotCalls.create).toBe(1)
    expect(snapshotCalls.update).toBe(0)
  })

  it('a genuine evidence change records exactly one new version with the factual diff', async () => {
    seedEvidence()
    const first = (await (await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))).json())

    state.attempts.push({
      id: 'a2',
      guestId: GUEST_UNCLAIMED,
      studentId: null,
      status: 'SUBMITTED',
      source: 'BANK',
      startedAt: new Date('2026-12-02T00:00:00Z'),
      submittedAt: new Date('2026-12-02T00:01:00Z'),
      questionIdsJson: JSON.stringify(['q1', 'q2']),
      answersJson: JSON.stringify({ q1: 1, q2: 1 }),
    })

    const second = await twinGET(req(`http://x/api/learning/twin?guestId=${GUEST_UNCLAIMED}`))
    const secondBody = await second.json()
    expect(secondBody.twin.version).toBe(first.twin.version + 1)
    expect(secondBody.twin.reproduced).toBe(false)
    expect(secondBody.twin.previousFingerprint).toBe(first.twin.fingerprint)
    expect(secondBody.twin.changes).not.toBeNull()
    expect(secondBody.twin.changes.topicChanges.length).toBeGreaterThan(0)
    const change = secondBody.twin.changes.topicChanges[0]
    expect(change.to.accuracyPct).toBe(0) // both re-answered wrongly — honest 0% with evidence, not absence
    expect(change.to.distinctEvidence).toBe(2)
    expect(change.from.distinctEvidence).toBe(2)
    // The stored snapshot row carries the transition record.
    const row = state.twinSnapshots[0]
    expect(row.previousFingerprint).toBe(first.twin.fingerprint)
    expect(row.changeSummaryJson).not.toBeNull()
  })
})
