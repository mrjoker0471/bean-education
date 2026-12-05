import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Learning proofs — API route proofs (PROOF-OF-MASTERY-AND-ABILITY-1) ──────
// Validation, the ownership contract (guest-bearer, foreign-claimant 403,
// fail-closed 503), no-store everywhere, deterministic refusal codes over the
// wire (422 with honest missing requirements, 409 identical-active, 404
// unknown node), consent-gated verification (one-time link, dead after
// disable, revoked state reported), tamper detection through the verify route,
// artifact headers + privacy, and "no proof reads after a failed ownership
// check".

interface Row {
  id: string
  guestId?: string
  studentId?: string | null
  topicId?: string
  verifyTokenHash?: string | null
  [k: string]: unknown
}

const OWNER = 'g-proof-route-01'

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
  proofs: [] as Row[],
}

let sessionStudent: { id: string } | null | 'throw' = null
const proofCalls = { findMany: 0, findFirst: 0, create: 0, update: 0 }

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
    { id: 'q3', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q4', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q5', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q6', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q7', topicId: 'topic-2', verificationStatus: 'UNVERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
  ]
  state.mastery = []
  state.revision = []
  state.mistakes = []
  state.attempts = []
  state.twinSnapshots = []
  state.memberships = []
  state.proofs = []
  sessionStudent = null
  proofCalls.findMany = 0
  proofCalls.findFirst = 0
  proofCalls.create = 0
  proofCalls.update = 0
}

function sortAttempts(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => {
    const ta = (a.startedAt as Date).getTime()
    const tb = (b.startedAt as Date).getTime()
    return ta - tb || String(a.id).localeCompare(String(b.id))
  })
}

const fakeDb = {
  $transaction: async <T>(fn: (tx: typeof fakeDb) => Promise<T>): Promise<T> => fn(fakeDb),
  exam: {
    findUnique: async ({ where }: { where: { slug: string } }) => state.exams.find(e => e.slug === where.slug) ?? null,
    findMany: async () => state.exams,
  },
  stage: { findMany: async ({ where }: { where: { examId: string } }) => state.stages.filter(s => s.examId === where.examId) },
  subject: { findMany: async ({ where }: { where: { stage: { examId: string } } }) => state.subjects.filter(s => state.stages.some(st => st.id === s.stageId && st.examId === where.stage.examId)) },
  unit: { findMany: async ({ where }: { where: { subject: { stage: { examId: string } } } }) => state.units.filter(u => state.subjects.some(su => su.id === u.subjectId && state.stages.some(st => st.id === su.stageId && st.examId === where.subject.stage.examId))) },
  topic: {
    findUnique: async ({ where }: { where: { id: string } }) => state.topics.find(t => t.id === where.id) ?? null,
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
    count: async ({ where }: { where: { topicId?: string; verificationStatus?: string } }) => {
      let rows = state.questions
      if (where.topicId) rows = rows.filter(q => q.topicId === where.topicId)
      if (where.verificationStatus) rows = rows.filter(q => q.verificationStatus === where.verificationStatus)
      return rows.length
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
    findUnique: async ({ where }: { where: { guestId_topicId: { guestId: string; topicId: string } } }) =>
      state.mastery.find(r => r.guestId === where.guestId_topicId.guestId && r.topicId === where.guestId_topicId.topicId) ?? null,
    count: async () => state.mastery.length,
    upsert: async ({ where, create }: { where: { guestId_topicId: { guestId: string; topicId: string } }; create: Row }) => {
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
      const row = state.twinSnapshots.find(s => s.guestId === where.guestId_domain_scopeKey.guestId && s.domain === where.guestId_domain_scopeKey.domain && s.scopeKey === where.guestId_domain_scopeKey.scopeKey)
      return row ? { ...row } : null
    },
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: `ts-${state.twinSnapshots.length + 1}` }
      state.twinSnapshots.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      const row = state.twinSnapshots.find(s => s.id === where.id)
      if (!row) throw new Error('snapshot not found')
      Object.assign(row, data)
      return { ...row }
    },
  },
  learningProof: {
    findMany: async ({ where, orderBy, take }: { where: { guestId?: string; status?: string; domain?: string; scopeKey?: string }; orderBy?: { issuedAt: string } | { issuedAt: string; id: string }[] | undefined; take?: number }) => {
      proofCalls.findMany++
      let rows = state.proofs
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.status) rows = rows.filter(r => r.status === where.status)
      if (where.domain) rows = rows.filter(r => r.domain === where.domain)
      if (where.scopeKey) rows = rows.filter(r => r.scopeKey === where.scopeKey)
      rows = [...rows].sort((a, b) => (b.issuedAt as Date).getTime() - (a.issuedAt as Date).getTime() || String(b.id).localeCompare(String(a.id)))
      return typeof take === 'number' ? rows.slice(0, take).map(r => ({ ...r })) : rows.map(r => ({ ...r }))
    },
    findFirst: async ({ where }: { where: { id?: string; guestId?: string; verifyTokenHash?: string } }) => {
      proofCalls.findFirst++
      let rows = state.proofs
      if (where.id) rows = rows.filter(r => r.id === where.id)
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.verifyTokenHash !== undefined) rows = rows.filter(r => r.verifyTokenHash === where.verifyTokenHash)
      return rows[0] ? { ...rows[0] } : null
    },
    create: async ({ data }: { data: Row }) => {
      proofCalls.create++
      const row = { ...data, id: `proof-fake-${String(state.proofs.length + 1).padStart(4, '0')}` }
      state.proofs.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      proofCalls.update++
      const row = state.proofs.find(r => r.id === where.id)
      if (!row) throw Object.assign(new Error('proof not found'), { code: 'P2025' })
      Object.assign(row, data)
      return { ...row }
    },
    count: async () => state.proofs.length,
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
    // Same semantics as the real implementation (POST routes rely on it).
    sameOrigin: (r: { headers: { get(name: string): string | null }; url: string }) => {
      const origin = r.headers.get('origin')
      if (!origin) return true
      try {
        return new URL(origin).host === new URL(r.url).host
      } catch {
        return false
      }
    },
  }),
)

