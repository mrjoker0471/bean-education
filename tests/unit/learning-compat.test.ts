import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Phase 3B compatibility proofs ────────────────────────────────────────────
// The five new learning tables must behave exactly like every other owned row:
// claimable on sign-in (studentId stamped, guestId untouched), included in the
// privacy export, and purged by both delete flows.

const state = {
  student: null as Record<string, unknown> | null,
  attempts: new Map<string, Record<string, unknown>>(),
  mastery: new Map<string, Record<string, unknown>>(),
  planTasks: new Map<string, Record<string, unknown>>(),
  revision: new Map<string, Record<string, unknown>>(),
  mistakes: new Map<string, Record<string, unknown>>(),
  actions: new Map<string, Record<string, unknown>>(),
  goals: new Map<string, Record<string, unknown>>(),
  docs: new Map<string, Record<string, unknown>>(),
  tests: new Map<string, Record<string, unknown>>(),
  chatTurns: new Map<string, Record<string, unknown>>(),
  sessions: new Map<string, Record<string, unknown>>(),
  students: new Map<string, Record<string, unknown>>(),
  research: new Map<string, Record<string, unknown>>(),
  pyqCandidates: new Map<string, Record<string, unknown>>(),
  // Phase 3F: Studio activity records (claim / export / delete flows).
  studioActivities: new Map<string, Record<string, unknown>>(),
  // LEARNING-INTELLIGENCE-FOUNDATION-1: academic mastery (claim / export / delete flows).
  academicMastery: new Map<string, Record<string, unknown>>(),
  // LEARNING-DIGITAL-TWIN-1: verified twin snapshots (claim / export / delete flows).
  twinSnapshots: new Map<string, Record<string, unknown>>(),
  // PROOF-OF-MASTERY-AND-ABILITY-1: proof records (claim / export / delete flows).
  proofs: new Map<string, Record<string, unknown>>(),
  // RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1: document→curriculum mappings
  // (claim / export / delete flows).
  documentMappings: new Map<string, Record<string, unknown>>(),
  // SIMULATION-UNIVERSE-1: scenario run history (claim / export / delete flows).
  simulationRuns: new Map<string, Record<string, unknown>>(),
  // PORTABLE-LEARNING-PASSPORT-1: the passport share-consent row
  // (claim / delete flows).
  passportShares: new Map<string, Record<string, unknown>>(),
  // BEAN-FUTUREPATH-1: stated goals + requirements + trajectory versions +
  // goal events (claim / export / delete flows).
  futurePathGoals: new Map<string, Record<string, unknown>>(),
  futurePathRequirements: new Map<string, Record<string, unknown>>(),
  futurePathTrajectories: new Map<string, Record<string, unknown>>(),
  futurePathGoalEvents: new Map<string, Record<string, unknown>>(),
  // COORDINATED-AI-EDUCATION-WORKFORCE-1: study-review rows
  // (claim / export / delete / purge flows).
  workforceReviews: new Map<string, Record<string, unknown>>(),
  files: [] as { storedPath: string }[],
}

function resetState() {
  state.student = null
  for (const key of ['attempts', 'mastery', 'planTasks', 'revision', 'mistakes', 'actions', 'goals', 'docs', 'tests', 'chatTurns', 'sessions', 'students', 'research', 'pyqCandidates', 'studioActivities', 'academicMastery', 'twinSnapshots', 'proofs', 'documentMappings', 'simulationRuns', 'futurePathGoals', 'futurePathRequirements', 'futurePathTrajectories', 'futurePathGoalEvents', 'passportShares', 'workforceReviews'] as const) {
    ;(state as unknown as Record<string, Map<string, Record<string, unknown>>>)[key].clear()
  }
  state.files = []
}

function mapOf(name: string): Map<string, Record<string, unknown>> {
  return (state as unknown as Record<string, Map<string, Record<string, unknown>>>)[name]
}

function stampableModel(name: string) {
  const map = mapOf(name)
  return {
    updateMany: async ({ where, data }: { where: { guestId: string; studentId: string | null }; data: { studentId: string } }) => {
      let n = 0
      for (const row of map.values()) {
        if (row.guestId === where.guestId && row.studentId === null) {
          row.studentId = data.studentId
          n++
        }
      }
      return { count: n }
    },
    findMany: async ({ where }: { where: { studentId?: string; guestId?: string } }) => {
      const rows = [...map.values()]
      if (where.studentId) return rows.filter(r => r.studentId === where.studentId)
      if (where.guestId) return rows.filter(r => r.guestId === where.guestId)
      return rows
    },
    deleteMany: async ({ where }: { where: { studentId?: string; guestId?: string } }) => {
      let n = 0
      for (const [id, row] of map) {
        if (where.studentId && row.studentId === where.studentId) { map.delete(id); n++ }
        else if (where.guestId && row.guestId === where.guestId) { map.delete(id); n++ }
      }
      return { count: n }
    },
  }
}

