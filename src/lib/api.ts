'use client'

import type {
  PublicOrganizationDTO,
  AssignmentDetailResponse,
  AssignmentDTO,
  AnnouncementDTO,
  GroupDTO,
  InvitationAcceptResponse,
  InvitationDTO,
  MemberDTO,
  MyOrganizationsResponse,
  OrganizationDetailResponse,
  OrgAnnouncementsResponse,
  OrgAssignmentsResponse,
  OrgClassesResponse,
  OrgDashboardResponse,
  OrgGroupsResponse,
  OrgInvitationsResponse,
  OrgMembersResponse,
  OrgResourcesResponse,
  OrgResourceDTO,
  OwnOrganizationDTO,
  AdminCareerReportsResponse,
  AdminEligibilityResponse,
  AdminOrganizationsResponse,
  CandidateSearchResponse,
  CareerCredentialClientDTO,
  CareerEligibilityClientDTO,
  CareerProfileClientDTO,
  CareerProfileResponse,
  CareerProjectClientDTO,
  CareerSkillClientDTO,
  EmployerApplicantsResponse,
  EmployerOpportunitiesResponse,
  MyApplicationsResponse,
  ApplicationDetailResponse,
  OpportunitiesBrowseResponse,
  OwnSafetyReportDTO,
  PublicOpportunityClientDTO,
  AttemptResultDTO,
  AttemptStateDTO,
  AuthedStudent,
  BeanChatMessage,
  BeanContext,
  BeanSettings,
  CatalogResponse,
  DashboardResponse,
  EducationCategory,
  ExamDetailDTO,
  ExamListItem,
  GoalDTO,
  LegalConfigDTO,
  LegalStatusDTO,
  GoalStatus,
  GuestClaims,
  LearningLevel,
  LearningStyle,
  MaterialDetailDTO,
  MaterialsResponseDTO,
  ProgressDTO,
  PyqBatchesResponse,
  PyqImportResult,
  PyqQuestionsResponse,
  QuestionCategoryDTO,
  ResourceMetaDTO,
  RevisionCheckDTO,
  RiisheChatResponseDTO,
  RiisheChatTurnDTO,
  AcademicCoursesResponse,
  AcademicCourseDetailDTO,
  AcademicStartResponse,
  AcademicQuestionsResponse,
  AcademicBatchesResponse,
  AcademicImportResult,
  AcademicCoverageOverviewResponse,
  AcademicCoverageDetailResponse,
  RiisheExplanationsDTO,
  RiisheTestDetailDTO,
  RiisheTopicsResponseDTO,
  RiisheWeakTopicDTO,
  StudentProfileDTO,
  TopicDetailDTO,
  AdminTeachApplicationsResponse,
  AdminTeachApplicationDTO,
  MyBookingDTO,
  MyBookingsResponse,
  MyClassesResponse,
  PublicClassDTO,
  PublicTeacherDTO,
  TeachApplicationDTO,
  TeachApplicationResponse,
  TeacherDetailResponse,
  TeachClassesResponse,
  TeachClassDetailDTO,
  TeachClassStatus,
  TeachTeachersResponse,
  LiveAttendanceResponse,
  LiveEndResponse,
  LiveStartResponse,
  LiveStatusResponse,
  LiveTokenResponse,
  LiveWhiteboardResponse,
  WBSnapshotDTO,
  ClassReviewsResponse,
  ReviewCreateResponse,
  TeacherResponseDTO,
  MyReportsResponse,
  OwnComplaintDTO,
  OwnAppealDTO,
  TeacherTrustSummaryResponse,
  AdminTrustOverviewResponse,
  AdminTrustReviewsResponse,
  AdminTrustComplaintsResponse,
  AdminTrustTeachersResponse,
  AdminTrustAppealsResponse,
  ResearchInputDTO,
  ResearchSessionListResponse,
  ResearchSessionDetailDTO,
  ResearchFollowUpTurnDTO,
  PyqCandidatesResponse,
  CoverageOverviewResponse,
  CoverageExamDetailDTO,
  RiisheChatSourceDTO
} from './types'
import type { RiisheTutorMode, RiisheResponseLanguage } from '@/lib/riishe/tutor'
// Phase 3E — Interactive Learning Studio activity contracts (client-safe).
// Phase 3F — continuity DTOs (history, resume, evidence) share the same module.
import type {
  StudioActivityKind,
  StudioActivityStatus,
  StudioGenerateResponseDTO,
  StudioActivityProgress,
  StudioActivityResponses,
  StudioActivityRecordDTO,
  StudioEvidenceSummaryDTO,
  StudioHistoryItemDTO,
  StudioCleanupResponseDTO,
} from '@/lib/riishe/studio-types'
import type {
  LearningOverviewDTO,
  DiagnosticScopeType,
  TopicMasteryDTO,
  DayPlanDTO,
  PlanTaskDTO,
  RevisionResponseDTO,
  MistakesResponseDTO,
  MistakeItemDTO,
  ActionsResponseDTO,
} from './learning/dto'
import type { KnowledgeMapDTO, AcademicKnowledgeMapDTO, DomainMapDTO, TopicDetailDTO as GraphTopicDetailDTO } from './learning/graph-dto'
import type { LearningTwinResponseDTO } from './learning/twin-dto'
import type { StudyReviewListDTO, StudyReviewResponseDTO } from './workforce/contracts'
import type {
  FuturePathGoalDetailDTO,
  FuturePathGoalSummaryDTO,
  FuturePathTrajectoryDTO,
} from './learning/futurepath-dto'
import type { LearningProofsResponseDTO, ProofArtifactDTO, ProofRecordDTO } from './learning/proof-dto'
import type { PassportArtifactDTO, PassportOwnerViewDTO } from './learning/passport-dto'
import type {
  DocumentMappingDTO,
  DocumentMappingsForDocumentResponseDTO,
  DocumentMappingsResponseDTO,
  SuggestDocumentMappingsResponseDTO,
} from './learning/document-mapping-dto'
import type {
  ScenarioDetailDTO,
  ScenarioRunBeginDTO,
  ScenarioRunListDTO,
  ScenarioRunStateDTO,
  ScenarioOutcomeDTO,
  DecisionCommittedDTO,
} from './simulation/dto'
import type {
  AdminOrganizationAuditResponse,
  GroupDetailDTO,
  OrgAnnouncementUpdateInput,
  OrgAssignmentUpdateInput,
  OrgGroupUpdateInput,
  OrgResourceUpdateInput,
} from './institution-dto'
import type {
  CiClassEvaluationResponse,
  CiConsentDTO,
  CiStudentSummariesResponse,
  CiTeacherSummaryResponse,
  CiTeacherTrendsResponse,
  CiTeacherDisputesResponse,
  CiAdminDisputesResponse,
  CiAdminReportDTO,
} from './ci/dto'
import type {
  TisClassEvidencePayload,
  TisConsentState,
  TisPlanItem,
} from './teacher-intelligence/dto'
import type {
  IiConsentState,
  IiGroupPayload,
  IiOrganizationPayload,
} from './institution-intelligence/dto'
import type {
  ResearchConsentState,
  ResearchInsightsPayload,
  ResearchQuestionCatalogueEntry,
  ResearchQuestionsPayload,
} from './research-intelligence/dto'
import { buildUploadForm, xhrUpload } from '@/lib/upload/client'

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.error) message = body.error
    } catch { /* ignore */ }
    throw new Error(message)
  }
  return res.json() as Promise<T>
}

// ─── Catalogue ───
/** The browser's IANA timezone — sent as the explicit learner timezone for
 *  day-keyed surfaces (daily plan, revision due state). Undefined when the
 *  runtime cannot resolve one; the server then uses its documented default. */
export function learnerTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? undefined
  } catch {
    return undefined
  }
}

