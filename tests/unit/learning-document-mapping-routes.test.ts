import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Document mappings — API route proofs (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1) ──
// Validation, the ownership contract (guest-bearer, foreign-claimant 403,
// fail-closed 503), no-store everywhere, CSRF on mutations, the suggestion
// invariant over the wire (every created row is SUGGESTED with unverified
// provenance — no endpoint can auto-verify), the curator role gate on verify,
// owner-scoped lifecycle actions, and per-document mode isolation.

interface Row {
  id: string
  guestId?: string
  studentId?: string | null
  [k: string]: unknown
}

const OWNER = 'g-mapping-route-01'
const OTHER = 'g-mapping-route-02'
const EXAM_SLUG = 'route-exam'
const NODE_PREFIX = `exam:${EXAM_SLUG}:main:physics:mechanics`
const MOTION_NODE = `${NODE_PREFIX}:laws-of-motion`
const GRAPHS_NODE = `${NODE_PREFIX}:motion-graphs`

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
  docs: [] as Row[],
  mappings: [] as Row[],
  memberships: [] as Row[],
}

let sessionStudent: { id: string; role?: string } | null | 'throw' = null
let nextMappingId = 1

function resetState() {
  state.exams = [
    { id: 'exam-1', slug: EXAM_SLUG, name: 'Route Exam', shortName: 'RE', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: 'cat-route' },
  ]
  state.stages = [{ id: 'stage-1', examId: 'exam-1', slug: 'main', name: 'Main', order: 1 }]
  state.subjects = [{ id: 'subject-1', stageId: 'stage-1', slug: 'physics', name: 'Physics', order: 1 }]
  state.units = [{ id: 'unit-1', subjectId: 'subject-1', slug: 'mechanics', name: 'Mechanics', order: 1 }]
  state.topics = [
    { id: 'topic-motion', unitId: 'unit-1', slug: 'laws-of-motion', name: 'Laws of Motion', order: 1 },
    { id: 'topic-graphs', unitId: 'unit-1', slug: 'motion-graphs', name: 'Motion graphs', order: 2 },
    { id: 'topic-thermo', unitId: 'unit-1', slug: 'thermodynamics', name: 'Thermodynamics', order: 3 },
  ]
  state.questions = []
  for (let i = 1; i <= 6; i++) {
    state.questions.push({ id: `q-m-${i}`, topicId: 'topic-motion', verificationStatus: 'VERIFIED', correctIndex: 0, optionsJson: JSON.stringify(['a', 'b', 'c', 'd']) })
  }
  state.mastery = []
  state.revision = []
  state.mistakes = []
  state.attempts = []
  state.docs = [
    {
      id: 'doc-rt-1',
      guestId: OWNER,
      title: 'Route fixture notes',
      status: 'READY',
      contentHash: 'h'.repeat(64),
      extractionJson: JSON.stringify([{ page: 1, chars: 100, text: 'Laws of Motion content.', scanned: false }]),
      analysisJson: JSON.stringify({
        topics: [
          { id: 't1', name: 'Laws of Motion', subtopics: ['Inertia'], pages: [1], pageVerified: true },
          { id: 't2', name: 'Motion graphs', subtopics: [], pages: [1], pageVerified: true },
        ],
      }),
    },
    { id: 'doc-rt-other', guestId: OTHER, title: 'Other learner notes', status: 'READY', contentHash: 'x'.repeat(64), extractionJson: null, analysisJson: null },
  ]
  state.mappings = []
  state.memberships = []
  sessionStudent = null
  nextMappingId = 1
}

function chainOf(topicId: string) {
  const topic = state.topics.find(t => t.id === topicId)!
  const unit = state.units.find(u => u.id === topic.unitId)!
  const subject = state.subjects.find(su => su.id === unit.subjectId)!
  const stage = state.stages.find(st => st.id === subject.stageId)!
  const exam = state.exams.find(e => e.id === stage.examId)!
  return { topic, unit, subject, stage, exam }
}

function enrichTopic(t: Row) {
  const { unit, subject, stage, exam } = chainOf(t.id as string)
  return {
    ...t,
    unit: {
      slug: unit.slug,
      name: unit.name,
      subject: {
        slug: subject.slug,
        name: subject.name,
        stage: {
          slug: stage.slug,
          name: stage.name,
          exam: { slug: exam.slug, name: exam.name, shortName: exam.shortName },
        },
      },
    },
  }
}

