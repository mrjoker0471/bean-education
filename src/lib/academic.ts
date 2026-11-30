// ─── ACADEMIC-CATALOG-1 — pure academic contracts (server + client safe) ─────
// Pure module (no server or React imports) mirroring the discipline of
// `exam-lock.ts` and `pyq.ts`: every rule the academic routes and UI enforce is
// defined here once so tests can prove the full authorization/validation
// matrix without a database.
//
// Design reference: docs/ACADEMIC-CATALOG-1-DESIGN.md.
//   • Academic questions never enter the government bank — Question.examId
//     stays a hard foreign key and no synthetic Exam rows are created.
//   • Imported academic questions land UNVERIFIED and stay invisible to
//     practice until a human curator verifies them. REJECTED rows never
//     return. AI-generated rows can never be verified by an AI — the only
//     writer of VERIFIED is the human curator review route.

/** The only verification statuses an academic question may carry. */
export const ACADEMIC_VERIFICATION_STATUSES = ['UNVERIFIED', 'VERIFIED', 'REJECTED'] as const
export type AcademicVerificationStatus = (typeof ACADEMIC_VERIFICATION_STATUSES)[number]

/** The only source types an academic question may carry. */
export const ACADEMIC_SOURCE_TYPES = ['ORIGINAL', 'AI_GENERATED', 'IMPORTED'] as const
export type AcademicSourceType = (typeof ACADEMIC_SOURCE_TYPES)[number]

/** The only visibility levels a course may carry. */
export const ACADEMIC_VISIBILITIES = ['PRIVATE', 'ORG', 'PUBLIC'] as const
export type AcademicVisibility = (typeof ACADEMIC_VISIBILITIES)[number]

/** The only publication statuses a course may carry. */
export const ACADEMIC_PUBLICATION_STATUSES = ['DRAFT', 'PUBLISHED'] as const
export type AcademicPublicationStatus = (typeof ACADEMIC_PUBLICATION_STATUSES)[number]

/** Practice draws only from verified academic questions — the academic twin of
 *  the government bank's SELECTABLE_QUESTION gate. */
export const ACADEMIC_SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' } as const

/** Academic paper practice timing marker (the paper's own authoritative time). */
export const ACADEMIC_OFFICIAL_PAPER_TIMING_MODE = 'OFFICIAL_PAPER'

/** Years academic imports may reference — mirrors PYQ_YEAR_MIN/MAX. */
export const ACADEMIC_YEAR_MIN = 1990
export const ACADEMIC_YEAR_MAX = 2035

/** Bounds that keep every academic entity honest and bounded. */
export const ACADEMIC_LIMITS = {
  slugMax: 120,
  titleMin: 3,
  titleMax: 200,
  codeMax: 60,
  programmeMax: 200,
  descriptionMax: 2000,
  languageMax: 60,
  semesterNumberMin: 1,
  semesterNumberMax: 12,
  creditsMax: 30,
  durationMinMin: 5,
  durationMinMax: 300,
  totalQuestionsMin: 1,
  totalQuestionsMax: 500,
  unitTitleMin: 2,
  topicTitleMin: 2,
  itemTextMin: 8,
  itemTextMax: 2000,
  optionMin: 2,
  optionMax: 6,
  optionTextMax: 500,
  explanationMax: 2000,
  itemsMaxPerImport: 500,
  reviewNoteMin: 10,
  reviewNoteMax: 400,
  sourceRefMax: 500,
} as const

/** Human roles allowed to import/review academic questions and publish courses. */
export const ACADEMIC_CURATOR_ACTIONS = ['COURSE_CREATED', 'SEMESTER_CREATED', 'PAPER_CREATED', 'STRUCTURE_CREATED', 'COURSE_PUBLISHED', 'COURSE_UNPUBLISHED'] as const
export type AcademicAuditAction = (typeof ACADEMIC_CURATOR_ACTIONS)[number]

// ─── Validation helpers (pure) ───────────────────────────────────────────────

export function isValidAcademicVisibility(value: unknown): value is AcademicVisibility {
  return typeof value === 'string' && (ACADEMIC_VISIBILITIES as readonly string[]).includes(value)
}

export function isValidAcademicPublicationStatus(value: unknown): value is AcademicPublicationStatus {
  return typeof value === 'string' && (ACADEMIC_PUBLICATION_STATUSES as readonly string[]).includes(value)
}

export function isValidAcademicVerificationStatus(value: unknown): value is AcademicVerificationStatus {
  return typeof value === 'string' && (ACADEMIC_VERIFICATION_STATUSES as readonly string[]).includes(value)
}

