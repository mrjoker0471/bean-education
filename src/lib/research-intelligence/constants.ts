// ─── Education Research Intelligence 1 — constants ───────────────────────────
// Single source of truth for the ERI-1 governed research workflow: the
// purpose-specific consent string, honesty bounds, the FIXED research-question
// catalogue and the state vocabularies. Research is aggregate-first: every
// bound here exists to keep individual learners non-identifiable in research
// outputs, and the question catalogue is deliberately CLOSED — no caller, not
// even an administrator, can introduce query parameters, date ranges or
// filters. Any new research question requires a new audited milestone.

import { MIN_EVIDENCE_QUESTIONS } from '@/lib/learning/mastery-semantics'

/** Purpose-specific learner consent gating ANY use of learning evidence for governed research aggregates. */
export const RESEARCH_CONSENT_PURPOSE = 'RESEARCH_LEARNING_EVIDENCE_SHARE'

export const RESEARCH_SCHEMA_VERSION = 1
export const RESEARCH_ALGORITHM_VERSION = 1

/**
 * Minimum consented learners with linked evidence before ANY research output
 * may be produced. The product floor for teacher/institution aggregates is 3
 * (MIN_COHORT_LEARNERS / II_MIN_GROUP_LEARNERS); research outputs are
 * longer-lived, governance-facing and parameter-free, so the floor is raised
 * to 5 (dated audit decision 2026-12-09, docs/EDUCATION-RESEARCH-INTELLIGENCE-1-AUDIT.md
 * §14 — the TIS comment itself documents the "1 of 2 learners" re-identification
 * example that motivates a higher research floor). Below this the question
 * returns an honest SUPPRESSED state — never a degraded disclosure.
 */
export const RESEARCH_MIN_COHORT_LEARNERS = 5

/** Upper bound of area rows rendered per research view (bounded reads, TIS/II precedent). */
export const RESEARCH_MAX_AREAS_IN_VIEW = 40

/** Upper bound of mastery rows loaded per table per computation (II precedent). */
export const RESEARCH_MAX_MASTERY_ROWS = 5000

/** Fixed observation window for the coverage/activity question (weeks). */
export const RESEARCH_ACTIVITY_WINDOW_WEEKS = 12

export const RESEARCH_AUDIT_ENTITY = {
  CONSENT: 'CONSENT',
  ACCESS: 'ACCESS',
} as const

export const RESEARCH_AUDIT_ACTION = {
  CONSENT_GRANTED: 'RESEARCH_CONSENT_GRANTED',
  CONSENT_WITHDRAWN: 'RESEARCH_CONSENT_WITHDRAWN',
  INSIGHT_ACCESS: 'RESEARCH_INSIGHT_ACCESS',
} as const

/** The research question ids — the CLOSED catalogue. Nothing outside this list can ever be computed. */
export const RESEARCH_QUESTION_IDS = {
  EVIDENCE_SUFFICIENCY_BY_AREA: 'RQ1_EVIDENCE_SUFFICIENCY_BY_AREA',
  MASTERY_STATE_DISTRIBUTION: 'RQ2_MASTERY_STATE_DISTRIBUTION',
  COVERAGE_CHANGE_12W: 'RQ3_COVERAGE_CHANGE_12W',
} as const

export type ResearchQuestionId = (typeof RESEARCH_QUESTION_IDS)[keyof typeof RESEARCH_QUESTION_IDS]

export const RESEARCH_DATA_SOURCES = [
  'TopicMastery (exam-domain evidence-backed mastery rows, claim-linked studentId only)',
  'AcademicTopicMastery (academic-domain evidence-backed mastery rows, claim-linked studentId only)',
  'ConsentRecord purpose RESEARCH_LEARNING_EVIDENCE_SHARE (live re-read at every computation)',
] as const

/** Fixed methodology disclosures carried by every research output (the kickoff §6 disclosure contract). */
export const RESEARCH_SEMANTICS_NOTES = {
  consentNote:
    'Only learners who separately granted the RESEARCH_LEARNING_EVIDENCE_SHARE purpose contribute. Classroom (CLASSROOM_LEARNING_EVIDENCE_SHARE), institution (INSTITUTION_LEARNING_EVIDENCE_SHARE), teacher-evaluation and passport-sharing consents never imply research consent. Withdrawal excludes the learner from the next eligible computation.',
  identityNote:
    'Research outputs contain no per-learner rows, no learner identifiers, no pseudonymous refs and no credential identifiers — counts and distributions over curriculum areas only. Evidence is joined by claim-linked account id; guest-only evidence cannot consent and never contributes.',
  coverageNote:
    'UNKNOWN is not weak: topics with no evidence row are NOT_ASSESSED and are never counted as low mastery. INSUFFICIENT_EVIDENCE (fewer than 5 distinct answered questions) is reported as its own state — missing evidence remains unknown, not negative.',
  masteryReadOnlyNote:
    'Research reads the deterministic mastery tables; it never recomputes mastery, never writes, and no language model is anywhere in the computation path.',
  suppressionNote:
    'Population or area cohorts below the research minimum (RESEARCH_MIN_COHORT_LEARNERS) are suppressed and disclosed only as counts — never as values. Suppressed cells are not recoverable from any published total: totals are never presented as the sum of shown rows when cohorts overlap.',
  examUniverseNote:
    'Exam-domain counts are evidence coverage over the exam catalogue; academic-domain counts are evidence coverage over the academic catalogue. The two domains are reported separately and are never merged into one universe.',
  goalsNote:
    'Learner-stated goals, motivations and future plans never enter research. Conversations, documents, uploads, notes and simulation outcomes never enter research.',
  limitationsNote:
    'Aggregate counts describe the consented population only; they cannot be generalized beyond it. Observation is not interpretation and correlation is not causation — no diagnosis, ranking or prediction may be drawn from any research output.',
} as const