function topicToMappingRow(row: Row) {
  const { unit, subject, stage, exam } = chainOf(row.id as string)
  return {
    id: row.id,
    name: row.name,
    unit: { slug: unit.slug, subject: { slug: subject.slug, stage: { slug: stage.slug, exam: { slug: exam.slug } } } },
  }
}

function fakeMappingDb() {
  return {
    findMany: async ({ where, orderBy, take }: { where: { guestId?: string; domain?: string; scopeKey?: string; documentId?: string; status?: { in?: string[] } }; orderBy?: unknown; take?: number }) => {
      let rows = state.mappings
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.domain) rows = rows.filter(r => r.domain === where.domain)
      if (where.scopeKey) rows = rows.filter(r => r.scopeKey === where.scopeKey)
      if (where.documentId) rows = rows.filter(r => r.documentId === where.documentId)
      if (where.status?.in) rows = rows.filter(r => (where.status!.in as string[]).includes(r.status as string))
      rows = [...rows].sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime() || String(b.id).localeCompare(String(a.id)))
      return (typeof take === 'number' ? rows.slice(0, take) : rows).map(r => ({ ...r }))
    },
    findFirst: async ({ where }: { where: { id?: string; guestId?: string; documentId?: string; nodeId?: string; status?: { in?: string[] } } }) => {
      let rows = state.mappings
      if (where.id) rows = rows.filter(r => r.id === where.id)
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.documentId) rows = rows.filter(r => r.documentId === where.documentId)
      if (where.nodeId) rows = rows.filter(r => r.nodeId === where.nodeId)
      if (where.status?.in) rows = rows.filter(r => (where.status!.in as string[]).includes(r.status as string))
      return rows[0] ? { ...rows[0] } : null
    },
    findUnique: async ({ where }: { where: { id: string } }) => state.mappings.find(r => r.id === where.id) ? { ...state.mappings.find(r => r.id === where.id)! } : null,
    create: async ({ data }: { data: Row }) => {
      const row = { ...data, id: `map-fake-${String(nextMappingId).padStart(4, '0')}`, createdAt: new Date(), updatedAt: new Date() }
      nextMappingId += 1
      state.mappings.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Row }) => {
      const row = state.mappings.find(r => r.id === where.id)
      if (!row) throw Object.assign(new Error('mapping not found'), { code: 'P2025' })
      Object.assign(row, data)
      return { ...row }
    },
    count: async () => state.mappings.length,
  }
}

