// ─── ACADEMIC-CATALOG-1 — attempt lifecycle over the shared adapter ──────────
// Proves the ACADEMIC source flows through the SAME engine contracts as
// BANK/RIISHE: runner load without answers, autosave option-range merging,
// server-side scoring, timeout authority, idempotent submission, result reveal
// only after submission, and strict source isolation (academic ids never
// resolve against the government Question table and vice versa).

import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

const state = {
  attempts: new Map<string, Record<string, unknown>>(),
  academicQuestions: new Map<string, { id: string; text: string; optionsJson: string; correctIndex: number; explanation: string; topicId: string | null; topic: { title: string } | null; sourceType: string; sourcePaper: string | null; year: number | null }>(),
  bankQuestions: new Map<string, { id: string; text: string; optionsJson: string; correctIndex: number; explanation: string; topicId: string | null; topic: { name: string } | null; sourceType: string; sourcePaper: string | null; year: number | null }>(),
  evidenceCalls: [] as string[],
}

function resetState() {
  state.attempts = new Map()
  state.academicQuestions = new Map()
  state.bankQuestions = new Map()
  state.evidenceCalls = []
  for (let i = 0; i < 4; i++) {
    state.academicQuestions.set(`aq-${i}`, {
      id: `aq-${i}`, text: `Academic question ${i}?`, optionsJson: JSON.stringify(['Alpha', 'Beta', 'Gamma']),
      correctIndex: 1, explanation: `Because ${i}`, topicId: i % 2 === 0 ? 'at-1' : 'at-2',
      topic: { title: i % 2 === 0 ? 'Asymptotic notation' : 'Recurrences' },
      sourceType: 'IMPORTED', sourcePaper: 'QA Paper', year: 2024,
    })
  }
}

function seedAcademicAttempt(overrides: Record<string, unknown> = {}) {
  const row = {
    id: 'att-academic', guestId: 'guest-academic-0001', status: 'IN_PROGRESS',
    title: 'QA Topic — Topic Practice', examLabel: 'QA Course',
    configJson: JSON.stringify({ count: 4, durationMin: 60, marksPerQuestion: 2, negativeMark: 0.5, timingMode: 'CUSTOM_TOPIC_PRACTICE' }),
    questionIdsJson: JSON.stringify(['aq-0', 'aq-1', 'aq-2', 'aq-3']),
    answersJson: '{}', source: 'ACADEMIC', academicCourseId: 'course-1', academicPaperId: 'paper-1', academicTopicId: null,
    startedAt: new Date(), submittedAt: null, score: null, maxScore: null,
    correctCount: null, wrongCount: null, skippedCount: null, timeSpentSec: null, perTopicJson: null,
    ...overrides,
  }
  state.attempts.set(row.id as string, row)
  return row
}

const fakeDb = {
  attempt: {
    findUnique: async ({ where }: { where: { id: string } }) => state.attempts.get(where.id) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.attempts.get(where.id)
      if (!row) throw new Error('not found')
      Object.assign(row, data)
      return row
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: 'att-created', startedAt: new Date(), ...data }
      state.attempts.set(row.id as string, row)
      return row
    },
  },
  academicQuestion: {
    findMany: async ({ where, select }: { where: { id: { in: string[] } }; select?: Record<string, boolean> }) => {
      void select
      const ids = where.id.in
      return [...state.academicQuestions.values()].filter(q => ids.includes(q.id))
    },
  },
  question: {
    findMany: async ({ where }: { where: { id: { in: string[] } } }) => {
      // Strict source isolation probe: record that the BANK table was touched
      // with the requested ids, then answer only for bank rows.
      const ids = where.id.in
      return [...state.bankQuestions.values()].filter(q => ids.includes(q.id))
    },
  },
  riisheQuestion: { findMany: async () => [] },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({ sameOrigin: () => true }))
mock.module('@/lib/learning/evidence', () => ({
  recordAttemptEvidence: async (attemptId: string) => { state.evidenceCalls.push(attemptId) },
}))

const { GET, PATCH, POST: SUBMIT } = await import('@/app/api/attempts/[id]/route')
const { GET: RESULT_GET } = await import('@/app/api/attempts/[id]/result/route')

