import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Portable Learning Passport — API route proofs (PLP-1) ─────────────────────
// Validation, the ownership contract (guest-bearer, foreign-claimant 403,
// fail-closed 503), no-store everywhere, the download disposition, consent
// gating (one-time code, dead after disable, rotated on re-enable), public-by-
// token verification of the CURRENT record facts, rate limits, and the privacy
// pins over the wire: no identity, no answers, no internal ids, no codes.

interface Row {
  id: string
  guestId?: string
  studentId?: string | null
  topicId?: string
  tokenHash?: string | null
  sharedAt?: Date | null
  [k: string]: unknown
}

const OWNER = 'g-passport-route-01'
const SHARE_LIMIT_GUEST = 'g-passport-share-limit'
const VERIFY_LIMIT_GUEST = 'g-passport-verify-limit'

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
  shares: [] as Row[],
  credentials: [] as Row[],
}

let sessionStudent: { id: string } | null | 'throw' = null
const passportShareCalls = { findUnique: 0, findFirst: 0, create: 0, update: 0 }
const credentialCalls = { findMany: 0 }
const attemptFindFirstCalls = { count: 0 }

function resetState() {
  state.exams = [
    { id: 'exam-1', slug: 'route-exam', name: 'Route Exam', shortName: 'RE', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: 'cat-route' },
  ]
  state.stages = [{ id: 'stage-1', examId: 'exam-1', slug: 'main', name: 'Main', order: 1 }]
  state.subjects = [{ id: 'subject-1', stageId: 'stage-1', slug: 'physics', name: 'Physics', order: 1 }]
  state.units = [{ id: 'unit-1', subjectId: 'subject-1', slug: 'mechanics', name: 'Mechanics', order: 1 }]
  state.topics = [
    { id: 'topic-1', unitId: 'unit-1', slug: 'kinematics', name: 'Kinematics', order: 1 },
  ]
  state.questions = [
    { id: 'q1', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q2', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q3', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q4', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q5', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
    { id: 'q6', topicId: 'topic-1', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) },
  ]
  state.mastery = []
  state.revision = []
  state.mistakes = []
  state.attempts = []
  state.twinSnapshots = []
  state.memberships = []
  state.proofs = []
  state.shares = []
  state.credentials = []
  sessionStudent = null
  passportShareCalls.findUnique = 0
  passportShareCalls.findFirst = 0
  passportShareCalls.create = 0
  passportShareCalls.update = 0
  credentialCalls.findMany = 0
  attemptFindFirstCalls.count = 0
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
      if (where.id?.in) return state.topics.filter(t => (where.id!.in as string[]).includes(t.id)).map(enrich)
      return state.topics.map(enrich)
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
      attemptFindFirstCalls.count++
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
    findMany: async ({ where, orderBy, take }: { where: { guestId?: string; status?: string; domain?: string; scopeKey?: string }; orderBy?: unknown; take?: number }) => {
      let rows = state.proofs
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.status) rows = rows.filter(r => r.status === where.status)
      if (where.domain) rows = rows.filter(r => r.domain === where.domain)
      if (where.scopeKey) rows = rows.filter(r => r.scopeKey === where.scopeKey)
      rows = [...rows].sort((a, b) => (b.issuedAt as Date).getTime() - (a.issuedAt as Date).getTime() || String(b.id).localeCompare(String(a.id)))
      return typeof take === 'number' ? rows.slice(0, take).map(r => ({ ...r })) : rows.map(r => ({ ...r }))
    },
    findFirst: async ({ where }: { where: { id?: string; guestId?: string; verifyTokenHash?: string } }) => {
      let rows = state.proofs
      if (where.id) rows = rows.filter(r => r.id === where.id)
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.verifyTokenHash !== undefined) rows = rows.filter(r => r.verifyTokenHash === where.verifyTokenHash)
      return rows[0] ? { ...rows[0] } : null
    },
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: `proof-fake-${String(state.proofs.length + 1).padStart(4, '0')}` }
      state.proofs.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      const row = state.proofs.find(r => r.id === where.id)
      if (!row) throw Object.assign(new Error('proof not found'), { code: 'P2025' })
      Object.assign(row, data)
      return { ...row }
    },
    count: async () => state.proofs.length,
  },
  learningPassportShare: {
    findUnique: async ({ where }: { where: { guestId: string } }) => {
      passportShareCalls.findUnique++
      const row = state.shares.find(s => s.guestId === where.guestId)
      return row ? { ...row } : null
    },
    findFirst: async ({ where }: { where: { tokenHash: string } }) => {
      passportShareCalls.findFirst++
      const row = state.shares.find(s => s.tokenHash === where.tokenHash)
      return row ? { ...row } : null
    },
    create: async ({ data }: { data: Row }) => {
      passportShareCalls.create++
      if (state.shares.some(s => s.guestId === data.guestId)) throw Object.assign(new Error('unique'), { code: 'P2002' })
      const row = { ...data, id: `share-${state.shares.length + 1}` }
      state.shares.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      passportShareCalls.update++
      const row = state.shares.find(s => s.id === where.id)
      if (!row) throw Object.assign(new Error('share not found'), { code: 'P2025' })
      Object.assign(row, data)
      return { ...row }
    },
    deleteMany: async ({ where }: { where: { guestId?: string } }) => {
      const before = state.shares.length
      state.shares = state.shares.filter(s => (where.guestId ? s.guestId !== where.guestId : false))
      return { count: before - state.shares.length }
    },
  },
  careerCredential: {
    findMany: async ({ where, take }: { where: { studentId: string }; take?: number }) => {
      credentialCalls.findMany++
      let rows = state.credentials.filter(c => c.studentId === where.studentId)
      rows = [...rows].sort((a, b) => new Date(b.issuedDate as Date).getTime() - new Date(a.issuedDate as Date).getTime())
      return typeof take === 'number' ? rows.slice(0, take) : rows
    },
  },
  organizationMembership: { findMany: async ({ where }: { where: { studentId?: string; status?: string } }) => state.memberships.filter(m => (where.studentId ? m.studentId === where.studentId : true) && (where.status ? m.status === where.status : true)) },
  academicCourse: { findMany: async () => [] },
  academicTopicMastery: { findMany: async () => [], count: async () => 0, findUnique: async () => null, upsert: async () => null },
  academicQuestion: { groupBy: async () => [], count: async () => 0, findMany: async () => [] },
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