const fakeDb = {
  $transaction: async <T>(fn: (tx: typeof fakeDb) => Promise<T>): Promise<T> => fn(fakeDb),
  documentTopicMapping: fakeMappingDb(),
  studyDocument: {
    findFirst: async ({ where }: { where: { id?: string; guestId?: string } }) => {
      let rows = state.docs
      if (where.id) rows = rows.filter(d => d.id === where.id)
      if (where.guestId) rows = rows.filter(d => d.guestId === where.guestId)
      return rows[0] ? { ...rows[0] } : null
    },
    findMany: async ({ where }: { where: { id?: { in?: string[] } } }) => {
      if (where.id?.in) return state.docs.filter(d => (where.id!.in as string[]).includes(d.id)).map(d => ({ id: d.id, contentHash: d.contentHash }))
      return state.docs.map(d => ({ id: d.id, contentHash: d.contentHash }))
    },
  },
  topic: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      const t = state.topics.find(t => t.id === where.id)
      return t ? enrichTopic(t) : null
    },
    findFirst: async ({ where }: { where: { slug: string; unit?: { slug: string; subject?: { slug: string; stage?: { slug: string; exam?: { slug: string } } } } } }) => {
      for (const t of state.topics) {
        if (t.slug !== where.slug) continue
        const { unit, subject, stage, exam } = chainOf(t.id as string)
        const w = where
        if (w.unit && w.unit.slug !== unit.slug) continue
        if (w.unit?.subject && w.unit.subject.slug !== subject.slug) continue
        if (w.unit?.subject?.stage && w.unit.subject.stage.slug !== stage.slug) continue
        if (w.unit?.subject?.stage?.exam && w.unit.subject.stage.exam.slug !== exam.slug) continue
        return enrichTopic(t)
      }
      return null
    },
    findMany: async ({ where, take }: { where: { name?: { contains?: string } }; take?: number }) => {
      let rows = state.topics
      const q = where.name?.contains?.toLowerCase()
      if (q) rows = rows.filter(t => (t.name as string).toLowerCase().includes(q))
      rows = rows.map(enrichTopic)
      return typeof take === 'number' ? rows.slice(0, take) : rows
    },
  },
  academicTopic: { findMany: async () => [], findUnique: async () => null },
  exam: {
    findUnique: async ({ where }: { where: { slug: string } }) => state.exams.find(e => e.slug === where.slug) ?? null,
    findMany: async () => state.exams,
  },
  stage: { findMany: async ({ where }: { where: { examId: string } }) => state.stages.filter(s => s.examId === where.examId) },
  subject: { findMany: async ({ where }: { where: { stage: { examId: string } } }) => state.subjects.filter(s => state.stages.some(st => st.id === s.stageId && st.examId === where.stage.examId)) },
  unit: { findMany: async ({ where }: { where: { subject: { stage: { examId: string } } } }) => state.units.filter(u => state.subjects.some(su => su.id === u.subjectId && state.stages.some(st => st.id === su.stageId && st.examId === where.subject.stage.examId))) },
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
  },
  topicMastery: {
    findMany: async ({ where }: { where: { guestId?: string } }) => (where.guestId ? state.mastery.filter(r => r.guestId === where.guestId) : state.mastery),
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
    groupBy: async ({ where }: { where: { guestId?: string; category?: string } }) => {
      let rows = state.mistakes
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.category) rows = rows.filter(r => r.category === where.category)
      const byTopic = new Map<string, number>()
      for (const r of rows) byTopic.set(r.topicId as string, (byTopic.get(r.topicId as string) ?? 0) + 1)
      return [...byTopic.entries()].map(([topicId, n]) => ({ topicId, _count: { _all: n } }))
    },
    count: async () => state.mistakes.length,
    findMany: async ({ where }: { where: { guestId?: string } }) => (where.guestId ? state.mistakes.filter(r => r.guestId === where.guestId) : state.mistakes),
  },
  attempt: {
    findMany: async ({ where }: { where: { guestId?: string; status?: { in?: string[] } } }) => {
      let rows = state.attempts
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.status?.in) rows = rows.filter(r => (where.status!.in as string[]).includes(r.status as string))
      return rows
    },
    findFirst: async ({ where }: { where: { guestId?: string } }) => {
      let rows = state.attempts.filter(r => (where.guestId ? r.guestId === where.guestId : true))
      rows = rows.sort((a, b) => (b.startedAt as Date).getTime() - (a.startedAt as Date).getTime())
      return rows[0] ?? null
    },
  },
  learningTwinSnapshot: { findUnique: async () => null },
  organizationMembership: { findMany: async () => [] },
  academicCourse: { findMany: async () => [] },
  academicTopicMastery: { findMany: async () => [], count: async () => 0 },
  academicQuestion: { groupBy: async () => [], count: async () => 0 },
  studyPlanTask: { findFirst: async () => null, findMany: async () => [] },
  learningAction: { findMany: async () => [] },
  studyGoal: { findMany: async () => [] },
  riisheStudioActivity: { findMany: async () => [] },
  learningProof: { findMany: async () => [], findFirst: async () => null, count: async () => 0 },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () =>
  completeAuthMock({
    getSessionStudent: async () => {
      if (sessionStudent === 'throw') throw new Error('session store unavailable')
      return sessionStudent
    },
    requireStudent: async () => (sessionStudent && sessionStudent !== 'throw' ? { ...sessionStudent, email: 'route@fixture', passwordHash: null } : null),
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

const { GET: mappingsGET, POST: mappingsPOST } = await import('@/app/api/learning/documents/mappings/route')
const { POST: suggestPOST } = await import('@/app/api/learning/documents/mappings/suggest/route')
const { POST: confirmPOST } = await import('@/app/api/learning/documents/mappings/[id]/confirm/route')
const { POST: verifyPOST } = await import('@/app/api/learning/documents/mappings/[id]/verify/route')
const { POST: rejectPOST } = await import('@/app/api/learning/documents/mappings/[id]/reject/route')
const { POST: revokePOST } = await import('@/app/api/learning/documents/mappings/[id]/revoke/route')
const { POST: remapPOST } = await import('@/app/api/learning/documents/mappings/[id]/remap/route')

function req(url: string, init?: RequestInit): NextRequest {
  return new Request(url, init) as unknown as NextRequest
}

function postReq(url: string, body: unknown, origin?: string): NextRequest {
  return req(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

function seedAttempt(studentId: string | null, startedAt: Date) {
  state.attempts.push({
    id: `att-${state.attempts.length + 1}`,
    guestId: OWNER,
    studentId,
    status: 'SUBMITTED',
    source: 'BANK',
    startedAt,
    submittedAt: startedAt,
    questionIdsJson: '[]',
    answersJson: '{}',
  })
}

beforeEach(() => {
  resetState()
})

// ─── GET (scope list) ─────────────────────────────────────────────────────────

describe('GET /api/learning/documents/mappings', () => {
  it('requires a valid guestId', async () => {
    const res = await mappingsGET(req('http://x/api/learning/documents/mappings'))
    expect(res.status).toBe(400)
  })

  it('is fail-closed: a foreign claimant gets 403 and an unresolvable session gets 503', async () => {
    seedAttempt('student-claimer', new Date())
    sessionStudent = { id: 'student-someone-else' }
    const res403 = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}`))
    expect(res403.status).toBe(403)
    sessionStudent = 'throw'
    const res503 = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}`))
    expect(res503.status).toBe(503)
  })

  it('returns the scope response with no-store and honest review counts', async () => {
    const doc = state.docs[0]
    const res = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: doc.id, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }))
    expect(res.status).toBe(200)
    const list = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}&examSlug=${EXAM_SLUG}`))
    expect(list.status).toBe(200)
    expect(list.headers.get('cache-control')).toBe('no-store')
    const dto = await list.json()
    expect(dto.schemaVersion).toBe(1)
    expect(dto.domain).toBe('EXAM')
    expect(dto.scopeKey).toBe(EXAM_SLUG)
    expect(dto.mappings.length).toBe(1)
    expect(dto.mappings[0].status).toBe('OWNER_CONFIRMED')
    expect(dto.mappedDocuments).toBe(1)
    expect(dto.review.ownerConfirmed).toBe(1)
    expect(dto.unmappedConcepts.some((c: { label: string }) => c.label === 'Thermodynamics')).toBe(true)
    expect(dto.semantics.states).toContain('Suggested means proposed and unverified')
  })

  it('an unknown scope is an honest 404', async () => {
    const res = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}&examSlug=nope`))
    expect(res.status).toBe(404)
  })

  it('per-document mode returns only that document and never leaks foreign documents', async () => {
    const own = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}&documentId=doc-rt-1`))
    expect(own.status).toBe(200)
    const dto = await own.json()
    expect(dto.documentId).toBe('doc-rt-1')
    expect(dto.documentStatus).toBe('READY')
    expect(dto.mappings).toEqual([])
    const foreign = await mappingsGET(req(`http://x/api/learning/documents/mappings?guestId=${OWNER}&documentId=doc-rt-other`))
    expect(foreign.status).toBe(404)
  })
})