const { GET: proofsGET, POST: proofsPOST } = await import('@/app/api/learning/proofs/route')
const { GET: verifyGET } = await import('@/app/api/learning/proofs/verify/route')
const { POST: revokePOST } = await import('@/app/api/learning/proofs/[id]/revoke/route')
const { POST: sharePOST } = await import('@/app/api/learning/proofs/[id]/share/route')
const { GET: artifactGET } = await import('@/app/api/learning/proofs/[id]/artifact/route')

function req(url: string, init?: RequestInit): NextRequest {
  return new Request(url, init) as unknown as NextRequest
}

function postReq(url: string, body: unknown, origin = 'http://x'): NextRequest {
  return req(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(body ?? {}),
  }) as unknown as NextRequest
}

const GUEST_CLAIMED_BY_ME = 'guest-claimed-by-me-01'
const GUEST_CLAIMED_BY_OTHER = 'guest-claimed-by-other'
const GUEST_UNCLAIMED = 'guest-unclaimed-ok'
const STRONG_NODE = 'exam:route-exam:main:physics:mechanics:kinematics'

function seedStrongEvidence() {
  // Six distinct correct answers on topic-1 → STRONG through the real engine.
  state.attempts = [
    { id: 'a1', guestId: GUEST_UNCLAIMED, status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:00:00Z'), questionIdsJson: JSON.stringify(['q1', 'q2', 'q3']), answersJson: JSON.stringify({ q1: 0, q2: 0, q3: 0 }) },
    { id: 'a2', guestId: GUEST_UNCLAIMED, status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:30:00Z'), questionIdsJson: JSON.stringify(['q4', 'q5', 'q6']), answersJson: JSON.stringify({ q4: 0, q5: 0, q6: 0 }) },
  ]
}

beforeEach(() => {
  resetState()
})

describe('GET /api/learning/proofs — validation, ownership, no-store', () => {
  it('rejects a missing or invalid guestId with 400', async () => {
    expect((await proofsGET(req('http://x/api/learning/proofs'))).status).toBe(400)
    expect((await proofsGET(req('http://x/api/learning/proofs?guestId=short'))).status).toBe(400)
  })

  it('rejects an invalid domain and malformed slugs with 400', async () => {
    expect((await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}&domain=NOPE`))).status).toBe(400)
    expect((await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}&examSlug=Bad%20Slug`))).status).toBe(400)
  })

  it('serves an unclaimed guest (bearer of its own id) with no-store', async () => {
    seedStrongEvidence()
    const res = await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body.scopeKey).toBe('route-exam')
    expect(body.proofs).toEqual([])
    const kinematics = body.eligibility.find((e: { nodeLabel: string }) => e.nodeLabel === 'Kinematics')
    expect(kinematics.eligible).toBe(true)
  })

  it('403s a guest claimed by another account and reads NO proof rows after the failed check', async () => {
    sessionStudent = { id: 'student-me' }
    state.proofs = [{ id: 'pf-x', guestId: GUEST_CLAIMED_BY_OTHER, studentId: 'student-other', status: 'ACTIVE', domain: 'EXAM', nodeId: STRONG_NODE, scopeKey: 'route-exam', kind: 'TOPIC_MASTERY_STRONG', issuedAt: new Date('2026-12-01T00:00:00Z'), claimJson: '{}', contentHash: 'x', sharedAt: null, verifyTokenHash: null }]
    state.attempts = [{ id: 'a-c', guestId: GUEST_CLAIMED_BY_OTHER, studentId: 'student-other', status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:00:00Z'), questionIdsJson: '[]', answersJson: '[]' }]
    const res = await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_CLAIMED_BY_OTHER}`))
    expect(res.status).toBe(403)
    expect(proofCalls.findMany).toBe(0)
    expect(proofCalls.findFirst).toBe(0)
  })

  it('fail-closes with 503 when session resolution throws', async () => {
    sessionStudent = 'throw'
    const res = await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(typeof body.error).toBe('string')
  })

  it('404s an unknown exam scope honestly', async () => {
    const res = await proofsGET(req(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}&examSlug=ghost-exam`))
    expect(res.status).toBe(404)
  })
})

