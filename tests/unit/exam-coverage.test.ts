import { describe, it, expect, mock, beforeEach } from 'bun:test'
import type { NextRequest } from 'next/server'

// ─── EXAM-CONTENT-1 — Verified Exam Coverage Intelligence ─────────────────────
// Proves, against the real route handler and service module:
//   • Authorization: guests 401, plain students 403, PYQ_CURATOR/ADMIN 200 —
//     the role always comes from the server session (client-side role claims
//     are ignored), and the route exposes ONLY a read-only GET.
//   • Aggregates: exact catalog counts, question mix by source and verification
//     state, topic eligibility against the real practice contract
//     (VERIFIED-only, minimum 4 — the /api/tests/start threshold).
//   • Separation: ORIGINAL vs PYQ_VERIFIED vs PYQ_UNVERIFIED, and
//     VERIFIED vs UNVERIFIED vs REJECTED are counted independently.
//   • Filters scope the COUNTS but never the practice-eligibility classification.
//   • Pagination: 1..100 clamp (default 50), offset >= 0, honest page metadata.
//   • Cross-exam anomalies (a question whose examId disagrees with its topic's
//     exam) are answered honestly from the actual fields without crashing.
//   • Privacy: no question text, options, answer keys, explanations, review
//     notes or attempt data can appear in any coverage response.
//   • Read-only: the coverage path never writes to the database.
//   • Empty database → honest zeros.

// ─── Pure contract ────────────────────────────────────────────────────────────
import {
  PRACTICE_ELIGIBLE_STATUS,
  PRACTICE_MIN_QUESTIONS,
  eligibilityFor,
} from '@/lib/exam-coverage'

// ─── In-memory datastore for the faked Prisma client ──────────────────────────
const state = {
  student: null as Record<string, unknown> | null,
  exams: [] as Record<string, unknown>[],
  stages: [] as Record<string, unknown>[],
  subjects: [] as Record<string, unknown>[],
  units: [] as Record<string, unknown>[],
  topics: [] as Record<string, unknown>[],
  questions: [] as Record<string, unknown>[],
  writes: [] as string[],
}