const { GET: passportGET } = await import('@/app/api/learning/passport/route')
const { GET: downloadGET } = await import('@/app/api/learning/passport/download/route')
const { POST: sharePOST } = await import('@/app/api/learning/passport/share/route')
const { GET: verifyGET } = await import('@/app/api/learning/passport/verify/route')
const { POST: proofsPOST } = await import('@/app/api/learning/proofs/route')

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

const STRONG_NODE = 'exam:route-exam:main:physics:mechanics:kinematics'

function seedStrongEvidence() {
  state.attempts = [
    { id: 'a1', guestId: OWNER, status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:00:00Z'), questionIdsJson: JSON.stringify(['q1', 'q2', 'q3']), answersJson: JSON.stringify({ q1: 0, q2: 0, q3: 0 }) },
    { id: 'a2', guestId: OWNER, status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:30:00Z'), questionIdsJson: JSON.stringify(['q4', 'q5', 'q6']), answersJson: JSON.stringify({ q4: 0, q5: 0, q6: 0 }) },
  ]
}

async function issueActiveProof(): Promise<void> {
  seedStrongEvidence()
  const res = await proofsPOST(postReq('http://x/api/learning/proofs', { guestId: OWNER, domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }))
  expect(res.status).toBe(200)
}

beforeEach(() => {
  resetState()
})

describe('GET /api/learning/passport — validation, ownership, no-store', () => {
  it('rejects a missing or invalid guestId with 400', async () => {
    expect((await passportGET(req('http://x/api/learning/passport'))).status).toBe(400)
    expect((await passportGET(req('http://x/api/learning/passport?guestId=short'))).status).toBe(400)
  })

  it('serves an unclaimed guest (bearer of its own id) with no-store and the honest empty passport', async () => {
    const res = await passportGET(req(`http://x/api/learning/passport?guestId=${OWNER}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body.artifact.format).toBe('bean-passport-v1')
    expect(body.artifact.body.summary.proofCount).toBe(0)
    expect(body.credentialsAvailable).toBe(false)
    expect(body.shareState.shared).toBe(false)
    expect(body.explainer.snapshotVsLive).toContain('historical snapshot')
  })

  it('assembles a qualifying proof into the artifact with no identity or secrets', async () => {
    await issueActiveProof()
    const res = await passportGET(req(`http://x/api/learning/passport?guestId=${OWNER}`))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.artifact.body.summary.proofCount).toBe(1)
    expect(body.artifact.body.proofs[0].claim.nodeLabel).toBe('Kinematics')
    const text = JSON.stringify(body)
    expect(text).not.toContain(OWNER)
    expect(text).not.toContain('guestId')
    expect(text).not.toContain('answersJson')
    expect(text).not.toContain('correctIndex')
    expect(text).not.toContain('tokenHash')
    expect(body.artifact.privacy).toEqual({
      shared: false,
      learnerIdentityExposed: false,
      attemptsExposed: false,
      answersExposed: false,
      accountExportIncluded: false,
    })
    expect(body.artifact.body.learnerRef).toMatch(/^bpp_[0-9a-f]{32}$/)
    expect(body.artifact.integrity.algorithm).toBe('sha256-canonical-json-v1')
    expect(body.artifact.integrity.passportHash).toMatch(/^[0-9a-f]{64}$/)
    expect(body.artifact.verification.onlineVerifyUrl).toBeNull()
  })

  it('403s a guest claimed by another account and reads NO passport rows after the failed check', async () => {
    sessionStudent = { id: 'student-me' }
    state.proofs = [{ id: 'pf-x', guestId: 'g-other-claimant', studentId: 'student-other', status: 'ACTIVE', domain: 'EXAM', nodeId: STRONG_NODE, topicRefId: 'topic-1', scopeKey: 'route-exam', kind: 'TOPIC_MASTERY_STRONG', issuedAt: new Date('2026-12-01T00:00:00Z'), claimJson: '{}', contentHash: 'x', sharedAt: null, verifyTokenHash: null }]
    state.attempts = [{ id: 'a-c', guestId: 'g-other-claimant', studentId: 'student-other', status: 'SUBMITTED', source: 'BANK', startedAt: new Date('2026-12-01T06:00:00Z'), questionIdsJson: '[]', answersJson: '[]' }]
    const res = await passportGET(req('http://x/api/learning/passport?guestId=g-other-claimant'))
    expect(res.status).toBe(403)
    expect(passportShareCalls.findUnique).toBe(0)
    expect(credentialCalls.findMany).toBe(0)
    expect(attemptFindFirstCalls.count).toBe(1) // the claimant resolution itself
  })

  it('fail-closes with 503 when session resolution throws', async () => {
    sessionStudent = 'throw'
    const res = await passportGET(req(`http://x/api/learning/passport?guestId=${OWNER}`))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(typeof body.error).toBe('string')
  })
})

describe('GET /api/learning/passport/download — attachment, privacy, ownership', () => {
  it('serves the artifact owner-only with attachment + no-store headers and no share state created', async () => {
    await issueActiveProof()
    const res = await downloadGET(req(`http://x/api/learning/passport/download?guestId=${OWNER}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('content-disposition')).toContain('attachment')
    expect(res.headers.get('content-disposition')).toContain('bean-passport-v1.json')
    const artifact = await res.json()
    expect(artifact.format).toBe('bean-passport-v1')
    expect(JSON.stringify(artifact)).not.toContain(OWNER)
    expect(state.shares).toHaveLength(0) // downloading is NOT a sharing action
    expect(artifact.verification.onlineVerifyUrl).toBeNull()
  })

  it('403s a foreign claimant and 503s a failed session resolution', async () => {
    await issueActiveProof()
    sessionStudent = { id: 'student-stranger' }
    for (const a of state.attempts) a.studentId = 'student-claimant'
    const foreign = await downloadGET(req(`http://x/api/learning/passport/download?guestId=${OWNER}`))
    expect(foreign.status).toBe(403)
    sessionStudent = 'throw'
    const failed = await downloadGET(req(`http://x/api/learning/passport/download?guestId=${OWNER}`))
    expect(failed.status).toBe(503)
    sessionStudent = null
    for (const a of state.attempts) a.studentId = undefined
  })
})

describe('POST /api/learning/passport/share — explicit consent, one-time code', () => {
  it('rejects cross-origin POSTs, invalid guestIds and malformed bodies', async () => {
    expect((await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: true }, 'http://evil'))).status).toBe(403)
    expect((await sharePOST(postReq('http://x/api/learning/passport/share', { enable: true }))).status).toBe(400)
    expect((await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: 'yes' }))).status).toBe(400)
    expect(state.shares).toHaveLength(0)
  })

  it('returns the verification code exactly once; disabling kills it; re-enabling rotates it', async () => {
    const enable = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: true }))
    expect(enable.status).toBe(200)
    const enableBody = await enable.json()
    expect(enableBody.verificationUrl).toMatch(/^\/api\/learning\/passport\/verify\?code=[A-Za-z0-9_-]+$/)
    expect(enableBody.shared).toBe(true)
    const code = enableBody.verificationUrl.split('code=')[1]

    // The code works.
    const ok = await verifyGET(req(`http://x/api/learning/passport/verify?code=${code}`))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('cache-control')).toBe('no-store')

    // Disabling withdraws consent — the code is dead (honest 404, no data).
    const disable = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: false }))
    expect(disable.status).toBe(200)
    expect((await disable.json()).verificationUrl).toBeNull()
    expect((await verifyGET(req(`http://x/api/learning/passport/verify?code=${code}`))).status).toBe(404)

    // Re-enabling rotates the code — the old one stays dead.
    const rotate = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: true }))
    const rotateBody = await rotate.json()
    expect(rotateBody.verificationUrl).not.toBe(enableBody.verificationUrl)
    expect((await verifyGET(req(`http://x/api/learning/passport/verify?code=${code}`))).status).toBe(404)
  })

  it('rate-limits share rotations per owner', async () => {
    for (let i = 0; i < 20; i++) {
      const r = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: SHARE_LIMIT_GUEST, enable: true }))
      expect(r.status).toBe(200)
    }
    const over = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: SHARE_LIMIT_GUEST, enable: true }))
    expect(over.status).toBe(429)
  })
})