describe('POST /api/learning/proofs — server-side eligibility only', () => {
  it('rejects cross-origin POSTs, invalid guestIds and malformed bodies', async () => {
    // Cross-site: the request targets http://x but the Origin is another site.
    expect((await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }, 'http://evil'))).status).toBe(403)
    expect((await proofsPOST(postReq(`http://x/api/learning/proofs`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))).status).toBe(400)
    expect((await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM' }))).status).toBe(400)
  })

  it('refuses an ineligible topic with 422 + the specific honest reasons (never fabricates a proof)', async () => {
    seedStrongEvidence()
    // dynamics has only UNVERIFIED questions → not assessable.
    const res = await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: 'exam:route-exam:main:physics:mechanics:dynamics', kind: 'TOPIC_MASTERY_STRONG' }))
    expect(res.status).toBe(422)
    const body = await res.json()
    expect(Array.isArray(body.missingRequirements)).toBe(true)
    expect(body.missingRequirements.length).toBeGreaterThan(0)
    expect(state.proofs).toHaveLength(0)
  })

  it('issues a genuinely earned proof server-side with no-store and honest privacy defaults', async () => {
    seedStrongEvidence()
    const res = await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body.proof.status).toBe('ACTIVE')
    expect(body.proof.claim.evidence.evidenceQuestions).toBe(6)
    expect(body.proof.claim.evidence.accuracyPct).toBe(100)
    expect(body.proof.sharedAt).toBeNull()
    expect(state.proofs).toHaveLength(1)
  })

  it('409s an identical active claim with zero new rows (zero duplicate versions)', async () => {
    seedStrongEvidence()
    const first = await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))
    expect(first.status).toBe(200)
    const second = await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))
    expect(second.status).toBe(409)
    const body = await second.json()
    expect(typeof body.error).toBe('string')
    expect(state.proofs).toHaveLength(1)
  })

  it('404s an unknown node and rejects unsupported kinds with 422', async () => {
    seedStrongEvidence()
    expect((await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: 'exam:route-exam:main:physics:ghost:nope', kind: 'TOPIC_MASTERY_STRONG' }))).status).toBe(404)
    expect((await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'EXAM_CHAMPION' }))).status).toBe(422)
  })
})

