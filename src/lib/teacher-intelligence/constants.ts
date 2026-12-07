// ─── Teacher Intelligence Studio 1 — constants ────────────────────────────────
// Single source of truth for the TIS-1 consent purpose, honesty bounds and
// state vocabularies. The studio is aggregate-first: every bound here exists
// to keep individual learners non-identifiable in teacher-facing payloads.

/** Student-side consent purpose gating ANY use of learning evidence for class aggregates. */
export const TIS_CONSENT_PURPOSE = 'CLASSROOM_LEARNING_EVIDENCE_SHARE'

/**
 * Minimum consented learners with linked evidence before ANY topic-level
 * distribution may be shown to a teacher. Below this, per-topic detail could
 * identify individuals (e.g. "1 of 2 learners needs revision"), so the studio
 * shows honest cohort-level counts only.
 */
export const MIN_COHORT_LEARNERS = 3

/** Upper bound of topics rendered per studio view (bounded queries, CI-2 style). */
export const MAX_TOPICS_IN_VIEW = 40

/** Upper bound of reteaching priorities shown per view. */
export const MAX_PRIORITIES_IN_VIEW = 8

/** Upper bound of plan items per class (bounded, teacher-authored). */
export const RETEACH_MAX_ITEMS = 12

/** Teacher note bound on a plan item (CI teacherNotes bound style). */
export const RETEACH_NOTE_MAX = 500

/** Activity window for the "recent activity" aggregate (insights.ts precedent: 14 days). */
export const ACTIVITY_WINDOW_DAYS = 14

/** Upper bound of stored snapshots used to render a trend (bounded read). */
export const MAX_TREND_POINTS = 30

export const TIS_RETEACH_STATUS = {
  PLANNED: 'PLANNED',
  COMPLETED: 'COMPLETED',
  DISMISSED: 'DISMISSED',
} as const

export const TIS_DOMAIN = {
  EXAM: 'EXAM',
  ACADEMIC: 'ACADEMIC',
} as const

export const TIS_AUDIT_ENTITY = {
  CLASS_SESSION: 'CLASS_SESSION',
  RETEACH_ITEM: 'RETEACH_ITEM',
  CONSENT: 'CONSENT',
} as const

export const TIS_AUDIT_ACTION = {
  ACCESS_CLASS_EVIDENCE: 'ACCESS_CLASS_EVIDENCE',
  PLAN_ITEM_ADDED: 'PLAN_ITEM_ADDED',
  PLAN_ITEM_UPDATED: 'PLAN_ITEM_UPDATED',
  PLAN_ITEM_COMPLETED: 'PLAN_ITEM_COMPLETED',
  PLAN_ITEM_DISMISSED: 'PLAN_ITEM_DISMISSED',
  PLAN_REORDERED: 'PLAN_REORDERED',
  CONSENT_GRANTED: 'CONSENT_GRANTED',
  CONSENT_WITHDRAWN: 'CONSENT_WITHDRAWN',
} as const

/** Fixed, honest semantics notes — rendered verbatim in the UI and pinned by tests. */
export const TIS_SEMANTICS_NOTES = {
  aggregateNote:
    'Class insights are aggregates over the learners who booked this class and turned on evidence contribution in their own settings. Individual learner records, identities and per-student states are never shown.',
  distinctionNote:
    'Participation (booking and attendance), activity (submitted attempts), evidence quantity (distinct answered questions) and mastery state (evidence-weighted bands from the existing mastery engine) are different things — they are shown separately and never merged into one score.',
  consentNote:
    'Learners who have not enabled evidence contribution — or whose evidence is not linked to their account yet — simply do not appear in these aggregates. Nothing is inferred about them.',
  masterySourceNote:
    'Mastery states are read from the existing mastery engine (distinct answered questions, latest answer wins, 5-question minimum for a band). This studio never recomputes, overrides or predicts them, and no AI generates any score here.',
  smallCohortNote:
    'Topic-level distributions appear only once at least 3 contributing learners exist — smaller cohorts stay private and are shown as counts only.',
  trendNote:
    'Learning trends appear as daily snapshots accumulate. The first day of studio use has no trend yet — that is honesty, not missing data.',
  weightedAccuracyNote:
    'Weighted accuracy is total correct distinct answers over total distinct answered questions — never the average of topic percentages.',
  simulationNote:
    'Scenario outcomes describe decision quality inside practice scenarios. They are not mastery, grades or exam results, and they are aggregated over contributing learners only.',
} as const