// ─── POST create + suggest ────────────────────────────────────────────────────

describe('POST /api/learning/documents/mappings — owner creation over the wire', () => {
  it('blocks cross-origin mutations', async () => {
    const res = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }, 'http://evil.example'))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Cross-origin request blocked' })
  })

  it('validates the body and refuses unknown documents/nodes', async () => {
    const bad = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER }))
    expect(bad.status).toBe(400)
    const noDoc = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'missing-doc', nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }))
    expect(noDoc.status).toBe(404)
    const badNode = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: `exam:${EXAM_SLUG}`, evidenceKind: 'DOCUMENT' }))
    expect(badNode.status).toBe(404)
  })

  it('records the owner assertion (never a verification) and is duplicate-guarded', async () => {
    const res = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: MOTION_NODE, evidenceKind: 'PAGE', pages: [1], note: 'My notes cover this' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const dto = await res.json()
    expect(dto.mapping.status).toBe('OWNER_CONFIRMED')
    expect(dto.mapping.origin).toBe('OWNER')
    expect(dto.mapping.verifiedAt).toBeNull()
    expect(dto.mapping.confirmedAt).not.toBeNull()
    const dup = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }))
    expect(dup.status).toBe(409)
  })
})

describe('POST /api/learning/documents/mappings/suggest — suggestions stay unverified over the wire', () => {
  it('every created row is SUGGESTED with RIISHE provenance; nothing is auto-confirmed or verified', async () => {
    const res = await suggestPOST(postReq('http://x/api/learning/documents/mappings/suggest', { guestId: OWNER, documentId: 'doc-rt-1', domain: 'EXAM' }))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const dto = await res.json()
    expect(dto.created.length).toBe(2)
    for (const m of dto.created) {
      expect(m.status).toBe('SUGGESTED')
      expect(m.origin).toBe('RIISHE_SUGGESTION')
      expect(m.suggestedBy).toBe('RIISHE_TOPIC_LABEL_MATCH')
      expect(m.confirmedAt).toBeNull()
      expect(m.verifiedAt).toBeNull()
      expect(m.originNote).toContain('Unverified')
    }
    expect(dto.note).toContain('Unverified')
  })

  it('refuses unanalysed documents with an honest 409', async () => {
    state.docs.push({ id: 'doc-rt-pending', guestId: OWNER, title: 'Pending', status: 'ANALYSING', contentHash: 'p'.repeat(64), extractionJson: null, analysisJson: null })
    const res = await suggestPOST(postReq('http://x/api/learning/documents/mappings/suggest', { guestId: OWNER, documentId: 'doc-rt-pending' }))
    expect(res.status).toBe(409)
  })
})