function resetState() {
  state.student = null
  state.writes = []

  state.exams = [
    { id: 'exam-1', slug: 'cuet-ug', name: 'CUET Undergraduate', shortName: 'CUET', authority: 'NTA', status: 'CURRENT', featured: true },
    { id: 'exam-2', slug: 'neet-ug', name: 'NEET Undergraduate', shortName: 'NEET', authority: 'NTA', status: 'CURRENT', featured: false },
  ]
  state.stages = [
    { id: 'stage-1', examId: 'exam-1', slug: 'domain', name: 'Domain I', order: 1 },
    { id: 'stage-2', examId: 'exam-2', slug: 'ug', name: 'UG', order: 1 },
  ]
  state.subjects = [
    { id: 'subj-1', stageId: 'stage-1', slug: 'physics', name: 'Physics', order: 1 },
    { id: 'subj-2', stageId: 'stage-2', slug: 'biology', name: 'Biology', order: 1 },
  ]
  state.units = [
    { id: 'unit-1', subjectId: 'subj-1' },
    { id: 'unit-2', subjectId: 'subj-2' },
  ]
  // topic-1: 4 VERIFIED ORIGINAL → READY
  // topic-2: 2 VERIFIED ORIGINAL + 1 UNVERIFIED PYQ → INSUFFICIENT
  // topic-3: 3 UNVERIFIED PYQ + 1 REJECTED PYQ → EMPTY
  // topic-4 (exam-2): 4 VERIFIED PYQ_VERIFIED → READY (verified historical PYQs)
  state.topics = [
    {
      id: 'topic-1', name: 'Kinematics', slug: 'kinematics', order: 1, unitId: 'unit-1',
      unit: { id: 'unit-1', name: 'Motion', subjectId: 'subj-1', subject: { id: 'subj-1', name: 'Physics', stageId: 'stage-1', stage: { id: 'stage-1', name: 'Domain I', examId: 'exam-1', exam: { id: 'exam-1', name: 'CUET Undergraduate' } } } },
    },
    {
      id: 'topic-2', name: 'Laws of Motion', slug: 'laws-of-motion', order: 2, unitId: 'unit-1',
      unit: { id: 'unit-1', name: 'Motion', subjectId: 'subj-1', subject: { id: 'subj-1', name: 'Physics', stageId: 'stage-1', stage: { id: 'stage-1', name: 'Domain I', examId: 'exam-1', exam: { id: 'exam-1', name: 'CUET Undergraduate' } } } },
    },
    {
      id: 'topic-3', name: 'Thermodynamics', slug: 'thermodynamics', order: 3, unitId: 'unit-1',
      unit: { id: 'unit-1', name: 'Motion', subjectId: 'subj-1', subject: { id: 'subj-1', name: 'Physics', stageId: 'stage-1', stage: { id: 'stage-1', name: 'Domain I', examId: 'exam-1', exam: { id: 'exam-1', name: 'CUET Undergraduate' } } } },
    },
    {
      id: 'topic-4', name: 'Cell Biology', slug: 'cell-biology', order: 1, unitId: 'unit-2',
      unit: { id: 'unit-2', name: 'Cells', subjectId: 'subj-2', subject: { id: 'subj-2', name: 'Biology', stageId: 'stage-2', stage: { id: 'stage-2', name: 'UG', examId: 'exam-2', exam: { id: 'exam-2', name: 'NEET Undergraduate' } } } },
    },
  ]
  state.questions = []
  const addQ = (i: number, topicId: string, examId: string, sourceType: string, verificationStatus: string, extra: Record<string, unknown> = {}) => {
    state.questions.push({
      id: `q-${state.questions.length + 1}-${i}`,
      text: `Secret question text ${i} — must never leak`,
      optionsJson: JSON.stringify(['A', 'B', 'C', 'D']),
      correctIndex: 0,
      explanation: 'Secret explanation — must never leak',
      topicId,
      examId,
      stageId: examId === 'exam-1' ? 'stage-1' : 'stage-2',
      subjectId: examId === 'exam-1' ? 'subj-1' : 'subj-2',
      sourceType,
      verificationStatus,
      reviewNote: 'Secret review note — must never leak',
      ...extra,
    })
  }
  // topic-1 (exam-1): 4 VERIFIED ORIGINAL
  for (let i = 0; i < 4; i++) addQ(i, 'topic-1', 'exam-1', 'ORIGINAL', 'VERIFIED')
  // topic-2 (exam-1): 2 VERIFIED ORIGINAL + 1 UNVERIFIED PYQ
  for (let i = 0; i < 2; i++) addQ(i, 'topic-2', 'exam-1', 'ORIGINAL', 'VERIFIED')
  addQ(2, 'topic-2', 'exam-1', 'PYQ_UNVERIFIED', 'UNVERIFIED')
  // topic-3 (exam-1): 3 UNVERIFIED PYQ + 1 REJECTED PYQ
  for (let i = 0; i < 3; i++) addQ(i, 'topic-3', 'exam-1', 'PYQ_UNVERIFIED', 'UNVERIFIED')
  addQ(3, 'topic-3', 'exam-1', 'PYQ_UNVERIFIED', 'REJECTED')
  // topic-4 (exam-2): 4 VERIFIED PYQ_VERIFIED (curator-approved historical PYQs)
  for (let i = 0; i < 4; i++) addQ(i, 'topic-4', 'exam-2', 'PYQ_VERIFIED', 'VERIFIED')
}

// ─── Where matcher (equality, {in}, {not: null}) ──────────────────────────────
function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue
    if (cond === null) {
      if (row[key] !== null) return false
      continue
    }
    if (typeof cond === 'object' && cond !== null) {
      const c = cond as { in?: unknown[]; not?: unknown }
      if ('in' in c && Array.isArray(c.in)) {
        if (!c.in.includes(row[key])) return false
        continue
      }
      if ('not' in c) {
        if (c.not === null && row[key] === null) return false
        if (c.not !== null && row[key] === c.not) return false
        continue
      }
      return false
    }
    if (row[key] !== cond) return false
  }
  return true
}

