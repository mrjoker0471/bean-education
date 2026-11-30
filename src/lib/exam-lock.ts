// EXAM-LOCK-1 — Locked Topic Practice & Intelligent Timer
// ─────────────────────────────────────────────────────────────────────────────
// Shared contract between the test-start API, the attempt-state API and the
// runner/result UI. Pure module (no server or React imports) so the same
// constants and helpers are enforceable on both sides:
//
//  1. Topic-practice tests offer CUSTOM practice timing (30/60/90/120 min),
//     validated server-side. This is explicitly NOT official exam timing —
//     full examinations, templates, subject/mixed/revision tests and Riishe
//     activities keep their authoritative examination pattern untouched.
//  2. While a topic-practice attempt is IN PROGRESS, the topic identity is
//     masked everywhere the active runner can see it (attempt title and
//     per-question topic labels). Topic context is restored in results,
//     explanations, revision and learning intelligence after submission.

/** The only durations a client may request for a topic-practice test. */
export const TOPIC_PRACTICE_DURATIONS_MIN = [30, 60, 90, 120] as const
export type TopicPracticeDurationMin = (typeof TOPIC_PRACTICE_DURATIONS_MIN)[number]

/** Marker stored in the attempt's config snapshot for custom topic timing. */
export const TOPIC_PRACTICE_TIMING_MODE = 'CUSTOM_TOPIC_PRACTICE'

/** Neutral runner title shown while a locked topic attempt is in progress. */
export const LOCKED_TOPIC_TEST_TITLE = 'Topic Practice Test'

/** Explicit label for the selected duration (never official exam time). */
export const TOPIC_TIMING_NOTE =
  'Custom practice timing — you choose how long this run lasts. This is not the official examination time.'

/**
 * Server-side gate: the client may only choose one of the documented
 * presets. Any other value (arbitrary, modified, non-integer) is rejected.
 */
export function isTopicPracticeDuration(value: unknown): value is TopicPracticeDurationMin {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    (TOPIC_PRACTICE_DURATIONS_MIN as readonly number[]).includes(value)
  )
}

/** Minimal attempt shape needed to decide masking (Prisma row satisfies it). */
export interface LockableAttempt {
  topicId: string | null | undefined
  source: string
  status: string
  // ACADEMIC-CATALOG-1 (additive): academic topic-practice attempts carry the
  // plain-ref academicTopicId. Existing BANK/RIISHE rows leave it undefined —
  // the checks below keep their original behaviour for them.
  academicTopicId?: string | null | undefined
}

/**
 * A topic-practice attempt is "locked" while it is actively running.
 * Only BANK topic-scoped attempts lock — Riishe document tests, official
 * templates and exam/subject/mixed/revision tests keep their existing
 * runner labels.
 *
 * Unchanged by ACADEMIC-CATALOG-1: the BANK rule stays exactly as shipped;
 * academic topic practice locks through isLockedAcademicTopicPractice below.
 */
export function isLockedTopicPractice(attempt: LockableAttempt): boolean {
  return (
    attempt.source === 'BANK' &&
    attempt.topicId != null &&
    attempt.topicId !== '' &&
    attempt.status === 'IN_PROGRESS'
  )
}

/**
 * ACADEMIC-CATALOG-1 (additive): a locked academic topic-practice attempt
 * behaves like EXAM-LOCK-1 topic practice — custom preset timing and a masked
 * runner. Only ACADEMIC attempts with an academic topic scope lock; official
 * academic paper practice (paper's own authoritative timing) never locks.
 */
export function isLockedAcademicTopicPractice(attempt: LockableAttempt): boolean {
  return (
    attempt.source === 'ACADEMIC' &&
    attempt.academicTopicId != null &&
    attempt.academicTopicId !== '' &&
    attempt.status === 'IN_PROGRESS'
  )
}

/** True when either lock applies — used by the shared runner-masking helpers. */
export function isLockedPracticeAttempt(attempt: LockableAttempt): boolean {
  return isLockedTopicPractice(attempt) || isLockedAcademicTopicPractice(attempt)
}

/** Active-runner title: hide the topic identity until submission. */
export function runnerTitleFor(attempt: LockableAttempt, storedTitle: string): string {
  return isLockedPracticeAttempt(attempt) ? LOCKED_TOPIC_TEST_TITLE : storedTitle
}

/** Strip per-question topic labels while a topic attempt is locked. */
export function stripQuestionTopicNames<T extends { topicName?: string }>(
  questions: T[],
  attempt: LockableAttempt,
): T[] {
  if (!isLockedPracticeAttempt(attempt)) return questions
  return questions.map(q => ({ ...q, topicName: undefined }))
}