export function isValidAcademicSourceType(value: unknown): value is AcademicSourceType {
  return typeof value === 'string' && (ACADEMIC_SOURCE_TYPES as readonly string[]).includes(value)
}

export function isValidAcademicYear(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= ACADEMIC_YEAR_MIN && value <= ACADEMIC_YEAR_MAX
}

export function isValidAcademicDifficulty(value: unknown): value is string {
  return typeof value === 'string' && ['EASY', 'MEDIUM', 'HARD'].includes(value)
}

export function slugifyAcademicLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ACADEMIC_LIMITS.slugMax)
}

/**
 * Content hash over normalized text + options + answer key — the academic twin
 * of computePyqHash. Duplicates are counted, never re-inserted.
 */
export function computeAcademicHash(text: string, options: string[], correctIndex: number): string {
  const normalizedText = text.trim().replace(/\s+/g, ' ').toLowerCase()
  const normalizedOptions = options.map(o => o.trim().replace(/\s+/g, ' ').toLowerCase()).join('|')
  return `academic:${normalizedText}::${normalizedOptions}::${correctIndex}`
}

/** Canonical slug for an academic question row. */
export function academicCanonicalSlug(paperId: string, rowIndex: number): string {
  return `academic:${paperId}:${rowIndex}`
}

export interface AcademicItemInput {
  text?: unknown
  options?: unknown
  correctIndex?: unknown
  explanation?: unknown
  difficulty?: unknown
  language?: unknown
  year?: unknown
  questionNumber?: unknown
  sourceRef?: unknown
  unitId?: unknown
  topicId?: unknown
  sourceType?: unknown
}

/**
 * Validate one academic question import row (pure). Returns an honest error
 * string on the first violated rule — mirrors validatePyqItem.
 */
export function validateAcademicItem(item: AcademicItemInput, limits: typeof ACADEMIC_LIMITS = ACADEMIC_LIMITS): { ok: true } | { ok: false; error: string } {
  const text = typeof item.text === 'string' ? item.text.trim() : ''
  if (text.length < limits.itemTextMin) return { ok: false, error: `text must be at least ${limits.itemTextMin} characters` }
  if (text.length > limits.itemTextMax) return { ok: false, error: `text exceeds ${limits.itemTextMax} characters` }

  const options = Array.isArray(item.options) ? item.options : null
  if (!options || options.length < limits.optionMin || options.length > limits.optionMax) {
    return { ok: false, error: `options must contain between ${limits.optionMin} and ${limits.optionMax} choices` }
  }
  for (const o of options) {
    if (typeof o !== 'string' || !o.trim()) return { ok: false, error: 'every option must be a non-empty string' }
    if (o.trim().length > limits.optionTextMax) return { ok: false, error: `an option exceeds ${limits.optionTextMax} characters` }
  }

  const correctIndex = item.correctIndex
  if (typeof correctIndex !== 'number' || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
    return { ok: false, error: 'correctIndex must be an integer within the options range' }
  }

  const difficulty = item.difficulty === undefined || item.difficulty === null ? 'MEDIUM' : item.difficulty
  if (!isValidAcademicDifficulty(difficulty)) return { ok: false, error: 'difficulty must be EASY, MEDIUM or HARD' }

  if (item.sourceType !== undefined && item.sourceType !== null && !isValidAcademicSourceType(item.sourceType)) {
    return { ok: false, error: 'sourceType must be ORIGINAL, AI_GENERATED or IMPORTED' }
  }
  // sourceType defaults to IMPORTED at creation, so an untyped row IS an
  // imported row and must carry a citation that lets a second person find it.
  const effectiveSourceType = item.sourceType === undefined || item.sourceType === null ? 'IMPORTED' : item.sourceType
  if (effectiveSourceType === 'IMPORTED') {
    if (typeof item.sourceRef !== 'string' || !item.sourceRef.trim()) {
      return { ok: false, error: 'IMPORTED rows require a sourceRef citation' }
    }
    if (item.sourceRef.trim().length > limits.sourceRefMax) {
      return { ok: false, error: `sourceRef exceeds ${limits.sourceRefMax} characters` }
    }
  }

  if (item.year !== undefined && item.year !== null && !isValidAcademicYear(item.year)) {
    return { ok: false, error: `year must be an integer between ${ACADEMIC_YEAR_MIN} and ${ACADEMIC_YEAR_MAX}` }
  }

  if (item.questionNumber !== undefined && item.questionNumber !== null) {
    if (typeof item.questionNumber !== 'string' || item.questionNumber.trim().length > 40) {
      return { ok: false, error: 'questionNumber must be a string of at most 40 characters' }
    }
  }

  if (item.explanation !== undefined && item.explanation !== null) {
    if (typeof item.explanation !== 'string' || item.explanation.trim().length > limits.explanationMax) {
      return { ok: false, error: `explanation must be a string of at most ${limits.explanationMax} characters` }
    }
  }

  if (item.language !== undefined && item.language !== null) {
    if (typeof item.language !== 'string' || !item.language.trim() || item.language.trim().length > limits.languageMax) {
      return { ok: false, error: `language must be a non-empty string of at most ${limits.languageMax} characters` }
    }
  }

  return { ok: true }
}