function groupByRows(rows: Record<string, unknown>[], by: string[]): Map<string, Record<string, unknown>> {
  const groups = new Map<string, Record<string, unknown>>()
  for (const row of rows) {
    const key = by.map(k => String(row[k] ?? '__null__')).join('|')
    const g = groups.get(key)
    if (g) {
      const count = (g._count as { _all: number })._all
      ;(g._count as { _all: number })._all = count + 1
      for (const k of by) g[k] = row[k]
    } else {
      const g2: Record<string, unknown> = {}
      for (const k of by) g2[k] = row[k]
      g2._count = { _all: 1 }
      groups.set(key, g2)
    }
  }
  return groups
}

const fakeDb = {
  exam: {
    count: async () => state.exams.length,
    findFirst: async ({ where }: { where: { OR: Record<string, unknown>[] } }) =>
      state.exams.find(e => e.id === where.OR?.[0]?.id || e.slug === where.OR?.[1]?.slug) ?? null,
    findMany: async ({ skip = 0, take }: { skip?: number; take?: number }) => state.exams.slice(skip, take === undefined ? undefined : skip + take),
  },
  stage: {
    count: async () => state.stages.length,
    findMany: async ({ where }: { where: { examId?: string } }) => state.stages.filter(s => !where.examId || s.examId === where.examId),
  },
  subject: {
    count: async () => state.subjects.length,
    findMany: async ({ where }: { where: { stageId?: { in?: string[] } } }) => {
      const ids = where.stageId?.in
      return state.subjects.filter(s => !ids || ids.includes(s.stageId as string))
    },
  },
  unit: {
    count: async () => state.units.length,
    findMany: async ({ where }: { where: { subjectId?: { in?: string[] } } }) => {
      const ids = where.subjectId?.in
      return state.units.filter(u => !ids || ids.includes(u.subjectId as string))
    },
  },
  topic: {
    count: async (args?: { where?: { unitId?: { in?: string[] } } }) => {
      const ids = args?.where?.unitId?.in
      return state.topics.filter(t => !ids || ids.includes(t.unitId as string)).length
    },
    findMany: async (args: { where?: { unitId?: { in?: string[] } }; skip?: number; take?: number }) => {
      const ids = args.where?.unitId?.in
      const rows = state.topics.filter(t => !ids || ids.includes(t.unitId as string))
      return rows.slice(args.skip ?? 0, args.take === undefined ? undefined : (args.skip ?? 0) + args.take)
    },
  },
  question: {
    count: async ({ where }: { where: Record<string, unknown> }) => state.questions.filter(q => matchesWhere(q, where)).length,
    findMany: async ({ where }: { where: Record<string, unknown> }) => state.questions.filter(q => matchesWhere(q, where)),
    // groupBy over the given keys; the fake derives groups from full state rows.
    groupBy: async ({ by, where = {} }: { by: string[]; where?: Record<string, unknown> }) => {
      const rows = state.questions.filter(q => matchesWhere(q, where))
      return [...groupByRows(rows, by).values()]
    },
    create: async () => {
      state.writes.push('question.create')
      throw new Error('coverage must be read-only')
    },
  },
  $queryRawUnsafe: async () => {
    throw new Error('coverage service must not use raw SQL writes')
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => ({
  requireStudent: async () => state.student,
  sameOrigin: () => true,
}))

const { GET } = await import('@/app/api/pyq/coverage/route')

function req(url: string): NextRequest {
  const r = new Request(url, { method: 'GET' }) as unknown as NextRequest & { nextUrl?: URL }
  ;(r as unknown as { nextUrl: URL }).nextUrl = new URL(url)
  return r as unknown as NextRequest
}

const BASE = 'http://localhost/api/pyq/coverage'

function reqWithHeaders(url: string, headers: Record<string, string>): NextRequest {
  const r = new Request(url, { method: 'GET', headers }) as unknown as NextRequest & { nextUrl?: URL }
  ;(r as unknown as { nextUrl: URL }).nextUrl = new URL(url)
  return r as unknown as NextRequest
}

const CURATOR = { id: 'cur-1', email: 'curator@bean.test', displayName: 'Curator', role: 'PYQ_CURATOR', learningLevel: null, onboardedAt: null, signupIntent: null }
const ADMIN = { ...CURATOR, id: 'adm-1', email: 'admin@bean.test', role: 'ADMIN' }
const STUDENT = { ...CURATOR, id: 'stu-1', email: 'student@bean.test', role: 'STUDENT' }

beforeEach(() => {
  resetState()
  state.student = CURATOR
})

// ─── Pure contract ────────────────────────────────────────────────────────────
describe('coverage practice-eligibility contract (mirrors /api/tests/start)', () => {
  it('uses VERIFIED as the only eligible status and 4 as the minimum', () => {
    expect(PRACTICE_ELIGIBLE_STATUS).toBe('VERIFIED')
    expect(PRACTICE_MIN_QUESTIONS).toBe(4)
    expect(eligibilityFor(0)).toBe('EMPTY')
    expect(eligibilityFor(1)).toBe('INSUFFICIENT')
    expect(eligibilityFor(3)).toBe('INSUFFICIENT')
    expect(eligibilityFor(4)).toBe('READY')
    expect(eligibilityFor(25)).toBe('READY')
  })

  it('the start route still enforces the same threshold and gate (no drift)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(import.meta.dir, '..', '..', 'src', 'app', 'api', 'tests', 'start', 'route.ts'), 'utf8')
    expect(src).toContain("SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }")
    expect(src).toContain('available < 4')
    expect(src).toContain('chosen.length < 4')
  })
})