/** Per-question catalogue entries (fixed, versioned; each carries its own limitations). */
export interface ResearchQuestionDef {
  id: ResearchQuestionId
  title: string
  question: string
  populationDefinition: string
  observationWindow: string
  missingEvidenceTreatment: string
  limitations: readonly string[]
}

export const RESEARCH_QUESTIONS: readonly ResearchQuestionDef[] = [
  {
    id: RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA,
    title: 'Evidence sufficiency across curriculum areas',
    question:
      'In which curriculum areas does the consented population commonly show insufficient evidence, and where is demonstrated mastery concentrated?',
    populationDefinition:
      'Signed-in learners who granted RESEARCH_LEARNING_EVIDENCE_SHARE and hold at least one claim-linked mastery row; aggregated per curriculum area (exam categories and academic courses reported separately).',
    observationWindow: 'Current state at computation time (no historical window).',
    missingEvidenceTreatment:
      'Topics with no mastery row are NOT_ASSESSED and are never counted. Rows below the 5-distinct-question threshold are counted in the insufficientEvidence state — never as low mastery. Rows whose curriculum reference no longer resolves are counted in the unresolved bucket.',
    limitations: [
      'Areas are evidence-bearing only: an area with no rows among consented learners is honest absence, not a zero.',
      'Per-area learner cohorts overlap (one learner can hold evidence in several areas), so area rows are not additive to the population size.',
      'Counts below the cohort minimum are suppressed and disclosed only as counts.',
    ],
  },
  {
    id: RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION,
    title: 'Aggregate mastery-state distribution',
    question:
      'How are demonstrated mastery states distributed across the consented population, per learning domain?',
    populationDefinition:
      'Signed-in learners who granted RESEARCH_LEARNING_EVIDENCE_SHARE and hold at least one claim-linked mastery row; aggregated per domain (exam vs academic, never merged).',
    observationWindow: 'Current state at computation time (no historical window).',
    missingEvidenceTreatment:
      'INSUFFICIENT_EVIDENCE is a first-class state and is never folded into a negative signal; NOT_ASSESSED topics (no row) stay unknown by design.',
    limitations: [
      'The distribution describes topic-rows, not people: a learner with many banded topics contributes many banded rows.',
      'Mastery states come from the pinned deterministic rule (MIN_EVIDENCE_QUESTIONS / STRONG_THRESHOLD / DEVELOPING_THRESHOLD); no score is derived beyond the existing bands.',
      'Counts below the cohort minimum are suppressed and disclosed only as counts.',
    ],
  },
  {
    id: RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W,
    title: 'Evidence activity across a fixed 12-week observation window',
    question:
      'How does evidence production and current coverage look across a defined 12-week observation period for the consented population?',
    populationDefinition:
      'Signed-in learners who granted RESEARCH_LEARNING_EVIDENCE_SHARE and hold at least one claim-linked mastery row; weekly activity counts plus the current coverage distribution over the fixed window.',
    observationWindow:
      'The 12 weeks immediately preceding computation time (Asia/Kolkata, Monday-aligned weeks); the window moves with the computation instant and is disclosed in every output.',
    missingEvidenceTreatment:
      'Weeks whose distinct active-learner cohort is below the research minimum disclose only that evidence activity was recorded — never a count. The current-coverage block keeps INSUFFICIENT_EVIDENCE distinct from mastery.',
    limitations: [
      'Historical per-week coverage states are not reconstructable without persisted history, which research v1 deliberately does not keep; the question therefore reports weekly evidence-activity recency plus the CURRENT coverage state, never a retroactive delta.',
      'Activity recency uses the evidence anchor (lastActivityAt) of the existing mastery rows; it is not a participation or attendance measure.',
      'Counts below the cohort minimum are suppressed and disclosed only as counts.',
    ],
  },
] as const

/** Convenience: the pinned evidence threshold, re-declared for research-local readability. */
export const RESEARCH_MIN_EVIDENCE_QUESTIONS = MIN_EVIDENCE_QUESTIONS
