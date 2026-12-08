-- INSTITUTION-INTELLIGENCE-1 — consent-gated, aggregate-only institution
-- intelligence over the existing Learning Intelligence Graph (additive).
--
-- Scope: exactly ONE new table. No existing table gains or loses a column,
-- no index on an existing table changes, and no learning-evidence table is
-- touched. The aggregation reads `studentId`-stamped mastery rows through the
-- existing `@@index([studentId, status])` indexes on TopicMastery and
-- AcademicTopicMastery — nothing to add.
--
-- Integrity contract:
--   • OrganizationIntelligenceSnapshot stores AGGREGATE counts and
--     distributions for one organization per product-timezone day
--     (unique per (organizationId, groupId, dayKey); groupId "" is the
--     institution-level scope, a groupId value is that cohort's scope).
--     A payload can never contain a per-learner row or identifier — the
--     aggregate shape is pinned by tests (the Teacher Intelligence Studio
--     structural-privacy precedent). Rows are written at read time ONLY when
--     the recomputed fingerprint genuinely changes (the twin recipe) and are
--     fully re-derivable from live consented evidence — dropping them loses
--     nothing. Never keyed by a learner.
--   • Organization deletion cascades snapshots via Organization.
--   • Consent gating lives in ConsentRecord (existing table, new purpose
--     INSTITUTION_LEARNING_EVIDENCE_SHARE) — no schema change was required
--     for consent because the purpose field is free-form by design.
--   • Access auditing lives in OrganizationAuditEvent (existing append-only
--     stream, new entityType value INTELLIGENCE) — a comment-only vocabulary
--     change; every institution intelligence read is recorded with the actor
--     and cohort-size disclosure, never learner identity.
--
-- Rollback story: dropping this one table loses only snapshots
-- (re-derivable) — no learner evidence, mastery state, curriculum data or
-- authorization data depends on it.

-- CreateTable
CREATE TABLE "OrganizationIntelligenceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL DEFAULT '',
    "dayKey" TEXT NOT NULL,
    "coverageJson" TEXT NOT NULL,
    "topicJson" TEXT NOT NULL,
    "attentionJson" TEXT,
    "activityJson" TEXT,
    "fingerprint" TEXT NOT NULL,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationIntelligenceSnapshot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_key" ON "OrganizationIntelligenceSnapshot"("organizationId", "groupId", "dayKey");

-- CreateIndex
CREATE INDEX "OrganizationIntelligenceSnapshot_organizationId_groupId_dayKey_idx" ON "OrganizationIntelligenceSnapshot"("organizationId", "groupId", "dayKey");