// ─── Authorization ────────────────────────────────────────────────────────────
describe('coverage authorization (server-enforced)', () => {
  it('refuses guests with 401', async () => {
    state.student = null
    const res = await GET(req(BASE))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toContain('Sign in required')
  })

  it('refuses plain students with 403', async () => {
    state.student = STUDENT
    const res = await GET(req(BASE))
    expect(res.status).toBe(403)
  })

  it('ignores client-side role claims — a student session stays 403 even with role params/headers', async () => {
    state.student = STUDENT
    const res = await GET(req(`${BASE}?role=ADMIN&source=ORIGINAL`))
    expect(res.status).toBe(403)
    const res2 = await GET(reqWithHeaders(BASE, { 'x-bean-role': 'ADMIN' }))
    expect(res2.status).toBe(403)
  })

  it('permits PYQ_CURATOR and ADMIN', async () => {
    const res = await GET(req(BASE))
    expect(res.status).toBe(200)
    state.student = ADMIN
    const res2 = await GET(req(BASE))
    expect(res2.status).toBe(200)
  })

  it('is a read-only endpoint — no POST/PUT/PATCH/DELETE handler exists and no writes occur', async () => {
    const mod = await import('@/app/api/pyq/coverage/route')
    expect(mod.GET).toBeDefined()
    expect((mod as Record<string, unknown>).POST).toBeUndefined()
    expect((mod as Record<string, unknown>).PUT).toBeUndefined()
    expect((mod as Record<string, unknown>).PATCH).toBeUndefined()
    expect((mod as Record<string, unknown>).DELETE).toBeUndefined()
    await GET(req(BASE))
    await GET(req(`${BASE}?exam=exam-1`))
    expect(state.writes).toHaveLength(0)
  })
})

