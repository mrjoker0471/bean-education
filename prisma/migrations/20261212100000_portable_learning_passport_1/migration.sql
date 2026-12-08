-- PORTABLE-LEARNING-PASSPORT-1 — learner passport sharing consent (additive)
--
-- Scope: exactly ONE new table, `LearningPassportShare`. The passport itself
-- is a deterministic, versioned assembly of records that ALREADY exist
-- (LearningProof claims + CareerCredential rows), produced on demand and
-- never persisted; the only durable new state is the learner's explicit
-- sharing consent for the online verification path: one row per learner
-- identity holding ONLY the SHA-256 hash of the verification code (raw code
-- returned once, never stored) and the consent timestamps.
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • No passport body is stored: the artifact is assembled deterministically
--     from the existing proof and credential tables and lives with the learner.
--   • No identity content: the table holds an opaque guestId reference
--     (the app-wide learner identity, never rewritten by the claim flow) and
--     a token hash — never an email, name, or any direct identifier.
--   • guestId is UNIQUE: one passport share state per learner; re-enabling
--     sharing rotates the code in place (the old link dies immediately).
--
-- Rollback story: the table can be dropped without touching any evidence,
-- mastery, proof or credential table. Dropping it loses only the sharing
-- consent state, which is re-creatable by the learner with one action;
-- the passport artifact itself is re-assemblable deterministically at any time.

-- CreateTable
CREATE TABLE IF NOT EXISTS "LearningPassportShare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "tokenHash" TEXT,
    "sharedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "LearningPassportShare_guestId_key" ON "LearningPassportShare"("guestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LearningPassportShare_tokenHash_idx" ON "LearningPassportShare"("tokenHash");
