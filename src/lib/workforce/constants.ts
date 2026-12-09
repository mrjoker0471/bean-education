// ─── Coordinated AI Education Workforce (CAEW-1) — constants ──────────────────
// Every limit in the workforce layer is a documented pinned constant, not a
// tunable: a coordinated workforce must be bounded by construction (the
// charter's "no unbounded fan-out" rule, applied to a synchronous slice).
// Nothing here overrides any existing subsystem constant — the mastery
// thresholds stay owned by src/lib/learning/mastery-semantics.ts and are
// re-exported into payloads verbatim, never redefined.

/** Version of the workforce contract envelope (pinned in the registry). */
export const WORKFORCE_CONTRACT_VERSION = '1.0.0'

/** Version of the deterministic evidence-specialist behavior. */
export const EVIDENCE_SPECIALIST_VERSION = '1.0.0'

/** Version of the model-backed strategy-specialist behavior. */
export const STRATEGY_SPECIALIST_VERSION = '1.0.0'

/** Version of the deterministic synthesizer/coordinator behavior. */
export const WORKFORCE_ALGORITHM_VERSION = 1

/** Hard cap on topics carried in one EvidenceBriefDTO (honest omission counts beyond it). */
export const MAX_TOPICS_IN_BRIEF = 40

/** Hard cap on recommendations one strategy output may carry. */
export const MAX_RECOMMENDATIONS = 6

/** Hard cap on unknowns preserved verbatim from any specialist output. */
export const MAX_UNKNOWN_ITEMS = 10

/** Rationale length bound per recommendation (chars). */
export const RECOMMENDATION_RATIONALE_MAX = 400

/** Bound on the number of studies listed per owner (review history page size). */
export const REVIEWS_PAGE_SIZE = 10

/**
 * Exactly ONE model call per workforce review — the total model budget of the
 * slice. The coordinator may never plan a second call; specialists may never
 * invoke each other; there is no retry loop beyond the one strict
 * malformed-output retry inside the adapter (the CiModelAdapter convention).
 */
export const MAX_MODEL_CALLS_PER_REVIEW = 1

/**
 * Model-call timeout at the workforce seam (ms). The platform-wide adapter
 * layer has no timeout (audit §1.1); the workforce closes that gap for its own
 * path with a promise race. On timeout the review fails honestly — no orphaned
 * partial persist, no silent downgrade. The route's maxDuration (60s) bounds
 * the whole request; this budget bounds the single call inside it.
 */
export const WORKFORCE_MODEL_TIMEOUT_MS = 45_000

/**
 * Replay window (minutes): a completed review with the same replay key inside
 * this window is returned verbatim with `reused: true` and ZERO model calls.
 * Replay protection for a synchronous one-call workflow — the durable-queue
 * dedupe equivalent without a queue.
 */
export const WORKFORCE_REPLAY_WINDOW_MINUTES = 30

/** Rate limits (the shared in-memory limiter convention; per owner key). */
export const WORKFORCE_RUN_RATE_LIMIT = 3
export const WORKFORCE_RUN_RATE_WINDOW_MS = 10 * 60_000
export const WORKFORCE_LIST_RATE_LIMIT = 30
export const WORKFORCE_LIST_RATE_WINDOW_MS = 60_000

/** Audit vocabulary (append-only WorkforceAuditEvent; TeacherIntelAuditEvent precedent). */
export const WORKFORCE_AUDIT_ENTITY = {
  REVIEW: 'REVIEW',
  ACCESS: 'ACCESS',
} as const

export const WORKFORCE_AUDIT_ACTION = {
  REVIEW_REQUESTED: 'WORKFORCE_REVIEW_REQUESTED',
  REVIEW_COMPLETED: 'WORKFORCE_REVIEW_COMPLETED',
  REVIEW_ABSTAINED: 'WORKFORCE_REVIEW_ABSTAINED',
  REVIEW_FAILED: 'WORKFORCE_REVIEW_FAILED',
  REVIEW_ACCESSED: 'WORKFORCE_REVIEW_ACCESSED',
} as const

/**
 * The one model-backed specialist id. The registry (registry.ts) pins role,
 * responsibility boundary, contract version, data scope and model budget;
 * nothing outside the registry may claim a workforce identity.
 */
export const WORKFORCE_ROLE = {
  COORDINATOR: 'BEAN_WORKFORCE_COORDINATOR',
  EVIDENCE_SPECIALIST: 'BEAN_WORKFORCE_EVIDENCE_SPECIALIST',
  STRATEGY_SPECIALIST: 'BEAN_WORKFORCE_STRATEGY_SPECIALIST',
} as const

/**
 * Honest outcome taxonomy (charter §12.1: distinguish model failure from low
 * confidence from insufficient evidence). These are the ONLY terminal states
 * a workforce run can produce — there is no silent-success path.
 */
export const WORKFORCE_RUN_STATUS = {
  COMPLETED: 'COMPLETED',
  ABSTAINED: 'INSUFFICIENT_EVIDENCE',
  FAILED: 'FAILED',
} as const

/**
 * The failure reason classes recorded in payloads and audit detail. A failed
 * run always names its class; internal error text never reaches the payload.
 */
export const WORKFORCE_FAILURE_REASON = {
  ADAPTER_UNAVAILABLE: 'ADAPTER_UNAVAILABLE',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  MODEL_TIMEOUT: 'MODEL_TIMEOUT',
  INVALID_OUTPUT: 'INVALID_OUTPUT',
} as const

/**
 * Verbatim honesty disclosures carried on every review payload (the
 * TWIN_SEMANTICS / TIS_SEMANTICS_NOTES precedent — deterministic strings,
 * rendered in the UI).
 */
export const WORKFORCE_SEMANTICS_NOTES = {
  modelAssistance:
    'Recommendations are model-generated suggestions assembled over deterministic evidence. They are not mastery facts, never scores, and never change any deterministic record — the mastery engines, twin, proofs and planner remain the single source of truth.',
  evidenceSource:
    'Every evidence statement comes from the Learning Digital Twin built by the existing deterministic engines over real submitted attempts. Reading documents, page views and AI conversations are never mastery evidence.',
  humanDecision:
    'This review is advisory study support. It cannot certify mastery, grade work, make credential or admission decisions, or take any consequential action — authorised humans decide everything consequential.',
  boundedDelegation:
    'The coordinator plans exactly one evidence task and at most one strategy task. Specialists cannot call each other, cannot expand their own permissions, and the model receives no tools, no database access and no free learner content.',
} as const