// ─── Visibility / management matrix (pure) ───────────────────────────────────

/** Minimal shape the pure guards need (Prisma rows satisfy it). */
export interface AcademicCourseShape {
  ownerId: string
  organizationId: string | null
  visibility: string
  publicationStatus: string
}

export interface AcademicViewerShape {
  studentId: string | null
  /** Student.role when signed in (null for guests). */
  role?: string | null
  /** ACTIVE organization memberships of the viewer (studentId matched upstream). */
  activeOrgIds?: string[]
}

export const ACADEMIC_MODERATION_ROLES: readonly string[] = ['PYQ_CURATOR', 'ADMIN']

/** Pure: curators/admins may read any course for moderation, publish, import and review. */
export function isAcademicModerator(role: string | null | undefined): boolean {
  return typeof role === 'string' && ACADEMIC_MODERATION_ROLES.includes(role)
}

/**
 * Pure: can this viewer READ the course?
 *  • PRIVATE → owner only (moderators may read for curation oversight)
 *  • ORG     → owner, moderators, and ACTIVE members of the course's org
 *  • PUBLIC  → everyone when PUBLISHED; owner/moderators also see DRAFT
 */
export function canViewCourse(course: AcademicCourseShape, viewer: AcademicViewerShape): boolean {
  if (course.ownerId && viewer.studentId === course.ownerId) return true
  if (isAcademicModerator(viewer.role)) return true
  if (course.visibility === 'ORG' && course.organizationId) {
    return !!viewer.activeOrgIds?.includes(course.organizationId)
  }
  if (course.visibility === 'PUBLIC' && course.publicationStatus === 'PUBLISHED') return true
  return false
}

/** Pure: can this viewer PRACTICE inside the course? Same gate as reading —
 *  practice content is learner-facing, so a course visible to you is
 *  practiceable by you, provided its questions pass the verified-only gate. */
export function canPracticeInCourse(course: AcademicCourseShape, viewer: AcademicViewerShape): boolean {
  return canViewCourse(course, viewer)
}

/** Inputs the management guard needs. */
export interface AcademicManagerInput {
  studentId: string
  role: string
}

/**
 * Pure: can this signed-in identity MANAGE the course (create semesters,
 * papers, units/topics; request publication)?
 *  • owner always
 *  • org OWNER/ADMIN when the course belongs to their organization
 *    (org-scoped powers never become global powers)
 *  • curators/admins (platform curation authority)
 */
export function canManageCourse(course: AcademicCourseShape, manager: AcademicManagerInput, managerActiveOrgIds: string[] = []): boolean {
  if (course.ownerId === manager.studentId) return true
  if (isAcademicModerator(manager.role)) return true
  if (course.organizationId && managerActiveOrgIds.includes(course.organizationId)) return true
  return false
}

/**
 * Pure: may this identity create a course with the requested visibility?
 *  • PRIVATE → any signed-in student (owner-scoped)
 *  • ORG     → org OWNER/ADMIN of that organization only (org-scoped)
 *  • PUBLIC  → curators/admins only (public listing is a curation action)
 */
export function canCreateCourseWithVisibility(
  visibility: AcademicVisibility,
  creator: { studentId: string; role: string },
  creatorActiveOrgIds: string[] = [],
  targetOrganizationId: string | null = null,
): boolean {
  if (visibility === 'PRIVATE') return targetOrganizationId === null
  if (visibility === 'ORG') return !!targetOrganizationId && creatorActiveOrgIds.includes(targetOrganizationId)
  if (visibility === 'PUBLIC') return isAcademicModerator(creator.role) && targetOrganizationId === null
  return false
}

/**
 * Pure: publication transition guard. Only curators/admins may publish or
 * unpublish; the transition must be a real change.
 */
export function canTransitionPublication(
  course: AcademicCourseShape,
  actor: { studentId: string; role: string },
  target: AcademicPublicationStatus,
): boolean {
  if (!isAcademicModerator(actor.role)) return false
  if (course.publicationStatus === target) return false
  return target === 'PUBLISHED' || target === 'DRAFT'
}
