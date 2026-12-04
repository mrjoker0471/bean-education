-- LEARNING-INTELLIGENCE-FOUNDATION-1 — academic topic mastery (additive)
--
-- Scope: exactly ONE new table, `AcademicTopicMastery` — the academic
-- catalogue's evidence-backed counterpart of `TopicMastery` (Phase 3B). The
-- two tables are deliberately separate: TopicMastery rows carry government-exam
-- catalogue topic ids; AcademicTopicMastery rows carry AcademicTopic ids from
-- the academic catalogue (ACADEMIC-CATALOG-1). Both follow the identical
-- deterministic evidence semantics (distinct answered questions, latest answer
-- per question wins, 5-question threshold, NEEDS_REVISION regression rule —
-- no LLM ever sets a score).
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • `academicTopicId` is a plain reference (no FK) so mastery survives
--     catalogue edits — the established TopicMastery.topicId convention.
--   • Ownership follows the established dual convention: every row carries the
--     opaque `guestId` working identity and is stamped with `studentId` by the
--     existing claim-guest transaction; both scope indexes support either view.
--
-- Rollback story: the table is derived state — it can be dropped and fully
-- recomputed from `Attempt` rows (source = 'ACADEMIC') at any time. Dropping it
-- loses nothing that is not re-derivable.

-- CreateTable
CREATE TABLE IF NOT EXISTS "AcademicTopicMastery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "academicTopicId" TEXT NOT NULL,
    "topicName" TEXT NOT NULL,
    "courseLabel" TEXT,
    "status" TEXT NOT NULL,
    "accuracy" INTEGER NOT NULL,
    "evidenceQuestions" INTEGER NOT NULL,
    "attemptCount" INTEGER NOT NULL,
    "correctDistinct" INTEGER NOT NULL,
    "statusReason" TEXT,
    "lastActivityAt" DATETIME,
    "computedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicTopicMastery_guestId_academicTopicId_key" ON "AcademicTopicMastery"("guestId", "academicTopicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AcademicTopicMastery_guestId_status_idx" ON "AcademicTopicMastery"("guestId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AcademicTopicMastery_studentId_status_idx" ON "AcademicTopicMastery"("studentId", "status");