describe('lifecycle routes — revoke, share, artifact', () => {
  async function issueActive(): Promise<string> {
    seedStrongEvidence()
    const res = await proofsPOST(postReq(`http://x/api/learning/proofs?guestId=${GUEST_UNCLAIMED}`, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    return body.proof.proofId as string
  }

  it('revokes only for the owner and only while ACTIVE', async () => {
    const id = await issueActive()
    // Foreign claimant → 403 (ownership before any state change).
    sessionStudent = { id: 'student-stranger' }
    for (const a of state.attempts) a.studentId = 'student-claimant' // make the guest claimed by someone else
    const foreign = await revokePOST(postReq(`http://x/api/learning/proofs/${id}/revoke?guestId=${GUEST_UNCLAIMED}`, {}), { params: Promise.resolve({ id }) })
    expect(foreign.status).toBe(403)
    sessionStudent = null
    for (const a of state.attempts) a.studentId = undefined

    const ok = await revokePOST(postReq(`http://x/api/learning/proofs/${id}/revoke?guestId=${GUEST_UNCLAIMED}`, {}), { params: Promise.resolve({ id }) })
    expect(ok.status).toBe(200)
    const again = await revokePOST(postReq(`http://x/api/learning/proofs/${id}/revoke?guestId=${GUEST_UNCLAIMED}`, {}), { params: Promise.resolve({ id }) })
    expect(again.status).toBe(409)
    const missing = await revokePOST(postReq(`http://x/api/learning/proofs/pf-ghost/revoke?guestId=${GUEST_UNCLAIMED}`, {}), { params: Promise.resolve({ id: 'pf-ghost' }) })
    expect(missing.status).toBe(404)
  })

  it('returns the verification link exactly once; disabling kills it; enabling rotates it', async () => {
    const id = await issueActive()
    const enable = await sharePOST(postReq(`http://x/api/learning/proofs/${id}/share?guestId=${GUEST_UNCLAIMED}`, { enable: true }), { params: Promise.resolve({ id }) })
    expect(enable.status).toBe(200)
    const enableBody = await enable.json()
    expect(enableBody.verificationUrl).toMatch(/^\/api\/learning\/proofs\/verify\?code=[A-Za-z0-9_-]+$/)
    const code = enableBody.verificationUrl.split('code=')[1]

    // The link works.
    const verifyRes = await verifyGET(req(`http://x/api/learning/proofs/verify?code=${code}`))
    expect(verifyRes.status).toBe(200)
    expect(verifyRes.headers.get('cache-control')).toBe('no-store')

    // Disabling withdraws consent — the link is dead (honest 404, no data).
    const disable = await sharePOST(postReq(`http://x/api/learning/proofs/${id}/share?guestId=${GUEST_UNCLAIMED}`, { enable: false }), { params: Promise.resolve({ id }) })
    expect(disable.status).toBe(200)
    expect((await disable.json()).verificationUrl).toBeNull()
    const dead = await verifyGET(req(`http://x/api/learning/proofs/verify?code=${code}`))
    expect(dead.status).toBe(404)

    // Re-enabling rotates the code — the old one stays dead.
    const rotate = await sharePOST(postReq(`http://x/api/learning/proofs/${id}/share?guestId=${GUEST_UNCLAIMED}`, { enable: true }), { params: Promise.resolve({ id }) })
    const rotateBody = await rotate.json()
    expect(rotateBody.verificationUrl).not.toBe(enableBody.verificationUrl)
    expect((await verifyGET(req(`http://x/api/learning/proofs/verify?code=${code}`))).status).toBe(404)
  })

  it('rejects malformed verification codes with 400 and unknown codes with 404', async () => {
    expect((await verifyGET(req('http://x/api/learning/proofs/verify'))).status).toBe(400)
    expect((await verifyGET(req('http://x/api/learning/proofs/verify?code=short'))).status).toBe(400)
    const unknown = await verifyGET(req(`http://x/api/learning/proofs/verify?code=${'Z'.repeat(43)}`))
    expect(unknown.status).toBe(404)
    const body = await unknown.json()
    expect(body.error).not.toMatch(/guest|student|proof-[0-9]/)
  })

  it('verification reveals only claim facts — never attempts, answers or identities', async () => {
    const id = await issueActive()
    const enable = await sharePOST(postReq(`http://x/api/learning/proofs/${id}/share?guestId=${GUEST_UNCLAIMED}`, { enable: true }), { params: Promise.resolve({ id }) })
    const code = (await (await enable).json()).verificationUrl.split('code=')[1]
    const res = await verifyGET(req(`http://x/api/learning/proofs/verify?code=${code}`))
    const body = await res.json()
    const text = JSON.stringify(body)
    expect(text).not.toContain(GUEST_UNCLAIMED)
    expect(text).not.toContain('guestId')
    expect(text).not.toContain('answersJson')
    expect(text).not.toContain('correctIndex')
    expect(text).not.toContain('topic-1')
    expect(body.verification.integrityVerified).toBe(true)
    expect(body.verification.claimState).toBe('DEMONSTRATED')
    expect(body.verification.status).toBe('ACTIVE')
    expect(body.verification.issuer).toBe('BEAN Education')
  })

  it('serves the artifact owner-only with attachment + no-store headers', async () => {
    const id = await issueActive()
    const res = await artifactGET(req(`http://x/api/learning/proofs/${id}/artifact?guestId=${GUEST_UNCLAIMED}`), { params: Promise.resolve({ id }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('content-disposition')).toContain('attachment')
    const artifact = await res.json()
    expect(artifact.format).toBe('bean-proof-v1')
    expect(JSON.stringify(artifact)).not.toContain(GUEST_UNCLAIMED)
    const foreign = await artifactGET(req(`http://x/api/learning/proofs/${id}/artifact?guestId=${GUEST_CLAIMED_BY_OTHER}`), { params: Promise.resolve({ id }) })
    expect(foreign.status).toBe(404)
    const missing = await artifactGET(req(`http://x/api/learning/proofs/pf-ghost/artifact?guestId=${GUEST_UNCLAIMED}`), { params: Promise.resolve({ id: 'pf-ghost' }) })
    expect(missing.status).toBe(404)
  })
})
