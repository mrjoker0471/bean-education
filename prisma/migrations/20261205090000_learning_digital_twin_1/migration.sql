-- LEARNING-DIGITAL-TWIN-1 — verified twin snapshots (additive)
--
-- Scope: exactly ONE new table, `LearningTwinSnapshot` — the persisted,
-- versioned verified state of the Learning Digital Twin, one row per
-- (learner, domain, scope). The twin state itself is deterministic derived
-- state recomputed from the existing mastery tables (TopicMastery /
-- AcademicTopicMastery, which are themselves recomputable from immutable
-- Attempt rows) through the existing graph engines; this table stores only the
-- latest verified state so the product can answer "what changed since the
-- previous verified state?" and prove reproducibility (same source evidence +
-- same algorithm version ⇒ same canonical state and same fingerprint).
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • No snapshot history table: versioning is bounded — one row per scope
--     carries `previousFingerprint` + the recorded change summary, and
--     `version` increments ONLY when the state fingerprint genuinely changes
--     (identical recomputation writes nothing). Unbounded snapshot creation
--     is impossible by construction.
--   • `stateJson` never contains wall-clock time — volatile metadata stays in
--     `computedAt`, outside the fingerprinted state.
--   • Ownership follows the established dual convention: every row carries the
--     opaque `guestId` working identity and is stamped with `studentId` by the
--     existing claim-guest transaction; both indexes support either view.
--
-- Rollback story: the table is derived state — it can be dropped and fully
-- recomputed from the mastery tables at any time. Dropping it loses nothing
-- that is not re-derivable; the next twin read simply starts a fresh version
-- chain from the same deterministic source evidence.

-- CreateTable
CREATE TABLE IF NOT EXISTS "LearningTwinSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "domain" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "scopeLabel" TEXT NOT NULL,
    "twinSchemaVersion" INTEGER NOT NULL,
    "twinAlgorithmVersion" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "stateJson" TEXT NOT NULL,
    "stateFingerprint" TEXT NOT NULL,
    "previousFingerprint" TEXT,
    "changeSummaryJson" TEXT,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "LearningTwinSnapshot_guestId_domain_scopeKey_key" ON "LearningTwinSnapshot"("guestId", "domain", "scopeKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningTwinSnapshot_guestId_domain_idx" ON "LearningTwinSnapshot"("guestId", "domain");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningTwinSnapshot_studentId_domain_idx" ON "LearningTwinSnapshot"("studentId", "domain");
