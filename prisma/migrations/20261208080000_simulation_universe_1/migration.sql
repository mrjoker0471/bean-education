-- SIMULATION-UNIVERSE-1 — scenario run persistence (additive)
--
-- Scope: exactly ONE new table, `SimulationRun` — the learner-owned record of a
-- scenario playthrough for the Simulation Universe vertical slice. Scenario
-- DEFINITIONS live in the versioned code registry
-- (src/lib/simulation/scenarios.ts); only runs persist in the database.
--
-- Integrity contract:
--   • Scenario runs NEVER write Attempt, TopicMastery, AcademicTopicMastery,
--     RevisionScheduleItem, MistakeRecord, LearningAction or LearningProof
--     rows. A scenario completion is decision-quality evidence only — never
--     mastery. This table is independent of every assessment engine.
--   • `scenarioId` is a PLAIN reference (no FK, no cascade) to the code
--     registry; `scenarioVersion` pins the definition the run played against,
--     so registry evolution never reinterprets completed history.
--   • `decisionsJson` records { decisionId: { optionId, recordedAt } } —
--     idempotent per decision under concurrent writes. `resultJson` is the
--     server-computed outcome; client values are never trusted.
--   • Single-live-run uniqueness per (owner, scenario) is enforced through the
--     nullable `activeKey` column (set while IN_PROGRESS, NULL on
--     COMPLETED/ABANDONED) so history rows accumulate — the
--     DocumentTopicMapping / LearningProof pattern.
--   • No scenario content is duplicated in the database; definitions are
--     reviewable code. Feedback secrecy is enforced in the service layer:
--     rubric tiers/feedback reach the client only after the learner commits.
--
-- Rollback story: runs are learner practice history — the table can be dropped
-- without touching any attempt, mastery, proof or curriculum data. Dropping it
-- loses only scenario run history; no derived learning state depends on it.

-- CreateTable
CREATE TABLE IF NOT EXISTS "SimulationRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "scenarioId" TEXT NOT NULL,
    "scenarioVersion" INTEGER NOT NULL,
    "decisionCount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "decisionsJson" TEXT NOT NULL DEFAULT '{}',
    "resultJson" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "lastAccessedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "activeKey" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SimulationRun_activeKey_key" ON "SimulationRun"("activeKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SimulationRun_guestId_status_updatedAt_idx" ON "SimulationRun"("guestId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SimulationRun_studentId_status_idx" ON "SimulationRun"("studentId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SimulationRun_scenarioId_idx" ON "SimulationRun"("scenarioId");