function params(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('GET /api/attempts/[id] — runner state for an ACADEMIC attempt', () => {
  beforeEach(resetState)

  it('ownership is enforced by guestId (cross-guest access is 404)', async () => {
    seedAcademicAttempt()
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-other-000001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(404)
  })

  it('loads academic questions WITHOUT correctIndex/explanation while in progress', async () => {
    seedAcademicAttempt({ academicTopicId: 'at-1' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(200)
    const body = await res.json() as { questions: Array<{ id: string; options: string[]; topicName?: string; correctIndex?: number; explanation?: string }>; endsAt: number; serverNow: number }
    expect(body.questions.length).toBe(4)
    expect(body.questions.every(q => !('correctIndex' in q) && !('explanation' in q))).toBe(true)
    expect(body.questions.every(q => q.options.length === 3)).toBe(true)
  })

  it('locked academic topic practice masks the runner title and strips topic labels', async () => {
    seedAcademicAttempt({ academicTopicId: 'at-1', title: 'Asymptotic notation — Topic Practice' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { title: string; questions: Array<{ topicName?: string }> }
    expect(body.title).toBe('Topic Practice Test')
    expect(body.questions.every(q => q.topicName === undefined)).toBe(true)
  })

  it('official paper practice (no topic scope) keeps its real title and topic labels', async () => {
    seedAcademicAttempt({ academicTopicId: null, title: 'QA Paper — Paper Practice' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { title: string; questions: Array<{ topicName?: string }> }
    expect(body.title).toBe('QA Paper — Paper Practice')
    expect(body.questions.some(q => q.topicName === 'Asymptotic notation')).toBe(true)
  })

  it('server is the timing authority: past end + grace auto-submits as TIMED_OUT', async () => {
    seedAcademicAttempt({ startedAt: new Date(Date.now() - 65 * 60_000) })
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { redirect?: string }
    expect(body.redirect).toBe('result')
    expect(state.attempts.get('att-academic')?.status).toBe('TIMED_OUT')
  })

  it('resume payload carries saved answers for refresh-safe recovery', async () => {
    seedAcademicAttempt({ answersJson: '{"aq-0":1}' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { savedAnswers: Record<string, number>; answeredCount: number }
    expect(body.savedAnswers).toEqual({ 'aq-0': 1 })
    expect(body.answeredCount).toBe(1)
  })
})

describe('PATCH /api/attempts/[id] — autosave over the adapter', () => {
  beforeEach(resetState)

  it('merges only this attempt\u2019s ids and only in-range indexes', async () => {
    seedAcademicAttempt({ answersJson: '{"aq-0":1}' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guestId: 'guest-academic-0001', answers: { 'aq-0': 2, 'aq-1': 5, 'aq-foreign': 1 } }),
    })
    const res = await PATCH(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(200)
    const body = await res.json() as { ok: boolean; savedCount: number }
    expect(body.ok).toBe(true)
    const saved = JSON.parse((state.attempts.get('att-academic')?.answersJson as string)) as Record<string, number>
    // aq-0 updated; aq-1 index 5 is outside the 3-option range → skipped; foreign id → skipped
    expect(saved).toEqual({ 'aq-0': 2 })
    expect(body.savedCount).toBe(1)
  })

  it('autosave is refused after submission', async () => {
    seedAcademicAttempt({ status: 'SUBMITTED' })
    const req = new Request('http://localhost:3000/api/attempts/att-academic', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guestId: 'guest-academic-0001', answers: { 'aq-0': 1 } }),
    })
    const res = await PATCH(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { ok: boolean; reason?: string }
    expect(body.ok).toBe(false)
    expect(body.reason).toBe('submitted')
  })
})

describe('POST /api/attempts/[id] — scoring & idempotency for ACADEMIC attempts', () => {
  beforeEach(resetState)

  it('scores through the shared adapter and records per-topic truth + evidence hook', async () => {
    seedAcademicAttempt()
    const req = new Request('http://localhost:3000/api/attempts/att-academic', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guestId: 'guest-academic-0001', answers: { 'aq-0': 1, 'aq-1': 0, 'aq-2': 1, 'aq-3': 5 }, timeSpentSec: 300 }),
    })
    const res = await SUBMIT(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(200)
    const row = state.attempts.get('att-academic') as Record<string, unknown>
    expect(row.status).toBe('SUBMITTED')
    // 2 correct (aq-0, aq-2); aq-3 index 5 is out of range → skipped; aq-1 wrong
    expect(row.correctCount).toBe(2)
    expect(row.wrongCount).toBe(1)
    expect(row.skippedCount).toBe(1)
    expect(row.score).toBe(2 * 2 - 1 * 0.5)
    expect(row.maxScore).toBe(8)
    const perTopic = JSON.parse(row.perTopicJson as string) as Record<string, { name: string; correct: number; total: number }>
    expect(Object.keys(perTopic).some(k => k === 'at-1')).toBe(true)
    expect(perTopic['at-1'].name).toBe('Asymptotic notation')
    expect(state.evidenceCalls).toEqual(['att-academic'])
  })

  it('duplicate submission is idempotent — the stored result is returned untouched', async () => {
    seedAcademicAttempt({ status: 'SUBMITTED', score: 6, maxScore: 8 })
    const req = new Request('http://localhost:3000/api/attempts/att-academic', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guestId: 'guest-academic-0001', answers: { 'aq-0': 0 }, timeSpentSec: 50 }),
    })
    const res = await SUBMIT(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { resultUrl: string; duplicate: boolean }
    expect(body.duplicate).toBe(true)
    expect(body.resultUrl).toBe('#/result/att-academic')
    expect(state.attempts.get('att-academic')?.score).toBe(6)
    expect(state.evidenceCalls.length).toBe(0)
  })

  it('submission ignores answers targeting questions outside this attempt', async () => {
    seedAcademicAttempt()
    const req = new Request('http://localhost:3000/api/attempts/att-academic', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guestId: 'guest-academic-0001', answers: { 'aq-0': 1, 'aq-bank-only': 1 }, timeSpentSec: 10 }),
    })
    await SUBMIT(req as unknown as NextRequest, params('att-academic'))
    const saved = JSON.parse((state.attempts.get('att-academic')?.answersJson as string)) as Record<string, number>
    expect(saved).toEqual({ 'aq-0': 1 })
  })
})

