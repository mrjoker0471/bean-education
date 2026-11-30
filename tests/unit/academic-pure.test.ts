// ─── ACADEMIC-CATALOG-1 — pure contract proofs (no DB, no HTTP) ──────────────
// The full authorization/validation matrix of src/lib/academic.ts and the
// additive exam-lock extension, proven without a database.

import { describe, it, expect } from 'bun:test'
import {
  ACADEMIC_SELECTABLE_QUESTION,
  computeAcademicHash,
  academicCanonicalSlug,
  validateAcademicItem,
  canViewCourse,
  canManageCourse,
  canCreateCourseWithVisibility,
  canTransitionPublication,
  isAcademicModerator,
  slugifyAcademicLabel,
} from '@/lib/academic'
import {
  isLockedTopicPractice,
  isLockedAcademicTopicPractice,
  isLockedPracticeAttempt,
  runnerTitleFor,
  stripQuestionTopicNames,
  isTopicPracticeDuration,
} from '@/lib/exam-lock'

const OWNER = { studentId: 'owner-1', role: null, activeOrgIds: [] }
const ORG_ADMIN = { studentId: 'org-admin-1', role: 'STUDENT', activeOrgIds: ['org-9'] }
const STRANGER = { studentId: 'stranger-1', role: 'STUDENT', activeOrgIds: [] }
const CURATOR = { studentId: 'cur-1', role: 'PYQ_CURATOR', activeOrgIds: [] }
const ADMIN = { studentId: 'adm-1', role: 'ADMIN', activeOrgIds: [] }

const PRIVATE_COURSE = { ownerId: 'owner-1', organizationId: null, visibility: 'PRIVATE', publicationStatus: 'DRAFT' }
const ORG_COURSE = { ownerId: 'owner-1', organizationId: 'org-9', visibility: 'ORG', publicationStatus: 'DRAFT' }
const PUBLIC_DRAFT = { ownerId: 'cur-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'DRAFT' }
const PUBLIC_PUBLISHED = { ownerId: 'cur-1', organizationId: null, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED' }

describe('academic pure — selection gate mirrors the verified-only discipline', () => {
  it('ACADEMIC_SELECTABLE_QUESTION selects VERIFIED only', () => {
    expect(ACADEMIC_SELECTABLE_QUESTION).toEqual({ verificationStatus: 'VERIFIED' })
  })
})

describe('academic pure — computeAcademicHash normalization', () => {
  it('normalizes whitespace and case; different keys differ', () => {
    const a = computeAcademicHash('  What   is a stack?  ', ['LIFO', ' FIFO ', 'Random'], 0)
    const b = computeAcademicHash('what is a stack?', ['lifo', 'fifo', 'random'], 0)
    expect(a).toBe(b)
    const c = computeAcademicHash('what is a stack?', ['lifo', 'fifo', 'random'], 1)
    expect(a).not.toBe(c)
  })

  it('academicCanonicalSlug is paper-scoped and row-indexed', () => {
    expect(academicCanonicalSlug('paper-1', 7)).toBe('academic:paper-1:7')
  })
})

describe('academic pure — validateAcademicItem honesty rules', () => {
  const good = {
    text: 'Which structure uses LIFO order?',
    options: ['Stack', 'Queue', 'Heap', 'Trie'],
    correctIndex: 0,
    sourceRef: 'End-sem 2024, Q.3',
  }

  it('accepts a well-formed imported row', () => {
    expect(validateAcademicItem(good).ok).toBe(true)
  })

  it('rejects short/long text, bad option counts, out-of-range keys', () => {
    expect(validateAcademicItem({ ...good, text: 'short' }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, text: 'x'.repeat(2001) }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, options: ['only'] }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, correctIndex: 4 }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, correctIndex: -1 }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, correctIndex: 1.5 }).ok).toBe(false)
  })

  it('rejects empty or non-string options', () => {
    expect(validateAcademicItem({ ...good, options: ['Stack', ''] }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, options: ['Stack', 3] }).ok).toBe(false)
  })

  it('IMPORTED rows require a sourceRef citation — no fabricated provenance', () => {
    expect(validateAcademicItem({ ...good, sourceRef: undefined }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, sourceRef: '   ' }).ok).toBe(false)
  })

  it('sourceType must be ORIGINAL, AI_GENERATED or IMPORTED', () => {
    expect(validateAcademicItem({ ...good, sourceType: 'PYQ_VERIFIED' }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, sourceType: 'AI_GENERATED' }).ok).toBe(true)
    expect(validateAcademicItem({ ...good, sourceType: 'ORIGINAL' }).ok).toBe(true)
  })

  it('year must be an in-range integer', () => {
    expect(validateAcademicItem({ ...good, year: 1899 }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, year: 2036 }).ok).toBe(false)
    expect(validateAcademicItem({ ...good, year: 2024 }).ok).toBe(true)
    expect(validateAcademicItem({ ...good, year: 2024.5 }).ok).toBe(false)
  })
})

