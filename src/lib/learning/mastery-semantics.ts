// ─── Pinned mastery semantics (single source of truth) ────────────────────────
// The deterministic mastery constants live here so DB-free modules (the
// Learning Digital Twin engine) can reference them without importing the
// DB-backed mastery orchestration. mastery.ts re-exports them verbatim — there
// is exactly ONE definition of each value in the repository.
//
// These are documented, pinned rules (NOT tunables): a topic needs at least
// MIN_EVIDENCE_QUESTIONS distinct answered questions before any band may be
// assigned, and the accuracy bands are STRONG_THRESHOLD / DEVELOPING_THRESHOLD.
// The Learning Digital Twin embeds these values in its canonical state so every
// twin snapshot records exactly which rules produced it.

/** Minimum DISTINCT answered questions before a mastery band may be assigned. */
export const MIN_EVIDENCE_QUESTIONS = 5
/** Accuracy (0-100) at or above which a topic is STRONG. */
export const STRONG_THRESHOLD = 80
/** Accuracy (0-100) at or above which a topic is DEVELOPING. */
export const DEVELOPING_THRESHOLD = 60