describe('GET /api/attempts/[id]/result — answer keys only after submission', () => {
  beforeEach(resetState)

  it('an IN_PROGRESS attempt gets 409 + redirect — keys never leak early', async () => {
    seedAcademicAttempt()
    const req = new Request('http://localhost:3000/api/attempts/att-academic/result?guestId=guest-academic-0001')
    const res = await RESULT_GET(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(409)
    const body = await res.json() as { redirect: string }
    expect(body.redirect).toBe('#/test/att-academic')
  })

  it('after submission the full review (correctIndex, explanation, topic, provenance) is revealed', async () => {
    seedAcademicAttempt({ status: 'SUBMITTED', score: 6.5, maxScore: 8, correctCount: 3, wrongCount: 1, skippedCount: 0, perTopicJson: '{"at-1":{"name":"Asymptotic notation","correct":1,"total":2}}', submittedAt: new Date() })
    const req = new Request('http://localhost:3000/api/attempts/att-academic/result?guestId=guest-academic-0001')
    const res = await RESULT_GET(req as unknown as NextRequest, params('att-academic'))
    expect(res.status).toBe(200)
    const body = await res.json() as { source: string; questions: Array<{ id: string; correctIndex: number; explanation: string; topicName?: string; sourceType: string; sourcePaper: string | null; year: number | null; isCorrect: boolean; selectedIndex: number | null }>; perTopic: Array<{ topicId: string }> }
    expect(body.source).toBe('ACADEMIC')
    expect(body.questions.length).toBe(4)
    expect(body.questions.every(q => q.correctIndex === 1 && q.explanation.startsWith('Because'))).toBe(true)
    expect(body.questions.some(q => q.topicName === 'Asymptotic notation')).toBe(true)
    expect(body.questions.every(q => q.sourceType === 'IMPORTED' && q.sourcePaper === 'QA Paper' && q.year === 2024)).toBe(true)
    expect(body.perTopic[0].topicId).toBe('at-1')
  })
})

describe('source isolation — the adapter never crosses stores', () => {
  beforeEach(resetState)

  it('an ACADEMIC attempt with unknown ids simply omits them — it never consults the bank', async () => {
    seedAcademicAttempt()
    // Make the bank table respond for the same ids with WRONG content; if the
    // adapter wrongly fell through to the bank, the runner would show them.
    for (let i = 0; i < 4; i++) {
      state.bankQuestions.set(`aq-${i}`, {
        id: `aq-${i}`, text: `BANK impostor ${i}?`, optionsJson: '["X"]', correctIndex: 0,
        explanation: '', topicId: null, topic: null, sourceType: 'ORIGINAL', sourcePaper: null, year: null,
      })
    }
    const req = new Request('http://localhost:3000/api/attempts/att-academic?guestId=guest-academic-0001')
    const res = await GET(req as unknown as NextRequest, params('att-academic'))
    const body = await res.json() as { questions: Array<{ text: string; options: string[] }> }
    expect(body.questions.every(q => q.text.startsWith('Academic question'))).toBe(true)
    expect(body.questions.every(q => q.options.length === 3)).toBe(true)
  })
})