// ─── Aggregates ───────────────────────────────────────────────────────────────
describe('coverage aggregates (overview)', () => {
  it('returns exact catalog counts, question mix and topic eligibility', async () => {
    const res = await GET(req(BASE))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.view).toBe('overview')

    expect(body.summary.catalog).toEqual({ exams: 2, stages: 2, subjects: 2, units: 2, topics: 4 })

    // Mix: 6 ORIGINAL VERIFIED + 1 PYQ_UNVERIFIED UNVERIFIED + 3 PYQ_UNVERIFIED UNVERIFIED
    //      + 1 PYQ_UNVERIFIED REJECTED + 4 PYQ_VERIFIED VERIFIED
    expect(body.summary.questions.total).toBe(15)
    expect(body.summary.questions.bySource).toEqual({ ORIGINAL: 6, PYQ_VERIFIED: 4, PYQ_UNVERIFIED: 5 })
    expect(body.summary.questions.byStatus).toEqual({ VERIFIED: 10, UNVERIFIED: 4, REJECTED: 1 })
    expect(body.summary.questions.practiceEligible).toBe(10)

    // Eligibility: topic-1 READY, topic-2 INSUFFICIENT, topic-3 EMPTY, topic-4 READY
    expect(body.summary.topics).toEqual({ withQuestions: 4, withoutQuestions: 0, practiceReady: 2, insufficient: 1, noEligible: 1 })
  })

  it('separates original vs verified-PYQ vs unverified-PYQ at exam level', async () => {
    const res = await GET(req(`${BASE}?limit=100`))
    const body = await res.json()
    const cuet = body.exams.items.find((e: { id: string }) => e.id === 'exam-1')
    const neet = body.exams.items.find((e: { id: string }) => e.id === 'exam-2')
    expect(cuet.counts).toEqual({ total: 11, original: 6, pyqVerified: 0, pyqUnverified: 5, rejected: 1, practiceEligible: 6 })
    expect(neet.counts).toEqual({ total: 4, original: 0, pyqVerified: 4, pyqUnverified: 0, rejected: 0, practiceEligible: 4 })
    expect(cuet.topics).toBe(3)
    expect(cuet.practiceReadyTopics).toBe(1)
    expect(neet.topics).toBe(1)
    expect(neet.practiceReadyTopics).toBe(1)
  })

  it('verified historical PYQs count as practice-eligible (status, not source, gates practice)', async () => {
    const res = await GET(req(BASE))
    const body = await res.json()
    // 4 PYQ_VERIFIED rows are VERIFIED → included in the 10 eligible
    expect(body.summary.questions.byStatus.VERIFIED).toBe(10)
    expect(body.summary.questions.practiceEligible).toBe(10)
    expect(body.summary.topics.practiceReady).toBe(2)
  })
})

// ─── Filters ──────────────────────────────────────────────────────────────────
describe('coverage filters (scope counts, never eligibility)', () => {
  it('status=REJECTED counts only rejected rows', async () => {
    const res = await GET(req(`${BASE}?status=REJECTED`))
    const body = await res.json()
    expect(body.summary.questions.total).toBe(1)
    expect(body.summary.questions.byStatus.REJECTED).toBe(1)
    expect(body.summary.questions.byStatus.VERIFIED).toBe(0)
    const exam1 = body.exams.items.find((e: { id: string }) => e.id === 'exam-1')
    expect(exam1.counts.rejected).toBe(1)
    expect(exam1.counts.total).toBe(1)
  })

  it('source=PYQ_VERIFIED isolates curator-approved historical questions', async () => {
    const res = await GET(req(`${BASE}?source=PYQ_VERIFIED`))
    const body = await res.json()
    expect(body.summary.questions.total).toBe(4)
    expect(body.summary.questions.bySource.PYQ_VERIFIED).toBe(4)
    expect(body.exams.items.find((e: { id: string }) => e.id === 'exam-2').counts.pyqVerified).toBe(4)
    expect(body.exams.items.find((e: { id: string }) => e.id === 'exam-1').counts.total).toBe(0)
  })

  it('rejects invalid source and status values with 400', async () => {
    const badSource = await GET(req(`${BASE}?source=HISTORICAL`))
    expect(badSource.status).toBe(400)
    const badStatus = await GET(req(`${BASE}?status=APPROVED`))
    expect(badStatus.status).toBe(400)
  })

  it('rejects stage/subject filters without an exam context with 400', async () => {
    const res = await GET(req(`${BASE}?stage=stage-1`))
    expect(res.status).toBe(400)
    const res2 = await GET(req(`${BASE}?subject=subj-1`))
    expect(res2.status).toBe(400)
  })
})

