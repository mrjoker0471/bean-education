// ─── Route-level proofs for POST /api/academic/import ─────────────────────────
// Mocked collaborators: '@/lib/db' (in-memory fake), '@/lib/auth' (controllable
// signed-in student). The REAL '@/lib/roles' logic runs on top of the mocked
// requireStudent, so the guest→401 / student→403 / curator→allowed chain is
// exercised end-to-end along with honesty rules (dedup, batch audit, FK checks,
// UNVERIFIED-only creation).

import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

const state = {
  student: null as Record<string, unknown> | null,
  papers: new Map<string, { id: string; semesterId: string; title: string; semester: { course: { id: string; title: string } } }>(),
  units: [] as Array<{ id: string; paperId: string }>,
  topics: [] as Array<{ id: string; unitId: string; unit: { paperId: string } }>,
  questions: [] as Record<string, unknown>[],
  batches: [] as Record<string, unknown>[],
  questionSeq: 0,
  batchSeq: 0,
}

function resetState() {
  state.student = null
  state.papers = new Map([
    ['paper-1', { id: 'paper-1', semesterId: 'sem-1', title: 'QA Academic Paper', semester: { course: { id: 'course-1', title: 'QA Course' } } }],
  ])
  state.units = [{ id: 'unit-1', paperId: 'paper-1' }]
  state.topics = [{ id: 'topic-1', unitId: 'unit-1', unit: { paperId: 'paper-1' } }]
  state.questions = []
  state.batches = []
  state.questionSeq = 0
  state.batchSeq = 0
}

const fakeDb = {
  academicPaper: {
    findUnique: async ({ where }: { where: { id: string } }) => state.papers.get(where.id) ?? null,
  },
  academicUnit: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => state.units.filter(u => where.id.in.includes(u.id)) },
  academicTopic: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => state.topics.filter(t => where.id.in.includes(t.id)) },
  academicQuestion: {
    findFirst: async ({ where }: { where: { paperId: string; academicHash: string } }) =>
      state.questions.find(q => q.paperId === where.paperId && q.academicHash === where.academicHash) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `aq-${++state.questionSeq}`, ...data }
      state.questions.push(row)
      return row
    },
  },
  academicImportBatch: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `batch-${++state.batchSeq}`, ...data }
      state.batches.push(row)
      return row
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.batches.find(b => b.id === where.id)
      if (row) Object.assign(row, data)
      return row
    },
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({
  requireStudent: async () => state.student,
  sameOrigin: () => true,
}))

const { POST } = await import('@/app/api/academic/import/route')

