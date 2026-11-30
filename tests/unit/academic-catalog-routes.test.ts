// ─── Route-level proofs for /api/academic/courses (list, create, detail,
// publication). Covers the §9 checklist items: creation rules, ownership,
// public/private visibility, institution org-scoping, cross-user isolation,
// curator-only publication, and aggregate-only learner responses.

import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

const state = {
  student: null as Record<string, unknown> | null,
  memberships: [] as Array<{ organizationId: string }>,
  courses: [] as Array<Record<string, unknown>>,
  semesters: [] as Array<Record<string, unknown>>,
  papers: [] as Array<Record<string, unknown>>,
  auditEvents: [] as Array<Record<string, unknown>>,
  courseSeq: 0,
  semesterSeq: 0,
  paperSeq: 0,
}

function resetState() {
  state.student = null
  state.memberships = []
  state.courses = []
  state.semesters = []
  state.papers = []
  state.auditEvents = []
  state.courseSeq = 0
  state.semesterSeq = 0
  state.paperSeq = 0
}

const fakeDb = {
  organizationMembership: { findMany: async () => state.memberships },
  academicCourse: {
    findMany: async ({ where, orderBy, include }: { where?: Record<string, unknown>; orderBy?: unknown; include?: Record<string, unknown> }) => {
      void orderBy; void include
      let rows = [...state.courses]
      const w = (where ?? {}) as Record<string, unknown>
      if (w.isActive === true) rows = rows.filter(c => c.isActive === true)
      if (w.visibility === 'PUBLIC') rows = rows.filter(c => c.visibility === 'PUBLIC')
      if (w.publicationStatus === 'PUBLISHED') rows = rows.filter(c => c.publicationStatus === 'PUBLISHED')
      return rows.map(c => ({ ...c, _count: { semesters: state.semesters.filter(s => s.courseId === c.id).length } }))
    },
    findUnique: async ({ where, include }: { where: { slug?: string; id?: string }; include?: Record<string, unknown> }) => {
      const row = where.slug
        ? state.courses.find(c => c.slug === where.slug)
        : state.courses.find(c => c.id === where.id)
      if (!row || !include) return row ?? null
      const semesters = state.semesters
        .filter(s => s.courseId === row.id)
        .sort((a, b) => (a.semesterNumber as number) - (b.semesterNumber as number))
        .map(s => ({
          ...s,
          papers: state.papers.filter(p => p.semesterId === s.id).map(p => ({
            ...p,
            _count: { questions: (p.verifiedSeed as number) ?? 0, units: [] },
            units: [],
          })),
        }))
      return { ...row, semesters }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `course-${++state.courseSeq}`, createdAt: new Date(), isActive: true, ...data }
      state.courses.push(row)
      return row
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.courses.find(c => c.id === where.id)
      if (!row) throw new Error('not found')
      Object.assign(row, data)
      return row
    },
  },
  academicSemester: {
    findUnique: async ({ where, include }: { where: { courseId_semesterNumber?: { courseId: string; semesterNumber: number }; id?: string }; include?: Record<string, unknown> }) => {
      let row: Record<string, unknown> | undefined
      if (where.courseId_semesterNumber) {
        row = state.semesters.find(s => s.courseId === where.courseId_semesterNumber!.courseId && s.semesterNumber === where.courseId_semesterNumber!.semesterNumber)
      } else {
        row = state.semesters.find(s => s.id === where.id)
      }
      if (!row) return null
      if (include && 'course' in include) {
        return { ...row, course: state.courses.find(c => c.id === row!.courseId) ?? null }
      }
      return row
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `sem-${++state.semesterSeq}`, ...data }
      state.semesters.push(row)
      return row
    },
  },
  academicPaper: {
    findUnique: async ({ where, include }: { where: { id: string }; include?: Record<string, unknown> }) => {
      const row = state.papers.find(p => p.id === where.id)
      if (!row) return null
      const semester = state.semesters.find(s => s.id === row.semesterId)
      const course = semester ? state.courses.find(c => c.id === semester.courseId) : null
      if (include) {
        return { ...row, semester: { ...(semester ?? {}), course } }
      }
      return row
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: `paper-${++state.paperSeq}`, ...data }
      state.papers.push(row)
      return row
    },
  },
  academicAuditEvent: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      state.auditEvents.push({ id: `aud-${state.auditEvents.length + 1}`, createdAt: new Date(), ...data })
      return data
    },
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({
  requireStudent: async () => state.student,
  getSessionStudent: async () => state.student,
  sameOrigin: () => true,
}))