// ─── Exam drill-down ──────────────────────────────────────────────────────────
describe('coverage exam drill-down', () => {
  it('returns stage/subject breakdown and paginated topic rows with eligibility', async () => {
    const res = await GET(req(`${BASE}?exam=cuet-ug`))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.view).toBe('exam')
    expect(body.exam.slug).toBe('cuet-ug')
    expect(body.summary.total).toBe(11)
    expect(body.topics).toEqual({ total: 3, practiceReady: 1, insufficient: 1, noEligible: 1 })

    expect(body.stages).toHaveLength(1)
    expect(body.stages[0].name).toBe('Domain I')
    expect(body.stages[0].topics).toBe(3)
    expect(body.stages[0].counts).toEqual({ total: 11, practiceEligible: 6 })

    expect(body.subjects).toHaveLength(1)
    expect(body.subjects[0].name).toBe('Physics')

    expect(body.topicsPage.total).toBe(3)
    const rows = body.topicsPage.items as { id: string; eligibility: string; counts: { practiceEligible: number } }[]
    const t1 = rows.find(r => r.id === 'topic-1')
    const t2 = rows.find(r => r.id === 'topic-2')
    const t3 = rows.find(r => r.id === 'topic-3')
    expect(t1.eligibility).toBe('READY')
    expect(t1.counts.practiceEligible).toBe(4)
    expect(t2.eligibility).toBe('INSUFFICIENT')
    expect(t2.counts.practiceEligible).toBe(2)
    expect(t2.counts.pyqUnverified).toBe(1)
    expect(t3.eligibility).toBe('EMPTY')
    expect(t3.counts.rejected).toBe(1)
  })

  it('filters scope topic counts but eligibility stays judged from unfiltered verified rows', async () => {
    const res = await GET(req(`${BASE}?exam=exam-1&source=PYQ_UNVERIFIED`))
    const body = await res.json()
    const rows = body.topicsPage.items as { id: string; counts: { total: number }; eligibility: string }[]
    const t1 = rows.find(r => r.id === 'topic-1')
    const t3 = rows.find(r => r.id === 'topic-3')
    // counts reflect the filter…
    expect(t1.counts.total).toBe(0)
    expect(t3.counts.total).toBe(4)
    // …but eligibility is unchanged (topic-1 stays READY with its 4 verified)
    expect(t1.eligibility).toBe('READY')
  })

  it('supports stage and subject scoping inside an exam', async () => {
    const res = await GET(req(`${BASE}?exam=exam-1&subject=subj-1`))
    const body = await res.json()
    expect(body.topicsPage.total).toBe(3)
    const res2 = await GET(req(`${BASE}?exam=exam-2&subject=subj-2`))
    const body2 = await res2.json()
    expect(body2.topicsPage.total).toBe(1)
    expect(body2.topicsPage.items[0].id).toBe('topic-4')
    expect(body2.topicsPage.items[0].eligibility).toBe('READY')
  })

  it('404s an unknown exam honestly', async () => {
    const res = await GET(req(`${BASE}?exam=does-not-exist`))
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toContain('not found')
  })

  it('paginates topics with 1..100 limit clamp and honest page metadata', async () => {
    const res = await GET(req(`${BASE}?exam=exam-1&limit=2&offset=0`))
    const body = await res.json()
    expect(body.topicsPage.limit).toBe(2)
    expect(body.topicsPage.offset).toBe(0)
    expect(body.topicsPage.total).toBe(3)
    expect(body.topicsPage.items).toHaveLength(2)

    const res2 = await GET(req(`${BASE}?exam=exam-1&limit=2&offset=2`))
    const body2 = await res2.json()
    expect(body2.topicsPage.items).toHaveLength(1)

    const res3 = await GET(req(`${BASE}?exam=exam-1&limit=1000&offset=-5`))
    const body3 = await res3.json()
    expect(body3.topicsPage.limit).toBe(100)
    expect(body3.topicsPage.offset).toBe(0)

    const res4 = await GET(req(`${BASE}?exam=exam-1&limit=0`))
    const body4 = await res4.json()
    expect(body4.topicsPage.limit).toBe(50)
  })

  it('orders topics by their catalog order', async () => {
    const res = await GET(req(`${BASE}?exam=exam-1`))
    const body = await res.json()
    const ids = (body.topicsPage.items as { id: string }[]).map(r => r.id)
    expect(ids).toEqual(['topic-1', 'topic-2', 'topic-3'])
  })
})

