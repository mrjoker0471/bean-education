-- PROOF-OF-MASTERY-AND-ABILITY-1 — evidence-backed learning proofs (additive)
--
-- Scope: exactly ONE new table, `LearningProof` — immutable proof records that
-- state what a learner has genuinely demonstrated, against which criteria,
-- with which evidence numbers, and under which deterministic rule version.
-- Every proof is derived from the existing deterministic mastery engines
-- (TopicMastery / AcademicTopicMastery, recomputed from immutable Attempt
-- rows) at issuance time; the claim content and its integrity hash are frozen
-- at issuance and never rewritten. Verification recomputes nothing about the
-- claim — it re-reads the CURRENT mastery row and reports the honest current
-- state (demonstrated / regressed / evidence superseded / unassessed) next to
-- the frozen claim.
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • No public profile or proof directory: sharing is per-proof, opt-in
--     (`sharedAt` + a SHA-256-hashed verification token), revocable by the
--     learner at any time.
--   • `claimJson` never contains wall-clock issuance time, learner ids, or
--     attempt ids — volatile metadata and identity live in dedicated columns
--     outside the integrity hash; verification never exposes attempts or
--     answer keys.
--   • Single-active uniqueness is enforced through the nullable `activeKey`
--     column (set while ACTIVE, NULL on REVOKED/SUPERSEDED) so history rows
--     accumulate without bound-check ambiguity; no record is ever deleted
--     except through the existing learner lifecycle (claim/erase flows).
--
-- Rollback story: proofs are derived statements — the table can be dropped
-- without touching any evidence or mastery table. Dropping it loses only the
-- issuance history, which is re-issuable through the same deterministic
-- eligibility rules; nothing about curriculum content or learner evidence
-- changes.

-- CreateTable
CREATE TABLE IF NOT EXISTS "LearningProof" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "domain" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "topicRefId" TEXT NOT NULL,
    "nodeLabel" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "scopeLabel" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "proofSchemaVersion" INTEGER NOT NULL,
    "eligibilityAlgorithmVersion" INTEGER NOT NULL,
    "claimJson" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "evidenceComputedAt" DATETIME NOT NULL,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    "supersededByProofId" TEXT,
    "sharedAt" DATETIME,
    "verifyTokenHash" TEXT,
    "reviewRecommendedAfter" DATETIME,
    "activeKey" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "LearningProof_activeKey_key" ON "LearningProof"("activeKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningProof_guestId_status_idx" ON "LearningProof"("guestId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningProof_studentId_status_idx" ON "LearningProof"("studentId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningProof_verifyTokenHash_idx" ON "LearningProof"("verifyTokenHash");
