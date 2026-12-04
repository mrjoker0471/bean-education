import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Learning Intelligence Graph — API route proofs ────────────────────────────
// Guest-id validation, honest parameter handling, the ownership contract
// (guest-bearer, foreign-claimant 403, fail-closed 503), no-store on private
// learner payloads, the academic domain's honest response, and the topic
// detail route's strict node-id handling.

interface Row {
  id: string
  guestId?: string
  studentId?: string | null
  topicId?: string
  [k: string]: unknown
}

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
  academicCourses: [] as Row[],
  academicSemesters: [] as Row[],
  academicPapers: [] as Row[],
  academicUnits: [] as Row[],
  academicTopics: [] as Row[],
  academicQuestions: [] as Row[],
  academicMastery: [] as Row[],
  memberships: [] as Row[],
}

let sessionStudent: { id: string } | null | 'throw' = null

function resetState() {
  state.academicCourses = []
  state.academicSemesters = []
  state.academicPapers = []
  state.academicUnits = []
  state.academicTopics = []
  state.academicQuestions = []
  state.academicMastery = []
  state.memberships = []
  state.exams = [{ id: 'exam-1', slug: 'route-exam', name: 'Route Exam', shortName: 'RE', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: 'cat-route' }]
  state.stages = [{ id: 'stage-1', examId: 'exam-1', slug: 'main', name: 'Main', order: 1 }]
  state.subjects = [{ id: 'subject-1', stageId: 'stage-1', slug: 'physics', name: 'Physics', order: 1 }]
  state.units = [{ id: 'unit-1', subjectId: 'subject-1', slug: 'mechanics', name: 'Mechanics', order: 1 }]
  state.topics = [
    { id: 'topic-1', unitId: 'unit-1', slug: 'kinematics', name: 'Kinematics', order: 1 },
    { id: 'topic-2', unitId: 'unit-1', slug: 'dynamics', name: 'Dynamics', order: 2 },
  ]
  state.questions = [
    { id: 'q1', topicId: 'topic-1', verificationStatus: 'VERIFIED' },
    { id: 'q2', topicId: 'topic-1', verificationStatus: 'VERIFIED' },
    { id: 'q3', topicId: 'topic-2', verificationStatus: 'UNVERIFIED' },
  ]
  state.mastery = [
    { id: 'm1', guestId: 'g-owner-route-01', topicId: 'topic-1', status: 'STRONG', accuracy: 90, evidenceQuestions: 10, attemptCount: 4, correctDistinct: 9, statusReason: null, lastActivityAt: new Date('2026-12-01T00:00:00Z') },
  ]
  state.revision = []
  state.mistakes = [
    { id: 'mk1', guestId: 'g-owner-route-01', topicId: 'topic-1', category: 'REPEAT_GAP', studentTag: null, snapshotJson: JSON.stringify({ text: 'What is velocity?' }), createdAt: new Date('2026-12-02T00:00:00Z') },
  ]
  state.attempts = []
  sessionStudent = null
}