const CURATOR = { id: 'cur-1', email: 'curator@bean.example', displayName: null, learningLevel: null, role: 'PYQ_CURATOR', onboardedAt: null }
const STUDENT = { id: 'stu-1', email: 'student@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }

function request(body: unknown): NextRequest {
  return new Request('http://localhost:3000/api/academic/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    paperId: 'paper-1',
    fileName: 'qa-academic-2024.json',
    sourceCitation: 'QA academic fixture citation',
    items: [
      {
        text: 'Which asymptotic class describes binary search on a sorted array?',
        options: ['O(log n)', 'O(n)', 'O(n log n)', 'O(n^2)'],
        correctIndex: 0,
        explanation: 'The search space halves every step.',
        year: 2024,
        sourceRef: 'End-sem 2024, Q.3',
        unitId: 'unit-1',
        topicId: 'topic-1',
      },
    ],
    ...overrides,
  }
}

describe('POST /api/academic/import — authorization', () => {
  beforeEach(resetState)

  it('a signed-out guest is refused (401) — no guest import path', async () => {
    const res = await POST(request(payload()))
    expect(res.status).toBe(401)
    expect(state.batches.length).toBe(0)
    expect(state.questions.length).toBe(0)
  })

  it('a plain STUDENT receives 403 and nothing is written', async () => {
    state.student = STUDENT
    const res = await POST(request(payload()))
    expect(res.status).toBe(403)
    expect(state.batches.length).toBe(0)
    expect(state.questions.length).toBe(0)
  })

  it('a PYQ_CURATOR can import; provenance records the curator id', async () => {
    state.student = CURATOR
    const res = await POST(request(payload()))
    expect(res.status).toBe(200)
    const body = await res.json() as { createdCount: number; batchId: string }
    expect(body.createdCount).toBe(1)
    expect(state.batches[0].importedBy).toBe('cur-1')
    expect(state.questions[0].importBatchId).toBe(body.batchId)
  })

  it('an ADMIN can import too', async () => {
    state.student = { ...CURATOR, id: 'adm-1', role: 'ADMIN' }
    const res = await POST(request(payload()))
    expect(res.status).toBe(200)
  })

  it('unknown paperId is rejected before any write', async () => {
    state.student = CURATOR
    const res = await POST(request(payload({ paperId: 'ghost-paper' })))
    expect(res.status).toBe(400)
    expect(state.batches.length).toBe(0)
  })
})

describe('POST /api/academic/import — honesty rules', () => {
  beforeEach(resetState)

  it('every created row is UNVERIFIED — never auto-verified', async () => {
    state.student = CURATOR
    await POST(request(payload()))
    expect(state.questions[0].verificationStatus).toBe('UNVERIFIED')
  })

  it('duplicates are counted, never re-inserted', async () => {
    state.student = CURATOR
    const first = await POST(request(payload())) as Response
    const body1 = await first.json() as { createdCount: number }
    expect(body1.createdCount).toBe(1)
    const second = await POST(request(payload())) as Response
    const body2 = await second.json() as { createdCount: number; duplicateCount: number }
    expect(body2.createdCount).toBe(0)
    expect(body2.duplicateCount).toBe(1)
    expect(state.questions.length).toBe(1)
  })

  it('wrong unit/topic ids fail the ROW honestly, not silently', async () => {
    state.student = CURATOR
    const res = await POST(request(payload({ items: [
      { text: 'Foreign unit row for the honesty check?', options: ['A', 'B'], correctIndex: 0, sourceRef: 'Ref A', unitId: 'unit-GHOST' },
      { text: 'Foreign topic row for the honesty check?', options: ['A', 'B'], correctIndex: 1, sourceRef: 'Ref B', topicId: 'topic-GHOST' },
    ] })))
    const body = await res.json() as { createdCount: number; failedCount: number; errors: Array<{ error: string }> }
    expect(body.createdCount).toBe(0)
    expect(body.failedCount).toBe(2)
    expect(body.errors.some(e => e.error.includes('unitId'))).toBe(true)
    expect(body.errors.some(e => e.error.includes('topicId'))).toBe(true)
  })

  it('IMPORTED rows without a sourceRef citation fail honestly', async () => {
    state.student = CURATOR
    const res = await POST(request(payload({ items: [
      { text: 'Uncited import attempt without provenance info?', options: ['A', 'B'], correctIndex: 0 },
    ] })))
    const body = await res.json() as { failedCount: number; errors: Array<{ error: string }> }
    expect(body.failedCount).toBe(1)
    expect(body.errors[0].error).toContain('sourceRef')
  })

  it('the batch audit row exists and records per-row errors even when every row fails', async () => {
    state.student = CURATOR
    const res = await POST(request(payload({ items: [
      { text: 'bad', options: ['A'], correctIndex: 0 },
    ] })))
    const body = await res.json() as { batchId: string; failedCount: number }
    expect(body.failedCount).toBe(1)
    expect(state.batches.length).toBe(1)
    expect(state.batches[0].id).toBe(body.batchId)
    expect((state.batches[0].errorsJson as string)).toContain('text must be at least')
    expect(state.batches[0].failedCount).toBe(1)
  })

  it('a topic implies its unit without contradicting an explicit unitId', async () => {
    state.student = CURATOR
    const res = await POST(request(payload({ items: [
      { text: 'Topic-implied unit resolution row for QA?', options: ['A', 'B'], correctIndex: 0, sourceRef: 'Ref', topicId: 'topic-1' },
    ] })))
    const body = await res.json() as { createdCount: number }
    expect(body.createdCount).toBe(1)
    expect(state.questions[0].unitId).toBe('unit-1')
    expect(state.questions[0].topicId).toBe('topic-1')
  })

  it('a topic from a different paper fails honestly', async () => {
    state.topics.push({ id: 'topic-2', unitId: 'unit-1', unit: { paperId: 'paper-OTHER' } })
    state.student = CURATOR
    const res = await POST(request(payload({ items: [
      { text: 'Cross-paper topic contamination check row?', options: ['A', 'B'], correctIndex: 0, sourceRef: 'Ref', topicId: 'topic-2' },
    ] })))
    const body = await res.json() as { failedCount: number; errors: Array<{ error: string }> }
    expect(body.failedCount).toBe(1)
    expect(body.errors[0].error).toContain('different paper')
  })

  it('sourceType AI_GENERATED is preserved; fabricated types are rejected', async () => {
    state.student = CURATOR
    await POST(request(payload({ items: [
      { text: 'AI-generated row within the allowed contract?', options: ['A', 'B'], correctIndex: 0, sourceType: 'AI_GENERATED' },
      { text: 'Fabricated sourceType row must fail honestly here?', options: ['A', 'B'], correctIndex: 0, sourceType: 'PYQ_VERIFIED' },
    ] })))
    expect(state.questions.length).toBe(1)
    expect(state.questions[0].sourceType).toBe('AI_GENERATED')
    expect(state.questions[0].verificationStatus).toBe('UNVERIFIED')
  })
})