function findManyModel(name: string) {
  return stampableModel(name)
}

const fakeDb = {
  attempt: {
    ...stampableModel('attempts'),
    findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('attempts').findMany({ where }),
  },
  studyDocument: {
    ...stampableModel('docs'),
    findMany: async ({ where, select }: { where: { studentId?: string }; select?: unknown }) => findManyModel('docs').findMany({ where }),
  },
  riisheTest: { ...stampableModel('tests'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('tests').findMany({ where }) },
  riisheChatTurn: { ...stampableModel('chatTurns'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('chatTurns').findMany({ where }) },
  studyGoal: { ...stampableModel('goals'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('goals').findMany({ where }) },
  topicMastery: { ...stampableModel('mastery'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('mastery').findMany({ where }) },
  academicTopicMastery: { ...stampableModel('academicMastery'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('academicMastery').findMany({ where }) },
  learningTwinSnapshot: { ...stampableModel('twinSnapshots'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('twinSnapshots').findMany({ where }) },
  learningProof: { ...stampableModel('proofs'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('proofs').findMany({ where }) },
  // PORTABLE-LEARNING-PASSPORT-1: the passport share-consent row joins the
  // claim (studentId stamp) and both deletion flows like every learner row.
  learningPassportShare: { ...stampableModel('passportShares') },
  documentTopicMapping: { ...stampableModel('documentMappings'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('documentMappings').findMany({ where }) },
  // SIMULATION-UNIVERSE-1: scenario runs join the claim/export/purge flows.
  simulationRun: { ...stampableModel('simulationRuns'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('simulationRuns').findMany({ where }) },
  // COORDINATED-AI-EDUCATION-WORKFORCE-1: study-review rows join the claim,
  // export, account-deletion and guest-purge flows like every learner row.
  workforceStudyReview: { ...stampableModel('workforceReviews'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('workforceReviews').findMany({ where }) },
  // CAEW-1: the workforce audit trail joins the export and account-deletion
  // flows (FK-less personal-column precedent, read-only here).
  workforceAuditEvent: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
  // BEAN-FUTUREPATH-1: the whole goal history joins the claim/export/purge flows.
  futurePathGoal: { ...stampableModel('futurePathGoals'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('futurePathGoals').findMany({ where }) },
  futurePathRequirement: { ...stampableModel('futurePathRequirements') },
  futurePathTrajectory: { ...stampableModel('futurePathTrajectories') },
  futurePathGoalEvent: { ...stampableModel('futurePathGoalEvents') },
  studyPlanTask: { ...stampableModel('planTasks'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('planTasks').findMany({ where }) },
  revisionScheduleItem: { ...stampableModel('revision'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('revision').findMany({ where }) },
  mistakeRecord: { ...stampableModel('mistakes'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('mistakes').findMany({ where }) },
  learningAction: { ...stampableModel('actions'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('actions').findMany({ where }) },
  session: stampableModel('sessions'),
  student: {
    findUnique: async ({ where }: { where: { id: string } }) => state.students.get(where.id) ?? null,
    delete: async ({ where }: { where: { id: string } }) => {
      const row = state.students.get(where.id)
      state.students.delete(where.id)
      return row
    },
  },
  riisheExplanation: { deleteMany: async () => ({ count: 0 }) },
  researchSession: stampableModel('research'),
  researchPyqCandidate: stampableModel('pyqCandidates'),
  // Public-experience milestone: export v2 + delete coverage over the new
  // personal-data domains. Empty stubs — this suite asserts the LEARNING
  // subset; domain coverage for the new tables is asserted in
  // tests/unit/account-deletion-export.test.ts.
  oAuthIdentity: { deleteMany: async () => ({ count: 0 }), findMany: async () => [] },
  legalAcceptance: { findMany: async () => [], createMany: async () => undefined },
  consentRecord: { findMany: async () => [] },
  privacyRequest: { findMany: async () => [], create: async () => undefined, count: async () => 0 },
  teacherProfile: { findUnique: async () => null },
  classSession: { findMany: async () => [] },
  // CI-1E: Classroom Intelligence domains (empty stubs — domain coverage is
  // asserted in ci-trust.test.ts / ci-routes.test.ts on a real DB).
  classroomEvaluationReport: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), create: async () => undefined },
  classroomStudentSummary: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), create: async () => undefined },
  classroomEvaluationDispute: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), create: async () => undefined },
  // TIS-1: Teacher Intelligence Studio export/deletion domains (empty stubs —
  // domain coverage lives in account-deletion-export tests).
  classroomReteachItem: { findMany: async () => [] },
  classroomEvidenceSnapshot: { findMany: async () => [] },
  teacherIntelAuditEvent: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), count: async () => 0 },
  // ERI-1: governed research audit trail joins the deletion and export flows.
  researchAuditEvent: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), count: async () => 0 },
  classroomEvaluationJob: { deleteMany: async () => ({ count: 0 }) },
  classroomEvidenceRef: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
  classroomAgentRun: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
  classBooking: { findMany: async () => [], count: async () => 0 },
  classReview: { findMany: async () => [], count: async () => 0 },
  teachComplaint: { findMany: async () => [], count: async () => 0 },
  teachAppeal: { findMany: async () => [], count: async () => 0 },
  organizationMembership: { findMany: async () => [], count: async () => 0 },
  assignmentSubmission: { count: async () => 0 },
  careerProfile: { findUnique: async () => null },
  studentCareerSkill: { findMany: async () => [] },
  careerProject: { findMany: async () => [] },
  careerCredential: { findMany: async () => [] },
  careerApplication: { findMany: async () => [], count: async () => 0 },
  riisheStudioActivity: { ...stampableModel('studioActivities'), findMany: async ({ where }: { where: { studentId?: string } }) => findManyModel('studioActivities').findMany({ where }) },
  $transaction: async (arg: unknown) => (Array.isArray(arg) ? Promise.all(arg) : await (arg as (tx: unknown) => Promise<unknown>)(fakeDb)),
}

const STUDENT = { id: 'me', email: 'me@bean.example', displayName: 'Me', learningLevel: null, role: 'STUDENT', onboardedAt: null }

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({
  requireStudent: async () => state.student,
  sameOrigin: () => true,
  destroyCurrentSession: async () => undefined,
}))
mock.module('@/lib/riishe/pipeline', () => ({ deleteStoredFile: async () => undefined }))

const claimRoute = await import('@/app/api/auth/claim-guest/route')
const exportRoute = await import('@/app/api/auth/account/export/route')
const deleteRoute = await import('@/app/api/auth/account/delete/route')
const guestPurgeRoute = await import('@/app/api/account/route')

const GUEST = 'guest-aaaaaaaa-1'

function req(url: string, method = 'GET', body?: unknown): NextRequest {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest
}

function seedGuestRows() {
  const g = { guestId: GUEST, studentId: null }
  mapOf('attempts').set('a1', { id: 'a1', ...g, title: 'T', questionIdsJson: '[]', answersJson: '{}', status: 'SUBMITTED', score: 4, maxScore: 10, correctCount: 4, wrongCount: 3, skippedCount: 3, startedAt: new Date(), submittedAt: new Date() })
  mapOf('mastery').set('m1', { id: 'm1', ...g, topicId: 't1', topicName: 'Kinematics', status: 'LEARNING', accuracy: 40, computedAt: new Date(), lastActivityAt: new Date() })
  mapOf('planTasks').set('p1', { id: 'p1', ...g, planDate: '2026-04-01', kind: 'REVISE_TOPIC', title: 'Revise', status: 'PLANNED', createdAt: new Date(), completedAt: null })
  mapOf('revision').set('r1', { id: 'r1', ...g, topicId: 't1', topicName: 'Kinematics', intervalDays: 1, nextDueAt: new Date(), lastReviewedAt: new Date() })
  mapOf('mistakes').set('k1', { id: 'k1', ...g, attemptId: 'a1', questionId: 'q1', snapshotJson: '{}', category: 'UNCLASSIFIED', createdAt: new Date() })
  mapOf('actions').set('la1', { id: 'la1', ...g, actionKey: 'REVIEW_DUE:t1', type: 'REVIEW_DUE', status: 'DISMISSED', resolvedAt: new Date(), snoozedUntil: null, outcomeJson: null, updatedAt: new Date() })
  // LEARNING-INTELLIGENCE-FOUNDATION-1: academic mastery joins the same lifecycle.
  mapOf('academicMastery').set('am1', { id: 'am1', ...g, academicTopicId: 'at1', topicName: 'Linked lists', status: 'DEVELOPING', accuracy: 70, computedAt: new Date(), lastActivityAt: new Date() })
  // LEARNING-DIGITAL-TWIN-1: verified twin snapshots join the same lifecycle.
  mapOf('twinSnapshots').set('ts1', { id: 'ts1', ...g, domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', twinSchemaVersion: 1, twinAlgorithmVersion: 1, version: 1, stateJson: '{}', stateFingerprint: 'fp-1', previousFingerprint: null, changeSummaryJson: null, computedAt: new Date() })
  // PROOF-OF-MASTERY-AND-ABILITY-1: proof records join the same lifecycle.
  mapOf('proofs').set('pr1', { id: 'pr1', ...g, domain: 'EXAM', nodeId: 'exam:qa:main:physics:mechanics:t1', topicRefId: 't1', nodeLabel: 'Kinematics', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', kind: 'TOPIC_MASTERY_STRONG', status: 'ACTIVE', proofSchemaVersion: 1, eligibilityAlgorithmVersion: 1, claimJson: '{}', contentHash: 'c'.repeat(64), evidenceComputedAt: new Date(), issuedAt: new Date(), revokedAt: null, supersededByProofId: null, sharedAt: null, verifyTokenHash: null, reviewRecommendedAfter: new Date(), activeKey: `${GUEST}:EXAM:...:t1` })
  // RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1: document mappings join the same lifecycle.
  mapOf('documentMappings').set('dm1', { id: 'dm1', ...g, domain: 'EXAM', documentId: 'doc1', documentTitle: 'Physics notes', documentContentHash: 'h'.repeat(64), nodeId: 'exam:qa-exam:main:physics:mechanics:t1', targetRefId: 't1', targetLabel: 'Kinematics', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', status: 'OWNER_CONFIRMED', origin: 'OWNER', suggestedBy: null, originNote: null, evidenceKind: 'DOCUMENT', evidencePagesJson: null, evidenceLocator: null, evidenceTextDigest: null, confirmedAt: new Date(), confirmedByStudentId: null, verifiedAt: null, verifiedByStudentId: null, rejectedAt: null, rejectReason: null, revokedAt: null, revokedReason: null, revokedByStudentId: null, staleReason: null, staleFormerStatus: null, staleCheckedAt: null, supersedesMappingId: null, createdAt: new Date(), updatedAt: new Date(), activeKey: `${GUEST}:doc1:exam:qa-exam:main:physics:mechanics:t1` })
  // SIMULATION-UNIVERSE-1: scenario runs join the same lifecycle.
  mapOf('simulationRuns').set('sr1', { id: 'sr1', ...g, scenarioId: 'su1-streetlight-fault', scenarioVersion: 1, decisionCount: 5, status: 'COMPLETED', decisionsJson: JSON.stringify({ 'arrive-observe': { optionId: 'systematic-log', recordedAt: new Date().toISOString() } }), resultJson: null, startedAt: new Date(), updatedAt: new Date(), lastAccessedAt: new Date(), completedAt: new Date(), activeKey: null })
  // Another student's rows must never be touched by this guest's claim.
  mapOf('mastery').set('m2', { id: 'm2', guestId: GUEST, studentId: 'someone-else', topicId: 't2', topicName: 'X', status: 'STRONG', accuracy: 90, computedAt: new Date(), lastActivityAt: new Date() })
}

beforeEach(() => {
  resetState()
  state.students.set(STUDENT.id, { ...STUDENT, preferencesJson: null, createdAt: new Date(), updatedAt: new Date() })
  state.student = STUDENT
  seedGuestRows()
})

describe('claim-guest — learning rows join the claim', () => {
  it('stamps studentId on unclaimed rows and never touches other students’ rows', async () => {
    const res = await claimRoute.POST(req('http://x/api/auth/claim-guest', 'POST', { guestId: GUEST }))
    expect(res.status).toBe(200)
    const dto = await res.json()
    expect(dto.claims.learningRows).toBe(10) // m1, p1, r1, k1, la1, am1, ts1, pr1, dm1, sr1 — NOT m2 (no FuturePath rows exist in this fixture)
    for (const [name, id] of [['mastery', 'm1'], ['planTasks', 'p1'], ['revision', 'r1'], ['mistakes', 'k1'], ['actions', 'la1'], ['academicMastery', 'am1'], ['twinSnapshots', 'ts1'], ['proofs', 'pr1'], ['documentMappings', 'dm1'], ['simulationRuns', 'sr1']] as const) {
      expect(mapOf(name).get(id)!.studentId).toBe(STUDENT.id)
      expect(mapOf(name).get(id)!.guestId).toBe(GUEST) // guestId is never rewritten
    }
    expect(mapOf('mastery').get('m2')!.studentId).toBe('someone-else')
  })

  it('is idempotent (re-claiming claims nothing)', async () => {
    await claimRoute.POST(req('http://x/api/auth/claim-guest', 'POST', { guestId: GUEST }))
    const res = await claimRoute.POST(req('http://x/api/auth/claim-guest', 'POST', { guestId: GUEST }))
    const dto = await res.json()
    expect(dto.claims.learningRows).toBe(0)
  })
})

describe('privacy export — learning state is included', () => {
  it('carries a learning section with all kinds (exam + academic) after claim', async () => {
    await claimRoute.POST(req('http://x/api/auth/claim-guest', 'POST', { guestId: GUEST }))
    const res = await exportRoute.GET(req('http://x/api/auth/account/export'))
    expect(res.status).toBe(200)
    const payload = await res.json()
    expect(payload.learning.mastery.length).toBe(1) // m1 only — m2 belongs to another student
    expect(payload.learning.planTasks.length).toBe(1)
    expect(payload.learning.revisionSchedule.length).toBe(1)
    expect(payload.learning.mistakes.length).toBe(1)
    expect(payload.learning.actions.length).toBe(1)
    expect(payload.learning.actions[0].actionKey).toBe('REVIEW_DUE:t1')
    expect(payload.learning.academicMastery.length).toBe(1)
    expect(payload.learning.academicMastery[0].topicName).toBe('Linked lists')
    expect(payload.learning.twinSnapshots.length).toBe(1)
    expect(payload.learning.twinSnapshots[0].scopeKey).toBe('qa-exam')
    expect(payload.learning.twinSnapshots[0].stateFingerprint).toBe('fp-1')
    expect(payload.learning.proofs.length).toBe(1)
    expect(payload.learning.proofs[0].kind).toBe('TOPIC_MASTERY_STRONG')
    expect(payload.learning.proofs[0].contentHash).toBe('c'.repeat(64))
    expect(payload.learning.documentMappings.length).toBe(1)
    expect(payload.learning.documentMappings[0].status).toBe('OWNER_CONFIRMED')
    expect(payload.learning.documentMappings[0].targetLabel).toBe('Kinematics')
    expect(payload.learning.documentMappings[0].evidence.kind).toBe('DOCUMENT')
    expect(payload.learning.simulationRuns.length).toBe(1)
    expect(payload.learning.simulationRuns[0].scenarioId).toBe('su1-streetlight-fault')
    expect(payload.learning.simulationRuns[0].status).toBe('COMPLETED')
    expect(payload.learning.simulationRuns[0].decisions['arrive-observe'].optionId).toBe('systematic-log')
  })

  it('guests without an account get 401 (no anonymous export)', async () => {
    state.student = null
    const res = await exportRoute.GET(req('http://x/api/auth/account/export'))
    expect(res.status).toBe(401)
  })
})

describe('account deletion — learning rows are purged', () => {
  it('the student delete flow removes every claimed learning row', async () => {
    await claimRoute.POST(req('http://x/api/auth/claim-guest', 'POST', { guestId: GUEST }))
    const res = await deleteRoute.POST(req('http://x/api/auth/account/delete', 'POST', { confirm: 'DELETE' }))
    expect(res.status).toBe(200)
    for (const name of ['planTasks', 'revision', 'mistakes', 'actions', 'academicMastery', 'twinSnapshots', 'proofs', 'documentMappings', 'simulationRuns', 'workforceReviews'] as const) {
      expect(mapOf(name).size).toBe(0)
    }
    // Only m2 survives — it belongs to another student and must never be touched.
    expect(mapOf('mastery').size).toBe(1)
    expect(mapOf('mastery').get('m2')!.studentId).toBe('someone-else')
  })

  it('the guest purge flow removes every learning row by guestId', async () => {
    const res = await guestPurgeRoute.DELETE(req('http://x/api/account', 'DELETE', { guestId: GUEST }))
    expect(res.status).toBe(200)
    const dto = await res.json()
    expect(dto.deleted.learningRows).toBe(11) // 10 unclaimed + m2 (other student's row keeps guestId too); the workforce map holds no rows in this fixture
    for (const name of ['mastery', 'planTasks', 'revision', 'mistakes', 'actions', 'academicMastery', 'twinSnapshots', 'proofs', 'documentMappings', 'simulationRuns', 'workforceReviews'] as const) {
      expect(mapOf(name).size).toBe(0)
    }
  })
})