function matchesWhere(row: Row, where: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(where)) {
    if (value === null || value === undefined) continue
    if (key === 'in') continue
    if (typeof value === 'object' && value !== null && 'in' in (value as Record<string, unknown>)) {
      const list = (value as { in: unknown[] }).in
      if (!list.includes(row[key])) return false
      continue
    }
    if (row[key] !== value) return false
  }
  return true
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
      if (where.id?.in) return state.topics.filter(t => (where.id!.in as string[]).includes(t.id))
      const examId = (where as { unit?: { subject: { stage: { examId: string } } } }).unit?.subject.stage.examId
      return state.topics.filter(t => state.units.some(u => u.id === t.unitId && state.subjects.some(su => su.id === u.subjectId && state.stages.some(st => st.id === su.stageId && st.examId === examId))))
    },
    findFirst: async ({ where }: { where: { slug: string; unit: { slug: string; subject: { slug: string; stage: { slug: string; exam: { slug: string } } } } } }) => {
      const w = where as { slug: string; unit: { slug: string; subject: { slug: string; stage: { slug: string; exam: { slug: string } } } } }
      const exam = state.exams.find(e => e.slug === w.unit.subject.stage.exam.slug)
      const stage = state.stages.find(s => s.slug === w.unit.subject.stage.slug && s.examId === exam?.id)
      const subject = state.subjects.find(su => su.slug === w.unit.subject.slug && su.stageId === stage?.id)
      const unit = state.units.find(u => u.slug === w.unit.slug && u.subjectId === subject?.id)
      const topic = state.topics.find(t => t.slug === w.slug && t.unitId === unit?.id)
      if (!topic || !unit || !subject || !stage || !exam) return null
      return {
        ...topic,
        description: null,
        unit: {
          slug: unit.slug,
          name: unit.name,
          subject: {
            slug: subject.slug,
            name: subject.name,
            stage: {
              slug: stage.slug,
              name: stage.name,
              exam: { slug: exam.slug, name: exam.name },
            },
          },
        },
      }
    },
    findManyDangling: null,
  },
  topicMastery: {
    findMany: async ({ where }: { where: { guestId?: string; topicId?: { in?: string[] } } }) => {
      let rows = state.mastery
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.topicId?.in) rows = rows.filter(r => (where.topicId!.in as string[]).includes(r.topicId as string))
      return rows
    },
    count: async ({ where }: { where: { guestId?: string } }) =>
      state.mastery.filter(r => (where.guestId ? r.guestId === where.guestId : true)).length,
  },
  revisionScheduleItem: { findMany: async ({ where }: { where: { guestId?: string; topicId?: { in?: string[] } } }) => state.revision.filter(r => (where.guestId ? r.guestId === where.guestId : true)) },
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
    count: async ({ where }: { where: { guestId?: string; topicId?: string; category?: string } }) =>
      state.mistakes.filter(r => (where.guestId ? r.guestId === where.guestId : true) && (where.topicId ? r.topicId === where.topicId : true) && (where.category ? r.category === where.category : true)).length,
    findMany: async ({ where }: { where: { guestId?: string; topicId?: string } }) =>
      state.mistakes.filter(r => (where.guestId ? r.guestId === where.guestId : true) && (where.topicId ? r.topicId === where.topicId : true)),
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
    count: async ({ where }: { where: { topicId?: string; verificationStatus?: string } }) =>
      state.questions.filter(q => (where.topicId ? q.topicId === where.topicId : true) && (where.verificationStatus ? q.verificationStatus === where.verificationStatus : true)).length,
  },
  studyDocument: { findMany: async ({ where }: { where: { guestId?: string } }) => [] },
  academicCourse: { findMany: async ({ where }: { where: { isActive?: boolean } }) => state.academicCourses.filter(c => (where.isActive === undefined ? true : c.isActive === where.isActive)), findUnique: async ({ where }: { where: { slug: string } }) => state.academicCourses.find(c => c.slug === where.slug) ?? null },
  academicSemester: { findMany: async ({ where }: { where: { courseId: string } }) => state.academicSemesters.filter(x => x.courseId === where.courseId) },
  academicPaper: { findMany: async ({ where }: { where: { semester: { courseId: string } } }) => state.academicPapers.filter(pp => state.academicSemesters.some(sm => sm.id === pp.semesterId && sm.courseId === where.semester.courseId)) },
  academicUnit: { findMany: async ({ where }: { where: { paper: { semester: { courseId: string } } } }) => state.academicUnits.filter(u => state.academicPapers.some(pp => pp.id === u.paperId && state.academicSemesters.some(sm => sm.id === pp.semesterId && sm.courseId === where.paper.semester.courseId))) },
  academicTopic: { findMany: async ({ where }: { where: { unit: { paper: { semester: { courseId: string } } }; id?: { in?: string[] } } }) => state.academicTopics.filter(t => (where.id?.in ? (where.id!.in as string[]).includes(t.id) : state.academicUnits.some(u => u.id === t.unitId && state.academicPapers.some(pp => pp.id === u.paperId && state.academicSemesters.some(sm => sm.id === pp.semesterId && sm.courseId === where.unit.paper.semester.courseId))))), findUnique: async ({ where }: { where: { id: string } }) => {
      const t = state.academicTopics.find(x => x.id === where.id)
      if (!t) return null
      const unit = state.academicUnits.find(u => u.id === t.unitId)
      const paper = unit ? state.academicPapers.find(pp => pp.id === unit.paperId) : undefined
      const semester = paper ? state.academicSemesters.find(sm => sm.id === paper.semesterId) : undefined
      const course = semester ? state.academicCourses.find(c => c.id === semester.courseId) : undefined
      if (!unit || !paper || !semester || !course) return null
      return {
        ...t,
        unit: {
          id: unit.id,
          title: unit.title,
          paperId: paper.id,
          paper: {
            id: paper.id,
            title: paper.title,
            paperCode: paper.paperCode,
            semesterId: semester.id,
            semester: {
              semesterNumber: semester.semesterNumber,
              label: semester.label,
              courseId: course.id,
              course: { slug: course.slug, title: course.title },
            },
          },
        },
      }
    } },
  academicQuestion: { groupBy: async ({ where }: { where: { topicId?: { in?: string[] }; verificationStatus?: string } }) => { let rows = state.academicQuestions; if (where.topicId?.in) rows = rows.filter(q => (where.topicId!.in as string[]).includes(q.topicId as string)); if (where.verificationStatus) rows = rows.filter(q => q.verificationStatus === where.verificationStatus); const byTopic = new Map<string, number>(); for (const q of rows) byTopic.set(q.topicId as string, (byTopic.get(q.topicId as string) ?? 0) + 1); return [...byTopic.entries()].map(([topicId, n]) => ({ topicId, _count: { _all: n } })) }, count: async ({ where }: { where: { topicId?: string; verificationStatus?: string } }) => state.academicQuestions.filter(q => (where.topicId ? q.topicId === where.topicId : true) && (where.verificationStatus ? q.verificationStatus === where.verificationStatus : true)).length },
  academicTopicMastery: { findMany: async ({ where }: { where: { guestId?: string; academicTopicId?: { in?: string[] } } }) => { let rows = state.academicMastery; if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId); if (where.academicTopicId?.in) rows = rows.filter(r => (where.academicTopicId!.in as string[]).includes(r.academicTopicId)); return rows }, count: async () => state.academicMastery.length },
  organizationMembership: { findMany: async ({ where }: { where: { studentId?: string; status?: string } }) => state.memberships.filter(m => (where.studentId ? m.studentId === where.studentId : true) && (where.status ? m.status === where.status : true)) },
  studyPlanTask: { findFirst: async () => null, findMany: async () => [] },
  learningAction: { findMany: async () => [] },
  studyGoal: { findMany: async () => [] },
  attempt: {
    findMany: async ({ where }: { where: { guestId?: string; source?: { in?: string[] }; status?: { in?: string[] } } }) => {
      let rows = state.attempts
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.source?.in) rows = rows.filter(r => (where.source!.in as string[]).includes(r.source as string))
      if (where.status?.in) rows = rows.filter(r => (where.status!.in as string[]).includes(r.status as string))
      return rows
    },
    findFirst: async ({ where }: { where: { guestId?: string } }) => state.attempts.find(r => (where.guestId ? r.guestId === where.guestId : true)) ?? null,
  },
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