export const api = {
  /** Generic JSON GET — used by the CI-5 governance surfaces for real backend data. */
  get: <T,>(url: string) => jsonFetch<T>(url),

  /** Generic JSON POST — server-authorised actions; errors surface as thrown Errors with the server message. */
  post: async <T,>(url: string, body: unknown): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : `request failed (${res.status})`)
    }
    return data as T
  },

  catalog: () => jsonFetch<CatalogResponse>('/api/catalog'),

  exams: (opts: { search?: string; category?: string; state?: string; featured?: boolean } = {}) => {
    const p = new URLSearchParams()
    if (opts.search) p.set('search', opts.search)
    if (opts.category) p.set('category', opts.category)
    if (opts.state) p.set('state', opts.state)
    if (opts.featured) p.set('featured', '1')
    return jsonFetch<{ exams: ExamListItem[]; total: number }>(`/api/exams?${p.toString()}`)
  },

  exam: (slug: string) => jsonFetch<ExamDetailDTO>(`/api/exams/${encodeURIComponent(slug)}`),

  topic: (topicId: string) => jsonFetch<TopicDetailDTO>(`/api/topics/${encodeURIComponent(topicId)}`),

  // ─── Integrated PDF viewer ───
  resource: (resourceId: string) =>
    jsonFetch<ResourceMetaDTO>(`/api/resources/${encodeURIComponent(resourceId)}`),

  /** Same-origin proxied PDF (registry-whitelisted). Pass download for a Content-Disposition attachment. */
  pdfStreamUrl: (url: string, download?: string) => {
    const p = new URLSearchParams({ url })
    if (download) p.set('download', download)
    return `/api/pdf?${p.toString()}`
  },

  // ─── Test engine (server-authoritative) ───
  startTest: (body: {
    guestId: string
    templateId?: string
    examId?: string
    subjectId?: string
    topicId?: string
    type?: 'TOPIC' | 'SUBJECT' | 'MIXED' | 'REVISION'
    // EXAM-LOCK-1: custom practice duration for TOPIC tests only — must be one
    // of the fixed presets (30/60/90/120); the server validates and rejects
    // arbitrary values. Official tests never send this field.
    durationMin?: number
  }) => jsonFetch<{ attemptId: string; url: string }>('/api/tests/start', { method: 'POST', body: JSON.stringify(body) }),

  attemptState: (attemptId: string, guestId: string) =>
    jsonFetch<AttemptStateDTO>(`/api/attempts/${attemptId}?guestId=${encodeURIComponent(guestId)}`),

  submitAttempt: (attemptId: string, guestId: string, answers: Record<string, number>, timeSpentSec: number) =>
    jsonFetch<{ resultUrl: string }>('/api/attempts/' + attemptId, {
      method: 'POST',
      body: JSON.stringify({ guestId, answers, timeSpentSec }),
    }),

  attemptResult: (attemptId: string, guestId: string) =>
    jsonFetch<AttemptResultDTO>(`/api/attempts/${attemptId}/result?guestId=${encodeURIComponent(guestId)}`),

  // ─── Revision (built from this guest's wrong answers in this exam) ───
  revisionCheck: (examId: string, guestId: string) =>
    jsonFetch<RevisionCheckDTO>(`/api/tests/revision-check?examId=${encodeURIComponent(examId)}&guestId=${encodeURIComponent(guestId)}`),

  // ─── Progress ───
  progress: (guestId: string) => jsonFetch<ProgressDTO>(`/api/progress?guestId=${encodeURIComponent(guestId)}`),

  // ─── BEAN Intelligence ───
  beanChat: (body: {
    guestId: string
    messages: BeanChatMessage[]
    context: BeanContext
    settings: BeanSettings
  }) => jsonFetch<{ reply: string; usedContext: string[] }>('/api/bean/chat', {
    method: 'POST',
    body: JSON.stringify(body),
  }),

  // ─── Riishe — My Materials ───
  materials: (guestId: string) =>
    jsonFetch<MaterialsResponseDTO>(`/api/materials?guestId=${encodeURIComponent(guestId)}`),

  material: (id: string, guestId: string) =>
    jsonFetch<MaterialDetailDTO>(`/api/materials/${encodeURIComponent(id)}?guestId=${encodeURIComponent(guestId)}`),

  uploadMaterial: (
    guestId: string,
    file: File,
    meta: { title?: string; examLabel?: string; subjectLabel?: string; topicLabel?: string },
    onProgress?: (pct: number) => void,
  ) => {
    // Shared upload foundation (UPLOAD-FOUNDATION-1): transport mechanics live
    // in @/lib/upload/client; this flow keeps its own endpoint, field names,
    // strict `documentId` success predicate and duplicate semantics.
    const form = buildUploadForm(
      {
        guestId,
        title: meta.title || undefined,
        examLabel: meta.examLabel || undefined,
        subjectLabel: meta.subjectLabel || undefined,
        topicLabel: meta.topicLabel || undefined,
      },
      file,
    )
    return xhrUpload<{ documentId?: string; duplicate?: boolean; error?: string }>({
      url: '/api/materials',
      form,
      onProgress,
      isSuccess: body => Boolean(body.documentId),
    }).then(body => ({ documentId: body.documentId as string, duplicate: body.duplicate }))
  },

  renameMaterial: (id: string, guestId: string, patch: { title?: string; examLabel?: string | null; subjectLabel?: string | null; topicLabel?: string | null }) =>
    jsonFetch<{ ok: boolean }>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ guestId, ...patch }),
    }),

  deleteMaterial: (id: string, guestId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/materials/${encodeURIComponent(id)}?guestId=${encodeURIComponent(guestId)}`, {
      method: 'DELETE',
    }),

  retryMaterial: (id: string, guestId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/materials/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),

  /** Re-analyse a READY document: force=true discards the current analysis,
   * force=false retries only failed/incomplete sections. */
  reanalyseMaterial: (id: string, guestId: string, force: boolean) =>
    jsonFetch<{ ok: boolean }>(`/api/materials/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
      body: JSON.stringify({ guestId, force }),
    }),

  /** Same-origin streamed upload file (owner-only; Range-capable for pdf.js). */
  materialFileUrl: (id: string, download?: boolean, guestId?: string) => {
    const p = new URLSearchParams()
    if (guestId) p.set('guestId', guestId)
    if (download) p.set('download', '1')
    return `/api/materials/${encodeURIComponent(id)}/file?${p.toString()}`
  },

  // ─── Riishe — tests ───
  generateRiisheTest: (body: {
    guestId: string
    /** Multi-document practice — every id must belong to the guest. */
    documentIds?: string[]
    /** Single-document (workspace) form. */
    documentId?: string
    focusTopics?: string[]
    weakFocus?: boolean
    timed?: boolean
    /** Explicit per-question timing; 0 = untimed. Default: 1 min/question. */
    durationMin?: number
    count?: number
    difficultyFocus?: 'MIXED' | 'FOUNDATIONAL' | 'INTERMEDIATE' | 'ADVANCED'
    categories?: QuestionCategoryDTO[]
    scoring?: { marksPerQuestion: number; negativeMark: number }
  }) =>
    jsonFetch<{ testId: string; existing?: boolean }>('/api/riishe/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  riisheTest: (id: string, guestId: string) =>
    jsonFetch<RiisheTestDetailDTO>(`/api/riishe/tests/${encodeURIComponent(id)}?guestId=${encodeURIComponent(guestId)}`),

  startRiisheTest: (id: string, guestId: string) =>
    jsonFetch<{ attemptId: string; resumed?: boolean }>(`/api/riishe/tests/${encodeURIComponent(id)}/start`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),

  riisheWeakTopics: (guestId: string) =>
    jsonFetch<{ weakTopics: RiisheWeakTopicDTO[] }>(`/api/riishe/weak-topics?guestId=${encodeURIComponent(guestId)}`),

  // ─── Riishe — post-exam explanations ───
  requestExplanations: (attemptId: string, guestId: string) =>
    jsonFetch<{ started: boolean; alreadyReady: number }>(`/api/riishe/attempts/${encodeURIComponent(attemptId)}/explain`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),

  riisheExplanations: (attemptId: string, guestId: string) =>
    jsonFetch<RiisheExplanationsDTO>(`/api/riishe/attempts/${encodeURIComponent(attemptId)}/explanations?guestId=${encodeURIComponent(guestId)}`),

  // ─── Riishe — follow-up chat (persisted, grounded) ───
  riisheChat: (body: {
    guestId: string
    messages: { role: 'user' | 'assistant'; content: string }[]
    documentId?: string
    documentIds?: string[]
    attemptId?: string
    questionId?: string
    topic?: string
    style?: 'exam-focused' | 'simple' | 'detailed'
    /** Phase 3C — optional teaching mode; omitted = EXPLAIN default. */
    tutorMode?: RiisheTutorMode
    /** Phase 3C — optional response language; omitted/'auto' = existing default. */
    responseLanguage?: RiisheResponseLanguage
  }) =>
    jsonFetch<RiisheChatResponseDTO>('/api/riishe/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  riisheChatHistory: (guestId: string, scope: { documentId?: string; attemptId?: string; questionId?: string }) => {
    const p = new URLSearchParams({ guestId })
    if (scope.documentId) p.set('documentId', scope.documentId)
    if (scope.attemptId) p.set('attemptId', scope.attemptId)
    if (scope.questionId) p.set('questionId', scope.questionId)
    return jsonFetch<{ turns: RiisheChatTurnDTO[] }>(`/api/riishe/chat?${p.toString()}`)
  },

  // ─── Riishe — Interactive Learning Studio (Phase 3E) ───
  riisheStudioGenerate: (body: {
    guestId: string
    kind: StudioActivityKind
    topic?: string
    documentId?: string
    documentIds?: string[]
    responseLanguage?: RiisheResponseLanguage
  }) =>
    jsonFetch<StudioGenerateResponseDTO>('/api/riishe/studio', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // ─── Riishe Studio continuity (Phase 3F) — history, resume, lifecycle ───
  // Phase 3H: paged history with optional filters/search; one page per call.
  riisheStudioHistory: (
    guestId: string,
    opts: { cursor?: string; limit?: number; kind?: StudioActivityKind; status?: StudioActivityStatus; search?: string } = {},
  ) => {
    const p = new URLSearchParams({ guestId })
    if (opts.cursor) p.set('cursor', opts.cursor)
    if (opts.limit) p.set('limit', String(opts.limit))
    if (opts.kind) p.set('kind', opts.kind)
    if (opts.status) p.set('status', opts.status)
    if (opts.search && opts.search.trim()) p.set('search', opts.search.trim())
    return jsonFetch<{
      items: StudioHistoryItemDTO[]
      evidence: StudioEvidenceSummaryDTO
      nextCursor: string | null
      totalMatching: number
    }>(`/api/riishe/studio?${p.toString()}`)
  },

  // ─── Riishe Studio cleanup (Phase 3H) — preview, or confirm with 'CLEANUP' ──
  riisheStudioCleanup: (body: { guestId: string; olderThanDays: 30 | 90 | 180 | 365; confirm?: 'CLEANUP' }) =>
    jsonFetch<StudioCleanupResponseDTO & { batchMax: number }>('/api/riishe/studio/cleanup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  riisheStudioActivity: (guestId: string, activityId: string) =>
    jsonFetch<{ record: StudioActivityRecordDTO }>(
      `/api/riishe/studio/${encodeURIComponent(activityId)}?guestId=${encodeURIComponent(guestId)}`,
    ),

  riisheStudioSaveProgress: (
    activityId: string,
    body: { guestId: string; progress?: StudioActivityProgress; responses?: StudioActivityResponses },
  ) =>
    jsonFetch<{ ok: boolean }>(`/api/riishe/studio/${encodeURIComponent(activityId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  riisheStudioComplete: (
    activityId: string,
    body: { guestId: string; action: 'complete'; responses?: StudioActivityResponses },
  ) =>
    jsonFetch<{ record: StudioActivityRecordDTO; alreadyCompleted: boolean }>(
      `/api/riishe/studio/${encodeURIComponent(activityId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  riisheStudioAbandon: (activityId: string, body: { guestId: string; action: 'abandon' }) =>
    jsonFetch<{ ok: boolean }>(`/api/riishe/studio/${encodeURIComponent(activityId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  riisheStudioDelete: (activityId: string, guestId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/riishe/studio/${encodeURIComponent(activityId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ guestId }),
    }),

  // ─── Riishe — topics discovered across the library ───
  riisheTopics: (guestId: string) =>
    jsonFetch<RiisheTopicsResponseDTO>(`/api/riishe/topics?guestId=${encodeURIComponent(guestId)}`),

  // ─── Account (settings) ───
  deleteAccountData: (guestId: string) =>
    jsonFetch<{ ok: boolean; deleted: { documents: number; tests: number; attempts: number; explanations: number; chatTurns: number; files: number } }>(
      '/api/account',
      { method: 'DELETE', body: JSON.stringify({ guestId }) },
    ),

  // ─── Attempt autosave (refresh-safe) ───
  autosaveAttempt: (attemptId: string, guestId: string, answers: Record<string, number>) =>
    jsonFetch<{ ok: boolean; savedCount?: number }>(`/api/attempts/${encodeURIComponent(attemptId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ guestId, answers }),
    }),

  // ─── Student identity (Phase 2A; extended by the public-experience milestone) ───
  authMe: () => jsonFetch<{ student: AuthedStudent | null; legal?: LegalStatusDTO }>('/api/auth/me'),
  authRegister: (body: {
    email: string
    password: string
    displayName?: string
    acceptedTermsVersion: string
    privacyNoticeVersion: string
    ageDeclaration: 'ADULT_18_PLUS' | 'UNDER_18'
    intent: 'STUDENT' | 'TEACHER' | 'INSTITUTION'
  }) =>
    jsonFetch<{ student: AuthedStudent }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  authLogin: (body: { email: string; password: string }) =>
    jsonFetch<{ student: AuthedStudent }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  authLogout: () => jsonFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' }),
  claimGuest: (guestId: string) =>
    jsonFetch<{ claims: GuestClaims }>('/api/auth/claim-guest', { method: 'POST', body: JSON.stringify({ guestId }) }),
  exportAccount: async (): Promise<void> => {
    const res = await fetch('/api/auth/account/export', { credentials: 'same-origin' })
    if (!res.ok) {
      let message = `Export failed (${res.status})`
      try { const b = await res.json(); if (b?.error) message = b.error } catch { /* ignore */ }
      throw new Error(message)
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bean-export-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },
  deleteStudentAccount: (body: { confirm: string; password?: string }) =>
    jsonFetch<{ ok: boolean; deleted?: { documents: number }; note?: string }>('/api/auth/account/delete', { method: 'POST', body: JSON.stringify(body) }),

  // ─── Public experience, authentication & legal foundation ───
  googleStatus: () => jsonFetch<{ configured: boolean }>('/api/auth/google/status'),
  legalConfig: () => jsonFetch<LegalConfigDTO>('/api/legal/config'),
  accountDeletionPreview: () =>
    jsonFetch<{ categories: { key: string; label: string; count: number }[]; teacherProfileDeleted: boolean; requiresPassword: boolean }>(
      '/api/auth/account/delete',
    ),
  submitPrivacyRequest: (body: { category: string; message: string; guestId?: string }) =>
    jsonFetch<{ request: { id: string; category: string; status: string; createdAt: string } }>('/api/privacy-request', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  myPrivacyRequests: () =>
    jsonFetch<{ requests: { id: string; category: string; status: string; message: string; createdAt: string; updatedAt: string }[] }>(
      '/api/privacy-request',
    ),

  // ─── Student profile / goals / dashboard (Phase 2A, extended 2B) ───
  studentProfile: () => jsonFetch<{ student: StudentProfileDTO }>('/api/student/profile'),
  updateStudentProfile: (patch: {
    displayName?: string | null
    learningLevel?: LearningLevel | null
    interests?: string[]
    preferences?: {
      dailyMinutes?: number | null
      language?: string | null
      revisionStyle?: string | null
      goalExam?: string | null
      educationCategory?: EducationCategory | null
      learningStyle?: LearningStyle | null
      studioRetentionDays?: 30 | 90 | 180 | 365 | null
    }
    onboardingComplete?: boolean
  }) => jsonFetch<{ student: StudentProfileDTO }>('/api/student/profile', { method: 'PATCH', body: JSON.stringify(patch) }),
  studentGoals: () => jsonFetch<{ goals: GoalDTO[] }>('/api/student/goals'),
  createStudentGoal: (body: { title: string; examId?: string; topicId?: string; targetDate?: string }) =>
    jsonFetch<{ goal: GoalDTO }>('/api/student/goals', { method: 'POST', body: JSON.stringify(body) }),
  updateStudentGoal: (id: string, patch: { title?: string; status?: GoalStatus; targetDate?: string | null }) =>
    jsonFetch<{ goal: GoalDTO }>(`/api/student/goals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteStudentGoal: (id: string) =>
    jsonFetch<{ ok: boolean }>(`/api/student/goals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  studentDashboard: () => jsonFetch<DashboardResponse>('/api/student/dashboard'),

  // ─── PYQ curation (Phase 2B — curator/admin only; server enforces roles) ───
  pyqImport: (body: {
    paperTitle: string
    fileName: string
    examSlug: string
    examLabel?: string
    stageLabel?: string
    subjectLabel?: string
    year?: number
    session?: string
    sourceCitation?: string
    items: Record<string, unknown>[]
  }) => jsonFetch<PyqImportResult>('/api/pyq/import', { method: 'POST', body: JSON.stringify(body) }),
  pyqBatches: () => jsonFetch<PyqBatchesResponse>('/api/pyq/batches'),
  pyqQuestions: (params: { status?: string; exam?: string; year?: number; batch?: string; q?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams()
    if (params.status) p.set('status', params.status)
    if (params.exam) p.set('exam', params.exam)
    if (params.year) p.set('year', String(params.year))
    if (params.batch) p.set('batch', params.batch)
    if (params.q) p.set('q', params.q)
    if (params.limit) p.set('limit', String(params.limit))
    if (params.offset) p.set('offset', String(params.offset))
    const qs = p.toString()
    return jsonFetch<PyqQuestionsResponse>(`/api/pyq/questions${qs ? `?${qs}` : ''}`)
  },
  pyqReview: (body: { questionId: string; action: 'APPROVE' | 'REJECT'; note?: string }) =>
    jsonFetch<{ id: string; sourceType: string; verificationStatus: string }>('/api/pyq/review', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  // EXAM-CONTENT-1 — aggregate-only coverage intelligence (curator/admin only;
  // the server enforces the role on every request).
  pyqCoverage: (params: { exam?: string; stage?: string; subject?: string; source?: string; status?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams()
    if (params.exam) p.set('exam', params.exam)
    if (params.stage) p.set('stage', params.stage)
    if (params.subject) p.set('subject', params.subject)
    if (params.source) p.set('source', params.source)
    if (params.status) p.set('status', params.status)
    if (params.limit) p.set('limit', String(params.limit))
    if (params.offset) p.set('offset', String(params.offset))
    const qs = p.toString()
    return jsonFetch<CoverageOverviewResponse | CoverageExamDetailDTO>(`/api/pyq/coverage${qs ? `?${qs}` : ''}`)
  },

  // ─── ACADEMIC-CATALOG-1 — academic course catalogue & curation ─────────────
  // Learner-facing (guests see PUBLIC + PUBLISHED only; server enforces).
  academicCourses: () => jsonFetch<AcademicCoursesResponse>('/api/academic/courses'),
  academicCourse: (slug: string) =>
    jsonFetch<{ course: AcademicCourseDetailDTO }>(`/api/academic/courses/${encodeURIComponent(slug)}`),
  academicStart: (body: {
    guestId: string
    scope: 'PAPER' | 'TOPIC'
    paperId?: string
    academicTopicId?: string
    durationMin?: number
  }) => jsonFetch<AcademicStartResponse>('/api/academic/tests/start', { method: 'POST', body: JSON.stringify(body) }),
  // Course management (owner | org admin | curator — server enforces every rule)
  academicCreateCourse: (body: {
    title: string
    code?: string
    programme?: string
    description?: string
    language?: string
    slug?: string
    visibility: 'PRIVATE' | 'ORG' | 'PUBLIC'
    organizationId?: string | null
    syllabusProvenance?: string
  }) => jsonFetch<{ course: { id: string; slug: string; title: string; visibility: string; publicationStatus: string } }>('/api/academic/courses', { method: 'POST', body: JSON.stringify(body) }),
  academicCreateSemester: (body: { courseId: string; semesterNumber: number; label?: string }) =>
    jsonFetch<{ semester: { id: string; semesterNumber: number } }>('/api/academic/semesters', { method: 'POST', body: JSON.stringify(body) }),
  academicCreatePaper: (body: {
    semesterId: string
    title: string
    paperCode?: string
    credits?: number
    durationMin: number
    totalQuestions: number
    marksPerQuestion?: number
    negativeMark?: number
    language?: string
    syllabusProvenance?: string
    order?: number
  }) => jsonFetch<{ paper: { id: string; title: string } }>('/api/academic/papers', { method: 'POST', body: JSON.stringify(body) }),
  academicCreateStructure: (body: {
    paperId: string
    units: Array<{ title: string; order?: number; topics?: Array<{ title: string; order?: number }> }>
  }) => jsonFetch<{ units: Array<{ id: string; title: string; topics: Array<{ id: string; title: string }> }> }>('/api/academic/structure', { method: 'POST', body: JSON.stringify(body) }),
  // Curator-only academic curation (server enforces roles on every request)
  academicImport: (body: { paperId: string; fileName: string; sourceCitation?: string; items: Record<string, unknown>[] }) =>
    jsonFetch<AcademicImportResult>('/api/academic/import', { method: 'POST', body: JSON.stringify(body) }),
  academicQuestions: (params: { status?: string; paper?: string; batch?: string; q?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams()
    if (params.status) p.set('status', params.status)
    if (params.paper) p.set('paper', params.paper)
    if (params.batch) p.set('batch', params.batch)
    if (params.q) p.set('q', params.q)
    if (params.limit) p.set('limit', String(params.limit))
    if (params.offset) p.set('offset', String(params.offset))
    const qs = p.toString()
    return jsonFetch<AcademicQuestionsResponse>(`/api/academic/questions${qs ? `?${qs}` : ''}`)
  },
  academicReview: (body: { questionId: string; action: 'APPROVE' | 'REJECT'; note?: string }) =>
    jsonFetch<{ question: { id: string; verificationStatus: string } }>('/api/academic/review', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  academicBatches: () => jsonFetch<AcademicBatchesResponse>('/api/academic/batches'),
  academicCoverage: (params: { course?: string; paper?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams()
    if (params.course) p.set('course', params.course)
    if (params.paper) p.set('paper', params.paper)
    if (params.limit) p.set('limit', String(params.limit))
    if (params.offset) p.set('offset', String(params.offset))
    const qs = p.toString()
    return jsonFetch<AcademicCoverageOverviewResponse | AcademicCoverageDetailResponse>(`/api/academic/coverage${qs ? `?${qs}` : ''}`)
  },
  academicPublish: (slug: string, publicationStatus: 'DRAFT' | 'PUBLISHED') =>
    jsonFetch<{ ok: boolean; publicationStatus: string }>(`/api/academic/courses/${encodeURIComponent(slug)}`, {
      method: 'POST',
      body: JSON.stringify({ publicationStatus }),
    }),

  // ─── BEAN Teach (Phase 4A): teacher marketplace — free pilot foundation ───
  teachApplication: () => jsonFetch<TeachApplicationResponse>('/api/teach/application'),
  teachSubmitApplication: (body: {
    teachingName: string
    headline: string
    bio: string
    subjects: string[]
    levels: string[]
    languages: string[]
    qualificationsText: string
    experienceYears: number
    portfolioUrl?: string | null
  }) => jsonFetch<{ application: TeachApplicationDTO }>('/api/teach/application', { method: 'POST', body: JSON.stringify(body) }),
  teachUpdateApplication: (patch: Partial<{
    teachingName: string
    headline: string
    bio: string
    subjects: string[]
    levels: string[]
    languages: string[]
    qualificationsText: string
    experienceYears: number
    portfolioUrl: string | null
    isPublished: boolean
  }>) => jsonFetch<{ application: TeachApplicationDTO }>('/api/teach/application', { method: 'PATCH', body: JSON.stringify(patch) }),
  teachTeachers: (opts: { q?: string; subject?: string; level?: string; language?: string; page?: number } = {}) => {
    const p = new URLSearchParams()
    if (opts.q) p.set('q', opts.q)
    if (opts.subject) p.set('subject', opts.subject)
    if (opts.level) p.set('level', opts.level)
    if (opts.language) p.set('language', opts.language)
    if (opts.page) p.set('page', String(opts.page))
    const qs = p.toString()
    return jsonFetch<TeachTeachersResponse>(`/api/teach/teachers${qs ? `?${qs}` : ''}`)
  },
  teachTeacher: (id: string) => jsonFetch<TeacherDetailResponse>(`/api/teach/teachers/${encodeURIComponent(id)}`),
  teachClasses: (
    opts: {
      q?: string
      subject?: string
      level?: string
      language?: string
      teacher?: string
      teacherId?: string
      from?: string
      to?: string
      duration?: 'SHORT' | 'MEDIUM' | 'LONG'
      page?: number
      pageSize?: number
    } = {},
  ) => {
    const p = new URLSearchParams()
    if (opts.q) p.set('q', opts.q)
    if (opts.subject) p.set('subject', opts.subject)
    if (opts.level) p.set('level', opts.level)
    if (opts.language) p.set('language', opts.language)
    if (opts.teacher) p.set('teacher', opts.teacher)
    if (opts.teacherId) p.set('teacherId', opts.teacherId)
    if (opts.from) p.set('from', opts.from)
    if (opts.to) p.set('to', opts.to)
    if (opts.duration) p.set('duration', opts.duration)
    if (opts.page) p.set('page', String(opts.page))
    if (opts.pageSize) p.set('pageSize', String(opts.pageSize))
    const qs = p.toString()
    return jsonFetch<TeachClassesResponse>(`/api/teach/classes${qs ? `?${qs}` : ''}`)
  },
  teachClass: (id: string) => jsonFetch<{ class: TeachClassDetailDTO }>(`/api/teach/classes/${encodeURIComponent(id)}`),
  teachCreateClass: (body: {
    title: string
    description: string
    subject: string
    targetLevel: string
    language: string
    durationMinutes: number
    startsAt: string
    timeZone: string
    capacity: number
    minimumStudents: number
    plannedPricePaise?: number
    // Phase 7 — private institution classes (server already accepts these via
    // teachClassCreateSchema; absent ⇒ PUBLIC, exactly as before).
    audience?: 'PUBLIC' | 'ORGANIZATION' | 'GROUP'
    organizationId?: string
    organizationGroupId?: string
  }) => jsonFetch<{ class: PublicClassDTO }>('/api/teach/classes', { method: 'POST', body: JSON.stringify(body) }),
  teachUpdateClass: (id: string, patch: Partial<{
    title: string
    description: string
    subject: string
    targetLevel: string
    language: string
    durationMinutes: number
    startsAt: string
    timeZone: string
    capacity: number
    minimumStudents: number
    plannedPricePaise: number
  }>) => jsonFetch<{ class: PublicClassDTO }>(`/api/teach/classes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  teachPublishClass: (id: string) =>
    jsonFetch<{ class: PublicClassDTO }>(`/api/teach/classes/${encodeURIComponent(id)}/publish`, { method: 'POST', body: '{}' }),
  teachUnpublishClass: (id: string) =>
    jsonFetch<{ class: PublicClassDTO }>(`/api/teach/classes/${encodeURIComponent(id)}/unpublish`, { method: 'POST', body: '{}' }),
  teachCancelClass: (id: string) =>
    jsonFetch<{ class: { id: string; status: TeachClassStatus; cancelledAt: string | null; releasedBookings: number } }>(
      `/api/teach/classes/${encodeURIComponent(id)}/cancel`,
      { method: 'POST', body: '{}' },
    ),
  teachBook: (classId: string) =>
    jsonFetch<{ booking: MyBookingDTO }>(`/api/teach/classes/${encodeURIComponent(classId)}/book`, { method: 'POST', body: '{}' }),

  // ─── CI-4G: teacher-facing observer controls (owner-only API) ───────────────
  observerStatus: (classId: string) =>
    jsonFetch<{ liveStatus: string | null; observer: import('@/lib/ci/fleet/observer').ClassroomObserverDTO | null }>(
      `/api/teach/classes/${encodeURIComponent(classId)}/live/observer`,
    ),
  observerEnable: (classId: string) =>
    jsonFetch<unknown>(`/api/teach/classes/${encodeURIComponent(classId)}/live/observer`, { method: 'POST', body: '{}' }),
  observerWithdraw: (classId: string) =>
    jsonFetch<{ observer: unknown }>(`/api/teach/classes/${encodeURIComponent(classId)}/live/observer`, { method: 'DELETE' }),
  teachCancelBooking: (classId: string) =>
    jsonFetch<{ booking: { id: string; status: string } }>(`/api/teach/classes/${encodeURIComponent(classId)}/book`, { method: 'DELETE' }),
  teachMyBookings: () => jsonFetch<MyBookingsResponse>('/api/teach/my-bookings'),
  teachMyClasses: () => jsonFetch<MyClassesResponse>('/api/teach/my-classes'),
  teachMarkAttendance: (classId: string, bookingId: string, status: 'ATTENDED' | 'NO_SHOW') =>
    jsonFetch<{ booking: { id: string; status: string; attendanceMarkedAt: string | null } }>(
      `/api/teach/classes/${encodeURIComponent(classId)}/attendance`,
      { method: 'POST', body: JSON.stringify({ bookingId, status }) },
    ),
  adminTeachApplications: (opts: { status?: string; q?: string; page?: number } = {}) => {
    const p = new URLSearchParams()
    if (opts.status) p.set('status', opts.status)
    if (opts.q) p.set('q', opts.q)
    if (opts.page) p.set('page', String(opts.page))
    const qs = p.toString()
    return jsonFetch<AdminTeachApplicationsResponse>(`/api/admin/teach/applications${qs ? `?${qs}` : ''}`)
  },
  adminTeachReview: (id: string, body: { action: 'APPROVE' | 'REJECT'; note?: string }) =>
    jsonFetch<{ application: AdminTeachApplicationDTO }>(`/api/admin/teach/applications/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // ─── BEAN Live Classroom (Phase 5): realtime class delivery ───
  liveStatus: (classId: string) =>
    jsonFetch<LiveStatusResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/status`),
  liveStart: (classId: string) =>
    jsonFetch<LiveStartResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/start`, { method: 'POST', body: '{}' }),
  liveToken: (classId: string) =>
    jsonFetch<LiveTokenResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/token`, { method: 'POST', body: '{}' }),
  liveEnd: (classId: string) =>
    jsonFetch<LiveEndResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/end`, { method: 'POST', body: '{}' }),
  liveModerate: (classId: string, body: { action: 'MUTE_AUDIO' | 'REMOVE_PARTICIPANT'; identity: string; trackSid?: string; reason?: string }) =>
    jsonFetch<{ ok: boolean; action: string }>(`/api/teach/classes/${encodeURIComponent(classId)}/live/moderate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  liveAttendanceEvidence: (classId: string) =>
    jsonFetch<LiveAttendanceResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/attendance`),
  liveWhiteboard: (classId: string) =>
    jsonFetch<LiveWhiteboardResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/live/whiteboard`),
  liveSaveWhiteboard: (classId: string, snapshot: WBSnapshotDTO) =>
    jsonFetch<{ ok: boolean; version: number }>(`/api/teach/classes/${encodeURIComponent(classId)}/live/whiteboard`, {
      method: 'POST',
      body: JSON.stringify(snapshot),
    }),

  // ─── BEAN Classroom Intelligence (CI-1): teacher quality reports ───
  ciTeacherSummary: () => jsonFetch<CiTeacherSummaryResponse>('/api/teach/classroom-intelligence'),
  ciSetConsent: (granted: boolean) =>
    jsonFetch<{ consent: CiConsentDTO }>('/api/teach/classroom-intelligence', {
      method: 'POST',
      body: JSON.stringify({ granted }),
    }),
  ciClassEvaluation: (classId: string) =>
    jsonFetch<CiClassEvaluationResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/evaluation`),
  ciRequestEvaluation: (classId: string, teacherNotes?: string) =>
    jsonFetch<{ queued: boolean; jobId: string; alreadyQueued: boolean }>(
      `/api/teach/classes/${encodeURIComponent(classId)}/evaluation`,
      { method: 'POST', body: JSON.stringify(teacherNotes ? { teacherNotes } : {}) },
    ),
  ciStudentSummaries: () => jsonFetch<CiStudentSummariesResponse>('/api/learn/class-summaries'),

  // ─── BEAN Teacher Intelligence Studio (TIS-1): aggregate class evidence ───
  tisClassEvidence: (classSessionId: string) =>
    jsonFetch<TisClassEvidencePayload>(
      `/api/teach/class-evidence?classSessionId=${encodeURIComponent(classSessionId)}`,
    ),
  tisPlanAction: (body: Record<string, unknown>) =>
    jsonFetch<{ items: TisPlanItem[] }>('/api/teach/class-evidence/plan', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  tisConsentState: () =>
    jsonFetch<TisConsentState & { requiresSignIn: boolean }>('/api/learning/class-evidence-consent'),
  tisSetConsent: (grant: boolean) =>
    jsonFetch<TisConsentState & { requiresSignIn: boolean }>('/api/learning/class-evidence-consent', {
      method: 'POST',
      body: JSON.stringify({ grant }),
    }),

  // ─── Institution Intelligence (II-1): aggregate-only org/cohort views ─────
  organizationIntelligence: (id: string) =>
    jsonFetch<IiOrganizationPayload>(
      `/api/organizations/${encodeURIComponent(id)}/intelligence`,
    ),
  organizationCohortIntelligence: (orgId: string, groupId: string) =>
    jsonFetch<IiGroupPayload>(
      `/api/organizations/${encodeURIComponent(orgId)}/intelligence/groups/${encodeURIComponent(groupId)}`,
    ),
  iiConsentState: () =>
    jsonFetch<IiConsentState & { requiresSignIn?: boolean }>('/api/learning/institution-evidence-consent'),
  iiSetConsent: (grant: boolean) =>
    jsonFetch<IiConsentState & { requiresSignIn?: boolean }>('/api/learning/institution-evidence-consent', {
      method: 'POST',
      body: JSON.stringify({ grant }),
    }),
  ciTeacherTrends: () => jsonFetch<CiTeacherTrendsResponse>('/api/teach/classroom-intelligence/trends'),
  ciCreateDispute: (reportId: string, findings: { findingId: string; reason: string }[]) =>
    jsonFetch<{ dispute: { id: string; reportId: string; status: string; createdAt: string } }>(
      `/api/teach/classroom-intelligence/reports/${encodeURIComponent(reportId)}/dispute`,
      { method: 'POST', body: JSON.stringify({ findings }) },
    ),
  ciTeacherDisputes: () => jsonFetch<CiTeacherDisputesResponse>('/api/teach/classroom-intelligence/disputes'),
  ciReconsiderDispute: (id: string, note: string) =>
    jsonFetch<{ dispute: { id: string; status: string }; note: string }>(
      `/api/teach/classroom-intelligence/disputes/${encodeURIComponent(id)}/reconsider`,
      { method: 'POST', body: JSON.stringify({ note }) },
    ),

  // ─── BEAN Classroom Intelligence (CI-2E): administrator review ───
  adminCiDisputes: () => jsonFetch<CiAdminDisputesResponse>('/api/admin/classroom-intelligence/disputes'),
  adminCiDisputeAction: (
    id: string,
    payload: { action: 'ASSIGN' | 'UNDER_REVIEW' | 'RESOLVE' | 'DISMISS'; resolution?: 'UPHELD' | 'CORRECTED' | 'RETRACTED'; note?: string },
  ) =>
    jsonFetch<{ status: string; resolution: string | null }>(
      `/api/admin/classroom-intelligence/disputes/${encodeURIComponent(id)}/action`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  adminCiReport: (reportId: string) =>
    jsonFetch<CiAdminReportDTO>(`/api/admin/classroom-intelligence/reports/${encodeURIComponent(reportId)}`),

  // ─── BEAN Trust & Quality (Phase 6): reviews, complaints, appeals ───
  classReviews: (classId: string) =>
    jsonFetch<ClassReviewsResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/reviews`),
  createReview: (
    classId: string,
    body: { rating: number; title?: string; reviewText: string; showDisplayName?: boolean },
  ) =>
    jsonFetch<ReviewCreateResponse>(`/api/teach/classes/${encodeURIComponent(classId)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  editReview: (reviewId: string, patch: { rating?: number; title?: string | null; reviewText?: string; showDisplayName?: boolean }) =>
    jsonFetch<ReviewCreateResponse>(`/api/teach/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  respondToReview: (reviewId: string, responseText: string) =>
    jsonFetch<{ response: TeacherResponseDTO }>(`/api/teach/reviews/${encodeURIComponent(reviewId)}/response`, {
      method: 'POST',
      body: JSON.stringify({ responseText }),
    }),
  editReviewResponse: (reviewId: string, responseText: string) =>
    jsonFetch<{ response: TeacherResponseDTO }>(`/api/teach/reviews/${encodeURIComponent(reviewId)}/response`, {
      method: 'PATCH',
      body: JSON.stringify({ responseText }),
    }),
  flagReview: (reviewId: string, reason: string) =>
    jsonFetch<{ ok: boolean; status: string }>(`/api/teach/reviews/${encodeURIComponent(reviewId)}/flag`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  fileComplaint: (body: { category: string; classSessionId?: string; subject: string; description: string }) =>
    jsonFetch<{ complaint: { id: string; status: string; isSensitive: boolean } }>('/api/teach/complaints', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  myReports: () => jsonFetch<{ complaints: OwnComplaintDTO[] }>('/api/teach/complaints'),
  myAppeals: () => jsonFetch<{ appeals: OwnAppealDTO[] }>('/api/teach/appeals'),
  addComplaintInfo: (id: string, detail: string) =>
    jsonFetch<{ ok: boolean }>(`/api/teach/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ detail }),
    }),
  fileAppeal: (body: { targetType: string; targetId: string; reason: string }) =>
    jsonFetch<{ appeal: { id: string; status: string } }>('/api/teach/appeals', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  teacherTrust: () => jsonFetch<TeacherTrustSummaryResponse>('/api/teach/trust'),

  adminTrustOverview: () => jsonFetch<AdminTrustOverviewResponse>('/api/admin/trust/overview'),
  adminTrustReviews: (filter: 'flagged' | 'hidden' | 'published' | 'all' = 'flagged') =>
    jsonFetch<AdminTrustReviewsResponse>(`/api/admin/trust/reviews?filter=${filter}`),
  adminModerateReview: (reviewId: string, body: { action: 'KEEP_PUBLISHED' | 'HIDE' | 'RESTORE'; reason: string }) =>
    jsonFetch<{ ok: boolean; status: string }>(`/api/admin/trust/reviews/${encodeURIComponent(reviewId)}/moderate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminTrustComplaints: (opts: { status?: string; category?: string; severity?: string; q?: string; sensitive?: boolean } = {}) => {
    const p = new URLSearchParams()
    if (opts.status) p.set('status', opts.status)
    if (opts.category) p.set('category', opts.category)
    if (opts.severity) p.set('severity', opts.severity)
    if (opts.q) p.set('q', opts.q)
    if (opts.sensitive) p.set('sensitive', '1')
    const qs = p.toString()
    return jsonFetch<AdminTrustComplaintsResponse>(`/api/admin/trust/complaints${qs ? `?${qs}` : ''}`)
  },
  adminComplaintAction: (
    id: string,
    body: {
      action: 'ACKNOWLEDGE' | 'START_REVIEW' | 'REQUEST_INFO' | 'NOTE' | 'ASSIGN' | 'ESCALATE' | 'RESOLVE' | 'DISMISS'
      note?: string
      assignedAdminId?: string
    },
  ) =>
    jsonFetch<{ ok: boolean; status?: string; unchanged?: boolean }>(
      `/api/admin/trust/complaints/${encodeURIComponent(id)}/action`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminTrustTeachers: (q?: string) =>
    jsonFetch<AdminTrustTeachersResponse>(`/api/admin/trust/teachers${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  adminTrustAction: (teacherProfileId: string, body: { action: string; reason: string; endsAt?: string }) =>
    jsonFetch<{ ok: boolean; id: string; reinstated: number }>(
      `/api/admin/trust/teachers/${encodeURIComponent(teacherProfileId)}/actions`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminTrustAppeals: (status?: string) =>
    jsonFetch<AdminTrustAppealsResponse>(`/api/admin/trust/appeals${status ? `?status=${status}` : ''}`),
  adminAppealAction: (
    appealId: string,
    body: { action: 'ASSIGN' | 'DECIDE' | 'CLOSE_WITHOUT_DECISION'; reviewerId?: string; decision?: 'UPHELD' | 'OVERTURNED'; decisionNote?: string },
  ) =>
    jsonFetch<{ ok: boolean; decision?: string }>(
      `/api/admin/trust/appeals/${encodeURIComponent(appealId)}/action`,
      { method: 'POST', body: JSON.stringify(body) },
    ),

  // ─── Phase 7 — Institution workspace ───
  myOrganizations: () => jsonFetch<MyOrganizationsResponse>('/api/organizations'),
  createOrganization: (body: {
    name: string
    displayName?: string
    orgType: string
    description?: string
    website?: string
    publicContact?: string
    country?: string
    state?: string
    city?: string
    logoText?: string
  }) =>
    jsonFetch<{ organization: OwnOrganizationDTO }>('/api/organizations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  organizationDetail: (id: string) =>
    jsonFetch<OrganizationDetailResponse>(`/api/organizations/${encodeURIComponent(id)}`),
  updateOrganization: (id: string, body: Partial<{ displayName: string; description: string; website: string; publicContact: string; country: string; state: string; city: string; logoText: string }>) =>
    jsonFetch<{ organization: OwnOrganizationDTO }>(`/api/organizations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  submitOrganization: (id: string) =>
    jsonFetch<{ organization: OwnOrganizationDTO }>(`/api/organizations/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      body: '{}',
    }),
  organizationDashboard: (id: string) =>
    jsonFetch<OrgDashboardResponse>(`/api/organizations/${encodeURIComponent(id)}/dashboard`),
  organizationMembers: (id: string) =>
    jsonFetch<OrgMembersResponse>(`/api/organizations/${encodeURIComponent(id)}/members`),
  organizationMemberAction: (
    orgId: string,
    memberId: string,
    body: { action: 'APPROVE_OWNER' | 'APPOINT_ADMIN' | 'SET_ROLE' | 'SUSPEND' | 'REINSTATE' | 'REMOVE'; role?: string; note?: string },
  ) =>
    jsonFetch<{ member: MemberDTO }>(
      `/api/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(memberId)}`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  organizationInvitations: (id: string) =>
    jsonFetch<OrgInvitationsResponse>(`/api/organizations/${encodeURIComponent(id)}/invitations`),
  createInvitation: (
    id: string,
    body: { email?: string; intendedRole: string; ttlDays?: number; maxUses?: number },
  ) =>
    jsonFetch<{ invitation: InvitationDTO }>(`/api/organizations/${encodeURIComponent(id)}/invitations`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  acceptInvitation: (token: string) =>
    jsonFetch<InvitationAcceptResponse>('/api/organizations/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  organizationGroups: (id: string) =>
    jsonFetch<OrgGroupsResponse>(`/api/organizations/${encodeURIComponent(id)}/groups`),
  createOrganizationGroup: (
    id: string,
    body: { name: string; academicYear?: string; programmeLabel?: string; batchLabel?: string; sectionLabel?: string; trackLabel?: string; startsAt?: string; endsAt?: string; capacity?: number },
  ) =>
    jsonFetch<{ group: GroupDTO }>(`/api/organizations/${encodeURIComponent(id)}/groups`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  enrollMember: (orgId: string, groupId: string, membershipId: string) =>
    jsonFetch<{ ok: boolean; enrollmentId: string }>(
      `/api/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/enrollments`,
      { method: 'POST', body: JSON.stringify({ membershipId }) },
    ),
  leaveGroup: (orgId: string, groupId: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/enrollments`,
      { method: 'DELETE' },
    ),
  removeGroupMember: (orgId: string, groupId: string, membershipId: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/enrollments`,
      { method: 'DELETE', body: JSON.stringify({ membershipId }) },
    ),
  organizationGroup: (orgId: string, groupId: string) =>
    jsonFetch<GroupDetailDTO>(
      `/api/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}`,
    ),
  updateOrganizationGroup: (orgId: string, groupId: string, body: OrgGroupUpdateInput) =>
    jsonFetch<{ group: GroupDTO }>(
      `/api/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  organizationClasses: (id: string) =>
    jsonFetch<OrgClassesResponse>(`/api/organizations/${encodeURIComponent(id)}/classes`),
  organizationAssignments: (id: string) =>
    jsonFetch<OrgAssignmentsResponse>(`/api/organizations/${encodeURIComponent(id)}/assignments`),
  createAssignment: (
    id: string,
    body: { groupId: string; title: string; instructions?: string; subjectLabel?: string; submissionType?: string; dueAt?: string; maxScore?: number; publish?: boolean },
  ) =>
    jsonFetch<{ assignment: AssignmentDTO }>(`/api/organizations/${encodeURIComponent(id)}/assignments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  assignmentDetail: (assignmentId: string) =>
    jsonFetch<AssignmentDetailResponse>(`/api/organizations/assignments/${encodeURIComponent(assignmentId)}`),
  submitAssignment: (
    assignmentId: string,
    body: { responseText?: string; externalLink?: string; submit?: boolean },
  ) =>
    jsonFetch<{ submission: { id: string; status: string; submittedAt: string | null } }>(
      `/api/organizations/assignments/${encodeURIComponent(assignmentId)}/submissions`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  gradeSubmission: (
    assignmentId: string,
    submissionId: string,
    body: { gradeValue?: string; teacherFeedback?: string; markReturned?: boolean },
  ) =>
    jsonFetch<{ submission: { id: string; status: string; gradedAt: string | null } }>(
      `/api/organizations/assignments/${encodeURIComponent(assignmentId)}/submissions/${encodeURIComponent(submissionId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  organizationAnnouncements: (id: string) =>
    jsonFetch<OrgAnnouncementsResponse>(`/api/organizations/${encodeURIComponent(id)}/announcements`),
  createAnnouncement: (id: string, body: { groupId?: string; title: string; body: string; expiresAt?: string; status?: 'DRAFT' | 'PUBLISHED' }) =>
    jsonFetch<{ announcement: AnnouncementDTO }>(`/api/organizations/${encodeURIComponent(id)}/announcements`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  organizationResources: (id: string) =>
    jsonFetch<OrgResourcesResponse>(`/api/organizations/${encodeURIComponent(id)}/resources`),
  createResource: (id: string, body: { groupId?: string; title: string; description?: string; url: string }) =>
    jsonFetch<{ resource: OrgResourceDTO }>(`/api/organizations/${encodeURIComponent(id)}/resources`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAssignment: (assignmentId: string, body: OrgAssignmentUpdateInput) =>
    jsonFetch<{ assignment: AssignmentDTO }>(
      `/api/organizations/assignments/${encodeURIComponent(assignmentId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  updateResource: (orgId: string, resourceId: string, body: OrgResourceUpdateInput) =>
    jsonFetch<{ resource: OrgResourceDTO }>(
      `/api/organizations/${encodeURIComponent(orgId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  deleteResource: (orgId: string, resourceId: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/organizations/${encodeURIComponent(orgId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: 'DELETE' },
    ),
  updateAnnouncement: (orgId: string, announcementId: string, body: OrgAnnouncementUpdateInput) =>
    jsonFetch<{ announcement: AnnouncementDTO }>(
      `/api/organizations/${encodeURIComponent(orgId)}/announcements/${encodeURIComponent(announcementId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),

  // ─── Phase 7 — Career portfolio & employer exchange ───
  careerProfile: () => jsonFetch<CareerProfileResponse>('/api/career/profile'),
  saveCareerProfile: (body: Partial<{ headline: string; summary: string; preferredRoleTypes: string[]; preferredSkills: string[]; preferredLocations: string[]; workModes: string[]; publicSlug: string | null; visibility: string }>) =>
    jsonFetch<{ profile: CareerProfileClientDTO }>('/api/career/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  careerSkills: () => jsonFetch<{ skills: CareerSkillClientDTO[] }>('/api/career/skills'),
  addCareerSkill: (body: { skillName: string; proficiency?: string; description?: string }) =>
    jsonFetch<{ skill: CareerSkillClientDTO }>('/api/career/skills', { method: 'POST', body: JSON.stringify(body) }),
  updateCareerSkill: (id: string, body: { skillName?: string; proficiency?: string; description?: string; position?: number }) =>
    jsonFetch<{ skill: CareerSkillClientDTO }>(`/api/career/skills/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCareerSkill: (id: string) =>
    jsonFetch<{ ok: boolean }>(`/api/career/skills/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  careerProjects: () => jsonFetch<{ projects: CareerProjectClientDTO[] }>('/api/career/projects'),
  addCareerProject: (body: { title: string; description?: string; category?: string; skillsUsed?: string[]; projectUrl?: string; startsAt?: string; endsAt?: string; visibility?: string }) =>
    jsonFetch<{ project: CareerProjectClientDTO }>('/api/career/projects', { method: 'POST', body: JSON.stringify(body) }),
  updateCareerProject: (id: string, body: Partial<{ title: string; description: string; category: string; skillsUsed: string[]; projectUrl: string; visibility: string; status: string }>) =>
    jsonFetch<{ project: CareerProjectClientDTO }>(`/api/career/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCareerProject: (id: string) =>
    jsonFetch<{ ok: boolean }>(`/api/career/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  careerCredentials: () => jsonFetch<{ credentials: CareerCredentialClientDTO[] }>('/api/career/credentials'),
  shareCredential: (id: string, portfolioShared: boolean) =>
    jsonFetch<{ credential: { id: string; portfolioShared: boolean; status: string } }>(`/api/career/credentials/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ portfolioShared }) }),
  // Phase 7 (institution/career branch): client helpers for routes main lacked —
  // invitation revocation and credential issue/revoke (routes preserved by this merge).
  revokeInvitation: (orgId: string, invitationId: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/organizations/${encodeURIComponent(orgId)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
      { method: 'POST', body: '{}' },
    ),
  issueCredential: (body: { organizationId: string; studentId: string; credentialName: string; credentialDescription?: string; issuedDate: string; expiryDate?: string | null; credentialReference?: string }) =>
    jsonFetch<{ credential: CareerCredentialClientDTO }>('/api/career/credentials/issue', { method: 'POST', body: JSON.stringify(body) }),
  revokeCredential: (credentialId: string, body: { reason: string }) =>
    jsonFetch<{ credential: { id: string; status: string; revokedAt: string | null } }>(`/api/career/credentials/${encodeURIComponent(credentialId)}/revoke`, { method: 'POST', body: JSON.stringify(body) }),
  careerEligibility: () => jsonFetch<{ eligibility: CareerEligibilityClientDTO }>('/api/career/eligibility'),
  requestEligibilityReview: () =>
    jsonFetch<{ eligibility: CareerEligibilityClientDTO }>('/api/career/eligibility', { method: 'POST', body: JSON.stringify({ acknowledge: true }) }),
  browseOpportunities: (params: { q?: string; type?: string; workMode?: string; location?: string; skill?: string; employer?: string; deadlineBefore?: string; deadlineAfter?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams()
    if (params.q) qs.set('q', params.q)
    if (params.type) qs.set('type', params.type)
    if (params.workMode) qs.set('workMode', params.workMode)
    if (params.location) qs.set('location', params.location)
    if (params.skill) qs.set('skill', params.skill)
    if (params.employer) qs.set('employer', params.employer)
    if (params.deadlineBefore) qs.set('deadlineBefore', params.deadlineBefore)
    if (params.deadlineAfter) qs.set('deadlineAfter', params.deadlineAfter)
    if (params.page) qs.set('page', String(params.page))
    if (params.pageSize) qs.set('pageSize', String(params.pageSize))
    const query = qs.toString()
    return jsonFetch<OpportunitiesBrowseResponse>(`/api/career/opportunities${query ? `?${query}` : ''}`)
  },
  opportunityDetail: (id: string) =>
    jsonFetch<{ opportunity: PublicOpportunityClientDTO }>(`/api/career/opportunities/${encodeURIComponent(id)}`),
  applyToOpportunity: (id: string, body: { snapshot: Record<string, unknown>; contactSharingConsent: boolean }) =>
    jsonFetch<{ application: { id: string; status: string; submittedAt: string } }>(`/api/career/opportunities/${encodeURIComponent(id)}/apply`, { method: 'POST', body: JSON.stringify(body) }),
  myApplications: (status?: string) =>
    jsonFetch<MyApplicationsResponse>(status && status !== 'ALL' ? `/api/career/my-applications?status=${encodeURIComponent(status)}` : '/api/career/my-applications'),
  applicationDetail: (applicationId: string) =>
    jsonFetch<ApplicationDetailResponse>(`/api/career/applications/${encodeURIComponent(applicationId)}`),
  withdrawApplication: (id: string) =>
    jsonFetch<{ application: { id: string; status: string } }>(`/api/career/applications/${encodeURIComponent(id)}/withdraw`, { method: 'PATCH', body: '{}' }),
  fileCareerReport: (body: { targetType: string; targetId: string; category: string; subject: string; description: string }) =>
    jsonFetch<{ report: { id: string; status: string } }>('/api/career/reports', { method: 'POST', body: JSON.stringify(body) }),
  myCareerReports: () => jsonFetch<{ reports: OwnSafetyReportDTO[] }>('/api/career/reports'),
  employerOpportunities: (organizationId: string, opts: { status?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams({ organizationId })
    if (opts.status && opts.status !== 'ALL') qs.set('status', opts.status)
    if (opts.page) qs.set('page', String(opts.page))
    if (opts.pageSize) qs.set('pageSize', String(opts.pageSize))
    return jsonFetch<EmployerOpportunitiesResponse>(`/api/career/employer/opportunities?${qs.toString()}`)
  },
  createEmployerOpportunity: (body: Record<string, unknown> & { organizationId: string }) =>
    jsonFetch<{ opportunity: PublicOpportunityClientDTO }>('/api/career/employer/opportunities', { method: 'POST', body: JSON.stringify(body) }),
  updateEmployerOpportunity: (id: string, body: Record<string, unknown>) =>
    jsonFetch<{ opportunity: PublicOpportunityClientDTO }>(`/api/career/employer/opportunities/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  employerApplicants: (opportunityId: string, opts: { status?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams()
    if (opts.status && opts.status !== 'ALL') qs.set('status', opts.status)
    if (opts.page) qs.set('page', String(opts.page))
    if (opts.pageSize) qs.set('pageSize', String(opts.pageSize))
    const query = qs.toString()
    return jsonFetch<EmployerApplicantsResponse>(`/api/career/employer/opportunities/${encodeURIComponent(opportunityId)}/applications${query ? `?${query}` : ''}`)
  },
  employerApplicationStatus: (applicationId: string, body: { status: string; candidateVisibleStatusNote?: string; employerNotes?: string }) =>
    jsonFetch<{ application: { id: string; status: string; candidateVisibleStatusNote: string | null } }>(`/api/career/employer/applications/${encodeURIComponent(applicationId)}/status`, { method: 'PATCH', body: JSON.stringify(body) }),
  searchCandidates: (organizationId: string, params: { q?: string; skill?: string; roleType?: string; location?: string; page?: number }) => {
    const qs = new URLSearchParams({ organizationId })
    if (params.q) qs.set('q', params.q)
    if (params.skill) qs.set('skill', params.skill)
    if (params.roleType) qs.set('roleType', params.roleType)
    if (params.location) qs.set('location', params.location)
    if (params.page) qs.set('page', String(params.page))
    return jsonFetch<CandidateSearchResponse>(`/api/career/employer/candidates?${qs.toString()}`)
  },
  adminOrganizations: (status?: string) =>
    jsonFetch<AdminOrganizationsResponse>(`/api/admin/organizations${status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '?status=ALL'}`),
  adminOrganizationDecision: (orgId: string, body: { action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE'; reason?: string }) =>
    jsonFetch<{ organization: PublicOrganizationDTO }>(`/api/admin/organizations/${encodeURIComponent(orgId)}/verification`, { method: 'POST', body: JSON.stringify(body) }),
  adminOrganizationAudit: (orgId: string) =>
    jsonFetch<AdminOrganizationAuditResponse>(`/api/admin/organizations/${encodeURIComponent(orgId)}/audit`),
  adminCareerOpportunities: (status?: string) =>
    jsonFetch<{ opportunities: PublicOpportunityClientDTO[]; total: number }>(`/api/admin/career/opportunities${status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '?status=ALL'}`),
  adminOpportunityModeration: (id: string, body: { action: 'APPROVE' | 'REJECT' | 'PAUSE' | 'CLOSE' | 'RESUME'; reason?: string }) =>
    jsonFetch<{ opportunity: PublicOpportunityClientDTO }>(`/api/admin/career/opportunities/${encodeURIComponent(id)}/moderation`, { method: 'POST', body: JSON.stringify(body) }),
  adminCareerReports: (status?: string) =>
    jsonFetch<AdminCareerReportsResponse>(`/api/admin/career/reports${status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '?status=ALL'}`),
  adminCareerReportAction: (id: string, body: { action: 'ACKNOWLEDGE' | 'INVESTIGATE' | 'RESOLVE' | 'DISMISS' | 'PAUSE_OPPORTUNITY'; note?: string }) =>
    jsonFetch<{ report: { id: string; status: string }; opportunityPaused?: boolean }>(`/api/admin/career/reports/${encodeURIComponent(id)}/action`, { method: 'POST', body: JSON.stringify(body) }),
  adminEligibility: (status?: string) =>
    jsonFetch<AdminEligibilityResponse>(`/api/admin/career/eligibility${status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '?status=ALL'}`),
  adminEligibilityDecision: (id: string, body: { decision: 'APPROVE' | 'DENY'; reason?: string }) =>
    jsonFetch<{ eligibility: { status: string } }>(`/api/admin/career/eligibility/${encodeURIComponent(id)}/decision`, { method: 'POST', body: JSON.stringify(body) }),

  // ─── Riishe Deep Research (Phase 3A) ──────────────────────────────────────
  researchStart: (body: ResearchInputDTO & { guestId: string }) =>
    jsonFetch<{ sessionId: string }>('/api/riishe/research', { method: 'POST', body: JSON.stringify(body) }),
  researchSessions: (guestId: string) => jsonFetch<ResearchSessionListResponse>(`/api/riishe/research?guestId=${encodeURIComponent(guestId)}`),
  researchSession: (id: string, guestId: string) =>
    jsonFetch<ResearchSessionDetailDTO>(`/api/riishe/research/${encodeURIComponent(id)}?guestId=${encodeURIComponent(guestId)}`),
  researchDelete: (id: string, guestId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/riishe/research/${encodeURIComponent(id)}?guestId=${encodeURIComponent(guestId)}`, { method: 'DELETE' }),
  researchFollowUps: (id: string, guestId: string) =>
    jsonFetch<{ turns: ResearchFollowUpTurnDTO[] }>(`/api/riishe/research/${encodeURIComponent(id)}/followup?guestId=${encodeURIComponent(guestId)}`),
  researchFollowUp: (id: string, body: { guestId: string; content: string }) =>
    jsonFetch<{ reply: string; turnId: string; grounding: string; sources: RiisheChatSourceDTO[] }>(`/api/riishe/research/${encodeURIComponent(id)}/followup`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  pyqCandidates: (params: { status?: string; year?: number; q?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams()
    if (params.status) p.set('status', params.status)
    if (params.year) p.set('year', String(params.year))
    if (params.q) p.set('q', params.q)
    if (params.limit) p.set('limit', String(params.limit))
    if (params.offset) p.set('offset', String(params.offset))
    const qs = p.toString()
    return jsonFetch<PyqCandidatesResponse>(`/api/pyq/candidates${qs ? `?${qs}` : ''}`)
  },
  pyqCandidatePromote: (id: string, body: { text?: string; options?: string[]; correctIndex?: number; explanation?: string; difficulty?: string; language?: string; year?: number; examSlug?: string; stageId?: string; subjectId?: string; topicId?: string }) =>
    jsonFetch<{ questionId: string; batchId: string }>(`/api/pyq/candidates/${encodeURIComponent(id)}/promote`, { method: 'POST', body: JSON.stringify(body) }),
  pyqCandidateDiscard: (id: string, body: { guestId?: string } = {}) =>
    jsonFetch<{ ok: boolean }>(`/api/pyq/candidates/${encodeURIComponent(id)}/discard`, { method: 'POST', body: JSON.stringify(body) }),

  // ─── Personal Learning Intelligence (Phase 3B) ──────────────────────────
  learningOverview: (guestId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<LearningOverviewDTO>(`/api/learning/overview?${qs.toString()}`)
  },
  learningMastery: (guestId: string) =>
    jsonFetch<{ topics: TopicMasteryDTO[]; legend: Record<string, string> }>(`/api/learning/mastery?guestId=${encodeURIComponent(guestId)}`),
  learningPlan: (guestId: string, date?: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (date) qs.set('date', date)
    if (tz) qs.set('tz', tz)
    return jsonFetch<DayPlanDTO>(`/api/learning/plan?${qs.toString()}`)
  },
  regenerateLearningPlan: (guestId: string, tz?: string) =>
    jsonFetch<DayPlanDTO>('/api/learning/plan', { method: 'POST', body: JSON.stringify(tz ? { guestId, tz } : { guestId }) }),
  updatePlanTask: (
    id: string,
    body: { guestId: string; action: 'COMPLETE' | 'SKIP' | 'DEFER' | 'RESCHEDULE' | 'RESIZE'; date?: string; minutes?: number },
  ) => jsonFetch<{ task: PlanTaskDTO }>(`/api/learning/plan/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  learningRevision: (guestId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<RevisionResponseDTO>(`/api/learning/revision?${qs.toString()}`)
  },
  learningMistakes: (guestId: string, opts: { topicId?: string; limit?: number } = {}) => {
    const p = new URLSearchParams({ guestId })
    if (opts.topicId) p.set('topicId', opts.topicId)
    if (opts.limit) p.set('limit', String(opts.limit))
    return jsonFetch<MistakesResponseDTO>(`/api/learning/mistakes?${p.toString()}`)
  },
  updateMistake: (
    id: string,
    body: { guestId: string; studentTag?: 'CONCEPT' | 'FACT' | 'FORMULA' | 'MISREAD' | null; note?: string | null },
  ) => jsonFetch<{ mistake: MistakeItemDTO }>(`/api/learning/mistakes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  learningActions: (guestId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<ActionsResponseDTO>(`/api/learning/actions?${qs.toString()}`)
  },
  decideLearningAction: (body: { guestId: string; actionKey: string; decision: 'DISMISS' | 'SNOOZE' | 'COMPLETE'; snoozeDays?: number }) =>
    jsonFetch<{ ok: true }>('/api/learning/actions', { method: 'POST', body: JSON.stringify(body) }),
  startDiagnostic: (guestId: string, scope: { scopeType: DiagnosticScopeType; scopeId: string }) =>
    jsonFetch<{ attemptId: string; resumed: boolean; count: number }>('/api/learning/diagnostic', {
      method: 'POST',
      body: JSON.stringify({ guestId, scopeType: scope.scopeType, scopeId: scope.scopeId }),
    }),
  // ─── Learning Intelligence Graph (LEARNING-INTELLIGENCE-FOUNDATION-1) ────
  learningGraph: (guestId: string, opts: { domain?: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = {}) => {
    const qs = new URLSearchParams({ guestId })
    if (opts.domain) qs.set('domain', opts.domain)
    if (opts.examSlug) qs.set('examSlug', opts.examSlug)
    if (opts.courseSlug) qs.set('courseSlug', opts.courseSlug)
    if (opts.tz) qs.set('tz', opts.tz)
    return jsonFetch<{ map: DomainMapDTO }>(`/api/learning/graph?${qs.toString()}`)
  },
  learningGraphTopic: (guestId: string, nodeId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ detail: GraphTopicDetailDTO }>(`/api/learning/graph/topic/${encodeURIComponent(nodeId)}?${qs.toString()}`)
  },
  // ─── Learning Digital Twin (LEARNING-DIGITAL-TWIN-1) ──────────────────────
  learningTwin: (guestId: string, opts: { domain?: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = {}) => {
    const qs = new URLSearchParams({ guestId })
    if (opts.domain) qs.set('domain', opts.domain)
    if (opts.examSlug) qs.set('examSlug', opts.examSlug)
    if (opts.courseSlug) qs.set('courseSlug', opts.courseSlug)
    if (opts.tz) qs.set('tz', opts.tz)
    return jsonFetch<LearningTwinResponseDTO>(`/api/learning/twin?${qs.toString()}`)
  },
  // ─── Coordinated AI Education Workforce (CAEW-1) ─────────────────────────
  workforceStudyReviewList: (guestId: string) =>
    jsonFetch<StudyReviewListDTO>(`/api/learning/workforce/study-review?guestId=${encodeURIComponent(guestId)}`),
  workforceStudyReviewRun: (
    body: { guestId: string; domain: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string },
  ) =>
    jsonFetch<StudyReviewResponseDTO>('/api/learning/workforce/study-review', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  // ─── BEAN FuturePath (BEAN-FUTUREPATH-1) ──────────────────────────────────
  futurePathList: (guestId: string) =>
    jsonFetch<{ goals: FuturePathGoalSummaryDTO[]; truncated: boolean }>(`/api/learning/futurepath?guestId=${encodeURIComponent(guestId)}`),
  futurePathCreate: (
    guestId: string,
    body: { title: string; motivation?: string | null; outcomeNote?: string | null; targetDate?: string | null; domain?: 'EXAM' | 'ACADEMIC' | null; scopeKey?: string | null },
  ) => jsonFetch<{ goalId: string }>(`/api/learning/futurepath?guestId=${encodeURIComponent(guestId)}`, { method: 'POST', body: JSON.stringify({ guestId, ...body }) }),
  futurePathDetail: (guestId: string, goalId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ detail: FuturePathGoalDetailDTO }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}?${qs.toString()}`)
  },
  futurePathUpdate: (
    guestId: string,
    goalId: string,
    body: { title?: string; motivation?: string | null; outcomeNote?: string | null; targetDate?: string | null; status?: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED' },
  ) => jsonFetch<{ ok: boolean }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}?guestId=${encodeURIComponent(guestId)}`, { method: 'PATCH', body: JSON.stringify({ guestId, ...body }) }),
  futurePathDelete: (guestId: string, goalId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}?guestId=${encodeURIComponent(guestId)}`, { method: 'DELETE' }),
  futurePathAddRequirement: (guestId: string, goalId: string, nodeId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ ok: boolean; requirementId: string }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}/requirements?${qs.toString()}`, { method: 'POST', body: JSON.stringify({ guestId, nodeId }) })
  },
  futurePathRemoveRequirement: (guestId: string, goalId: string, requirementId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId, requirementId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ ok: boolean }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}/requirements?${qs.toString()}`, { method: 'DELETE' })
  },
  futurePathRecompute: (guestId: string, goalId: string, tz?: string) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ trajectory: FuturePathTrajectoryDTO | null; reproduced: boolean }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}/trajectory?${qs.toString()}`, { method: 'POST' })
  },
  futurePathStepControl: (
    guestId: string,
    goalId: string,
    body: { action: 'DISMISS' | 'RESTORE' | 'MOVE'; stepKey: string; position?: number },
    tz?: string,
  ) => {
    const qs = new URLSearchParams({ guestId })
    if (tz) qs.set('tz', tz)
    return jsonFetch<{ trajectory: FuturePathTrajectoryDTO }>(`/api/learning/futurepath/${encodeURIComponent(goalId)}/trajectory/steps?${qs.toString()}`, { method: 'PATCH', body: JSON.stringify({ guestId, ...body }) })
  },
  // ─── Learning proofs (PROOF-OF-MASTERY-AND-ABILITY-1) ──────────────────
  learningProofs: (guestId: string, opts: { domain?: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = {}) => {
    const qs = new URLSearchParams({ guestId })
    if (opts.domain) qs.set('domain', opts.domain)
    if (opts.examSlug) qs.set('examSlug', opts.examSlug)
    if (opts.courseSlug) qs.set('courseSlug', opts.courseSlug)
    if (opts.tz) qs.set('tz', opts.tz)
    return jsonFetch<LearningProofsResponseDTO>(`/api/learning/proofs?${qs.toString()}`)
  },
  issueLearningProof: (guestId: string, body: { domain: 'EXAM' | 'ACADEMIC'; nodeId: string; kind: string }) =>
    jsonFetch<{ proof: ProofRecordDTO }>('/api/learning/proofs', {
      method: 'POST',
      body: JSON.stringify({ guestId, ...body }),
    }),
  revokeLearningProof: (guestId: string, proofId: string) =>
    jsonFetch<{ proof: ProofRecordDTO }>(`/api/learning/proofs/${encodeURIComponent(proofId)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),
  shareLearningProof: (guestId: string, proofId: string, enable: boolean) =>
    jsonFetch<{ proof: ProofRecordDTO; verificationUrl: string | null }>(`/api/learning/proofs/${encodeURIComponent(proofId)}/share`, {
      method: 'POST',
      body: JSON.stringify({ guestId, enable }),
    }),
  learningProofArtifact: (guestId: string, proofId: string) => {
    const qs = new URLSearchParams({ guestId })
    return jsonFetch<ProofArtifactDTO>(`/api/learning/proofs/${encodeURIComponent(proofId)}/artifact?${qs.toString()}`)
  },
  // ─── Portable Learning Passport (PORTABLE-LEARNING-PASSPORT-1) ─────────────
  learningPassport: (guestId: string) =>
    jsonFetch<PassportOwnerViewDTO>(`/api/learning/passport?guestId=${encodeURIComponent(guestId)}`),
  learningPassportArtifact: (guestId: string) =>
    jsonFetch<PassportArtifactDTO>(`/api/learning/passport/download?guestId=${encodeURIComponent(guestId)}`),
  shareLearningPassport: (guestId: string, enable: boolean) =>
    jsonFetch<{ shared: boolean; sharedAt: string | null; verificationUrl: string | null }>('/api/learning/passport/share', {
      method: 'POST',
      body: JSON.stringify({ guestId, enable }),
    }),
  // ─── RIISHE Personal Learning Intelligence — document mappings ──────────
  documentMappings: (guestId: string, opts: { domain?: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = {}) => {
    const qs = new URLSearchParams({ guestId })
    if (opts.domain) qs.set('domain', opts.domain)
    if (opts.examSlug) qs.set('examSlug', opts.examSlug)
    if (opts.courseSlug) qs.set('courseSlug', opts.courseSlug)
    if (opts.tz) qs.set('tz', opts.tz)
    return jsonFetch<DocumentMappingsResponseDTO>(`/api/learning/documents/mappings?${qs.toString()}`)
  },
  documentMappingsForDocument: (guestId: string, documentId: string) => {
    const qs = new URLSearchParams({ guestId, documentId })
    return jsonFetch<DocumentMappingsForDocumentResponseDTO>(`/api/learning/documents/mappings?${qs.toString()}`)
  },
  createDocumentMapping: (guestId: string, body: { documentId: string; nodeId: string; evidenceKind: 'PAGE' | 'SECTION' | 'TOPIC_LABEL' | 'DOCUMENT'; pages?: number[]; locator?: string; note?: string }) =>
    jsonFetch<{ mapping: DocumentMappingDTO }>('/api/learning/documents/mappings', {
      method: 'POST',
      body: JSON.stringify({ guestId, ...body }),
    }),
  suggestDocumentMappings: (guestId: string, documentId: string, domain?: 'EXAM' | 'ACADEMIC') =>
    jsonFetch<SuggestDocumentMappingsResponseDTO>('/api/learning/documents/mappings/suggest', {
      method: 'POST',
      body: JSON.stringify({ guestId, documentId, domain }),
    }),
  confirmDocumentMapping: (guestId: string, mappingId: string) =>
    jsonFetch<{ mapping: DocumentMappingDTO }>(`/api/learning/documents/mappings/${encodeURIComponent(mappingId)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),
  rejectDocumentMapping: (guestId: string, mappingId: string, reason?: string) =>
    jsonFetch<{ mapping: DocumentMappingDTO }>(`/api/learning/documents/mappings/${encodeURIComponent(mappingId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ guestId, reason }),
    }),
  revokeDocumentMapping: (guestId: string, mappingId: string, reason?: string) =>
    jsonFetch<{ mapping: DocumentMappingDTO }>(`/api/learning/documents/mappings/${encodeURIComponent(mappingId)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ guestId, reason }),
    }),
  remapDocumentMapping: (guestId: string, mappingId: string, body: { nodeId: string; evidenceKind: 'PAGE' | 'SECTION' | 'TOPIC_LABEL' | 'DOCUMENT'; pages?: number[]; locator?: string; note?: string }) =>
    jsonFetch<{ mapping: DocumentMappingDTO }>(`/api/learning/documents/mappings/${encodeURIComponent(mappingId)}/remap`, {
      method: 'POST',
      body: JSON.stringify({ guestId, ...body }),
    }),

  // ─── Simulation Universe (SIMULATION-UNIVERSE-1) ─────────────────────────
  simulationsList: () =>
    jsonFetch<{ scenarios: import('./simulation/dto').ScenarioSummaryDTO[] }>('/api/simulations'),

  simulationDetail: (scenarioId: string) =>
    jsonFetch<ScenarioDetailDTO>(`/api/simulations/${encodeURIComponent(scenarioId)}`),

  simulationBeginRun: (scenarioId: string, guestId: string) =>
    jsonFetch<ScenarioRunBeginDTO>(`/api/simulations/${encodeURIComponent(scenarioId)}/runs`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),

  simulationRuns: (guestId: string) =>
    jsonFetch<ScenarioRunListDTO>(`/api/simulations/runs?guestId=${encodeURIComponent(guestId)}`),

  simulationRunState: (runId: string, guestId: string) =>
    jsonFetch<{ state: ScenarioRunStateDTO; scenarioTitle: string }>(
      `/api/simulations/runs/${encodeURIComponent(runId)}?guestId=${encodeURIComponent(guestId)}`,
    ),

  simulationRecordDecision: (runId: string, guestId: string, decisionId: string, optionId: string) =>
    jsonFetch<DecisionCommittedDTO>(`/api/simulations/runs/${encodeURIComponent(runId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ guestId, decisionId, optionId }),
    }),

  simulationSubmitRun: (runId: string, guestId: string) =>
    jsonFetch<{ outcome: ScenarioOutcomeDTO; duplicate: boolean }>(
      `/api/simulations/runs/${encodeURIComponent(runId)}/submit`,
      { method: 'POST', body: JSON.stringify({ guestId }) },
    ),

  simulationRunResult: (runId: string, guestId: string) =>
    jsonFetch<ScenarioOutcomeDTO>(
      `/api/simulations/runs/${encodeURIComponent(runId)}/result?guestId=${encodeURIComponent(guestId)}`,
    ),

  simulationAbandonRun: (runId: string, guestId: string) =>
    jsonFetch<{ abandoned: true }>(`/api/simulations/runs/${encodeURIComponent(runId)}/abandon`, {
      method: 'POST',
      body: JSON.stringify({ guestId }),
    }),

  // ─── Education Research Intelligence (ERI-1): governed research workflow ──
  researchConsentState: () =>
    jsonFetch<ResearchConsentState & { requiresSignIn: boolean }>('/api/learning/research-consent'),
  researchSetConsent: (grant: boolean) =>
    jsonFetch<ResearchConsentState & { requiresSignIn: boolean }>('/api/learning/research-consent', {
      method: 'POST',
      body: JSON.stringify({ grant }),
    }),
  researchQuestions: () =>
    jsonFetch<ResearchQuestionsPayload & { questions: ResearchQuestionCatalogueEntry[] }>('/api/research/questions'),
  researchInsights: (questionId: string) =>
    jsonFetch<ResearchInsightsPayload>(
      `/api/research/insights?questionId=${encodeURIComponent(questionId)}`,
    ),
}