// ─── Anomalies & privacy ──────────────────────────────────────────────────────
describe('coverage anomalies and privacy', () => {
  it('answers a cross-exam anomaly honestly from the actual fields (topic counts follow topicId, exam counts follow examId)', async () => {
    // Data anomaly: this question's examId says exam-2 but its topic lives in exam-1.
    state.questions.push({
      id: 'q-anomaly',
      text: 'Secret anomalous text',
      optionsJson: JSON.stringify(['A', 'B']),
      correctIndex: 0,
      explanation: 'Secret',
      topicId: 'topic-2',
      examId: 'exam-2',
      stageId: 'stage-2',
      subjectId: 'subj-2',
      sourceType: 'ORIGINAL',
      verificationStatus: 'VERIFIED',
      reviewNote: null,
    })
    const res = await GET(req(BASE))
    expect(res.status).toBe(200)
    const body = await res.json()
    // The anomalous row is counted once per field — never silently dropped:
    expect(body.summary.questions.total).toBe(16)
    const exam1 = body.exams.items.find((e: { id: string }) => e.id === 'exam-1')
    const exam2 = body.exams.items.find((e: { id: string }) => e.id === 'exam-2')
    expect(exam1.counts.total).toBe(11) // unchanged by the anomaly (counts by examId)
    expect(exam2.counts.total).toBe(5) // the anomalous row counts toward its examId
    // Topic-level counts still include the anomalous row (counts by topicId),
    // so topic-2's verified count rises to 3 — honestly reported, still INSUFFICIENT.
    const detail = await (await GET(req(`${BASE}?exam=exam-1`))).json()
    const t2 = detail.topicsPage.items.find((r: { id: string }) => r.id === 'topic-2')
    expect(t2.counts.practiceEligible).toBe(3)
    expect(t2.eligibility).toBe('INSUFFICIENT')
  })

  it('never leaks question text, options, answer keys, explanations or review notes', async () => {
    const res = await GET(req(BASE))
    const res2 = await GET(req(`${BASE}?exam=exam-1`))
    const res3 = await GET(req(`${BASE}?exam=exam-1&status=UNVERIFIED`))
    for (const r of [res, res2, res3]) {
      const raw = JSON.stringify(await r.json())
      expect(raw).not.toContain('Secret question text')
      expect(raw).not.toContain('Secret explanation')
      expect(raw).not.toContain('Secret review note')
      expect(raw).not.toContain('optionsJson')
      expect(raw).not.toContain('correctIndex')
      expect(raw).not.toContain('answersJson')
      expect(raw).not.toContain('"text"')
    }
  })

  it('returns honest zeros for an empty database', async () => {
    state.exams = []
    state.stages = []
    state.subjects = []
    state.units = []
    state.topics = []
    state.questions = []
    const res = await GET(req(BASE))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.summary.catalog).toEqual({ exams: 0, stages: 0, subjects: 0, units: 0, topics: 0 })
    expect(body.summary.questions).toEqual({ total: 0, bySource: { ORIGINAL: 0, PYQ_VERIFIED: 0, PYQ_UNVERIFIED: 0 }, byStatus: { VERIFIED: 0, UNVERIFIED: 0, REJECTED: 0 }, practiceEligible: 0 })
    expect(body.summary.topics).toEqual({ withQuestions: 0, withoutQuestions: 0, practiceReady: 0, insufficient: 0, noEligible: 0 })
    expect(body.exams.items).toHaveLength(0)
    expect(body.exams.total).toBe(0)
  })
})