describe('academic pure — canViewCourse visibility matrix', () => {
  it('PRIVATE: owner only; moderators may read for moderation; strangers cannot', () => {
    expect(canViewCourse(PRIVATE_COURSE, OWNER)).toBe(true)
    expect(canViewCourse(PRIVATE_COURSE, CURATOR)).toBe(true)
    expect(canViewCourse(PRIVATE_COURSE, STRANGER)).toBe(false)
    expect(canViewCourse(PRIVATE_COURSE, { ...STRANGER, studentId: null })).toBe(false)
  })

  it('ORG: active members see it; non-members and guests do not', () => {
    expect(canViewCourse(ORG_COURSE, ORG_ADMIN)).toBe(true)
    expect(canViewCourse(ORG_COURSE, OWNER)).toBe(true)
    expect(canViewCourse(ORG_COURSE, STRANGER)).toBe(false)
    expect(canViewCourse(ORG_COURSE, { studentId: null, role: null })).toBe(false)
  })

  it('PUBLIC: everyone only when PUBLISHED; DRAFT stays owner/curator-only', () => {
    expect(canViewCourse(PUBLIC_PUBLISHED, STRANGER)).toBe(true)
    expect(canViewCourse(PUBLIC_PUBLISHED, { studentId: null, role: null })).toBe(true)
    expect(canViewCourse(PUBLIC_DRAFT, STRANGER)).toBe(false)
    expect(canViewCourse(PUBLIC_DRAFT, { studentId: null, role: null })).toBe(false)
    expect(canViewCourse(PUBLIC_DRAFT, CURATOR)).toBe(true)
    expect(canViewCourse(PUBLIC_DRAFT, { ...CURATOR, studentId: 'cur-1' })).toBe(true)
  })

  it('practice follows the same gate', () => {
    expect(canPracticeGate(PUBLIC_PUBLISHED, { studentId: null, role: null })).toBe(true)
    expect(canPracticeGate(PUBLIC_DRAFT, { studentId: null, role: null })).toBe(false)
    function canPracticeGate(course: Parameters<typeof canViewCourse>[0], viewer: Parameters<typeof canViewCourse>[1]) {
      return canViewCourse(course, viewer)
    }
  })
})

describe('academic pure — management & publication authorization', () => {
  it('owner, org admin of the course org, and curators can manage', () => {
    expect(canManageCourse(PRIVATE_COURSE, { studentId: 'owner-1', role: 'STUDENT' })).toBe(true)
    expect(canManageCourse(ORG_COURSE, { studentId: 'org-admin-1', role: 'STUDENT' }, ['org-9'])).toBe(true)
    expect(canManageCourse(ORG_COURSE, { studentId: 'org-admin-1', role: 'STUDENT' }, ['org-OTHER'])).toBe(false)
    expect(canManageCourse(PRIVATE_COURSE, { studentId: 'cur-1', role: 'PYQ_CURATOR' })).toBe(true)
    expect(canManageCourse(PRIVATE_COURSE, { studentId: 'stranger-1', role: 'STUDENT' })).toBe(false)
  })

  it('org-admin powers never become global powers', () => {
    expect(canManageCourse(PRIVATE_COURSE, { studentId: 'org-admin-1', role: 'STUDENT' }, ['org-9'])).toBe(false)
  })

  it('course creation: PRIVATE=any student, ORG=that org admin, PUBLIC=curators only', () => {
    expect(canCreateCourseWithVisibility('PRIVATE', { studentId: 's1', role: 'STUDENT' }, [], null)).toBe(true)
    expect(canCreateCourseWithVisibility('PRIVATE', { studentId: 's1', role: 'STUDENT' }, [], 'org-9')).toBe(false)
    expect(canCreateCourseWithVisibility('ORG', { studentId: 's1', role: 'STUDENT' }, ['org-9'], 'org-9')).toBe(true)
    expect(canCreateCourseWithVisibility('ORG', { studentId: 's1', role: 'STUDENT' }, [], 'org-9')).toBe(false)
    expect(canCreateCourseWithVisibility('ORG', { studentId: 's1', role: 'STUDENT' }, ['org-9'], null)).toBe(false)
    expect(canCreateCourseWithVisibility('PUBLIC', { studentId: 's1', role: 'STUDENT' }, [], null)).toBe(false)
    expect(canCreateCourseWithVisibility('PUBLIC', { studentId: 'c1', role: 'PYQ_CURATOR' }, [], null)).toBe(true)
    expect(canCreateCourseWithVisibility('PUBLIC', { studentId: 'a1', role: 'ADMIN' }, [], null)).toBe(true)
  })

  it('publication transitions are curator-only and must change state', () => {
    expect(canTransitionPublication(PUBLIC_DRAFT, { studentId: 'c1', role: 'PYQ_CURATOR' }, 'PUBLISHED')).toBe(true)
    expect(canTransitionPublication(PUBLIC_DRAFT, { studentId: 'owner-1', role: 'STUDENT' }, 'PUBLISHED')).toBe(false)
    expect(canTransitionPublication(PUBLIC_DRAFT, { studentId: 'c1', role: 'PYQ_CURATOR' }, 'DRAFT')).toBe(false)
    expect(canTransitionPublication(PUBLIC_PUBLISHED, { studentId: 'a1', role: 'ADMIN' }, 'DRAFT')).toBe(true)
    expect(canTransitionPublication(PUBLIC_PUBLISHED, { studentId: 'a1', role: 'ADMIN' }, 'PUBLISHED')).toBe(false)
  })

  it('isAcademicModerator recognises exactly curator and admin', () => {
    expect(isAcademicModerator('PYQ_CURATOR')).toBe(true)
    expect(isAcademicModerator('ADMIN')).toBe(true)
    expect(isAcademicModerator('STUDENT')).toBe(false)
    expect(isAcademicModerator(null)).toBe(false)
  })
})