const { GET: graphGET } = await import('@/app/api/learning/graph/route')
const { GET: topicGET } = await import('@/app/api/learning/graph/topic/[nodeId]/route')

const OWNER = 'g-owner-route-01'

function req(url: string): NextRequest {
  return new Request(url) as unknown as NextRequest
}

beforeEach(() => {
  resetState()
})

describe('GET /api/learning/graph', () => {
  it('requires a valid guestId', async () => {
    expect((await graphGET(req('http://x/api/learning/graph'))).status).toBe(400)
    expect((await graphGET(req('http://x/api/learning/graph?guestId=short'))).status).toBe(400)
  })

  it('validates the domain and examSlug parameters', async () => {
    expect((await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&domain=OTHER`))).status).toBe(400)
    expect((await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&examSlug=Bad%20Slug`))).status).toBe(400)
  })

  it('serves the map to a guest bearer with no-store and honest semantics', async () => {
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&examSlug=route-exam`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.map.domain).toBe('EXAM')
    expect(body.map.selectedExam.slug).toBe('route-exam')
    expect(body.map.tree.children[0].children[0].children[0].children.length).toBe(2)
    const kinematics = body.map.tree.children[0].children[0].children[0].children[0]
    expect(kinematics.nodeType).toBe('TOPIC')
    expect(kinematics.state.masteryStatus).toBe('STRONG')
    expect(kinematics.state.distinctEvidence).toBe(10)
    expect(body.map.semantics.edges).toContain('CONTAINS')
    expect(body.map.exams.length).toBe(1)
  })

  it('answers the academic domain with a real map (empty when no courses are visible)', async () => {
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&domain=ACADEMIC`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.map.domain).toBe('ACADEMIC')
    expect(body.map.available).toBe(true)
    expect(body.map.courses).toEqual([])
    expect(body.map.selectedCourse).toBeNull()
    expect(body.map.tree).toBeNull()
  })

  it('answers an unknown exam slug with an honest empty map', async () => {
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&examSlug=ghost-exam`))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.map.selectedExam).toBeNull()
    expect(body.map.tree).toBeNull()
  })

  it('keeps another guest’s evidence invisible (strict ownership scoping)', async () => {
    state.attempts = [] // claimedStudentIdFor resolves via attempts only
    const res = await graphGET(req('http://x/api/learning/graph?guestId=g-stranger-route-9&examSlug=route-exam'))
    expect(res.status).toBe(200)
    const body = await res.json()
    const kinematics = body.map.tree.children[0].children[0].children[0].children[0]
    expect(kinematics.state.masteryStatus).toBe('NOT_ASSESSED')
    expect(kinematics.state.distinctEvidence).toBe(0)
    expect(body.map.examCoverage.topicsWithEvidence).toBe(0)
  })

  it('rejects a signed-in account that did not claim this guest identity (403)', async () => {
    state.attempts = [{ id: 'a1', guestId: OWNER, studentId: 'student-other', status: 'SUBMITTED' }]
    sessionStudent = { id: 'student-attacker' }
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}`))
    expect(res.status).toBe(403)
  })

  it('fails closed (503) when the session store is unavailable', async () => {
    sessionStudent = 'throw'
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}`))
    expect(res.status).toBe(503)
  })
})

describe('GET /api/learning/graph/topic/[nodeId]', () => {
  const NODE = encodeURIComponent('exam:route-exam:main:physics:mechanics:kinematics')

  it('requires a valid guestId and fails closed like every learning route', async () => {
    expect((await topicGET(req('http://x/api/learning/graph/topic/x'), { params: Promise.resolve({ nodeId: NODE }) })).status).toBe(400)
    sessionStudent = 'throw'
    expect((await topicGET(req(`http://x/api/learning/graph/topic/${NODE}?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: NODE }) })).status).toBe(503)
    sessionStudent = null
  })

  it('serves evidence-backed detail with no-store', async () => {
    const res = await topicGET(req(`http://x/api/learning/graph/topic/${NODE}?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: NODE }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.detail.topicId).toBe('topic-1')
    expect(body.detail.curriculum.exam.name).toBe('Route Exam')
    expect(body.detail.mastery.status).toBe('STRONG')
    expect(body.detail.verifiedBank).toBe(2)
    expect(body.detail.diagnosticAvailable).toBe(false)
    expect(body.detail.mistakes.total).toBe(1)
    expect(body.detail.mistakes.recent[0].questionSnippet).toContain('velocity')
    expect(body.detail.nextStep.kind).toBe('REVIEW_MISTAKES')
  })

  it('answers an unknown or malformed node id with an honest 404', async () => {
    const missing = await topicGET(req(`http://x/api/learning/graph/topic/${encodeURIComponent('exam:route-exam:main:physics:mechanics:ghost')}?guestId=${OWNER}`), {
      params: Promise.resolve({ nodeId: encodeURIComponent('exam:route-exam:main:physics:mechanics:ghost') }),
    })
    expect(missing.status).toBe(404)
    const malformed = await topicGET(req(`http://x/api/learning/graph/topic/nonsense?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: 'nonsense' }) })
    expect(malformed.status).toBe(404)
    const foreign = await topicGET(req(`http://x/api/learning/graph/topic/${encodeURIComponent('academic:route-exam:main:physics:mechanics:kinematics')}?guestId=${OWNER}`), {
      params: Promise.resolve({ nodeId: encodeURIComponent('academic:route-exam:main:physics:mechanics:kinematics') }),
    })
    expect(foreign.status).toBe(404)
  })
})