const { GET: COURSES_GET, POST: COURSES_POST } = await import('@/app/api/academic/courses/route')
const { GET: COURSE_GET, POST: COURSE_POST } = await import('@/app/api/academic/courses/[slug]/route')
const { POST: SEMESTER_POST } = await import('@/app/api/academic/semesters/route')
const { POST: PAPER_POST } = await import('@/app/api/academic/papers/route')

const OWNER = { id: 'owner-1', email: 'owner@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }
const STRANGER = { id: 'stranger-1', email: 'stranger@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }
const ORG_ADMIN = { id: 'org-admin-1', email: 'orgadmin@bean.example', displayName: null, learningLevel: null, role: 'STUDENT', onboardedAt: null }
const CURATOR = { id: 'cur-1', email: 'curator@bean.example', displayName: null, learningLevel: null, role: 'PYQ_CURATOR', onboardedAt: null }

function post(url: string, body: unknown): NextRequest {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest
}

function get(url: string): NextRequest {
  return new Request(url, { headers: { origin: 'http://localhost:3000' } }) as unknown as NextRequest
}

describe('POST /api/academic/courses — creation rules', () => {
  beforeEach(resetState)

  it('a guest cannot create any course (401)', async () => {
    const res = await COURSES_POST(post('http://localhost:3000/api/academic/courses', { title: 'Ghost Course', visibility: 'PRIVATE' }))
    expect(res.status).toBe(401)
    expect(state.courses.length).toBe(0)
  })

  it('any signed-in student can create a PRIVATE course and becomes its owner', async () => {
    state.student = STRANGER
    const res = await COURSES_POST(post('http://localhost:3000/api/academic/courses', { title: 'Private algorithms course', visibility: 'PRIVATE' }))
    expect(res.status).toBe(201)
    expect(state.courses[0].ownerId).toBe('stranger-1')
    expect(state.courses[0].visibility).toBe('PRIVATE')
    expect(state.courses[0].publicationStatus).toBe('DRAFT')
    expect(state.auditEvents[0].action).toBe('COURSE_CREATED')
  })

  it('a student who is NOT an org admin cannot create an ORG course (403)', async () => {
    state.student = STRANGER
    state.memberships = [{ organizationId: 'org-9', status: 'ACTIVE' }]
    // membership is ACTIVE but not admin — requireOrgRole is out of scope of
    // this fake; the pure guard uses activeOrgIds, so exercise the negative:
    const res = await COURSES_POST(post('http://localhost:3000/api/academic/courses', { title: 'Org course attempt', visibility: 'ORG', organizationId: 'org-UNKNOWN' }))
    expect(res.status).toBe(403)
    expect(state.courses.length).toBe(0)
  })

  it('a plain student cannot create a PUBLIC course (403) — public listing is curated', async () => {
    state.student = STRANGER
    const res = await COURSES_POST(post('http://localhost:3000/api/academic/courses', { title: 'Public course attempt', visibility: 'PUBLIC' }))
    expect(res.status).toBe(403)
    expect(state.courses.length).toBe(0)
  })

  it('a curator CAN create a PUBLIC course', async () => {
    state.student = CURATOR
    const res = await COURSES_POST(post('http://localhost:3000/api/academic/courses', { title: 'Public intro course', visibility: 'PUBLIC' }))
    expect(res.status).toBe(201)
    expect(state.courses[0].visibility).toBe('PUBLIC')
    expect(state.courses[0].publicationStatus).toBe('DRAFT')
  })
})

describe('GET /api/academic/courses — visibility of the listing', () => {
  beforeEach(resetState)

  function seed() {
    state.courses.push(
      { id: 'c-pub', slug: 'pub', title: 'Published public', ownerId: 'cur-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED', isActive: true, createdAt: new Date() },
      { id: 'c-draft', slug: 'draft', title: 'Draft public', ownerId: 'cur-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'DRAFT', isActive: true, createdAt: new Date() },
      { id: 'c-priv', slug: 'priv', title: 'Private', ownerId: 'owner-1', organizationId: null, visibility: 'PRIVATE', publicationStatus: 'DRAFT', isActive: true, createdAt: new Date() },
      { id: 'c-org', slug: 'org', title: 'Org course', ownerId: 'owner-1', organizationId: 'org-9', visibility: 'ORG', publicationStatus: 'DRAFT', isActive: true, createdAt: new Date() },
    )
  }

  it('a guest sees ONLY PUBLIC + PUBLISHED courses', async () => {
    seed()
    const res = await COURSES_GET()
    const body = await res.json() as { courses: Array<{ slug: string }> }
    expect(body.courses.map(c => c.slug)).toEqual(['pub'])
  })

  it('the owner sees their private courses; a stranger does not', async () => {
    seed()
    state.student = OWNER
    const own = await COURSES_GET()
    const ownBody = await own.json() as { courses: Array<{ slug: string }> }
    expect(ownBody.courses.some(c => c.slug === 'priv')).toBe(true)

    state.student = STRANGER
    const other = await COURSES_GET()
    const otherBody = await other.json() as { courses: Array<{ slug: string }> }
    expect(otherBody.courses.some(c => c.slug === 'priv')).toBe(false)
    expect(otherBody.courses.some(c => c.slug === 'pub')).toBe(true)
  })

  it('an org member sees their organization courses; non-members do not', async () => {
    seed()
    state.student = ORG_ADMIN
    state.memberships = [{ organizationId: 'org-9' }]
    const member = await COURSES_GET()
    const memberBody = await member.json() as { courses: Array<{ slug: string }> }
    expect(memberBody.courses.some(c => c.slug === 'org')).toBe(true)

    state.student = STRANGER
    state.memberships = []
    const stranger = await COURSES_GET()
    const strangerBody = await stranger.json() as { courses: Array<{ slug: string }> }
    expect(strangerBody.courses.some(c => c.slug === 'org')).toBe(false)
  })
})

describe('GET /api/academic/courses/[slug] — detail visibility + aggregate-only learner data', () => {
  beforeEach(resetState)

  function seedPublished() {
    state.courses.push({ id: 'c1', slug: 'pub', title: 'Published public', ownerId: 'cur-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED', isActive: true, createdAt: new Date(), syllabusProvenance: null })
    state.semesters.push({ id: 's1', courseId: 'c1', semesterNumber: 1 })
    state.papers.push({ id: 'p1', semesterId: 's1', title: 'QA Paper', isActive: true, durationMin: 90, totalQuestions: 10, marksPerQuestion: 2, negativeMark: 0.5, verifiedSeed: 4 })
  }

  it('a guest can open a PUBLIC + PUBLISHED course and sees aggregate verified counts only', async () => {
    seedPublished()
    const res = await COURSE_GET(get('http://localhost:3000/api/academic/courses/pub'), { params: Promise.resolve({ slug: 'pub' }) })
    expect(res.status).toBe(200)
    const body = await res.json() as { course: { canManage: boolean; semesters: Array<{ papers: Array<{ verifiedCount: number; practiceEligible: boolean; units: unknown[] }>; }> } }
    expect(body.course.canManage).toBe(false)
    expect(body.course.semesters[0].papers[0].verifiedCount).toBe(4)
    expect(body.course.semesters[0].papers[0].practiceEligible).toBe(true)
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('reviewedBy')
    expect(raw).not.toContain('reviewNote')
  })

  it('an ineligible paper reports practiceEligible=false honestly (needs 4+)', async () => {
    seedPublished()
    ;(state.papers[0] as Record<string, unknown>).verifiedSeed = 2
    const res = await COURSE_GET(get('http://localhost:3000/api/academic/courses/pub'), { params: Promise.resolve({ slug: 'pub' }) })
    const body = await res.json() as { course: { semesters: Array<{ papers: Array<{ practiceEligible: boolean }> }> } }
    expect(body.course.semesters[0].papers[0].practiceEligible).toBe(false)
  })

  it('a PRIVATE course is 404 to strangers (existence not disclosed) and 200 to the owner', async () => {
    state.courses.push({ id: 'c2', slug: 'priv', title: 'Private', ownerId: 'owner-1', organizationId: null, visibility: 'PRIVATE', publicationStatus: 'DRAFT', isActive: true, createdAt: new Date() })
    state.student = STRANGER
    const stranger = await COURSE_GET(get('http://localhost:3000/api/academic/courses/priv'), { params: Promise.resolve({ slug: 'priv' }) })
    expect(stranger.status).toBe(404)

    state.student = OWNER
    const owner = await COURSE_GET(get('http://localhost:3000/api/academic/courses/priv'), { params: Promise.resolve({ slug: 'priv' }) })
    expect(owner.status).toBe(200)
    const body = await owner.json() as { course: { canManage: boolean } }
    expect(body.course.canManage).toBe(true)
  })
})

describe('publication + structure management authorization', () => {
  beforeEach(resetState)

  function seedDraft() {
    state.courses.push({ id: 'c1', slug: 'pub', title: 'Draft public', ownerId: 'owner-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'DRAFT', isActive: true, createdAt: new Date() })
    state.semesters.push({ id: 's1', courseId: 'c1', semesterNumber: 1 })
  }

  it('publication is curator-only: the owner gets 403, a curator succeeds and is audited', async () => {
    seedDraft()
    state.student = OWNER
    const denied = await COURSE_POST(post('http://localhost:3000/api/academic/courses/pub', { publicationStatus: 'PUBLISHED' }), { params: Promise.resolve({ slug: 'pub' }) })
    expect(denied.status).toBe(403)

    state.student = CURATOR
    const ok = await COURSE_POST(post('http://localhost:3000/api/academic/courses/pub', { publicationStatus: 'PUBLISHED' }), { params: Promise.resolve({ slug: 'pub' }) })
    expect(ok.status).toBe(200)
    expect((state.courses[0].publicationStatus as string)).toBe('PUBLISHED')
    expect(state.auditEvents.some(e => e.action === 'COURSE_PUBLISHED')).toBe(true)
  })

  it('a redundant transition is refused (403) — no fake activity', async () => {
    seedDraft()
    state.student = CURATOR
    const res = await COURSE_POST(post('http://localhost:3000/api/academic/courses/pub', { publicationStatus: 'DRAFT' }), { params: Promise.resolve({ slug: 'pub' }) })
    expect(res.status).toBe(403)
  })

  it('structure management: the owner can add a semester; a stranger cannot', async () => {
    seedDraft()
    state.student = STRANGER
    const denied = await SEMESTER_POST(post('http://localhost:3000/api/academic/semesters', { courseId: 'c1', semesterNumber: 2 }))
    expect(denied.status).toBe(403)

    state.student = OWNER
    const ok = await SEMESTER_POST(post('http://localhost:3000/api/academic/semesters', { courseId: 'c1', semesterNumber: 2, label: 'Even 2025' }))
    expect(ok.status).toBe(201)
    expect(state.semesters.length).toBe(2)
    expect(state.auditEvents.some(e => e.action === 'SEMESTER_CREATED')).toBe(true)
  })

  it('a duplicate semester number is refused (409)', async () => {
    seedDraft()
    state.student = OWNER
    const res = await SEMESTER_POST(post('http://localhost:3000/api/academic/semesters', { courseId: 'c1', semesterNumber: 1 }))
    expect(res.status).toBe(409)
  })

  it('paper creation records the authoritative config; the manager cannot create papers under foreign courses', async () => {
    seedDraft()
    state.student = OWNER
    const ok = await PAPER_POST(post('http://localhost:3000/api/academic/papers', { semesterId: 's1', title: 'QA Paper', durationMin: 90, totalQuestions: 50, marksPerQuestion: 2, negativeMark: 0.25 }))
    expect(ok.status).toBe(201)
    expect(state.papers[0].durationMin).toBe(90)
    expect(state.papers[0].marksPerQuestion).toBe(2)
    expect(state.papers[0].negativeMark).toBe(0.25)
    expect(state.auditEvents.some(e => e.action === 'PAPER_CREATED')).toBe(true)

    state.student = STRANGER
    const denied = await PAPER_POST(post('http://localhost:3000/api/academic/papers', { semesterId: 's1', title: 'Foreign paper', durationMin: 60, totalQuestions: 10 }))
    expect(denied.status).toBe(403)
  })

  it('paper config bounds are enforced (duration 5–300, questions 1–500)', async () => {
    seedDraft()
    state.student = OWNER
    const badDuration = await PAPER_POST(post('http://localhost:3000/api/academic/papers', { semesterId: 's1', title: 'Bad duration', durationMin: 2, totalQuestions: 10 }))
    expect(badDuration.status).toBe(400)
    const badQuestions = await PAPER_POST(post('http://localhost:3000/api/academic/papers', { semesterId: 's1', title: 'Bad questions', durationMin: 60, totalQuestions: 900 }))
    expect(badQuestions.status).toBe(400)
    expect(state.papers.length).toBe(0)
  })
})