describe('exam-lock extension — academic locked topic practice (additive)', () => {
  it('BANK topic practice still locks exactly as EXAM-LOCK-1 shipped', () => {
    const attempt = { source: 'BANK', topicId: 't1', status: 'IN_PROGRESS' }
    expect(isLockedTopicPractice(attempt)).toBe(true)
    expect(runnerTitleFor(attempt, 'Real Title')).toBe('Topic Practice Test')
    expect(stripQuestionTopicNames([{ topicName: 'Real Topic' }], attempt)).toEqual([{ topicName: undefined }])
  })

  it('submitted BANK attempts never lock', () => {
    expect(isLockedTopicPractice({ source: 'BANK', topicId: 't1', status: 'SUBMITTED' })).toBe(false)
  })

  it('ACADEMIC topic practice locks while IN_PROGRESS; paper practice never locks', () => {
    expect(isLockedAcademicTopicPractice({ source: 'ACADEMIC', topicId: null, academicTopicId: 'at1', status: 'IN_PROGRESS' })).toBe(true)
    expect(isLockedAcademicTopicPractice({ source: 'ACADEMIC', topicId: null, academicTopicId: 'at1', status: 'SUBMITTED' })).toBe(false)
    // Official paper practice (no academic topic) never locks
    expect(isLockedAcademicTopicPractice({ source: 'ACADEMIC', topicId: null, academicTopicId: null, status: 'IN_PROGRESS' })).toBe(false)
  })

  it('the combined check preserves every existing decision and adds only ACADEMIC', () => {
    expect(isLockedPracticeAttempt({ source: 'BANK', topicId: 't1', status: 'IN_PROGRESS' })).toBe(true)
    expect(isLockedPracticeAttempt({ source: 'BANK', topicId: null, status: 'IN_PROGRESS' })).toBe(false)
    expect(isLockedPracticeAttempt({ source: 'RIISHE', topicId: null, status: 'IN_PROGRESS' })).toBe(false)
    expect(isLockedPracticeAttempt({ source: 'ACADEMIC', topicId: null, academicTopicId: 'at1', status: 'IN_PROGRESS' })).toBe(true)
    expect(isLockedPracticeAttempt({ source: 'ACADEMIC', topicId: null, academicTopicId: 'at1', status: 'SUBMITTED' })).toBe(false)
  })

  it('preset durations are shared with the government topic practice', () => {
    for (const d of [30, 60, 90, 120]) expect(isTopicPracticeDuration(d)).toBe(true)
    for (const d of [0, 15, 45, 121, 30.5, NaN]) expect(isTopicPracticeDuration(d)).toBe(false)
  })

  it('ACADEMIC runner masking hides the academic topic identity only while running', () => {
    const attempt = { source: 'ACADEMIC', topicId: null, academicTopicId: 'at1', status: 'IN_PROGRESS' }
    expect(runnerTitleFor(attempt, 'DSA Unit 1 — Topic Practice')).toBe('Topic Practice Test')
    expect(stripQuestionTopicNames([{ topicName: 'Asymptotic notation' }], attempt)).toEqual([{ topicName: undefined }])
    const done = { ...attempt, status: 'SUBMITTED' }
    expect(runnerTitleFor(done, 'DSA Unit 1 — Topic Practice')).toBe('DSA Unit 1 — Topic Practice')
    expect(stripQuestionTopicNames([{ topicName: 'Asymptotic notation' }], done)).toEqual([{ topicName: 'Asymptotic notation' }])
  })
})

describe('academic pure — slugifyAcademicLabel', () => {
  it('slugifies titles defensively', () => {
    expect(slugifyAcademicLabel('Data Structures & Algorithms!')).toBe('data-structures-algorithms')
    expect(slugifyAcademicLabel('  --Weird___title--  ')).toBe('weird-title')
  })
})
