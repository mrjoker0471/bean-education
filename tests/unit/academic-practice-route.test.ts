// ─── Route-level proofs for POST /api/academic/tests/start ────────────────────
// Visibility (guests → PUBLIC+PUBLISHED only), verified-only eligibility
// (PRACTICE_MIN_QUESTIONS), authoritative paper timing vs EXAM-LOCK-1 topic
// presets, resume semantics, and honest attempt creation.

import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

const state = {
  student: null as Record<string, unknown> | null,
  memberships: [] as Array<{ organizationId: string }>,
  courses: new Map<string, Record<string, unknown>>(),
  semesters: new Map<string, Record<string, unknown>>(),
  papers: new Map<string, Record<string, unknown>>(),
  topics: new Map<string, Record<string, unknown>>(),
  academicQuestions: [] as Array<{ id: string; paperId: string; topicId: string | null; verificationStatus: string }>,
  attempts: [] as Record<string, unknown>[],
  attemptSeq: 0,
}

function resetState() {
  state.student = null
  state.memberships = []
  state.courses = new Map([
    ['course-1', {
      id: 'course-1', slug: 'qa-course', title: 'QA Course', ownerId: 'owner-1', organizationId: null,
      visibility: 'PUBLIC', publicationStatus: 'PUBLISHED', isActive: true,
    }],
    ['course-priv', {
      id: 'course-priv', slug: 'private-course', title: 'Private Course', ownerId: 'owner-1', organizationId: null,
      visibility: 'PRIVATE', publicationStatus: 'DRAFT', isActive: true,
    }],
  ])
  state.semesters = new Map([
    ['sem-1', { id: 'sem-1', courseId: 'course-1', semesterNumber: 1, course: state.courses.get('course-1') }],
    ['sem-priv', { id: 'sem-priv', courseId: 'course-priv', semesterNumber: 1, course: state.courses.get('course-priv') }],
  ])
  state.papers = new Map([
    ['paper-1', {
      id: 'paper-1', semesterId: 'sem-1', title: 'QA Paper', isActive: true,
      durationMin: 90, totalQuestions: 10, marksPerQuestion: 2, negativeMark: 0.5,
      semester: state.semesters.get('sem-1'),
    }],
    ['paper-priv', {
      id: 'paper-priv', semesterId: 'sem-priv', title: 'Private Paper', isActive: true,
      durationMin: 60, totalQuestions: 10, marksPerQuestion: 1, negativeMark: 0,
      semester: state.semesters.get('sem-priv'),
    }],
  ])
  state.topics = new Map([
    ['topic-1', { id: 'topic-1', unitId: 'unit-1', title: 'QA Topic', unit: { paper: state.papers.get('paper-1') } }],
  ])
  state.academicQuestions = []
  state.attempts = []
  state.attemptSeq = 0
}

function seedVerifiedQuestions(paperId: string, topicId: string | null, n: number) {
  for (let i = 0; i < n; i++) {
    state.academicQuestions.push({ id: `aq-${paperId}-${i}`, paperId, topicId, verificationStatus: 'VERIFIED' })
  }
}

const fakeDb = {
  organizationMembership: {
    findMany: async () => state.memberships,
  },
  academicPaper: {
    findUnique: async ({ where }: { where: { id: string } }) => state.papers.get(where.id) ?? null,
  },
  academicTopic: {
    findUnique: async ({ where }: { where: { id: string } }) => state.topics.get(where.id) ?? null,
  },
  academicQuestion: {
    count: async ({ where }: { where: { paperId?: string; topicId?: string; verificationStatus: string } }) => {
      let rows = state.academicQuestions
      if (where.paperId) rows = rows.filter(q => q.paperId === where.paperId)
      if (where.topicId) rows = rows.filter(q => q.topicId === where.topicId)
      if (where.verificationStatus) rows = rows.filter(q => q.verificationStatus === where.verificationStatus)
      return rows.length
    },
    findMany: async ({ where, select }: { where: { paperId?: string; topicId?: string; verificationStatus: string }; select: Record<string, boolean> }) => {
      void select
      let rows = state.academicQuestions
      if (where.paperId) rows = rows.filter(q => q.paperId === where.paperId)
      if (where.topicId) rows = rows.filter(q => q.topicId === where.topicId)
      if (where.verificationStatus) rows = rows.filter(q => q.verificationStatus === where.verificationStatus)
      return rows.map(q => ({ id: q.id }))
    },
  },
  attempt: {
    findFirst: async ({ where }: { where: { guestId: string; status: string; title: string } }) =>
      state.attempts.find(a => a.guestId === where.guestId && a.status === where.status && a.title === where.title) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.attempts.find(a => a.id === where.id)
      if (row) Object.assign(row, data)
      return row
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `att-${++state.attemptSeq}`, startedAt: new Date(), ...data }
      state.attempts.push(row)
      return row
    },
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({
  requireStudent: async () => state.student,
  getSessionStudent: async () => state.student,
  sameOrigin: () => true,
}))

