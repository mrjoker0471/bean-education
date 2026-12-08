// ─── Institution Intelligence 1 — pinned constants ───────────────────────────
// Everything an institution payload may say is defined here. The module is
// deterministic: no LLM call, no tunable thresholds invented at runtime, no
// per-learner concept anywhere.

export const II_SCHEMA_VERSION = 1
export const II_ALGORITHM_VERSION = 1

export const II_DOMAIN = {
  EXAM: 'EXAM',
  ACADEMIC: 'ACADEMIC',
} as const

/**
 * The learner-side consent purpose that authorizes contribution of a member's
 * OWN evidence to their institutions' AGGREGATE intelligence views. Purpose
 * vocabulary follows the ConsentRecord per-purpose pattern
 * (CLASSROOM_LEARNING_EVIDENCE_SHARE / CLASSROOM_INTELLIGENCE_TEACHER
 * precedents). Grant/withdraw is audited; withdrawal stops contribution at the
 * next aggregation immediately.
 */
export const II_CONSENT_PURPOSE = 'INSTITUTION_LEARNING_EVIDENCE_SHARE'

/**
 * Minimum consented members WITH evidence before any topic-level detail may be
 * computed for one cohort scope. Same floor as the Teacher Intelligence Studio
 * class cohort (MIN_COHORT_LEARNERS = 3 in src/lib/teacher-intelligence/
 * constants.ts) — one institution-wide privacy floor, stated twice only so the
 * two modules stay independently importable.
 */
export const II_MIN_GROUP_LEARNERS = 3

/** Institution payloads bound their topic view like the studio does. */
export const II_MAX_TOPICS_IN_VIEW = 40
export const II_MAX_ATTENTION_AREAS = 8
export const II_MAX_TREND_POINTS = 30
export const II_ACTIVITY_WINDOW_DAYS = 14

/** Bounded member universe — mirrors the OrganizationGroup capacity ceiling. */
export const II_MAX_MEMBERS = 2000
/** Bounded mastery-row reads — the TIS-1 accumulation bound (take 5000 each). */
export const II_MAX_MASTERY_ROWS = 5000
/** Bounded org-curriculum topic read for the ACADEMIC universe union. */
export const II_MAX_CURRICULUM_TOPICS = 2000

export const II_AUDIT_ENTITY = {
  INTELLIGENCE: 'INTELLIGENCE',
} as const

export const II_AUDIT_ACTION = {
  ACCESS_INTELLIGENCE: 'INTELLIGENCE_ACCESS',
  ACCESS_COHORT_INTELLIGENCE: 'INTELLIGENCE_COHORT_ACCESS',
  CONSENT_GRANTED: 'INTELLIGENCE_CONSENT_GRANTED',
  CONSENT_WITHDRAWN: 'INTELLIGENCE_CONSENT_WITHDRAWN',
} as const

/**
 * Fixed, verbatim explanation strings shipped with every payload — the viewer
 * always sees WHY each number means what it means (provenance + freshness).
 */
export const II_SEMANTICS_NOTES: Record<string, string> = {
  consentNote:
    'A member contributes ONLY while they hold the institution evidence-share consent (purpose INSTITUTION_LEARNING_EVIDENCE_SHARE). Granting or withdrawing takes effect at the very next view; no contribution is ever retained under a departed consent.',
  coverageNote:
    'Coverage counts topics, never percentages of people. A topic with no evidence rows from contributing members is UNKNOWN (not assessed) — it is never counted as weak or strong.',
  evidenceWeightedNote:
    'Accuracy figures are evidence-weighted sums (total correct distinct answers divided by total distinct answers) — never an average of topic percentages.',
  cohortMinimumNote:
    'Topic-level detail requires at least 3 contributing members with evidence in a cohort (the same privacy floor as Teacher Intelligence Studio classes). Cohorts below the floor appear as counts only.',
  rollUpNote:
    'Institution-level topic detail is computed ONLY over cohorts that individually pass the privacy floor. Cohorts below the floor are excluded from every institution-level figure (disclosed as counts), so institution totals always equal exactly the sum of what is shown — nothing can be recovered by subtraction.',
  examUniverseNote:
    'No institution-to-exam curriculum binding exists anywhere in BEAN. EXAM-domain topics come from the contributing members\u2019 own evidence rows — this is evidence coverage, never syllabus coverage.',
  academicUniverseNote:
    'ACADEMIC-domain topic coverage unions the institution\u2019s own ORG-visible courses (the only institution-owned curriculum binding in BEAN) with the topics contributing members actually have evidence for. Topics from institution courses without any evidence are UNKNOWN — honestly counted, never fabricated.',
  trendNote:
    'Trend points are that day\u2019s aggregate snapshots. Days before any detail-allowed read store no point — honest absence. Counts move because learners learn; nothing here is a prediction.',
  attentionNote:
    'Attention areas are ranked topics, not people. The ranking is deterministic from real evidence counts and every reason cites the actual numbers behind it.',
  signalNote:
    'The evidence signal compares this topic\u2019s support signals (NEEDS_REVISION + INSUFFICIENT_EVIDENCE member counts) between the earliest and the latest snapshot that contain it. FEWER/MORE describes counts only — never a cause and never a prediction.',
  simulationsNote:
    'Simulation decision-quality aggregates remain class-scoped in Teacher Intelligence Studio. Institution intelligence includes no simulation data in this slice.',
  goalsNote:
    'Learner goals are private. No goal, trajectory or stated target ever enters an institution payload (the BEAN FuturePath contract).',
  masteryReadOnlyNote:
    'This view reads existing mastery rows and writes nothing to any learner evidence table. The mastery engines, thresholds and proof eligibility are exactly the learner-side ones — no second engine exists.',
}