// ─── Lifecycle routes ─────────────────────────────────────────────────────────

describe('confirm / reject / revoke / remap — owner lifecycle over the wire', () => {
  async function seedSuggestion() {
    const res = await suggestPOST(postReq('http://x/api/learning/documents/mappings/suggest', { guestId: OWNER, documentId: 'doc-rt-1', domain: 'EXAM' }))
    const dto = await res.json()
    return dto.created as Array<{ id: string; targetLabel: string; status: string }>
  }

  it('confirm records the owner act; a second confirm is an honest 409', async () => {
    const suggestions = await seedSuggestion()
    const target = suggestions[0]
    const ok = await confirmPOST(postReq(`http://x/api/learning/documents/mappings/${target.id}/confirm`, { guestId: OWNER }), { params: Promise.resolve({ id: target.id }) })
    expect(ok.status).toBe(200)
    const dto = await ok.json()
    expect(dto.mapping.status).toBe('OWNER_CONFIRMED')
    const again = await confirmPOST(postReq(`http://x/api/learning/documents/mappings/${target.id}/confirm`, { guestId: OWNER }), { params: Promise.resolve({ id: target.id }) })
    expect(again.status).toBe(409)
  })

  it('a foreign guest cannot confirm another learner suggestion (404, no leak)', async () => {
    const suggestions = await seedSuggestion()
    const res = await confirmPOST(postReq(`http://x/api/learning/documents/mappings/${suggestions[0].id}/confirm`, { guestId: OTHER }), { params: Promise.resolve({ id: suggestions[0].id }) })
    expect(res.status).toBe(404)
  })

  it('reject is terminal and keeps its reason; rejecting a live mapping is refused', async () => {
    const suggestions = await seedSuggestion()
    const rej = await rejectPOST(postReq(`http://x/api/learning/documents/mappings/${suggestions[0].id}/reject`, { guestId: OWNER, reason: 'Not this topic' }), { params: Promise.resolve({ id: suggestions[0].id }) })
    expect(rej.status).toBe(200)
    const dto = await rej.json()
    expect(dto.mapping.status).toBe('REJECTED')
    expect(dto.mapping.rejectReason).toBe('Not this topic')
    // the other suggestion can be confirmed, then rejection is refused
    const other = suggestions[1]
    await confirmPOST(postReq(`http://x/api/learning/documents/mappings/${other.id}/confirm`, { guestId: OWNER }), { params: Promise.resolve({ id: other.id }) })
    const refused = await rejectPOST(postReq(`http://x/api/learning/documents/mappings/${other.id}/reject`, { guestId: OWNER }), { params: Promise.resolve({ id: other.id }) })
    expect(refused.status).toBe(409)
  })

  it('revoke withdraws a live mapping (two-step on the client, single endpoint)', async () => {
    const created = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }))
    const mapping = (await created.json()).mapping
    const res = await revokePOST(postReq(`http://x/api/learning/documents/mappings/${mapping.id}/revoke`, { guestId: OWNER, reason: 'Wrong chapter' }), { params: Promise.resolve({ id: mapping.id }) })
    expect(res.status).toBe(200)
    const dto = await res.json()
    expect(dto.mapping.status).toBe('REVOKED')
    expect(dto.mapping.revokedReason).toBe('Wrong chapter')
  })

  it('remap supersedes: the new row links to the old and the old is revoked as REMAPPED', async () => {
    const created = await mappingsPOST(postReq('http://x/api/learning/documents/mappings', { guestId: OWNER, documentId: 'doc-rt-1', nodeId: MOTION_NODE, evidenceKind: 'PAGE', pages: [1] }))
    const mapping = (await created.json()).mapping
    const res = await remapPOST(postReq(`http://x/api/learning/documents/mappings/${mapping.id}/remap`, { guestId: OWNER, nodeId: GRAPHS_NODE, evidenceKind: 'PAGE', pages: [1] }), { params: Promise.resolve({ id: mapping.id }) })
    expect(res.status).toBe(200)
    const dto = await res.json()
    expect(dto.mapping.status).toBe('OWNER_CONFIRMED')
    expect(dto.mapping.nodeId).toBe(GRAPHS_NODE)
    expect(dto.mapping.supersedesMappingId).toBe(mapping.id)
    // Remapping the now-revoked row is refused — history is history (409).
    const bad = await remapPOST(postReq(`http://x/api/learning/documents/mappings/${mapping.id}/remap`, { guestId: OWNER, nodeId: MOTION_NODE, evidenceKind: 'DOCUMENT' }), { params: Promise.resolve({ id: mapping.id }) })
    expect(bad.status).toBe(409)
    // Remapping the NEW row onto an unknown node is an honest 422.
    const badTarget = await remapPOST(postReq(`http://x/api/learning/documents/mappings/${dto.mapping.id}/remap`, { guestId: OWNER, nodeId: `${NODE_PREFIX}:nope`, evidenceKind: 'DOCUMENT' }), { params: Promise.resolve({ id: dto.mapping.id }) })
    expect(badTarget.status).toBe(422)
  })
})

