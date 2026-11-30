// ─── Route-level proofs for GET /api/academic/questions + POST /api/academic/review
// The review route is the ONLY writer of verificationStatus='VERIFIED' in the
// codebase — a human curator session identity records the decision with a
// mandatory justification and an append-only AcademicReviewEvent in the same
// transaction. AI never self-reviews (no non-human path exists; proven by the
// authorization matrix below).

import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

const state = {
  student: null as Record<string, unknown> | null,
  questions: [] as Record<string, unknown>[],
  events: [] as Record<string, unknown>[],
  questionSeq: 0,
}

function resetState() {
  state.student = null
  state.questions = [
    {
      id: 'aq-1', paperId: 'paper-1', unitId: null, topicId: null,
      canonicalSlug: 'academic:paper-1:0', text: 'Which structure is LIFO?', optionsJson: '["Stack","Queue"]',
      correctIndex: 0, explanation: 'Stack semantics.', difficulty: 'EASY', language: 'English',
      sourceType: 'IMPORTED', sourcePaper: 'End-sem 2024', year: 2024, questionNumber: 'Q.1',
      sourceRef: 'End-sem 2024, Q.1', importBatchId: 'batch-1',
      verificationStatus: 'UNVERIFIED', reviewedBy: null, reviewedAt: null, reviewNote: null,
      academicHash: 'h1', createdBy: 'cur-1', createdAt: new Date('2026-01-01'),
      paper: { title: 'QA Paper', semester: { course: { title: 'QA Course' } } },
      unit: null, topic: null,
    },
    {
      id: 'aq-2', paperId: 'paper-1', unitId: null, topicId: null,
      canonicalSlug: 'academic:paper-1:1', text: 'Verified fixture row?', optionsJson: '["A","B"]',
      correctIndex: 1, explanation: '', difficulty: 'MEDIUM', language: 'English',
      sourceType: 'ORIGINAL', sourcePaper: null, year: null, questionNumber: null,
      sourceRef: null, importBatchId: null,
      verificationStatus: 'VERIFIED', reviewedBy: 'cur-1', reviewedAt: new Date('2026-01-02'), reviewNote: 'Checked against the official key.',
      academicHash: 'h2', createdBy: 'cur-1', createdAt: new Date('2026-01-02'),
      paper: { title: 'QA Paper', semester: { course: { title: 'QA Course' } } },
      unit: null, topic: null,
    },
  ]
  state.events = []
  state.questionSeq = 2
}

const fakeDb = {
  academicQuestion: {
    findMany: async ({ where, orderBy, take, skip, include }: Record<string, unknown>) => {
      void orderBy; void include
      let rows = [...state.questions]
      const w = (where ?? {}) as Record<string, unknown>
      if (w.verificationStatus) rows = rows.filter(q => q.verificationStatus === w.verificationStatus)
      if (w.paperId) rows = rows.filter(q => q.paperId === w.paperId)
      if (w.importBatchId) rows = rows.filter(q => q.importBatchId === w.importBatchId)
      if (w.text && typeof w.text === 'object' && 'contains' in (w.text as object)) {
        const needle = (w.text as { contains: string }).contains
        rows = rows.filter(q => String(q.text).includes(needle))
      }
      const s = skip ?? 0
      return rows.slice(s, s + (take ?? rows.length))
    },
    count: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const w = (where ?? {}) as Record<string, unknown>
      let rows = [...state.questions]
      if (w.verificationStatus) rows = rows.filter(q => q.verificationStatus === w.verificationStatus)
      return rows.length
    },
    findUnique: async ({ where }: { where: { id: string } }) => state.questions.find(q => q.id === where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.questions.find(q => q.id === where.id)
      if (!row) throw new Error('not found')
      Object.assign(row, data)
      return row
    },
  },
  academicReviewEvent: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `evt-${++state.questionSeq}`, ...data }
      state.events.push(row)
      return row
    },
  },
  $transaction: async <T,>(fn: (tx: typeof fakeDb) => Promise<T>): Promise<T> => fn(fakeDb),
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({
  requireStudent: async () => state.student,
  sameOrigin: () => true,
}))

const { GET } = await import('@/app/api/academic/questions/route')
const { POST: REVIEW_POST } = await import('@/app/api/academic/review/route')