describe('GET /api/learning/graph — academic domain', () => {
  const PUBLIC_COURSE = { id: 'ac-route-1', slug: 'open-course', title: 'Open Course', ownerId: 'student-owner-route', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED', isActive: true, description: null, syllabusProvenance: null, programme: null, code: 'OC101' }
  const PRIVATE_COURSE = { id: 'ac-route-2', slug: 'secret-course', title: 'Secret Course', ownerId: 'student-owner-route', organizationId: null, visibility: 'PRIVATE', publicationStatus: 'DRAFT', isActive: true, description: null, syllabusProvenance: null, programme: null, code: null }
  const SEM = { id: 'asem-1', courseId: 'ac-route-1', semesterNumber: 1, label: null }
  const PAPER = { id: 'apap-1', semesterId: 'asem-1', title: 'Paper One', paperCode: null, order: 1 }
  const UNIT = { id: 'aun-1', paperId: 'apap-1', title: 'Unit One', order: 1 }
  const TOPIC = { id: 'atop-1', unitId: 'aun-1', title: 'Academic topic', order: 1 }

  beforeEach(() => {
    state.academicCourses = [PUBLIC_COURSE]
    state.academicSemesters = [SEM]
    state.academicPapers = [PAPER]
    state.academicUnits = [UNIT]
    state.academicTopics = [TOPIC]
    state.academicQuestions = [
      { id: 'aq1', topicId: 'atop-1', verificationStatus: 'VERIFIED' },
      { id: 'aq2', topicId: 'atop-1', verificationStatus: 'VERIFIED' },
      { id: 'aq3', topicId: 'atop-1', verificationStatus: 'VERIFIED' },
      { id: 'aq4', topicId: 'atop-1', verificationStatus: 'VERIFIED' },
      { id: 'aq5', topicId: 'atop-1', verificationStatus: 'UNVERIFIED' },
    ]
    state.academicMastery = [
      { id: 'am1', guestId: OWNER, academicTopicId: 'atop-1', status: 'DEVELOPING', accuracy: 70, evidenceQuestions: 8, attemptCount: 3, correctDistinct: 6, statusReason: null, lastActivityAt: new Date('2026-12-02T00:00:00Z') },
    ]
  })

  it('serves the academic map to a guest (public published courses only)', async () => {
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&domain=ACADEMIC`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.map.domain).toBe('ACADEMIC')
    expect(body.map.available).toBe(true)
    expect(body.map.courses.map((c: { slug: string }) => c.slug)).toEqual(['open-course'])
    expect(body.map.tree.nodeId).toBe('academic:open-course')
    const visit = (n: { nodeId: string; children?: { nodeId: string; state?: { masteryStatus: string }; children?: unknown[] }[] }): { nodeId: string; state?: { masteryStatus: string } } | null =>
      n.nodeId === 'academic:open-course:1:apap-1:aun-1:atop-1' ? n : (n.children ?? []).map(visit).find(Boolean) ?? null
    const topic = visit(body.map.tree)
    expect(topic?.state?.masteryStatus).toBe('DEVELOPING')
  })

  it('hides another learner’s private course from the map and from topic detail', async () => {
    state.academicCourses = [PUBLIC_COURSE, PRIVATE_COURSE]
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&domain=ACADEMIC`))
    const body = await res.json()
    expect(body.map.courses.map((c: { slug: string }) => c.slug)).toEqual(['open-course'])

    const node = encodeURIComponent('academic:secret-course:1:p:u:t')
    const detail = await topicGET(req(`http://x/api/learning/graph/topic/${node}?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: node }) })
    expect(detail.status).toBe(404)
  })

  it('shows the owner their private course when signed in as the owner', async () => {
    state.academicCourses = [PUBLIC_COURSE, PRIVATE_COURSE]
    sessionStudent = { id: 'student-owner-route' }
    state.attempts = [{ id: 'a1', guestId: OWNER, studentId: 'student-owner-route', status: 'SUBMITTED' }]
    const res = await graphGET(req(`http://x/api/learning/graph?guestId=${OWNER}&domain=ACADEMIC`))
    const body = await res.json()
    expect(body.map.courses.map((c: { slug: string }) => c.slug).sort()).toEqual(['open-course', 'secret-course'])
    sessionStudent = null
    state.attempts = []
  })

  it('serves academic topic detail with the honest exam-feature gaps', async () => {
    const node = encodeURIComponent('academic:open-course:1:apap-1:aun-1:atop-1')
    const res = await topicGET(req(`http://x/api/learning/graph/topic/${node}?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: node }) })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.detail.domain).toBe('ACADEMIC')
    expect(body.detail.curriculum.course.slug).toBe('open-course')
    expect(body.detail.curriculum.paper.title).toBe('Paper One')
    expect(body.detail.mastery.status).toBe('DEVELOPING')
    expect(body.detail.mistakes.supported).toBe(false)
    expect(body.detail.mistakes.note).toContain('government-exam practice')
    expect(body.detail.diagnosticAvailable).toBe(false)
    expect(body.detail.nextStep.kind).toBe('PRACTICE')
  })

  it('answers an unknown academic node with an honest 404', async () => {
    const node = encodeURIComponent('academic:open-course:1:apap-1:aun-1:ghost')
    const res = await topicGET(req(`http://x/api/learning/graph/topic/${node}?guestId=${OWNER}`), { params: Promise.resolve({ nodeId: node }) })
    expect(res.status).toBe(404)
  })
})