describe('GET /api/learning/passport/verify — public-by-token current facts', () => {
  it('rejects malformed codes with 400 and unknown codes with 404 without leaking anything', async () => {
    expect((await verifyGET(req('http://x/api/learning/passport/verify'))).status).toBe(400)
    expect((await verifyGET(req('http://x/api/learning/passport/verify?code=short'))).status).toBe(400)
    const unknown = await verifyGET(req(`http://x/api/learning/passport/verify?code=${'Z'.repeat(43)}`))
    expect(unknown.status).toBe(404)
    const body = await unknown.json()
    expect(body.error).not.toMatch(/guest|student|proof-[0-9]/)
  })

  it('reports the current record facts — no identity, no answers, no codes', async () => {
    await issueActiveProof()
    const enable = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: OWNER, enable: true }))
    const code = ((await enable.json()) as { verificationUrl: string }).verificationUrl.split('code=')[1]
    const res = await verifyGET(req(`http://x/api/learning/passport/verify?code=${code}`))
    expect(res.status).toBe(200)
    const body = await res.json()
    const v = body.verification
    expect(v.issuer).toBe('BEAN Education')
    expect(v.integrityVerified).toBe(true)
    expect(v.passportHash).toMatch(/^[0-9a-f]{64}$/)
    expect(v.learnerRef).toMatch(/^bpp_[0-9a-f]{32}$/)
    expect(v.proofs).toHaveLength(1)
    expect(v.proofs[0].status).toBe('ACTIVE')
    expect(v.proofs[0].claimState).toBe('DEMONSTRATED')
    expect(v.summary.proofCount).toBe(1)
    const text = JSON.stringify(body)
    expect(text).not.toContain(OWNER)
    expect(text).not.toContain('guestId')
    expect(text).not.toContain('answersJson')
    expect(text).not.toContain('correctIndex')
    expect(text).not.toContain(code)
  })

  it('rate-limits verification per presented code', async () => {
    const enable = await sharePOST(postReq('http://x/api/learning/passport/share', { guestId: VERIFY_LIMIT_GUEST, enable: true }))
    const code = ((await enable.json()) as { verificationUrl: string }).verificationUrl.split('code=')[1]
    let hit = false
    for (let i = 0; i < 31; i++) {
      const r = await verifyGET(req(`http://x/api/learning/passport/verify?code=${code}`))
      if (r.status === 429) {
        hit = true
        break
      }
      expect(r.status).toBe(200)
    }
    expect(hit).toBe(true)
  })
})