const { POST } = await import('@/app/api/academic/tests/start/route')

const STUDENT = { id: 'stu-1', email: 'student@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }

function request(body: unknown): NextRequest {
  return new Request('http://localhost:3000/api/academic/tests/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

const GUEST = 'guest-academic-0001'

describe('POST /api/academic/tests/start — visibility', () => {
  beforeEach(resetState)

  it('a guest can practise a PUBLIC + PUBLISHED course paper', async () => {
    seedVerifiedQuestions('paper-1', null, 5)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    expect(res.status).toBe(200)
    const body = await res.json() as { attemptId: string; resumed: boolean }
    expect(body.resumed).toBe(false)
    const attempt = state.attempts[0]
    expect(attempt.source).toBe('ACADEMIC')
    expect(attempt.academicCourseId).toBe('course-1')
    expect(attempt.academicPaperId).toBe('paper-1')
  })

  it('a guest cannot even discover a PRIVATE course paper (404, not 403)', async () => {
    seedVerifiedQuestions('paper-priv', null, 5)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-priv' }))
    expect(res.status).toBe(404)
  })

  it('the owner can practise their own PRIVATE paper', async () => {
    state.student = { ...STUDENT, id: 'owner-1' }
    seedVerifiedQuestions('paper-priv', null, 5)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-priv' }))
    expect(res.status).toBe(200)
  })

  it('a DRAFT PUBLIC course is not practiceable by guests', async () => {
    const course = state.courses.get('course-1') as Record<string, unknown>
    course.publicationStatus = 'DRAFT'
    seedVerifiedQuestions('paper-1', null, 5)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    expect(res.status).toBe(404)
  })
})

describe('POST /api/academic/tests/start — eligibility & authoritative config', () => {
  beforeEach(resetState)

  it('papers below PRACTICE_MIN_QUESTIONS verified rows are honestly refused (409)', async () => {
    seedVerifiedQuestions('paper-1', null, 3)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    expect(res.status).toBe(409)
    const body = await res.json() as { error: string }
    expect(body.error).toContain('not practice-ready')
  })

  it('UNVERIFIED and REJECTED rows never count toward eligibility or selection', async () => {
    seedVerifiedQuestions('paper-1', null, 4)
    state.academicQuestions.push(
      { id: 'aq-unverified', paperId: 'paper-1', topicId: null, verificationStatus: 'UNVERIFIED' },
      { id: 'aq-rejected', paperId: 'paper-1', topicId: null, verificationStatus: 'REJECTED' },
    )
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    expect(res.status).toBe(200)
    const attempt = state.attempts[0] as Record<string, unknown>
    const ids = JSON.parse(attempt.questionIdsJson as string) as string[]
    expect(ids.length).toBeLessThanOrEqual(10)
    expect(ids.every(id => !id.startsWith('aq-unverified') && !id.startsWith('aq-rejected'))).toBe(true)
    expect(ids.every(id => state.academicQuestions.find(q => q.id === id)?.verificationStatus === 'VERIFIED')).toBe(true)
  })

  it('paper practice uses the paper\'s OWN authoritative timing — never a client value', async () => {
    seedVerifiedQuestions('paper-1', null, 10)
    const res = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1', durationMin: 1 }))
    expect(res.status).toBe(200)
    const attempt = state.attempts[0] as Record<string, unknown>
    const config = JSON.parse(attempt.configJson as string) as { durationMin: number; marksPerQuestion: number; negativeMark: number; timingMode: string; count: number }
    expect(config.durationMin).toBe(90)
    expect(config.marksPerQuestion).toBe(2)
    expect(config.negativeMark).toBe(0.5)
    expect(config.timingMode).toBe('OFFICIAL_PAPER')
    expect(config.count).toBe(10)
    expect(attempt.title).toBe('QA Paper — Paper Practice')
  })

  it('question selection is server-side (client cannot inject ids)', async () => {
    seedVerifiedQuestions('paper-1', null, 6)
    await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    const attempt = state.attempts[0] as Record<string, unknown>
    const ids = JSON.parse(attempt.questionIdsJson as string) as string[]
    expect(ids.length).toBe(6)
    for (const id of ids) {
      expect(state.academicQuestions.some(q => q.id === id)).toBe(true)
    }
  })
})

describe('POST /api/academic/tests/start — locked topic practice (EXAM-LOCK-1 presets)', () => {
  beforeEach(resetState)

  it('topic practice without a chosen duration is refused (400)', async () => {
    seedVerifiedQuestions('paper-1', 'topic-1', 5)
    const res = await POST(request({ guestId: GUEST, scope: 'TOPIC', academicTopicId: 'topic-1' }))
    expect(res.status).toBe(400)
    const body = await res.json() as { error: string }
    expect(body.error).toContain('30, 60, 90 or 120')
  })

  it('an off-preset duration is rejected (45 min is not one of the four)', async () => {
    seedVerifiedQuestions('paper-1', 'topic-1', 5)
    const res = await POST(request({ guestId: GUEST, scope: 'TOPIC', academicTopicId: 'topic-1', durationMin: 45 }))
    expect(res.status).toBe(400)
  })

  it('valid preset timing keeps the paper marking scheme and marks the custom timing mode', async () => {
    seedVerifiedQuestions('paper-1', 'topic-1', 7)
    const res = await POST(request({ guestId: GUEST, scope: 'TOPIC', academicTopicId: 'topic-1', durationMin: 60 }))
    expect(res.status).toBe(200)
    const attempt = state.attempts[0] as Record<string, unknown>
    const config = JSON.parse(attempt.configJson as string) as { durationMin: number; marksPerQuestion: number; negativeMark: number; timingMode: string; count: number }
    expect(config.durationMin).toBe(60)
    expect(config.marksPerQuestion).toBe(2)
    expect(config.negativeMark).toBe(0.5)
    expect(config.timingMode).toBe('CUSTOM_TOPIC_PRACTICE')
    expect(config.count).toBe(7)
    expect(attempt.academicTopicId).toBe('topic-1')
    expect(attempt.academicPaperId).toBe('paper-1')
  })

  it('a topic with fewer than four verified questions is refused (409)', async () => {
    seedVerifiedQuestions('paper-1', 'topic-1', 2)
    const res = await POST(request({ guestId: GUEST, scope: 'TOPIC', academicTopicId: 'topic-1', durationMin: 30 }))
    expect(res.status).toBe(409)
  })
})

describe('POST /api/academic/tests/start — resume semantics', () => {
  beforeEach(resetState)

  it('a live IN_PROGRESS attempt for the same guest + title resumes instead of duplicating', async () => {
    seedVerifiedQuestions('paper-1', null, 5)
    const first = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    const body1 = await first.json() as { attemptId: string }
    const second = await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    const body2 = await second.json() as { attemptId: string; resumed: boolean }
    expect(body2.resumed).toBe(true)
    expect(body2.attemptId).toBe(body1.attemptId)
    expect(state.attempts.length).toBe(1)
  })

  it('another guest never resumes someone else\u2019s attempt', async () => {
    seedVerifiedQuestions('paper-1', null, 5)
    await POST(request({ guestId: GUEST, scope: 'PAPER', paperId: 'paper-1' }))
    const other = await POST(request({ guestId: 'guest-academic-0002', scope: 'PAPER', paperId: 'paper-1' }))
    const body = await other.json() as { attemptId: string; resumed: boolean }
    expect(body.resumed).toBe(false)
    expect(state.attempts.length).toBe(2)
  })
})