describe('POST verify — the curator role gate over the wire', () => {
  async function seedSuggestionForOwner() {
    const res = await suggestPOST(postReq('http://x/api/learning/documents/mappings/suggest', { guestId: OWNER, documentId: 'doc-rt-1', domain: 'EXAM' }))
    const dto = await res.json()
    return dto.created[0] as { id: string }
  }

  it('401 without a session; no guest can ever verify', async () => {
    const target = await seedSuggestionForOwner()
    const res = await verifyPOST(postReq(`http://x/api/learning/documents/mappings/${target.id}/verify`, {}), { params: Promise.resolve({ id: target.id }) })
    expect(res.status).toBe(401)
  })

  it('403 for a signed-in student without the curator role', async () => {
    const target = await seedSuggestionForOwner()
    sessionStudent = { id: 'student-plain', role: 'STUDENT' }
    const res = await verifyPOST(postReq(`http://x/api/learning/documents/mappings/${target.id}/verify`, {}), { params: Promise.resolve({ id: target.id }) })
    expect(res.status).toBe(403)
    expect((await res.json()).error).toContain('Only an authorized curator')
  })

  it('a curator (existing permission model) verifies and the act is recorded', async () => {
    const target = await seedSuggestionForOwner()
    sessionStudent = { id: 'student-curator', role: 'PYQ_CURATOR' }
    const res = await verifyPOST(postReq(`http://x/api/learning/documents/mappings/${target.id}/verify`, {}), { params: Promise.resolve({ id: target.id }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const dto = await res.json()
    expect(dto.mapping.status).toBe('CURATOR_VERIFIED')
    expect(dto.mapping.verifiedAt).not.toBeNull()
    expect(dto.mapping.confirmedAt).toBeNull() // the owner never confirmed — acts are separate
    const row = state.mappings.find(r => r.id === target.id)
    expect(row?.verifiedByStudentId).toBe('student-curator')
  })

  it('verifying an unknown mapping is an honest 404', async () => {
    sessionStudent = { id: 'student-curator', role: 'ADMIN' }
    const res = await verifyPOST(postReq('http://x/api/learning/documents/mappings/missing/verify', {}), { params: Promise.resolve({ id: 'missing' }) })
    expect(res.status).toBe(404)
  })
})