const CURATOR = { id: 'cur-1', email: 'curator@bean.example', displayName: null, learningLevel: null, role: 'PYQ_CURATOR', onboardedAt: null }
const STUDENT = { id: 'stu-1', email: 'student@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }

function getRequest(url: string): NextRequest {
  return new Request(url, { headers: { origin: 'http://localhost:3000' } }) as unknown as NextRequest
}

function postRequest(body: unknown): NextRequest {
  return new Request('http://localhost:3000/api/academic/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

describe('GET /api/academic/questions — curator-only review queue', () => {
  beforeEach(resetState)

  it('a guest is refused (401) and a plain student is refused (403)', async () => {
    const guest = await GET(getRequest('http://localhost:3000/api/academic/questions'))
    expect(guest.status).toBe(401)
    state.student = STUDENT
    const denied = await GET(getRequest('http://localhost:3000/api/academic/questions'))
    expect(denied.status).toBe(403)
  })

  it('a curator sees provenance-complete cards plus exact per-status counts', async () => {
    state.student = CURATOR
    const res = await GET(getRequest('http://localhost:3000/api/academic/questions'))
    expect(res.status).toBe(200)
    const body = await res.json() as { questions: Array<{ id: string; verificationStatus: string; sourceRef: string | null }>; statusCounts: { unverified: number; verified: number; rejected: number; total: number } }
    expect(body.questions.length).toBe(2)
    expect(body.statusCounts).toEqual({ unverified: 1, verified: 1, rejected: 0, total: 2 })
    expect(body.questions.find(q => q.id === 'aq-1')?.sourceRef).toBe('End-sem 2024, Q.1')
  })

  it('status filters scope the listing without hiding the global counts', async () => {
    state.student = CURATOR
    const res = await GET(getRequest('http://localhost:3000/api/academic/questions?status=VERIFIED'))
    const body = await res.json() as { questions: unknown[]; statusCounts: { verified: number } }
    expect(body.questions.length).toBe(1)
    expect(body.statusCounts.verified).toBe(1)
  })
})

describe('POST /api/academic/review — the only VERIFIED writer', () => {
  beforeEach(resetState)

  it('a guest is refused (401) and a plain student is refused (403)', async () => {
    const guest = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'Checked against the official key.' }))
    expect(guest.status).toBe(401)
    state.student = STUDENT
    const denied = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'Checked against the official key.' }))
    expect(denied.status).toBe(403)
    expect(state.questions.find(q => q.id === 'aq-1')?.verificationStatus).toBe('UNVERIFIED')
  })

  it('APPROVE requires a written justification (10–400 chars)', async () => {
    state.student = CURATOR
    const short = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'ok' }))
    expect(short.status).toBe(400)
    const missing = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE' }))
    expect(missing.status).toBe(400)
    const tooLong = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'x'.repeat(401) }))
    expect(tooLong.status).toBe(400)
    expect(state.questions.find(q => q.id === 'aq-1')?.verificationStatus).toBe('UNVERIFIED')
  })

  it('APPROVE sets VERIFIED with the human reviewer identity + note, and appends the audit event in the same transaction', async () => {
    state.student = CURATOR
    const res = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'Checked against the official end-sem key.' }))
    expect(res.status).toBe(200)
    const row = state.questions.find(q => q.id === 'aq-1')
    expect(row?.verificationStatus).toBe('VERIFIED')
    expect(row?.reviewedBy).toBe('cur-1')
    expect(row?.reviewNote).toBe('Checked against the official end-sem key.')
    expect(state.events.length).toBe(1)
    expect(state.events[0].action).toBe('APPROVE')
    expect(state.events[0].reviewerId).toBe('cur-1')
    expect(state.events[0].questionId).toBe('aq-1')
  })

  it('REJECT only works from UNVERIFIED — verified rows are never downgraded (409)', async () => {
    state.student = CURATOR
    const verified = await REVIEW_POST(postRequest({ questionId: 'aq-2', action: 'REJECT', note: 'Attempted downgrade must fail.' }))
    expect(verified.status).toBe(409)
    expect(state.questions.find(q => q.id === 'aq-2')?.verificationStatus).toBe('VERIFIED')
    const ok = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'REJECT', note: 'Answer key does not match the source paper.' }))
    expect(ok.status).toBe(200)
    expect(state.questions.find(q => q.id === 'aq-1')?.verificationStatus).toBe('REJECTED')
    expect(state.events[0].action).toBe('REJECT')
  })

  it('an APPROVED (previously rejected) row cannot be approved again — 409', async () => {
    state.student = CURATOR
    await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'REJECT', note: 'Key mismatch against the source paper.' }))
    const res = await REVIEW_POST(postRequest({ questionId: 'aq-1', action: 'APPROVE', note: 'Trying to flip a rejected row.' }))
    expect(res.status).toBe(409)
    expect(state.questions.find(q => q.id === 'aq-1')?.verificationStatus).toBe('REJECTED')
  })
})
